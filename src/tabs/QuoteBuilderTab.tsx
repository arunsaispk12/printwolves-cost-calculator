// src/tabs/QuoteBuilderTab.tsx
import { useState, type ReactNode } from 'react'
import { useCalculatorStore } from '@/store/calculatorStore'
import { useSettingsStore } from '@/store/settingsStore'
import { quoteForQuantity } from '@/engine/bulkPlanner'
import { quoteTotals } from '@/engine/quoteTotals'
import { computePrice } from '@/engine/pricingEngine'
import { dateWording, deliveryOptions, STORE_PICKUP } from '@/lib/delivery'
import { defaultQuoteTerms } from '@/lib/quoteTerms'
import { formatINR } from '@/lib/formatters'
import { NumInput } from '@/components/planner/ui'
import { QuoteSheet, type QuoteOption } from '@/components/QuoteSheet'
import { Download } from 'lucide-react'

// The options the store offers a customer. Anything else in Settings can still be ticked.
const OFFERED_BY_DEFAULT = [STORE_PICKUP.key, 'standard', 'express']

interface OptionDraft { offered: boolean; charge?: number; date: string }

const ROUND_OFF_OPTIONS = [
  { step: 1, label: 'Nearest ₹1 (same as invoices)' },
  { step: 5, label: 'Nearest ₹5' },
  { step: 10, label: 'Nearest ₹10' },
  { step: 0, label: 'No round-off' },
]

const control = 'w-full bg-zinc-800 border border-zinc-700 rounded-md px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-orange-500'

function Field({ label, htmlFor, children }: { label: string; htmlFor: string; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={htmlFor} className="text-xs text-slate-300 mb-1.5 block">{label}</label>
      {children}
    </div>
  )
}

export function QuoteBuilderTab() {
  const { result, inputs } = useCalculatorStore()
  const settings = useSettingsStore()
  const [today] = useState(() => new Date())
  const [clientName, setClientName] = useState('')
  const [company, setCompany] = useState('')
  const [mobile, setMobile] = useState('')
  const [address, setAddress] = useState('')
  const [projectName, setProjectName] = useState('')
  const [details, setDetails] = useState('')
  const [validDays, setValidDays] = useState(7)
  const deliveries = deliveryOptions(settings.delivery_speeds)
  const [drafts, setDrafts] = useState<Record<string, OptionDraft>>(() => Object.fromEntries(deliveries.map(d => [
    d.key, { offered: OFFERED_BY_DEFAULT.includes(d.key) || d.key === inputs.delivery_key, date: '' },
  ])))
  const termsFor = (from: Record<string, OptionDraft>, days: number) => defaultQuoteTerms({
    pickup: !!from[STORE_PICKUP.key]?.offered,
    delivery: deliveries.some(d => d.key !== STORE_PICKUP.key && from[d.key]?.offered),
    validDays: days,
  })
  const [notes, setNotes] = useState(() => termsFor(drafts, validDays))
  // Start from the quantity entered in the Calculator.
  const [qtyInput, setQtyInput] = useState(inputs.quantity)
  const [roundStep, setRoundStep] = useState(1)

  if (!result) {
    return (
      <div className="p-8 text-center text-slate-400 text-sm">
        Calculate a job in the Calculator tab first, then build a quote here.
      </div>
    )
  }

  // A blank or fractional quantity becomes a whole unit.
  const qty = Math.max(1, Math.floor(qtyInput))
  const gstPct = settings.pricing_strategy.gst_rate_pct
  // Delivery speeds can carry a price premium. The item is priced without one; each
  // option then adds its own, so the client sees one print price and compares options.
  const lineFor = (delivery_key: string) => quoteForQuantity(
    computePrice({ ...inputs, delivery_key }, settings).b2c_price_ex_gst,
    settings.volume_tiers, gstPct / 100, qty, settings.pricing_strategy.price_round_to,
  )
  const line = lineFor(STORE_PICKUP.key)
  const fullUnitPrice = computePrice({ ...inputs, delivery_key: STORE_PICKUP.key }, settings).b2c_price_ex_gst
  const surcharge = (key: string) => lineFor(key).total_ex_gst - line.total_ex_gst

  const options: QuoteOption[] = deliveries.filter(d => drafts[d.key]?.offered).map(d => {
    const { charge, date } = drafts[d.key]
    const pickup = d.key === STORE_PICKUP.key
    const extra = surcharge(d.key) + (pickup ? 0 : Math.max(0, charge ?? 0))
    return {
      key: d.key,
      label: d.label,
      pickup,
      priority: d.premium_pct > 0,
      date: date ? new Date(`${date}T00:00:00`) : null,
      charge: !pickup && charge === undefined ? null : extra,
      // Delivery sold with the goods is taxed at the goods' rate, so it joins the subtotal before GST.
      totals: quoteTotals(line.total_ex_gst + extra, gstPct / 100, roundStep),
    }
  }).sort((a, b) => (a.date?.getTime() ?? Infinity) - (b.date?.getTime() ?? Infinity) || 0)
  const tiers = settings.volume_tiers.filter(t => t.min_qty > 0).sort((a, b) => a.min_qty - b.min_qty)

  const validUntil = validDays > 0 ? new Date(today.getFullYear(), today.getMonth(), today.getDate() + validDays) : null

  // Keep the prefilled terms matching the options and validity, unless they have been edited.
  const syncTerms = (next: Record<string, OptionDraft>, days: number) => {
    if (notes === termsFor(drafts, validDays)) setNotes(termsFor(next, days))
  }

  const changeOption = (key: string, updates: Partial<OptionDraft>) => {
    const next = { ...drafts, [key]: { ...drafts[key], ...updates } }
    // A quote needs at least one way to receive the order.
    if (!Object.values(next).some(d => d.offered)) return
    setDrafts(next)
    syncTerms(next, validDays)
  }

  const changeValidDays = (days: number) => {
    const whole = Math.min(365, Math.max(0, Math.floor(days)))
    setValidDays(whole)
    syncTerms(drafts, whole)
  }

  // Browsers name the saved PDF after the page title.
  const handlePrint = () => {
    const title = document.title
    document.title = ['Print Wolves quotation', company || clientName, projectName].filter(Boolean).join(' - ')
    window.print()
    document.title = title
  }

  return (
    <div className="p-4 sm:p-6 grid gap-6 lg:grid-cols-[320px_minmax(0,1fr)] items-start print:block print:p-0">
      <div className="space-y-4 print:hidden lg:sticky lg:top-4">
        <Field label="Client Name" htmlFor="quote-client">
          <input id="quote-client" type="text" value={clientName} onChange={e => setClientName(e.target.value)}
            placeholder="e.g. Priya Kumar" className={control} />
        </Field>
        <Field label="Company (Optional)" htmlFor="quote-company">
          <input id="quote-company" type="text" value={company} onChange={e => setCompany(e.target.value)}
            placeholder="e.g. ABC Pvt Ltd" className={control} />
        </Field>
        <Field label="Mobile Number (Optional)" htmlFor="quote-mobile">
          <input id="quote-mobile" type="tel" value={mobile} onChange={e => setMobile(e.target.value)}
            placeholder="e.g. +91 98765 43210" className={control} />
        </Field>
        <Field label="Address (Optional)" htmlFor="quote-address">
          <textarea id="quote-address" value={address} onChange={e => setAddress(e.target.value)} rows={3}
            placeholder={'Street and area\nCity, State, Pincode'} className={`${control} resize-y`} />
        </Field>
        <Field label="Project or Part Name" htmlFor="quote-project">
          <input id="quote-project" type="text" value={projectName} onChange={e => setProjectName(e.target.value)}
            placeholder="e.g. Enclosure v3" className={control} />
        </Field>
        <Field label="Part Details (Optional)" htmlFor="quote-details">
          <textarea id="quote-details" value={details} onChange={e => setDetails(e.target.value)} rows={2}
            placeholder="e.g. One base and one lid, black" className={`${control} resize-y`} />
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Quoted Quantity" htmlFor="quote-qty">
            <NumInput id="quote-qty" min={1} empty={0} value={qtyInput} onChange={v => setQtyInput(v ?? 0)} className={`${control} tabular-nums`} />
          </Field>
          <Field label="Valid For (Days)" htmlFor="quote-valid">
            <NumInput id="quote-valid" min={0} max={365} empty={0} value={validDays} onChange={v => changeValidDays(v ?? 0)} className={`${control} tabular-nums`} />
          </Field>
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Bulk quantities">
          {tiers.map(t => (
            <button
              key={t.min_qty}
              onClick={() => setQtyInput(t.min_qty)}
              aria-pressed={t.min_qty === qty}
              className={`px-2.5 py-1.5 rounded text-xs font-medium border transition-colors ${
                t.min_qty === qty
                  ? 'bg-orange-700 border-orange-700 text-white'
                  : 'bg-zinc-800 border-zinc-700 text-zinc-300 hover:border-zinc-500'
              }`}
            >
              {t.min_qty}{t.discount_pct > 0 && ` (${t.discount_pct}% off)`}
            </button>
          ))}
        </div>

        <fieldset>
          <legend className="text-xs text-slate-300 mb-1.5">Delivery Options to Offer</legend>
          <div className="space-y-2">
            {deliveries.map(d => {
              const draft = drafts[d.key]
              const pickup = d.key === STORE_PICKUP.key
              const extra = draft.offered ? surcharge(d.key) : 0
              return (
                <div key={d.key} className="bg-zinc-900 border border-zinc-800 rounded-md px-3 py-2.5">
                  <label className="flex items-center gap-2.5 text-sm text-slate-200">
                    <input type="checkbox" checked={draft.offered} onChange={e => changeOption(d.key, { offered: e.target.checked })}
                      className="rounded bg-zinc-800 border-zinc-600 text-orange-600 focus:ring-orange-500" />
                    {d.label}
                  </label>
                  {draft.offered && (
                    <div className="grid grid-cols-2 gap-2 mt-2 items-end">
                      {pickup
                        ? <p className="text-sm text-slate-300 pb-2">No Charge</p>
                        : <div><p className="text-xs text-slate-400 mb-1">Charge (₹)</p><NumInput aria-label={`${d.label} charge`} min={0} value={draft.charge} onChange={charge => changeOption(d.key, { charge })}
                            placeholder="Not Included" className={`${control} tabular-nums`} /></div>}
                      <div><p className="text-xs text-slate-400 mb-1">{dateWording({ pickup, priority: d.premium_pct > 0 })}</p><input type="date" aria-label={`${d.label} date`} value={draft.date} onChange={e => changeOption(d.key, { date: e.target.value })}
                        className={`${control} [color-scheme:dark]`} /></div>
                      {extra > 0 && (
                        <p className="col-span-2 text-xs text-slate-400">
                          Adds {formatINR(extra)} for priority printing ({d.premium_pct}%), shown inside the delivery charge.
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </fieldset>
        <Field label="Round Off Total" htmlFor="round-off">
          <select id="round-off" value={roundStep} onChange={e => setRoundStep(Number(e.target.value))} className={control}>
            {ROUND_OFF_OPTIONS.map(o => <option key={o.step} value={o.step}>{o.label}</option>)}
          </select>
        </Field>
        <Field label="Notes / Terms" htmlFor="quote-notes">
          <textarea id="quote-notes" value={notes} onChange={e => setNotes(e.target.value)} rows={9}
            placeholder="Terms shown at the bottom of the quote" className={`${control} resize-y`} />
        </Field>

        <button
          onClick={handlePrint}
          className="w-full flex items-center justify-center gap-2 bg-orange-700 hover:bg-orange-800 text-white text-sm font-semibold px-4 py-2.5 rounded-md transition-colors"
        >
          <Download size={14} />
          Print / Save as PDF
        </button>
      </div>

      <div className="max-w-[794px] w-full mx-auto print:max-w-none">
        <QuoteSheet
          client={clientName}
          company={company}
          mobile={mobile}
          address={address}
          project={projectName}
          material={settings.materials.find(m => m.key === inputs.material_key)?.name ?? ''}
          finishing={settings.post_processing_options.filter(o => inputs.post_processing_keys.includes(o.key)).map(o => o.label)}
          details={details}
          options={options}
          goodsTotal={line.total_ex_gst}
          date={today}
          validUntil={validUntil}
          qty={qty}
          unitPrice={line.unit_price_ex_gst}
          fullUnitPrice={fullUnitPrice}
          discountPct={line.discount_pct}
          gstPct={gstPct}
          terms={notes}
        />
      </div>
    </div>
  )
}
