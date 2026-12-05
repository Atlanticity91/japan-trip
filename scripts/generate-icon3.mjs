/**
 * Generates the PWA PNG icons and favicon.svg for TabiHiroi (旅拾い) with no third-party dependencies.
 *
 * The PNG artwork is drawn at 4x resolution and box-filtered down, which gives
 * clean antialiased edges without needing an image library.
 *
 * Run with: node scripts/generate-icon3.mjs
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { deflateSync } from 'node:zlib'

const SUPERSAMPLE = 4
const UNITS = 100
const LAVENDER = [0x97, 0x7d, 0xc4]
const DARK_LAVENDER = [0x6f, 0x54, 0x9e]
const WHITE = [0xff, 0xff, 0xff]

const LAVENDER_HEX = '#977dc4'
const DARK_LAVENDER_HEX = '#6f549e'
const WHITE_HEX = '#ffffff'

// Vector stroke definitions in normalized [0..1, 0..1] character boxes for 旅拾い
const VECTOR_GLYPHS = {
  // 旅 (tabi - travel)
  旅: [
    // Left radical 方
    [
      [0.24, 0.08],
      [0.24, 0.24],
    ],
    [
      [0.05, 0.25],
      [0.43, 0.25],
    ],
    [
      [0.23, 0.25],
      [0.21, 0.56],
      [0.14, 0.78],
      [0.06, 0.91],
    ],
    [
      [0.22, 0.44],
      [0.39, 0.44],
      [0.37, 0.79],
      [0.32, 0.91],
      [0.24, 0.86],
    ],
    // Right component ㇆ + 氏
    [
      [0.58, 0.07],
      [0.53, 0.23],
      [0.46, 0.36],
    ],
    [
      [0.54, 0.23],
      [0.93, 0.23],
    ],
    [
      [0.86, 0.35],
      [0.72, 0.43],
      [0.57, 0.48],
    ],
    [
      [0.56, 0.43],
      [0.56, 0.89],
      [0.71, 0.82],
    ],
    [
      [0.65, 0.46],
      [0.72, 0.68],
      [0.83, 0.84],
      [0.94, 0.91],
    ],
  ],
  // 拾 (hiroi - pick up / gather)
  拾: [
    // Left radical 扌 (hand)
    [
      [0.06, 0.31],
      [0.36, 0.31],
    ],
    [
      [0.22, 0.08],
      [0.22, 0.89],
      [0.13, 0.84],
    ],
    [
      [0.06, 0.62],
      [0.37, 0.48],
    ],
    // Right component 合
    [
      [0.67, 0.08],
      [0.53, 0.28],
      [0.39, 0.42],
    ],
    [
      [0.67, 0.08],
      [0.81, 0.28],
      [0.95, 0.42],
    ],
    [
      [0.51, 0.41],
      [0.83, 0.41],
    ],
    // 口 at bottom of 合
    [
      [0.48, 0.57],
      [0.86, 0.57],
      [0.86, 0.88],
      [0.48, 0.88],
      [0.48, 0.57],
    ],
  ],
  // い (hiragana i)
  い: [
    [
      [0.24, 0.22],
      [0.22, 0.54],
      [0.26, 0.76],
      [0.36, 0.83],
      [0.45, 0.71],
    ],
    [
      [0.68, 0.27],
      [0.76, 0.46],
      [0.79, 0.68],
    ],
  ],
}

const CRC_TABLE = (() => {
  const table = new Int32Array(256)
  for (let n = 0; n < 256; n += 1) {
    let c = n
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    }
    table[n] = c
  }
  return table
})()

function crc32(buffer) {
  let crc = 0xffffffff
  for (let i = 0; i < buffer.length; i += 1) {
    crc = CRC_TABLE[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8)
  }
  return (crc ^ 0xffffffff) >>> 0
}

function chunk(type, data) {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length, 0)
  const typeBuffer = Buffer.from(type, 'ascii')
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0)
  return Buffer.concat([length, typeBuffer, data, crc])
}

function encodePng(size, pixels) {
  const stride = size * 4 + 1
  const raw = Buffer.alloc(stride * size)
  for (let y = 0; y < size; y += 1) {
    raw[y * stride] = 0
    for (let i = 0; i < size * 4; i += 1) {
      raw[y * stride + 1 + i] = pixels[y * size * 4 + i]
    }
  }

  const header = Buffer.alloc(13)
  header.writeUInt32BE(size, 0)
  header.writeUInt32BE(size, 4)
  header[8] = 8 // bit depth
  header[9] = 6 // colour type: RGBA
  header[10] = 0
  header[11] = 0
  header[12] = 0

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

function createCanvas(size) {
  const px = size * SUPERSAMPLE
  return { px, data: new Uint8Array(px * px * 4) }
}

function paintPixel(canvas, x, y, colour) {
  const index = (y * canvas.px + x) * 4
  canvas.data[index] = colour[0]
  canvas.data[index + 1] = colour[1]
  canvas.data[index + 2] = colour[2]
  canvas.data[index + 3] = 255
}

function fillRoundedRect(canvas, x, y, w, h, r, colour = WHITE) {
  const radius = Math.min(r, w / 2, h / 2)
  const scale = canvas.px / UNITS
  const x0 = Math.max(0, Math.floor(x * scale))
  const y0 = Math.max(0, Math.floor(y * scale))
  const x1 = Math.min(canvas.px - 1, Math.ceil((x + w) * scale))
  const y1 = Math.min(canvas.px - 1, Math.ceil((y + h) * scale))

  for (let py = y0; py <= y1; py += 1) {
    for (let px = x0; px <= x1; px += 1) {
      const ux = (px + 0.5) / scale
      const uy = (py + 0.5) / scale
      if (ux < x || ux > x + w || uy < y || uy > y + h) continue
      if (radius <= 0) {
        paintPixel(canvas, px, py, colour)
        continue
      }
      const cx = Math.min(Math.max(ux, x + radius), x + w - radius)
      const cy = Math.min(Math.max(uy, y + radius), y + h - radius)
      if ((ux - cx) ** 2 + (uy - cy) ** 2 <= radius ** 2) {
        paintPixel(canvas, px, py, colour)
      }
    }
  }
}

function fillCircle(canvas, cx, cy, r, colour = WHITE) {
  const scale = canvas.px / UNITS
  const x0 = Math.max(0, Math.floor((cx - r) * scale))
  const y0 = Math.max(0, Math.floor((cy - r) * scale))
  const x1 = Math.min(canvas.px - 1, Math.ceil((cx + r) * scale))
  const y1 = Math.min(canvas.px - 1, Math.ceil((cy + r) * scale))

  for (let py = y0; py <= y1; py += 1) {
    for (let px = x0; px <= x1; px += 1) {
      const ux = (px + 0.5) / scale
      const uy = (py + 0.5) / scale
      if ((ux - cx) ** 2 + (uy - cy) ** 2 <= r ** 2) {
        paintPixel(canvas, px, py, colour)
      }
    }
  }
}

function fillRing(canvas, cx, cy, outerR, innerR, colour = WHITE) {
  const scale = canvas.px / UNITS
  const x0 = Math.max(0, Math.floor((cx - outerR) * scale))
  const y0 = Math.max(0, Math.floor((cy - outerR) * scale))
  const x1 = Math.min(canvas.px - 1, Math.ceil((cx + outerR) * scale))
  const y1 = Math.min(canvas.px - 1, Math.ceil((cy + outerR) * scale))

  for (let py = y0; py <= y1; py += 1) {
    for (let px = x0; px <= x1; px += 1) {
      const ux = (px + 0.5) / scale
      const uy = (py + 0.5) / scale
      const d2 = (ux - cx) ** 2 + (uy - cy) ** 2
      if (d2 <= outerR ** 2 && d2 >= innerR ** 2) {
        paintPixel(canvas, px, py, colour)
      }
    }
  }
}

function fillRotatedRect(canvas, cx, cy, w, h, angleRad, colour = WHITE) {
  const scale = canvas.px / UNITS
  const halfDiag = Math.hypot(w, h) / 2
  const x0 = Math.max(0, Math.floor((cx - halfDiag) * scale))
  const y0 = Math.max(0, Math.floor((cy - halfDiag) * scale))
  const x1 = Math.min(canvas.px - 1, Math.ceil((cx + halfDiag) * scale))
  const y1 = Math.min(canvas.px - 1, Math.ceil((cy + halfDiag) * scale))
  const cos = Math.cos(-angleRad)
  const sin = Math.sin(-angleRad)

  for (let py = y0; py <= y1; py += 1) {
    for (let px = x0; px <= x1; px += 1) {
      const ux = (px + 0.5) / scale - cx
      const uy = (py + 0.5) / scale - cy
      const rx = ux * cos - uy * sin
      const ry = ux * sin + uy * cos
      if (Math.abs(rx) <= w / 2 && Math.abs(ry) <= h / 2) {
        paintPixel(canvas, px, py, colour)
      }
    }
  }
}

function drawCapsule(canvas, x1, y1, x2, y2, radius, colour = WHITE) {
  const scale = canvas.px / UNITS
  const minX = Math.max(0, Math.floor((Math.min(x1, x2) - radius) * scale))
  const maxX = Math.min(canvas.px - 1, Math.ceil((Math.max(x1, x2) + radius) * scale))
  const minY = Math.max(0, Math.floor((Math.min(y1, y2) - radius) * scale))
  const maxY = Math.min(canvas.px - 1, Math.ceil((Math.max(y1, y2) + radius) * scale))
  const dx = x2 - x1
  const dy = y2 - y1
  const lenSq = dx * dx + dy * dy
  const rSq = radius * radius

  for (let py = minY; py <= maxY; py += 1) {
    for (let px = minX; px <= maxX; px += 1) {
      const ux = (px + 0.5) / scale
      const uy = (py + 0.5) / scale
      let t = 0
      if (lenSq > 0) {
        t = ((ux - x1) * dx + (uy - y1) * dy) / lenSq
        t = Math.max(0, Math.min(1, t))
      }
      const projX = x1 + t * dx
      const projY = y1 + t * dy
      if ((ux - projX) ** 2 + (uy - projY) ** 2 <= rSq) {
        paintPixel(canvas, px, py, colour)
      }
    }
  }
}

function drawVectorGlyph(canvas, char, x, y, width, height, strokeRadius, colour = WHITE) {
  const strokes = VECTOR_GLYPHS[char]
  if (!strokes) return
  for (const path of strokes) {
    for (let i = 0; i + 1 < path.length; i += 1) {
      const [ax, ay] = path[i]
      const [bx, by] = path[i + 1]
      drawCapsule(
        canvas,
        x + ax * width,
        y + ay * height,
        x + bx * width,
        y + by * height,
        strokeRadius,
        colour,
      )
    }
  }
}

function drawTitleBanner(canvas, scale) {
  const tx = (value) => 50 + (value - 50) * scale
  const ty = (value) => 50 + (value - 50) * scale
  const tr = (value) => value * scale

  const bannerW = tr(54)
  const bannerH = tr(12.6)
  const bannerX = tx(50) - bannerW / 2
  const bannerY = ty(77.5) - bannerH / 2

  fillRoundedRect(
    canvas,
    bannerX - tr(1.5),
    bannerY - tr(1.5),
    bannerW + tr(3),
    bannerH + tr(3),
    tr(7.6),
    LAVENDER,
  )
  fillRoundedRect(canvas, bannerX, bannerY, bannerW, bannerH, tr(6.3), DARK_LAVENDER)

  const chars = ['旅', '拾', 'い']
  const glyphW = tr(10.5)
  const glyphH = tr(9)
  const gap = tr(3.4)
  const strokeRadius = tr(0.46)
  const totalW = chars.length * glyphW + (chars.length - 1) * gap
  let cursorX = tx(50) - totalW / 2
  const cursorY = bannerY + (bannerH - glyphH) / 2

  for (const ch of chars) {
    drawVectorGlyph(canvas, ch, cursorX, cursorY, glyphW, glyphH, strokeRadius, WHITE)
    cursorX += glyphW + gap
  }
}

function drawMark(canvas, scale) {
  const tx = (value) => 50 + (value - 50) * scale
  const ty = (value) => 50 + (value - 50) * scale
  const tr = (value) => value * scale

  const lidX = tx(48.5)
  const lidY = ty(39.5)

  // Outer heavy rim, mid ring, and inner decorative ring
  fillRing(canvas, lidX, lidY, tr(23.5), tr(18.3), WHITE)
  fillRing(canvas, lidX, lidY, tr(15.2), tr(12.8), WHITE)
  fillRing(canvas, lidX, lidY, tr(9), tr(7.1), WHITE)

  // 16 perimeter bolts around the manhole rim
  const boltCount = 16
  for (let i = 0; i < boltCount; i += 1) {
    const theta = (i * Math.PI * 2) / boltCount
    const bx = lidX + Math.cos(theta) * tr(20.9)
    const by = lidY + Math.sin(theta) * tr(20.9)
    fillCircle(canvas, bx, by, tr(1), LAVENDER)
  }

  // 12 radial ribs across the manhole face
  for (let i = 0; i < 12; i += 1) {
    const theta = (i * Math.PI) / 6
    const rx = lidX + Math.cos(theta) * tr(12.6)
    const ry = lidY + Math.sin(theta) * tr(12.6)
    fillRotatedRect(canvas, rx, ry, tr(10.6), tr(1.25), theta, WHITE)
  }

  // Center hub with cross detail
  fillCircle(canvas, lidX, lidY, tr(4.7), WHITE)
  fillCircle(canvas, lidX, lidY, tr(2.4), LAVENDER)
  fillRotatedRect(canvas, lidX, lidY, tr(0.95), tr(4.5), 0, LAVENDER)
  fillRotatedRect(canvas, lidX, lidY, tr(4.5), tr(0.95), 0, LAVENDER)

  // Collector stamp badge in lower-right of the emblem area
  const stampX = tx(62)
  const stampY = ty(52.5)
  const stampSize = tr(22)
  const stampAngle = -0.14

  // Cutout halo so the stamp separates cleanly from the manhole lid
  fillRotatedRect(canvas, stampX, stampY, stampSize + tr(4), stampSize + tr(4), stampAngle, LAVENDER)

  // Stamp body
  fillRotatedRect(canvas, stampX, stampY, stampSize, stampSize, stampAngle, WHITE)

  const notches = 4
  const cos = Math.cos(stampAngle)
  const sin = Math.sin(stampAngle)
  const rotOffset = (lx, ly) => [
    stampX + lx * cos - ly * sin,
    stampY + lx * sin + ly * cos,
  ]

  // 4 perforated notches per edge
  for (let i = 0; i < notches; i += 1) {
    const offset = ((i - (notches - 1) / 2) * stampSize) / (notches + 0.4)
    const edges = [
      [offset, -stampSize / 2],
      [offset, stampSize / 2],
      [-stampSize / 2, offset],
      [stampSize / 2, offset],
    ]
    for (const [ex, ey] of edges) {
      const [nx, ny] = rotOffset(ex, ey)
      fillCircle(canvas, nx, ny, tr(1.12), LAVENDER)
    }
  }

  // Inner frame and seal in white/lavender
  fillRotatedRect(canvas, stampX, stampY, stampSize * 0.78, stampSize * 0.78, stampAngle, LAVENDER)
  fillRotatedRect(canvas, stampX, stampY, stampSize * 0.68, stampSize * 0.68, stampAngle, WHITE)
  fillRotatedRect(canvas, stampX, stampY, stampSize * 0.56, stampSize * 0.56, stampAngle, LAVENDER)
  fillRotatedRect(canvas, stampX, stampY, stampSize * 0.48, stampSize * 0.48, stampAngle, WHITE)

  const cornerOffset = stampSize * 0.28
  for (const [cx, cy] of [
    [-cornerOffset, -cornerOffset],
    [cornerOffset, -cornerOffset],
    [-cornerOffset, cornerOffset],
    [cornerOffset, cornerOffset],
  ]) {
    const [px, py] = rotOffset(cx, cy)
    fillCircle(canvas, px, py, tr(0.75), LAVENDER)
  }

  // Stylized seal / hanko mark inside the stamp
  fillCircle(canvas, stampX, stampY - tr(0.95), tr(2.95), LAVENDER)
  fillRotatedRect(canvas, stampX, stampY + tr(1.3), tr(6.4), tr(1.2), stampAngle, LAVENDER)

  // App name in Japanese: 旅拾い (TabiHiroi)
  drawTitleBanner(canvas, scale)
}

function fmt(value) {
  return Number(value.toFixed(3))
}

function svgRoundedRect(x, y, w, h, r, fill) {
  const radius = Math.min(r, w / 2, h / 2)
  return `<rect x="${fmt(x)}" y="${fmt(y)}" width="${fmt(w)}" height="${fmt(h)}" rx="${fmt(radius)}" fill="${fill}"/>`
}

function svgCircle(cx, cy, r, fill) {
  return `<circle cx="${fmt(cx)}" cy="${fmt(cy)}" r="${fmt(r)}" fill="${fill}"/>`
}

function svgRing(cx, cy, outerR, innerR, fill) {
  return `<path fill="${fill}" fill-rule="evenodd" d="M ${fmt(cx)} ${fmt(cy - outerR)} A ${fmt(outerR)} ${fmt(outerR)} 0 1 0 ${fmt(cx)} ${fmt(cy + outerR)} A ${fmt(outerR)} ${fmt(outerR)} 0 1 0 ${fmt(cx)} ${fmt(cy - outerR)} Z M ${fmt(cx)} ${fmt(cy - innerR)} A ${fmt(innerR)} ${fmt(innerR)} 0 1 1 ${fmt(cx)} ${fmt(cy + innerR)} A ${fmt(innerR)} ${fmt(innerR)} 0 1 1 ${fmt(cx)} ${fmt(cy - innerR)} Z"/>`
}

function svgRotatedRect(cx, cy, w, h, angleRad, fill) {
  const deg = (angleRad * 180) / Math.PI
  return `<rect x="${fmt(cx - w / 2)}" y="${fmt(cy - h / 2)}" width="${fmt(w)}" height="${fmt(h)}" transform="rotate(${fmt(deg)} ${fmt(cx)} ${fmt(cy)})" fill="${fill}"/>`
}

function svgVectorGlyph(char, x, y, width, height, strokeWidth, stroke = WHITE_HEX) {
  const strokes = VECTOR_GLYPHS[char]
  if (!strokes) return ''
  const parts = []
  for (const path of strokes) {
    const points = path
      .map(([px, py], idx) => `${idx === 0 ? 'M' : 'L'} ${fmt(x + px * width)} ${fmt(y + py * height)}`)
      .join(' ')
    parts.push(
      `<path d="${points}" fill="none" stroke="${stroke}" stroke-width="${fmt(strokeWidth)}" stroke-linecap="round" stroke-linejoin="round"/>`,
    )
  }
  return parts.join('')
}

function renderFaviconSvg({ rounded = true, markScale = 1.12 } = {}) {
  const tx = (value) => 50 + (value - 50) * markScale
  const ty = (value) => 50 + (value - 50) * markScale
  const tr = (value) => value * markScale

  const elements = [
    svgRoundedRect(0, 0, UNITS, UNITS, rounded ? 22 : 0, LAVENDER_HEX),
  ]

  const lidX = tx(48.5)
  const lidY = ty(39.5)

  elements.push(svgRing(lidX, lidY, tr(23.5), tr(18.3), WHITE_HEX))
  elements.push(svgRing(lidX, lidY, tr(15.2), tr(12.8), WHITE_HEX))
  elements.push(svgRing(lidX, lidY, tr(9), tr(7.1), WHITE_HEX))

  const boltCount = 16
  for (let i = 0; i < boltCount; i += 1) {
    const theta = (i * Math.PI * 2) / boltCount
    const bx = lidX + Math.cos(theta) * tr(20.9)
    const by = lidY + Math.sin(theta) * tr(20.9)
    elements.push(svgCircle(bx, by, tr(1), LAVENDER_HEX))
  }

  for (let i = 0; i < 12; i += 1) {
    const theta = (i * Math.PI) / 6
    const rx = lidX + Math.cos(theta) * tr(12.6)
    const ry = lidY + Math.sin(theta) * tr(12.6)
    elements.push(svgRotatedRect(rx, ry, tr(10.6), tr(1.25), theta, WHITE_HEX))
  }

  elements.push(svgCircle(lidX, lidY, tr(4.7), WHITE_HEX))
  elements.push(svgCircle(lidX, lidY, tr(2.4), LAVENDER_HEX))
  elements.push(svgRotatedRect(lidX, lidY, tr(0.95), tr(4.5), 0, LAVENDER_HEX))
  elements.push(svgRotatedRect(lidX, lidY, tr(4.5), tr(0.95), 0, LAVENDER_HEX))

  const stampX = tx(62)
  const stampY = ty(52.5)
  const stampSize = tr(22)
  const stampAngle = -0.14

  elements.push(
    svgRotatedRect(stampX, stampY, stampSize + tr(4), stampSize + tr(4), stampAngle, LAVENDER_HEX),
  )
  elements.push(svgRotatedRect(stampX, stampY, stampSize, stampSize, stampAngle, WHITE_HEX))

  const notches = 4
  const cos = Math.cos(stampAngle)
  const sin = Math.sin(stampAngle)
  const rotOffset = (lx, ly) => [
    stampX + lx * cos - ly * sin,
    stampY + lx * sin + ly * cos,
  ]

  for (let i = 0; i < notches; i += 1) {
    const offset = ((i - (notches - 1) / 2) * stampSize) / (notches + 0.4)
    const edges = [
      [offset, -stampSize / 2],
      [offset, stampSize / 2],
      [-stampSize / 2, offset],
      [stampSize / 2, offset],
    ]
    for (const [ex, ey] of edges) {
      const [nx, ny] = rotOffset(ex, ey)
      elements.push(svgCircle(nx, ny, tr(1.12), LAVENDER_HEX))
    }
  }

  elements.push(
    svgRotatedRect(stampX, stampY, stampSize * 0.78, stampSize * 0.78, stampAngle, LAVENDER_HEX),
  )
  elements.push(
    svgRotatedRect(stampX, stampY, stampSize * 0.68, stampSize * 0.68, stampAngle, WHITE_HEX),
  )
  elements.push(
    svgRotatedRect(stampX, stampY, stampSize * 0.56, stampSize * 0.56, stampAngle, LAVENDER_HEX),
  )
  elements.push(
    svgRotatedRect(stampX, stampY, stampSize * 0.48, stampSize * 0.48, stampAngle, WHITE_HEX),
  )

  const cornerOffset = stampSize * 0.28
  for (const [cx, cy] of [
    [-cornerOffset, -cornerOffset],
    [cornerOffset, -cornerOffset],
    [-cornerOffset, cornerOffset],
    [cornerOffset, cornerOffset],
  ]) {
    const [px, py] = rotOffset(cx, cy)
    elements.push(svgCircle(px, py, tr(0.75), LAVENDER_HEX))
  }

  elements.push(svgCircle(stampX, stampY - tr(0.95), tr(2.95), LAVENDER_HEX))
  elements.push(svgRotatedRect(stampX, stampY + tr(1.3), tr(6.4), tr(1.2), stampAngle, LAVENDER_HEX))

  const bannerW = tr(54)
  const bannerH = tr(12.6)
  const bannerX = tx(50) - bannerW / 2
  const bannerY = ty(77.5) - bannerH / 2

  elements.push(
    svgRoundedRect(
      bannerX - tr(1.5),
      bannerY - tr(1.5),
      bannerW + tr(3),
      bannerH + tr(3),
      tr(7.6),
      LAVENDER_HEX,
    ),
  )
  elements.push(svgRoundedRect(bannerX, bannerY, bannerW, bannerH, tr(6.3), DARK_LAVENDER_HEX))

  const chars = ['旅', '拾', 'い']
  const glyphW = tr(10.5)
  const glyphH = tr(9)
  const gap = tr(3.4)
  const strokeWidth = tr(0.92)
  const totalW = chars.length * glyphW + (chars.length - 1) * gap
  let cursorX = tx(50) - totalW / 2
  const cursorY = bannerY + (bannerH - glyphH) / 2

  for (const ch of chars) {
    elements.push(svgVectorGlyph(ch, cursorX, cursorY, glyphW, glyphH, strokeWidth, WHITE_HEX))
    cursorX += glyphW + gap
  }

  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${UNITS} ${UNITS}">\n  ${elements.join('\n  ')}\n</svg>\n`
}

function downsample(canvas, size) {
  const output = new Uint8Array(size * size * 4)
  const factor = canvas.px / size

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let red = 0
      let green = 0
      let blue = 0
      let alpha = 0

      for (let sy = 0; sy < factor; sy += 1) {
        for (let sx = 0; sx < factor; sx += 1) {
          const index = ((y * factor + sy) * canvas.px + (x * factor + sx)) * 4
          const coverage = canvas.data[index + 3] / 255
          red += canvas.data[index] * coverage
          green += canvas.data[index + 1] * coverage
          blue += canvas.data[index + 2] * coverage
          alpha += coverage
        }
      }

      const out = (y * size + x) * 4
      if (alpha > 0) {
        output[out] = Math.round(red / alpha)
        output[out + 1] = Math.round(green / alpha)
        output[out + 2] = Math.round(blue / alpha)
      }
      output[out + 3] = Math.round((alpha / (factor * factor)) * 255)
    }
  }

  return output
}

function renderIcon(size, { rounded, markScale }) {
  const canvas = createCanvas(size)
  fillRoundedRect(canvas, 0, 0, UNITS, UNITS, rounded ? 22 : 0, LAVENDER)
  drawMark(canvas, markScale)
  return encodePng(size, downsample(canvas, size))
}

const targets = [
  { file: 'public/icons/icon-192.png', size: 192, rounded: true, markScale: 1.12 },
  { file: 'public/icons/icon-512.png', size: 512, rounded: true, markScale: 1.12 },
  { file: 'public/icons/icon-maskable-512.png', size: 512, rounded: false, markScale: 0.82 },
  { file: 'public/apple-touch-icon.png', size: 180, rounded: false, markScale: 1.12 },
]

for (const target of targets) {
  mkdirSync(dirname(target.file), { recursive: true })
  writeFileSync(target.file, renderIcon(target.size, target))
  console.log(`wrote ${target.file}`)
}

const faviconPath = 'public/favicon.svg'
mkdirSync(dirname(faviconPath), { recursive: true })
writeFileSync(faviconPath, renderFaviconSvg({ rounded: true, markScale: 1.12 }), 'utf8')
console.log(`wrote ${faviconPath}`)