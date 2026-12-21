import type { BomLine, Brand, PlannerProduct } from '@/types/planner'
import type { EstimateResult } from '@/engine/estimateResult'

/**
 * The link and messages that connect this app to product creation in the ecosystem
 * admin. The other half is services/ecosystem-core-admin/lib/calculator-bridge.ts in
 * the KaspersLab-Ecosystem repo; change both together.
 *
 *   /calculator?brand=pw&sku=PW-X-1&name=Stand&price=99&gst=18[&gst_live=1][&embed=1]
 *
 * gst_live=1: Core says this business charges GST now, so a new price is worked out
 * with GST in it. embed=1 is the admin's panel. Messages go only to and from this site's own origin:
 *   calculator -> admin  { type: 'kl-calc:ready' }
 *   admin -> calculator  { type: 'kl-calc:init', parts }
 *   calculator -> admin  { type: 'kl-calc:use', result }
 */
export interface ProductLink {
  embed: boolean
  brand: Brand
  sku: string
  name: string
  price?: number
  gst_rate?: number
  gst_live?: boolean
}

const MAX_TEXT = 200

// Names end up in a CSV and in a prompt people paste into an AI, so a link must not be
// able to add lines or control characters to either.
const clean = (v: string | null) => (v ?? '').replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, ' ').trim().slice(0, MAX_TEXT)

function amount(v: string | null, max: number): number | undefined {
  if (v === null || v.trim() === '') return undefined
  const n = Number(v)
  return Number.isFinite(n) && n >= 0 && n <= max ? n : undefined
}

// null = an ordinary visit. A link must name the brand and the SKU: without them the
// estimate could not be matched to a product afterwards.
export function parseLink(search: string): ProductLink | null {
  const q = new URLSearchParams(search)
  const brand = q.get('brand')
  const sku = clean(q.get('sku'))
  if ((brand !== 'kl' && brand !== 'pw') || !sku) return null
  const price = amount(q.get('price'), 10_000_000)
  return {
    embed: q.get('embed') === '1',
    brand,
    sku,
    name: clean(q.get('name')) || sku,
    price: price ? price : undefined,
    gst_rate: amount(q.get('gst'), 100),
    gst_live: q.get('gst_live') === '1',
  }
}

const key = (sku: string | undefined) => (sku ?? '').trim().toUpperCase()

export function findEstimate(products: PlannerProduct[], link: Pick<ProductLink, 'brand' | 'sku'>): PlannerProduct | null {
  return products.find(p => p.brand === link.brand && key(p.sku) !== '' && key(p.sku) === key(link.sku)) ?? null
}

// The saved estimate if there is one, else a new one. The product's current name, price
// and GST rate come from the link either way: Core is where those are decided.
export function openEstimate(products: PlannerProduct[], link: ProductLink): Omit<PlannerProduct, 'id'> & { id?: string } {
  const found = findEstimate(products, link)
  return {
    ...(found ?? { bom: [] }),
    brand: link.brand,
    sku: link.sku,
    name: link.name,
    price: link.price ?? found?.price,
    gst_rate: link.gst_rate ?? found?.gst_rate,
  }
}

// Parts already on the product in Core, as sent by the admin. Anything malformed is dropped.
export function readInitParts(data: unknown): BomLine[] | null {
  if (typeof data !== 'object' || data === null) return null
  const { type, parts } = data as { type?: unknown; parts?: unknown }
  if (type !== 'kl-calc:init' || !Array.isArray(parts)) return null
  return parts.flatMap((p): BomLine[] => {
    const { name, quantity, unit_cost } = (p ?? {}) as Record<string, unknown>
    if (typeof name !== 'string' || !name.trim()) return []
    const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0)
    return [{ name: clean(name), quantity: num(quantity), unit_cost: num(unit_cost) }]
  })
}

export const readyMessage = { type: 'kl-calc:ready' } as const
export const pricesMessage = (result: EstimateResult) => ({ type: 'kl-calc:use', result }) as const
