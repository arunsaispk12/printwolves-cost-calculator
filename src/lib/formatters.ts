export function formatINR(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount)
}

export function roundUpToRupee(amount: number): number {
  return Math.ceil(amount)
}

// Up to the next multiple of `step` rupees. toFixed absorbs float noise, so an
// exact multiple is not pushed up a whole step.
export function roundUpTo(amount: number, step = 1): number {
  const s = step > 0 ? step : 1
  return Math.ceil(Number((amount / s).toFixed(6))) * s
}

export function roundPsych(price: number): number {
  if (price < 100) {
    return Math.ceil(price / 10) * 10 - 1
  } else if (price < 500) {
    return Math.ceil(price / 50) * 50 - 1
  } else if (price < 2000) {
    return Math.ceil(price / 100) * 100 - 1
  } else {
    return Math.ceil(price / 500) * 500 - 1
  }
}

export function formatPct(value: number, decimals = 1): string {
  return `${value.toFixed(decimals)}%`
}
