import type { DeliverySpeed } from '@/types'

export const STORE_PICKUP: DeliverySpeed = { key: 'store_pickup', label: 'Store Pickup', premium_pct: 0 }

// Pickup is added here rather than in defaultConfig: saved settings replace the
// default list wholesale, so a new default would never reach existing settings.
export function deliveryOptions(speeds: DeliverySpeed[]): DeliverySpeed[] {
  return speeds.some(s => s.key === STORE_PICKUP.key) ? speeds : [...speeds, STORE_PICKUP]
}

// How the date reads on the quote, and above its date box in the builder. Express is
// worded the same in both stores (lib/delivery/promise-text.ts).
export const dateWording = (o: { pickup: boolean; priority: boolean }) =>
  o.pickup ? 'Pickup on' : o.priority ? 'Delivery on or before' : 'Expected by'
