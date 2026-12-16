import { quoteTotals } from '@/engine/quoteTotals'

describe('quoteTotals', () => {
  it('rounds down or up to the nearest rupee and shows the signed difference', () => {
    expect(quoteTotals(334, 0.18)).toEqual({ subtotal: 334, gst: 60.12, round_off: -0.12, total: 394 })
    expect(quoteTotals(333, 0.18)).toEqual({ subtotal: 333, gst: 59.94, round_off: 0.06, total: 393 })
  })
  it('supports other steps and no rounding', () => {
    expect(quoteTotals(333, 0.18, 10)).toMatchObject({ round_off: -2.94, total: 390 })
    expect(quoteTotals(333, 0.18, 0)).toMatchObject({ round_off: 0, total: 392.94 })
  })
  it('always adds up', () => {
    for (let s = 1; s < 3000; s += 7) for (const step of [0, 1, 5, 10]) {
      const t = quoteTotals(s, 0.18, step)
      expect(t.subtotal + t.gst + t.round_off).toBeCloseTo(t.total, 6)
    }
  })
})
