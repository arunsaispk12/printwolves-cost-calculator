// src/tabs/QuoteBuilderTab.tsx
import { useState } from 'react'
import { useCalculatorStore } from '@/store/calculatorStore'
import { useSettingsStore } from '@/store/settingsStore'
import { quoteForQuantity } from '@/engine/bulkPlanner'
import { quoteTotals } from '@/engine/quoteTotals'
import { computePrice } from '@/engine/pricingEngine'
import { deliveryOptions, STORE_PICKUP } from '@/lib/delivery'
import { defaultQuoteTerms } from '@/lib/quoteTerms'
import { formatINR } from '@/lib/formatters'
import { Download } from 'lucide-react'

const ROUND_OFF_OPTIONS = [
  { step: 1, label: 'Nearest ₹1 (same as invoices)' },
  { step: 5, label: 'Nearest ₹5' },
  { step: 10, label: 'Nearest ₹10' },
  { step: 0, label: 'No round-off' },
]

export function QuoteBuilderTab() {
  const { result, inputs, setInputs, setResult } = useCalculatorStore()
  const settings = useSettingsStore()
  const [clientName, setClientName] = useState('')
  const [projectName, setProjectName] = useState('')
  const [notes, setNotes] = useState(() => defaultQuoteTerms(inputs.delivery_key === STORE_PICKUP.key))
  // Start from the quantity entered in the Calculator (blank or fractional becomes a whole unit).
  const [jobQty] = useState(() => Math.max(1, Math.floor(inputs.quantity)))
  const [selectedQty, setSelectedQty] = useState(jobQty)

  const [roundStep, setRoundStep] = useState(1)

  if (!result) {
    return (
      <div className="p-8 text-center text-slate-500 text-sm">
        Calculate a job in the Calculator tab first, then build a quote here.
      </div>
    )
  }

  const gst_rate = settings.pricing_strategy.gst_rate_pct / 100
  const quoteFor = (qty: number) => quoteForQuantity(result.b2c_price_ex_gst, settings.volume_tiers, gst_rate, qty, settings.pricing_strategy.price_round_to)
  const quantities = [...new Set([jobQty, ...settings.volume_tiers.map(t => t.min_qty)])].filter(q => q > 0).sort((a, b) => a - b)
  const chosenTier = quoteFor(selectedQty)
  const totals = quoteTotals(chosenTier.total_ex_gst, gst_rate, roundStep)
  const material = settings.materials.find(m => m.key === inputs.material_key)
  const deliveries = deliveryOptions(settings.delivery_speeds)
  const delivery = deliveries.find(d => d.key === inputs.delivery_key)

  // Delivery carries a price premium, so changing it here reprices the job.
  const changeDelivery = (delivery_key: string) => {
    setInputs({ delivery_key })
    setResult({ ...computePrice({ ...inputs, delivery_key }, settings), suggested_margin_pct: result.suggested_margin_pct })
    // Swap the matching terms, unless they have been edited.
    if (notes === defaultQuoteTerms(inputs.delivery_key === STORE_PICKUP.key)) {
      setNotes(defaultQuoteTerms(delivery_key === STORE_PICKUP.key))
    }
  }

  const handlePrint = () => window.print()

  return (
    <div className="p-6 max-w-3xl">
      <p className="text-[10px] font-semibold tracking-widest text-slate-500 uppercase mb-4 print:hidden">Quote Builder</p>

      {/* Client details */}
      <div className="grid grid-cols-2 gap-3 mb-6 print:hidden">
        <div>
          <label className="text-xs text-slate-400 mb-1 block">Client Name</label>
          <input
            type="text"
            value={clientName}
            onChange={e => setClientName(e.target.value)}
            placeholder="e.g. ABC Pvt Ltd"
            className="w-full bg-zinc-800 border border-zinc-700 rounded-md px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-orange-500"
          />
        </div>
        <div>
          <label className="text-xs text-slate-400 mb-1 block">Project / Part Name</label>
          <input
            type="text"
            value={projectName}
            onChange={e => setProjectName(e.target.value)}
            placeholder="e.g. Enclosure v3"
            className="w-full bg-zinc-800 border border-zinc-700 rounded-md px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-orange-500"
          />
        </div>
      </div>

      {/* Quantity selector */}
      <div className="mb-4 print:hidden">
        <label className="text-xs text-slate-400 mb-1.5 block">Quoted Quantity</label>
        <div className="flex flex-wrap gap-2">
          {quantities.map(quoteFor).map(t => (
            <button
              key={t.qty}
              onClick={() => setSelectedQty(t.qty)}
              className={`px-3 py-1.5 rounded text-xs font-medium border transition-colors ${
                t.qty === selectedQty
                  ? 'bg-orange-600 border-orange-600 text-white'
                  : 'bg-zinc-800 border-zinc-700 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {t.qty} {t.discount_pct > 0 && <span className="text-emerald-400">(-{t.discount_pct}%)</span>}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 mb-4 print:hidden">
      {/* Delivery */}
      <div>
        <label htmlFor="quote-delivery" className="text-xs text-slate-400 mb-1.5 block">Delivery</label>
        <select
          id="quote-delivery"
          value={inputs.delivery_key}
          onChange={e => changeDelivery(e.target.value)}
          className="w-full bg-zinc-800 border border-zinc-700 rounded-md px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-orange-500"
        >
          {deliveries.map(d => (
            <option key={d.key} value={d.key}>{d.label}{d.premium_pct > 0 ? ` (+${d.premium_pct}%)` : ''}</option>
          ))}
        </select>
      </div>

      {/* Round-off */}
      <div>
        <label htmlFor="round-off" className="text-xs text-slate-400 mb-1.5 block">Round off total</label>
        <select
          id="round-off"
          value={roundStep}
          onChange={e => setRoundStep(Number(e.target.value))}
          className="w-full bg-zinc-800 border border-zinc-700 rounded-md px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-orange-500"
        >
          {ROUND_OFF_OPTIONS.map(o => <option key={o.step} value={o.step}>{o.label}</option>)}
        </select>
      </div>
      </div>

      {/* Quote preview */}
      <div className="quote-sheet border border-zinc-700 rounded-lg overflow-hidden mb-4">
        <div className="bg-zinc-900 px-4 py-3 border-b border-zinc-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-5 h-5 rounded bg-gradient-to-br from-orange-500 to-orange-600" />
            <span className="text-sm font-bold text-white">Print Wolves</span>
          </div>
          <p className="text-xs text-slate-500">{new Date().toLocaleDateString('en-IN')}</p>
        </div>
        <div className="p-4">
          {clientName && <p className="text-sm text-slate-300 mb-1">For: <strong>{clientName}</strong></p>}
          {projectName && <p className="text-sm text-slate-400 mb-3">Project: {projectName}</p>}

          <div className="divide-y divide-zinc-800 text-sm mb-3">
            <div className="flex justify-between py-2">
              <span className="text-slate-400">Material</span>
              <span className="text-slate-200">{material?.name}</span>
            </div>
            <div className="flex justify-between py-2">
              <span className="text-slate-400">Complexity</span>
              <span className="text-slate-200 capitalize">{inputs.complexity.replace('_', ' ')}</span>
            </div>
            <div className="flex justify-between py-2">
              <span className="text-slate-400">Delivery</span>
              <span className="text-slate-200">{delivery?.label}</span>
            </div>
            <div className="flex justify-between py-2">
              <span className="text-slate-400">Quantity</span>
              <span data-testid="quote-quantity" className="text-slate-200">{selectedQty}</span>
            </div>
            {chosenTier.discount_pct > 0 && (
              <div className="flex justify-between py-2">
                <span className="text-slate-400">Bulk Discount</span>
                <span className="text-emerald-400">{chosenTier.discount_pct}% off</span>
              </div>
            )}
            <div className="flex justify-between py-2">
              <span className="text-slate-400">Unit Price (ex-GST)</span>
              <span className="text-slate-200 tabular-nums">{formatINR(chosenTier.unit_price_ex_gst)}</span>
            </div>
            <div className="flex justify-between py-2">
              <span className="text-slate-400">Subtotal (ex-GST)</span>
              <span className="text-slate-200 tabular-nums">{formatINR(totals.subtotal)}</span>
            </div>
            <div className="flex justify-between py-2">
              <span className="text-slate-400">GST ({settings.pricing_strategy.gst_rate_pct}%)</span>
              <span className="text-slate-200 tabular-nums">{formatINR(totals.gst)}</span>
            </div>
            {totals.round_off !== 0 && (
              <div className="flex justify-between py-2">
                <span className="text-slate-400">Round off</span>
                <span className="text-slate-200 tabular-nums">{totals.round_off > 0 ? '+' : ''}{formatINR(totals.round_off)}</span>
              </div>
            )}
            <div className="flex justify-between py-2 font-semibold">
              <span className="text-slate-300">Total (inc-GST)</span>
              <span className="text-orange-400 tabular-nums text-base">{formatINR(totals.total)}</span>
            </div>
          </div>

          {notes && <p className="text-xs text-slate-400 mt-2 border-t border-zinc-800 pt-2 whitespace-pre-line">{notes}</p>}
        </div>
      </div>

      {/* Notes */}
      <div className="mb-4 print:hidden">
        <label className="text-xs text-slate-400 mb-1 block">Notes / Terms</label>
        <textarea
          value={notes}
          onChange={e => setNotes(e.target.value)}
          rows={8}
          aria-label="Notes / Terms"
          placeholder="Terms shown at the bottom of the quote"
          className="w-full bg-zinc-800 border border-zinc-700 rounded-md px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-orange-500 resize-y"
        />
      </div>

      <button
        onClick={handlePrint}
        className="print:hidden flex items-center gap-2 bg-orange-600 hover:bg-orange-700 text-white text-sm font-semibold px-4 py-2.5 rounded-md transition-colors"
      >
        <Download size={14} />
        Print / Save as PDF
      </button>
    </div>
  )
}
