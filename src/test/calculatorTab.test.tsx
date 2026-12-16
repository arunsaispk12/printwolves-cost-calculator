import { act, fireEvent, render, screen } from '@testing-library/react'
import App from '@/App'
import { SettingsTab } from '@/tabs/SettingsTab'
import { useCalculatorStore } from '@/store/calculatorStore'
import { useSettingsStore } from '@/store/settingsStore'
import { quoteForQuantity } from '@/engine/bulkPlanner'
import { computePrice } from '@/engine/pricingEngine'
import { formatINR, roundUpTo } from '@/lib/formatters'
import { defaultConfig } from '@/lib/defaultConfig'

const initialJob = useCalculatorStore.getState()
const initialSettings = useSettingsStore.getState()
beforeEach(() => {
  useCalculatorStore.setState(initialJob, true)
  useSettingsStore.setState(initialSettings, true)
})

const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement
const type = (label: string, value: string) => fireEvent.change(field(label), { target: { value } })
const job = () => useCalculatorStore.getState()

describe('Calculator inputs', () => {
  it.each(['Weight (g)', 'Quantity', 'Print time hours', 'Print time minutes'])('%s can be emptied and retyped', label => {
    render(<App />)
    type(label, '')
    expect(field(label).value).toBe('')
    type(label, '7')
    expect(field(label).value).toBe('7')
  })

  it('shows 2.5 hours as 2 h 30 min and combines both boxes', () => {
    render(<App />)
    expect(field('Print time hours').value).toBe('2')
    expect(field('Print time minutes').value).toBe('30')
    type('Print time hours', '7')
    type('Print time minutes', '45')
    expect(job().inputs.print_hours).toBeCloseTo(7.75)
  })

  it('accepts minutes only', () => {
    render(<App />)
    type('Print time hours', '')
    type('Print time minutes', '45')
    expect(job().inputs.print_hours).toBeCloseTo(0.75)
  })

  it('tidies 600 minutes or 2.5 hours on leaving the field, not while typing', () => {
    render(<App />)
    type('Print time hours', '')
    type('Print time minutes', '600')
    expect(field('Print time minutes').value).toBe('600')
    fireEvent.blur(field('Print time minutes'))
    expect(field('Print time hours').value).toBe('10')
    expect(field('Print time minutes').value).toBe('0')
    type('Print time hours', '2.5')
    fireEvent.blur(field('Print time hours'))
    expect(field('Print time hours').value).toBe('2')
    expect(field('Print time minutes').value).toBe('30')
    expect(job().inputs.print_hours).toBeCloseTo(2.5)
  })

  it('shows no price while weight or print time is missing', () => {
    render(<App />)
    type('Weight (g)', '')
    expect(screen.getByText('Enter job details to see pricing')).toBeTruthy()
    type('Weight (g)', '20')
    expect(screen.getByText('Build Quote')).toBeTruthy()
  })
})

describe('Calculator buttons', () => {
  it('Build Quote opens the quote with the calculator quantity', () => {
    render(<App />)
    type('Quantity', '7')
    fireEvent.click(screen.getByText('Build Quote'))
    expect(screen.getByLabelText('Client Name')).toBeTruthy()
    expect(screen.getByTestId('quote-quantity').textContent).toBe('7')
  })

  it('prefills editable terms that show on the quote', () => {
    render(<App />)
    fireEvent.click(screen.getByText('Build Quote'))
    expect(field('Notes / Terms').value).toContain('valid for 7 days')
    type('Notes / Terms', 'Pay on pickup')
    expect(screen.getByText('Pay on pickup', { selector: 'p' })).toBeTruthy()
  })

  const offer = (label: RegExp) => fireEvent.click(screen.getByRole('checkbox', { name: label }))
  const sheetText = () => document.querySelector('.quote-sheet')!.textContent!
  const option = (key: string) => screen.getByTestId(`option-${key}`).textContent!

  it('lists pickup, standard and express with their own totals, soonest first', () => {
    render(<App />)
    const printing = job().result!.b2c_price_ex_gst
    fireEvent.click(screen.getByText('Build Quote'))
    expect(sheetText()).toContain('Choose Your Delivery')
    expect(sheetText()).not.toContain('Rush')
    expect(option('standard')).toContain('Not Included')
    expect(option('standard')).toContain('Plus Delivery')
    type('Standard (5-7 days) charge', '120')
    type('Standard (5-7 days) date', '2026-12-24')
    type('Express (2-3 days) charge', '150')
    type('Express (2-3 days) date', '2026-12-18')
    type('Store Pickup date', '2026-12-19')
    const express = computePrice({ ...job().inputs, delivery_key: 'express' }, useSettingsStore.getState()).b2c_price_ex_gst
    expect(express).toBeGreaterThan(printing)
    expect(option('store_pickup')).toBe(`Store PickupPickup on 19 Dec 2026Free${formatINR(printing)}`)
    expect(option('standard')).toBe(`StandardExpected by 24 Dec 2026${formatINR(120)}${formatINR(printing + 120)}`)
    expect(option('express')).toBe(`ExpressDelivery on or before 18 Dec 2026${formatINR(express - printing + 150)}${formatINR(express + 150)}`)
    expect(screen.getAllByTestId(/^option-/).map(r => r.dataset.testid)).toEqual(['option-express', 'option-store_pickup', 'option-standard'])
    // Building a quote does not change the job in the Calculator.
    expect(job().inputs.delivery_key).toBe('standard')
  })

  it('matches the terms to the options offered, and leaves edited terms alone', () => {
    render(<App />)
    fireEvent.click(screen.getByText('Build Quote'))
    const terms = () => field('Notes / Terms').value
    expect(terms()).toContain('delivery or pickup')
    expect(terms()).toContain('courier')
    expect(terms()).toContain('ready to collect')
    offer(/Standard/)
    offer(/Express/)
    expect(terms()).not.toContain('courier')
    expect(terms()).toContain('48 hours of pickup')
    offer(/Store Pickup/) // the last option cannot be removed
    expect(sheetText()).toContain('Store Pickup')
    type('Notes / Terms', 'My own terms')
    offer(/Standard/)
    expect(terms()).toBe('My own terms')
  })

  it('shows GST wording only when a GST rate is set', () => {
    render(<App />)
    fireEvent.click(screen.getByText('Build Quote'))
    const sheet = () => document.querySelector('.quote-sheet')!.textContent
    expect(sheet()).not.toContain('GST')
    act(() => useSettingsStore.getState().updatePricingStrategy({ gst_rate_pct: 18 }))
    expect(sheet()).toContain('GST (18%)')
    offer(/Standard/)
    offer(/Express/)
    expect(sheet()).toContain('Total With GST')
  })

  it('keeps the validity date and term in step, and takes any quantity', () => {
    render(<App />)
    fireEvent.click(screen.getByText('Build Quote'))
    type('Valid For (Days)', '15')
    expect(field('Notes / Terms').value).toContain('valid for 15 days')
    type('Valid For (Days)', '')
    expect(screen.queryByText('Valid Until')).toBeNull()
    expect(field('Notes / Terms').value).not.toContain('valid for')
    type('Quoted Quantity', '37')
    expect(screen.getByTestId('quote-quantity').textContent).toBe('37')
    expect(document.querySelector('.quote-sheet')!.textContent).toContain('15% Bulk DiscountYou Save')
  })

  it('shows a single total when only one option is offered', () => {
    render(<App />)
    const printing = job().result!.b2c_price_ex_gst
    fireEvent.click(screen.getByText('Build Quote'))
    offer(/Store Pickup/)
    offer(/Express/)
    type('Standard (5-7 days) charge', '120')
    type('Standard (5-7 days) date', '2026-12-24')
    expect(screen.getByTestId('quote-total').textContent).toBe(formatINR(printing + 120))
    expect(sheetText()).toContain('Expected by 24 Dec 2026')
    expect(sheetText()).not.toContain('Choose Your Delivery')
  })

  it('shows company, mobile and address only when they are filled in', () => {
    render(<App />)
    fireEvent.click(screen.getByText('Build Quote'))
    const who = () => screen.getByText('Prepared For').nextElementSibling!.textContent
    type('Client Name', 'Priya Kumar')
    expect(who()).toBe('Priya Kumar')
    type('Company (Optional)', 'ABC Pvt Ltd')
    type('Mobile Number (Optional)', '+91 98765 43210')
    type('Address (Optional)', '12 Main Road\nBengaluru 560001\n')
    expect(who()).toBe('Priya KumarABC Pvt Ltd12 Main Road\nBengaluru 560001+91 98765 43210')
    type('Client Name', '')
    expect(who()).toBe('ABC Pvt Ltd12 Main Road\nBengaluru 560001+91 98765 43210')
  })

  it('Open in Bulk Planner opens the bulk table', () => {
    render(<App />)
    fireEvent.click(screen.getByText('Open in Bulk Planner'))
    expect(screen.getByText('Bulk Pricing — All Tiers')).toBeTruthy()
  })
})

describe('quoteForQuantity', () => {
  it('prices an in-between quantity at the tier it has reached', () => {
    const q = quoteForQuantity(1000, defaultConfig.volume_tiers, 0.18, 7)
    expect(q).toMatchObject({ qty: 7, discount_pct: 5, unit_price_ex_gst: 950, total_ex_gst: 6650, total_inc_gst: 7847 })
  })
})

describe('Settings inputs', () => {
  it('can be emptied without saving 0, and restores the value if left blank', () => {
    render(<SettingsTab />)
    const before = useSettingsStore.getState().printer.lifespan_hours
    type('Lifespan (hours)', '')
    expect(field('Lifespan (hours)').value).toBe('')
    expect(useSettingsStore.getState().printer.lifespan_hours).toBe(before)
    fireEvent.blur(field('Lifespan (hours)'))
    expect(field('Lifespan (hours)').value).toBe(String(before))
    type('Lifespan (hours)', '')
    type('Lifespan (hours)', '8000')
    expect(useSettingsStore.getState().printer.lifespan_hours).toBe(8000)
  })
})

describe('Price round-off setting', () => {
  it('rounds calculator and tier prices up to the chosen step; unset means ₹1', () => {
    const inputs = initialJob.inputs
    const at = (price_round_to?: number) =>
      computePrice(inputs, { ...defaultConfig, pricing_strategy: { ...defaultConfig.pricing_strategy, price_round_to } })
    const unset = at(undefined)
    const ten = at(10)
    expect(unset.b2c_price_ex_gst % 10).not.toBe(0)
    for (const k of ['b2c_price_ex_gst', 'b2b_price_ex_gst', 'b2c_inc_gst', 'b2b_inc_gst'] as const) {
      expect(ten[k] % 10).toBe(0)
      expect(ten[k]).toBeGreaterThanOrEqual(unset[k])
    }
    expect(quoteForQuantity(970, defaultConfig.volume_tiers, 0.18, 7, 10).unit_price_ex_gst).toBe(930)
    expect(quoteForQuantity(970, defaultConfig.volume_tiers, 0.18, 7).unit_price_ex_gst).toBe(922)
  })

  it('does not push an exact multiple up a step', () => {
    expect(roundUpTo(0.1 * 3 * 100, 10)).toBe(30)
  })

  it('is chosen in Settings and changes the calculator price', () => {
    render(<App />)
    fireEvent.click(screen.getByText('Settings'))
    fireEvent.change(screen.getByLabelText('Round Prices Up To'), { target: { value: '50' } })
    fireEvent.click(screen.getByText('Calculator'))
    expect(job().result!.b2c_price_ex_gst % 50).toBe(0)
  })
})
