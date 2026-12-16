import type { DeliverySpeed } from '@/types'

export const STORE_PICKUP: DeliverySpeed = { key: 'store_pickup', label: 'Store pickup', premium_pct: 0 }

// Pickup is added here rather than in defaultConfig: saved settings replace the
// default list wholesale, so a new default would never reach existing settings.
export function deliveryOptions(speeds: DeliverySpeed[]): DeliverySpeed[] {
  return speeds.some(s => s.key === STORE_PICKUP.key) ? speeds : [...speeds, STORE_PICKUP]
}
