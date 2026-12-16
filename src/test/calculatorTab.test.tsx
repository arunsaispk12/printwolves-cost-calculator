import { fireEvent, render, screen } from '@testing-library/react'
import App from '@/App'
import { SettingsTab } from '@/tabs/SettingsTab'
import { useCalculatorStore } from '@/store/calculatorStore'
import { useSettingsStore } from '@/store/settingsStore'
import { quoteForQuantity } from '@/engine/bulkPlanner'
import { computePrice } from '@/engine/pricingEngine'
import { roundUpTo } from '@/lib/formatters'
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
    expect(screen.getByPlaceholderText('e.g. ABC Pvt Ltd')).toBeTruthy()
    expect(screen.getByTestId('quote-quantity').textContent).toBe('7')
  })

  it('prefills editable terms that show on the quote', () => {
    render(<App />)
    fireEvent.click(screen.getByText('Build Quote'))
    expect(field('Notes / Terms').value).toContain('valid for 7 days')
    type('Notes / Terms', 'Pay on pickup')
    expect(screen.getByText('Pay on pickup', { selector: 'p' })).toBeTruthy()
  })

  it('quotes store pickup with no premium and pickup terms, even with older saved settings', () => {
    render(<App />)
    const standard = job().result!.b2c_price_ex_gst
    fireEvent.click(screen.getByText('Build Quote'))
    const pick = (value: string) => fireEvent.change(screen.getByLabelText('Delivery'), { target: { value } })
    pick('express')
    expect(job().result!.b2c_price_ex_gst).toBeGreaterThan(standard)
    pick('store_pickup')
    expect(job().result!.b2c_price_ex_gst).toBe(standard)
    expect(screen.getByText('Store pickup', { selector: '.quote-sheet span' })).toBeTruthy()
    expect(field('Notes / Terms').value).toContain('ready to collect')
    expect(field('Notes / Terms').value).not.toContain('courier')
    type('Notes / Terms', 'My own terms')
    pick('standard')
    expect(field('Notes / Terms').value).toBe('My own terms')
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
