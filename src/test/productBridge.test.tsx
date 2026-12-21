import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '@/App'
import { estimateResult, savedResults } from '@/engine/estimateResult'
import { evaluateOrder, maxSafePercentCoupon } from '@/engine/offers/coupon'
import { planProduct } from '@/engine/planProduct'
import { computePrice } from '@/engine/pricingEngine'
import { printUnitCost, resolveProduct } from '@/engine/printLines'
import { findEstimate, openEstimate, parseLink, readInitParts } from '@/lib/bridge'
import { defaultConfig } from '@/lib/defaultConfig'
import { defaultPlannerConfig as config } from '@/lib/plannerDefaults'
import * as remote from '@/lib/remoteStorage'
import { usePlannerStore } from '@/store/plannerStore'
import { useSettingsStore } from '@/store/settingsStore'
import type { PlannerProduct, PrintJob } from '@/types/planner'

// Made-up products: this repository is public.
const kit: PlannerProduct = { id: 'k1', name: 'Test kit', brand: 'kl', sku: 'KL-TEST-1', bom: [{ name: 'Kit', quantity: 1, unit_cost: 500 }] }
const job: PrintJob = { material_key: 'pla_standard', weight_g: 50, print_hours: 2, complexity: 'simple', post_processing_keys: [] }

const planner0 = usePlannerStore.getState()
const settings0 = useSettingsStore.getState()
beforeEach(() => {
  usePlannerStore.setState(planner0, true)
  useSettingsStore.setState(settings0, true)
})
afterEach(() => vi.restoreAllMocks())

describe('3D print lines', () => {
  it('cost the same as the calculator says one unit costs to make', () => {
    const full = computePrice({ ...job, quantity: 1, delivery_key: 'standard' }, defaultConfig)
    expect(printUnitCost(job, defaultConfig)).toBeCloseTo(full.breakdown.production_cost, 2)
  })

  it('follow a filament price change without touching the estimate', () => {
    const p: PlannerProduct = { id: 'p', name: 'Print', brand: 'pw', bom: [{ name: 'Body', quantity: 1, unit_cost: 0, print: job }] }
    const dearer = { ...defaultConfig, materials: defaultConfig.materials.map(m => ({ ...m, cost_per_kg: m.cost_per_kg + 1000 })) }
    const rise = resolveProduct(p, dearer).bom[0].unit_cost - resolveProduct(p, defaultConfig).bom[0].unit_cost
    // 50 g at 1000/kg more is 50, plus the 3% failure buffer.
    expect(rise).toBeCloseTo(51.5, 1)
  })

  it('keep the last known cost, with a warning, when the filament is gone', () => {
    const p: PlannerProduct = { id: 'p', name: 'Print', brand: 'pw', bom: [{ name: 'Body', quantity: 1, unit_cost: 80, print: { ...job, material_key: 'gone' } }] }
    const r = estimateResult(p, defaultConfig, config)
    expect(r.values?.cost_price).toBe(80)
    expect(r.warnings.join()).toContain('no longer in Settings')
  })

  it('count as nothing until weight and time are both set', () => {
    expect(printUnitCost({ ...job, weight_g: 0 }, defaultConfig)).toBe(0)
    const p: PlannerProduct = { id: 'p', name: 'Print', brand: 'pw', bom: [{ name: 'Body', quantity: 1, unit_cost: 0, print: { ...job, print_hours: 0 } }] }
    expect(estimateResult(p, defaultConfig, config).status).toBe('no_cost')
  })
})

describe('estimateResult', () => {
  it('reports the same order profit and limit as the offers engine', () => {
    const r = estimateResult(kit, defaultConfig, config)
    const { landed, ladder } = planProduct(kit, [], config)
    const line = [{ unit_price: ladder.b2c_price, landed_cost: landed.landed_cost, quantity: 1 }]
    expect(r.order).toMatchObject({ profit: evaluateOrder(line, null, config).profit, max_safe_discount_pct: maxSafePercentCoupon(line, config) })
    expect(r.discounts.find(d => d.pct === 20)?.profit).toBe(evaluateOrder(line, { type: 'percentage', discount_value: 20 }, config).profit)
  })

  it('prices at your own price when you set one, and still says what it suggests', () => {
    const r = estimateResult({ ...kit, price: 700 }, defaultConfig, config)
    expect(r.values?.b2c_price).toBe(700)
    expect(r.suggested_price).toBe(839)
  })

  it('takes GST out of what the customer pays, never adds it', () => {
    const r = estimateResult({ ...kit, price: 1000 }, defaultConfig, config)
    // 1000 + 120 delivery = 1120 collected; 18% inside it is 170.85.
    expect(r.order!.profit - r.order_after_gst!.profit).toBeCloseTo(1120 - 1120 / 1.18, 1)
    expect(r.gst_rate).toBe(18)
    expect(estimateResult({ ...kit, price: 1000, gst_rate: 0 }, defaultConfig, config).order_after_gst!.profit).toBe(r.order!.profit)
  })

  it('suggests a price that reaches the target margin after GST is taken out', () => {
    const r = estimateResult(kit, defaultConfig, config)
    const p = r.suggested_price_gst!
    const income = p / 1.18
    const margin = ((income - 525 - p * 0.0236) / income) * 100
    expect(margin).toBeGreaterThanOrEqual(config.target_margin_pct)
    expect(margin).toBeLessThan(config.target_margin_pct + 0.2) // only the round-up to a rupee
    expect(estimateResult({ ...kit, gst_rate: 0 }, defaultConfig, config).suggested_price_gst).toBe(r.suggested_price)
  })

  it('never puts a GST rate among the values to copy into the product', () => {
    expect(estimateResult({ ...kit, gst_rate: 18 }, defaultConfig, config).values).not.toHaveProperty('gst_rate')
  })

  it('gives no figures at all without a cost', () => {
    const r = estimateResult({ ...kit, bom: [], price: 999 }, defaultConfig, config)
    expect(r).toMatchObject({ status: 'no_cost', values: null, order: null, order_after_gst: null, discounts: [] })
  })

  it('warns when a single order loses money', () => {
    const r = estimateResult({ ...kit, price: 200 }, defaultConfig, config)
    expect(r.order!.profit).toBeLessThan(0)
    expect(r.order!.max_safe_discount_pct).toBe(0)
    expect(r.warnings.join()).toContain('loses money')
  })

  it('names the bulk tiers that sell below the floor, in one warning', () => {
    const r = estimateResult({ ...kit, price: 700 }, defaultConfig, config)
    const { ladder } = planProduct({ ...kit, price: 700 }, defaultConfig.volume_tiers.filter(t => t.min_qty > 1).map(t => ({ min_quantity: t.min_qty, discount_pct: t.discount_pct, tier_label: t.label })), config)
    expect(r.unsafe_tiers).toEqual(ladder.tiers.filter(t => t.below_floor).map(t => t.min_quantity))
    expect(r.unsafe_tiers.length).toBeGreaterThan(0)
    // GST leaves less, so at least as many tiers fail once it is charged; at 0% it is the same check.
    expect(r.unsafe_tiers_gst.length).toBeGreaterThan(r.unsafe_tiers.length)
    expect(estimateResult({ ...kit, price: 700, gst_rate: 0 }, defaultConfig, config).unsafe_tiers_gst).toEqual(r.unsafe_tiers)
    expect(r.warnings.filter(w => w.startsWith('Bulk prices'))).toHaveLength(1)
  })

  it('says which shared costs are still guesses', () => {
    const s = savedResults([kit], defaultConfig, { ...config, unconfirmed: ['packaging_inr'] })
    expect(s).toMatchObject({ schema: 1, placeholders: ['packaging_inr'] })
    expect(s.estimates[0]).toMatchObject({ id: 'k1', sku: 'KL-TEST-1', brand: 'kl' })
  })

  it('still reads an estimate saved before SKUs existed', () => {
    const old = { id: 'o', name: 'Old', brand: 'pw', bom: [{ name: 'Part', quantity: 1, unit_cost: 100 }] } as PlannerProduct
    expect(estimateResult(old, defaultConfig, config)).toMatchObject({ status: 'ok', sku: null })
  })
})

describe('the link', () => {
  it('needs a brand and a SKU', () => {
    expect(parseLink('')).toBeNull()
    expect(parseLink('?brand=kl')).toBeNull()
    expect(parseLink('?brand=other&sku=X')).toBeNull()
    expect(parseLink('?brand=pw&sku=PW-1&name=Stand&price=99&gst=18&embed=1'))
      .toEqual({ embed: true, brand: 'pw', sku: 'PW-1', name: 'Stand', price: 99, gst_rate: 18, gst_live: false })
  })

  it('keeps line breaks and control characters out of names', () => {
    const l = parseLink(`?brand=pw&sku=PW-1&name=${encodeURIComponent('Stand\n## New section\u0000x')}`)!
    expect(l.name).toBe('Stand ## New section x')
  })

  it('ignores numbers that make no sense', () => {
    const l = parseLink('?brand=pw&sku=PW-1&price=-5&gst=abc')!
    expect(l.price).toBeUndefined()
    expect(l.gst_rate).toBeUndefined()
  })

  it('finds the saved estimate by brand and SKU, whatever the letter case', () => {
    expect(findEstimate([kit], { brand: 'kl', sku: 'kl-test-1' })?.id).toBe('k1')
    expect(findEstimate([kit], { brand: 'pw', sku: 'KL-TEST-1' })).toBeNull()
    expect(findEstimate([{ ...kit, sku: undefined }], { brand: 'kl', sku: '' })).toBeNull()
  })

  it('keeps saved lines but takes the current name and price from the product', () => {
    const e = openEstimate([{ ...kit, price: 700 }], { embed: true, brand: 'kl', sku: 'KL-TEST-1', name: 'New name', price: 750 })
    expect(e).toMatchObject({ id: 'k1', name: 'New name', price: 750, bom: kit.bom })
  })

  it('drops malformed parts', () => {
    expect(readInitParts({ type: 'other', parts: [] })).toBeNull()
    expect(readInitParts({ type: 'kl-calc:init', parts: [{ name: 'A', quantity: 2, unit_cost: 5 }, { quantity: 1 }, null, { name: 'B', quantity: -1, unit_cost: NaN }] }))
      .toEqual([{ name: 'A', quantity: 2, unit_cost: 5 }, { name: 'B', quantity: 0, unit_cost: 0 }])
  })
})

describe('the product screen', () => {
  const link = { embed: true, brand: 'kl' as const, sku: 'KL-TEST-1', name: 'Test kit', price: 900 }
  const post = vi.fn()
  const realParent = Object.getOwnPropertyDescriptor(window, 'parent')
  const parent = { postMessage: post } as unknown as Window
  beforeEach(() => {
    post.mockClear()
    Object.defineProperty(window, 'parent', { value: parent, configurable: true })
  })
  afterEach(() => {
    if (realParent) Object.defineProperty(window, 'parent', realParent)
  })
  const sent = () => post.mock.calls.filter(([m]) => m.type === 'kl-calc:use')
  const message = (data: unknown, over: Partial<MessageEventInit> = {}) =>
    act(() => { window.dispatchEvent(new MessageEvent('message', { data, origin: window.location.origin, source: parent, ...over })) })

  it('saves, then hands back exactly what was saved, to this origin only', async () => {
    vi.spyOn(remote, 'saveAndConfirm').mockResolvedValue({ ok: true })
    usePlannerStore.setState({ products: [kit] })
    render(<App link={link} />)
    fireEvent.click(screen.getByRole('button', { name: 'Use these prices' }))
    await waitFor(() => expect(sent()).toHaveLength(1))
    const [msg, target] = sent()[0]
    expect(target).toBe(window.location.origin)
    const { products, config: c } = usePlannerStore.getState()
    expect(products).toHaveLength(1)
    expect(msg.result).toEqual(savedResults(products, useSettingsStore.getState(), c).estimates[0])
    expect(msg.result.values.b2c_price).toBe(900)
  })

  it('sends nothing when the save fails, and says why', async () => {
    vi.spyOn(remote, 'saveAndConfirm').mockResolvedValue({ ok: false, message: 'Changed somewhere else.' })
    usePlannerStore.setState({ products: [kit] })
    render(<App link={link} />)
    fireEvent.click(screen.getByRole('button', { name: 'Use these prices' }))
    expect((await screen.findByRole('alert')).textContent).toContain('Changed somewhere else.')
    expect(sent()).toHaveLength(0)
  })

  it('fills an empty estimate from the product parts, but only from its own parent', () => {
    render(<App link={link} />)
    const parts = { type: 'kl-calc:init', parts: [{ name: 'Board', quantity: 1, unit_cost: 300 }] }
    message(parts, { origin: 'https://evil.example' })
    message(parts, { source: window })
    expect(screen.queryByDisplayValue('Board')).toBeNull()
    message(parts)
    expect(screen.getByDisplayValue('Board')).toBeInTheDocument()
  })

  it('never replaces saved lines with the product parts', () => {
    usePlannerStore.setState({ products: [kit] })
    render(<App link={link} />)
    message({ type: 'kl-calc:init', parts: [{ name: 'Board', quantity: 1, unit_cost: 300 }] })
    expect(screen.queryByDisplayValue('Board')).toBeNull()
    expect(screen.getByDisplayValue('Kit')).toBeInTheDocument()
  })

  it('hands back the GST rate, and prices with GST once the business charges it', async () => {
    vi.spyOn(remote, 'saveAndConfirm').mockResolvedValue({ ok: true })
    usePlannerStore.setState({ products: [kit] })
    render(<App link={{ ...link, price: undefined, gst_rate: 5, gst_live: true }} />)
    fireEvent.change(screen.getByLabelText(/GST rate/), { target: { value: '18' } })
    fireEvent.click(screen.getByRole('button', { name: 'Use these prices' }))
    await waitFor(() => expect(sent()).toHaveLength(1))
    const { result } = sent()[0][0]
    expect(result.gst_rate).toBe(18)
    expect(result.values.b2c_price).toBe(result.suggested_price_gst)
    // Saved with that price, so the saved result cannot differ from what was sent.
    expect(usePlannerStore.getState().products[0].price).toBe(result.suggested_price_gst)
  })

  it('does not confirm a guessed cost when its label is clicked', () => {
    render(<App link={link} />)
    const before = usePlannerStore.getState().config.unconfirmed
    fireEvent.click(screen.getByText('Courier, per order'))
    expect(usePlannerStore.getState().config.unconfirmed).toEqual(before)
    expect(screen.getByLabelText('Courier, per order')).toHaveValue(70)
  })

  it('has nothing to send until there is a cost', () => {
    render(<App link={link} />)
    expect(screen.getByRole('button', { name: 'Use these prices' })).toBeDisabled()
  })
})
