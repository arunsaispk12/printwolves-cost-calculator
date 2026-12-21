import type { SettingsState } from '@/types'
import type { BasketLine, Brand, PlannerConfig, PlannerProduct } from '@/types/planner'
import { evaluateOrder, maxSafePercentCoupon } from '@/engine/offers/coupon'
import { planProduct, volumeTiersToCore } from '@/engine/planProduct'
import { priceForMarginWithGst } from '@/engine/priceLadder'
import { printUnitCost, resolveProduct } from '@/engine/printLines'
import { roundUpToRupee } from '@/lib/formatters'
import { toStepFive, type StepFiveValues } from '@/engine/stepFiveExport'

// The rate a product carries in Core unless told otherwise.
export const DEFAULT_GST_PCT = 18

export interface DiscountStep {
  pct: number
  profit: number
  profit_after_gst: number
}

// One order of one unit, after packaging, courier and the payment fee.
export interface OrderProfit {
  profit: number
  margin_pct: number
  max_safe_discount_pct: number
}

// Everything other systems read about an estimate. They read it; they never work it out
// again. Consumers: the admin product wizard (lib/calculator-bridge.ts) and the
// kasperslab MCP (get_price_estimate), both in the KaspersLab-Ecosystem repo.
export interface EstimateResult {
  id: string
  brand: Brand
  sku: string | null
  name: string
  // no_cost: nothing to price yet, so there are no other figures.
  status: 'ok' | 'no_cost'
  values: StepFiveValues | null
  // The product's own rate, chosen here or in Core. It is inside the prices, never added.
  gst_rate: number
  // Prices that reach the target margin: without GST, and once it is charged.
  suggested_price: number | null
  suggested_price_gst: number | null
  order: OrderProfit | null
  order_after_gst: OrderProfit | null
  discounts: DiscountStep[]
  // Minimum quantities of the bulk tiers that sell below the margin floor, without GST
  // and once it is charged.
  unsafe_tiers: number[]
  unsafe_tiers_gst: number[]
  warnings: string[]
}

const STEPS = [10, 20, 30, 40, 50]

export function estimateResult(raw: PlannerProduct, settings: SettingsState, config: PlannerConfig): EstimateResult {
  const product = resolveProduct(raw, settings)
  const tiers = volumeTiersToCore(settings.volume_tiers)
  const { landed, ladder } = planProduct(product, tiers, config)
  const gst_rate = product.gst_rate ?? DEFAULT_GST_PCT
  const base = { gst_rate, id: raw.id, brand: raw.brand, sku: raw.sku?.trim() || null, name: raw.name }

  const warnings = raw.bom
    .filter(l => l.print && printUnitCost(l.print, settings) === null)
    .map(l => `"${l.name}" uses a filament that is no longer in Settings, so its last known cost is used`)
  raw.bom
    .filter(l => l.print && printUnitCost(l.print, settings) === 0)
    .forEach(l => warnings.push(`"${l.name}" has no weight or print time, so it is not in the cost`))

  if (landed.source === 'none' || ladder.b2c_price <= 0) {
    return { ...base, status: 'no_cost', values: null, suggested_price: null, suggested_price_gst: null, order: null, order_after_gst: null, discounts: [], unsafe_tiers: [], unsafe_tiers_gst: [], warnings }
  }

  const line: BasketLine[] = [{ unit_price: ladder.b2c_price, landed_cost: landed.landed_cost, quantity: 1 }]
  const after = { gst_inside_pct: gst_rate }
  const profitOf = (opts: { gst_inside_pct?: number }): OrderProfit => {
    const o = evaluateOrder(line, null, config, opts)
    return { profit: o.profit, margin_pct: o.margin_pct, max_safe_discount_pct: maxSafePercentCoupon(line, config, null, opts) }
  }
  const at = (pct: number, opts: { gst_inside_pct?: number }) =>
    evaluateOrder(line, { type: 'percentage', discount_value: pct }, config, opts).profit

  const order = profitOf({})
  if (order.profit < 0) warnings.push('A single order loses money after packaging, courier and the payment fee')
  else if (order.margin_pct < config.min_margin_pct) warnings.push(`A single order keeps ${order.margin_pct}%, below your ${config.min_margin_pct}% margin floor`)

  const with_gst = priceForMarginWithGst(landed.landed_cost, config.target_margin_pct, config.gateway_fee_pct, gst_rate)
  const unsafe_tiers = ladder.tiers.filter(t => t.below_floor).map(t => t.min_quantity)
  const floor_with_gst = priceForMarginWithGst(landed.landed_cost, config.min_margin_pct, config.gateway_fee_pct, gst_rate)
  const unsafe_tiers_gst = ladder.tiers.filter(t => t.unit_price < floor_with_gst).map(t => t.min_quantity)
  if (unsafe_tiers.length > 0) {
    warnings.push(`Bulk prices from ${unsafe_tiers.join('+, ')}+ units sell below your ${config.min_margin_pct}% margin floor`)
  }

  return {
    ...base,
    status: 'ok',
    values: toStepFive(ladder, landed.unit_cost),
    suggested_price: product.price ? planProduct({ bom: product.bom }, tiers, config).ladder.b2c_price : ladder.b2c_price,
    suggested_price_gst: Number.isFinite(with_gst) ? roundUpToRupee(with_gst) : null,
    order,
    order_after_gst: profitOf(after),
    discounts: STEPS.map(pct => ({ pct, profit: at(pct, {}), profit_after_gst: at(pct, after) })),
    unsafe_tiers,
    unsafe_tiers_gst,
    warnings: [...warnings, ...ladder.issues.filter(i => !i.startsWith('Tier '))],
  }
}

export interface SavedResults {
  schema: 1
  // The order costs every estimate shares, and which of them are still guesses.
  costs: Pick<PlannerConfig, 'packaging_inr' | 'outbound_shipping_cost_inr' | 'gateway_fee_pct' | 'min_margin_pct'>
  placeholders: Array<keyof PlannerConfig>
  estimates: EstimateResult[]
}

export function savedResults(products: PlannerProduct[], settings: SettingsState, config: PlannerConfig): SavedResults {
  const { packaging_inr, outbound_shipping_cost_inr, gateway_fee_pct, min_margin_pct } = config
  return {
    schema: 1,
    costs: { packaging_inr, outbound_shipping_cost_inr, gateway_fee_pct, min_margin_pct },
    placeholders: config.unconfirmed,
    estimates: products.map(p => estimateResult(p, settings, config)),
  }
}
