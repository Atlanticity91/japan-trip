import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import App from '../src/App'

describe('App', () => {
  it('renders heading and increments counter on click', () => {
    render(<App />)

    expect(screen.getByRole('heading', { name: /get started/i })).toBeTruthy()

    const button = screen.getByRole('button', { name: /count is 0/i })
    fireEvent.click(button)

    expect(screen.getByRole('button', { name: /count is 1/i })).toBeTruthy()
  })
})
