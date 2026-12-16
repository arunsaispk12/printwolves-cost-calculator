const paise = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100

export interface QuoteTotals {
  subtotal: number
  gst: number
  /** Signed, so subtotal + gst + round_off = total to the paisa. */
  round_off: number
  total: number
}

// Rounds only the final total, to the nearest `step` rupees (0 = leave exact).
// The default step of 1 is the Ledger's invoice rule, so a quote and the invoice
// raised from it agree.
export function quoteTotals(subtotal_ex_gst: number, gst_rate: number, step = 1): QuoteTotals {
  const subtotal = paise(subtotal_ex_gst)
  const gst = paise(subtotal * gst_rate)
  const exact = paise(subtotal + gst)
  const total = step > 0 ? Math.round(exact / step) * step : exact
  return { subtotal, gst, round_off: paise(total - exact), total }
}
