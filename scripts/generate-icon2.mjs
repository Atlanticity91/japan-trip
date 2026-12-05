/**
 * Generates the PWA PNG icons with no third-party dependencies.
 *
 * The artwork is drawn at 4x resolution and box-filtered down, which gives
 * clean antialiased edges without needing an image library.
 *
 * Run with: node scripts/generate-icon2.mjs
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { deflateSync } from 'node:zlib'

const SUPERSAMPLE = 4
const UNITS = 100
const CRIMSON = [0xc9, 0x2a, 0x4b]
const WHITE = [0xff, 0xff, 0xff]
const SOFT_WHITE = [0xff, 0xf1, 0xf4]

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

function drawMark(canvas, scale) {
  const tx = (value) => 50 + (value - 50) * scale
  const ty = (value) => 50 + (value - 50) * scale
  const tr = (value) => value * scale

  // Balanced around (50, 50) so margins are even on all sides.
  const lidX = tx(46.5)
  const lidY = ty(47.5)

  // Outer heavy rim, mid ring, and inner decorative ring
  fillRing(canvas, lidX, lidY, tr(26), tr(20.4), WHITE)
  fillRing(canvas, lidX, lidY, tr(16.8), tr(14.2), WHITE)
  fillRing(canvas, lidX, lidY, tr(10), tr(8), WHITE)

  // 16 perimeter bolts around the manhole rim
  const boltCount = 16
  for (let i = 0; i < boltCount; i += 1) {
    const theta = (i * Math.PI * 2) / boltCount
    const bx = lidX + Math.cos(theta) * tr(23.2)
    const by = lidY + Math.sin(theta) * tr(23.2)
    fillCircle(canvas, bx, by, tr(1.1), CRIMSON)
  }

  // 12 radial ribs across the manhole face
  for (let i = 0; i < 12; i += 1) {
    const theta = (i * Math.PI) / 6
    const rx = lidX + Math.cos(theta) * tr(14)
    const ry = lidY + Math.sin(theta) * tr(14)
    fillRotatedRect(canvas, rx, ry, tr(11.8), tr(1.4), theta, WHITE)
  }

  // Center hub with subtle cross detail
  fillCircle(canvas, lidX, lidY, tr(5.2), WHITE)
  fillCircle(canvas, lidX, lidY, tr(2.7), CRIMSON)
  fillRotatedRect(canvas, lidX, lidY, tr(1.05), tr(5), 0, CRIMSON)
  fillRotatedRect(canvas, lidX, lidY, tr(5), tr(1.05), 0, CRIMSON)

  // Collector stamp badge in lower-right foreground
  const stampX = tx(60.5)
  const stampY = ty(60.5)
  const stampSize = tr(24.5)
  const stampAngle = -0.14

  // Cutout halo so the stamp separates cleanly from the manhole lid
  fillRotatedRect(canvas, stampX, stampY, stampSize + tr(4.4), stampSize + tr(4.4), stampAngle, CRIMSON)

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
      fillCircle(canvas, nx, ny, tr(1.25), CRIMSON)
    }
  }

  // Double inner frame + corner registration studs
  fillRotatedRect(canvas, stampX, stampY, stampSize * 0.78, stampSize * 0.78, stampAngle, CRIMSON)
  fillRotatedRect(canvas, stampX, stampY, stampSize * 0.68, stampSize * 0.68, stampAngle, SOFT_WHITE)
  fillRotatedRect(canvas, stampX, stampY, stampSize * 0.56, stampSize * 0.56, stampAngle, CRIMSON)
  fillRotatedRect(canvas, stampX, stampY, stampSize * 0.48, stampSize * 0.48, stampAngle, SOFT_WHITE)

  const cornerOffset = stampSize * 0.28
  for (const [cx, cy] of [
    [-cornerOffset, -cornerOffset],
    [cornerOffset, -cornerOffset],
    [-cornerOffset, cornerOffset],
    [cornerOffset, cornerOffset],
  ]) {
    const [px, py] = rotOffset(cx, cy)
    fillCircle(canvas, px, py, tr(0.82), CRIMSON)
  }

  // Stylized seal / hanko mark inside the stamp
  fillCircle(canvas, stampX, stampY - tr(1.05), tr(3.25), CRIMSON)
  fillRotatedRect(canvas, stampX, stampY + tr(1.45), tr(7.1), tr(1.35), stampAngle, CRIMSON)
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
  fillRoundedRect(canvas, 0, 0, UNITS, UNITS, rounded ? 22 : 0, CRIMSON)
  drawMark(canvas, markScale)
  return encodePng(size, downsample(canvas, size))
}

const targets = [
  { file: 'public/icons/icon-192.png', size: 192, rounded: true, markScale: 1.16 },
  { file: 'public/icons/icon-512.png', size: 512, rounded: true, markScale: 1.16 },
  { file: 'public/icons/icon-maskable-512.png', size: 512, rounded: false, markScale: 0.84 },
  { file: 'public/apple-touch-icon.png', size: 180, rounded: false, markScale: 1.16 },
]

for (const target of targets) {
  mkdirSync(dirname(target.file), { recursive: true })
  writeFileSync(target.file, renderIcon(target.size, target))
  console.log(`wrote ${target.file}`)
}