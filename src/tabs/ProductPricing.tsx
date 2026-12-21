import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { usePlannerStore } from '@/store/plannerStore'
import { useSettingsStore } from '@/store/settingsStore'
import { EstimateLines } from '@/components/planner/EstimateLines'
import { Badge, NumberField, NumInput, SectionLabel } from '@/components/planner/ui'
import { SaveStatus } from '@/components/SaveStatus'
import { DEFAULT_GST_PCT, estimateResult, type EstimateResult } from '@/engine/estimateResult'
import { openEstimate, pricesMessage, readInitParts, readyMessage, type ProductLink } from '@/lib/bridge'
import { saveAndConfirm } from '@/lib/remoteStorage'
import { formatINR, formatPct } from '@/lib/formatters'
import type { PlannerConfig } from '@/types/planner'

// COPY of GST_SLABS in the KaspersLab-Ecosystem repo (Core's src/products/gst-rates.ts is
// the authority). Core refuses any other rate, and the admin ignores one it doesn't know.
const GST_SLABS = [0, 0.1, 0.25, 1, 1.5, 3, 5, 6, 7.5, 12, 18, 28, 40]

// The costs that decide a discount and that only the owner knows.
const ORDER_COSTS = [
  { key: 'packaging_inr', label: 'Packaging per unit', suffix: '₹', step: 1 },
  { key: 'outbound_shipping_cost_inr', label: 'Courier, per order', suffix: '₹', step: 1 },
  { key: 'gateway_fee_pct', label: 'Payment fee', suffix: '%', step: 0.01 },
  { key: 'min_margin_pct', label: 'Lowest margin you accept', suffix: '%', step: 1 },
] as const satisfies ReadonlyArray<{ key: keyof PlannerConfig; label: string; suffix: string; step: number }>

/**
 * One product, opened from product creation. With `embed` it sits inside the admin
 * wizard and hands the prices back; otherwise the owner came from a link Claude gave
 * them, and saving is enough because Claude reads the saved result.
 */
export function ProductPricing({ link }: { link: ProductLink }) {
  const { config, updateConfig, confirmConfigField, upsertProduct } = usePlannerStore()
  const settings = useSettingsStore()
  const [draft, setDraft] = useState(() => {
    const open = openEstimate(usePlannerStore.getState().products, link)
    return { ...open, id: open.id ?? crypto.randomUUID() }
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)

  // With no price of your own, the estimate is priced at the suggestion that fits today:
  // the one with GST in it once this business charges GST.
  const { product, result } = useMemo(() => {
    const first = estimateResult(draft, settings, config)
    if (draft.price || !link.gst_live || !first.suggested_price_gst) return { product: draft, result: first }
    const priced = { ...draft, price: first.suggested_price_gst }
    return { product: priced, result: estimateResult(priced, settings, config) }
  }, [draft, settings, config, link.gst_live])
  const suggested = link.gst_live ? result.suggested_price_gst : result.suggested_price

  const change = (patch: Partial<typeof draft>) => {
    setDraft(d => ({ ...d, ...patch }))
    setSaved(false)
  }

  useEffect(() => {
    if (!link.embed || window.parent === window) return
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.source !== window.parent) return
      const parts = readInitParts(e.data)
      // The product's own parts only fill an empty estimate; they never replace saved lines.
      if (parts?.length) setDraft(d => (d.bom.length === 0 ? { ...d, bom: parts } : d))
    }
    window.addEventListener('message', onMessage)
    window.parent.postMessage(readyMessage, window.location.origin)
    return () => window.removeEventListener('message', onMessage)
  }, [link.embed])

  const finish = async () => {
    setBusy(true)
    setError(null)
    const final = { ...product, bom: product.bom.filter(l => l.name.trim() !== '') }
    upsertProduct(final)
    const outcome = await saveAndConfirm()
    setBusy(false)
    // Prices the server does not have would disagree with what Claude reads later.
    if (!outcome.ok) return setError(outcome.message)
    setSaved(true)
    if (link.embed) window.parent.postMessage(pricesMessage(estimateResult(final, settings, config)), window.location.origin)
  }

  const guesses = ORDER_COSTS.filter(c => config.unconfirmed.includes(c.key))

  return (
    <div className="p-4 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-lg font-semibold text-white break-words">{draft.name}</h1>
          <p className="text-xs text-slate-400 break-all">{link.brand === 'kl' ? 'KaspersLab' : 'Print Wolves'} · {link.sku}</p>
        </div>
        <SaveStatus />
      </div>

      <div className="grid lg:grid-cols-2 gap-5 items-start">
        <div className="space-y-5 min-w-0">
          <section className="border border-zinc-800 rounded-lg p-4">
            <SectionLabel>What goes into one unit</SectionLabel>
            <EstimateLines bom={draft.bom} onChange={bom => change({ bom })} />
            <p className="text-xs text-slate-400 mt-3">Leave out the box and label. Packaging is added from the order costs below.</p>
          </section>

          <section className="border border-zinc-800 rounded-lg p-4 space-y-3">
            <SectionLabel>Order costs, shared by every product</SectionLabel>
            {guesses.length > 0 && (
              <p className="text-xs text-amber-300">
                {guesses.length === 1 ? 'One of these is a guess' : `${guesses.length} of these are guesses`}. Enter your real figures, or press Confirm if a guess is right.
              </p>
            )}
            <div className="grid sm:grid-cols-2 gap-3">
              {ORDER_COSTS.map(c => (
                <NumberField key={c.key} label={c.label} suffix={c.suffix} step={c.step} value={config[c.key]}
                  onChange={v => { updateConfig({ [c.key]: v }); setSaved(false) }}
                  hint={config.unconfirmed.includes(c.key) && (
                    <button type="button" onClick={() => { confirmConfigField(c.key); setSaved(false) }}><Badge tone="warn">guess · Confirm</Badge></button>
                  )} />
              ))}
            </div>
          </section>
        </div>

        <section className="border border-slate-700 rounded-lg p-4 space-y-4 min-w-0">
          <SectionLabel>Prices</SectionLabel>
          <label className="block text-xs text-slate-300">Your price, GST included
            <NumInput min={0} step={1} value={draft.price} placeholder={suggested ? `${suggested} (suggested)` : 'Suggested once there is a cost'}
              onChange={price => change({ price: price && price > 0 ? price : undefined })}
              className="mt-1 w-full bg-zinc-900 border border-zinc-700 rounded px-2 py-1.5 text-sm text-slate-100 tabular-nums focus:outline-none focus:border-orange-500" />
          </label>
          {result.suggested_price && (
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
              <button type="button" onClick={() => change({ price: result.suggested_price! })} className="text-orange-400 hover:underline">
                Use {formatINR(result.suggested_price)}: reaches {config.target_margin_pct}% without GST
              </button>
              {result.suggested_price_gst && result.gst_rate > 0 && (
                <button type="button" onClick={() => change({ price: result.suggested_price_gst! })} className="text-orange-400 hover:underline">
                  Use {formatINR(result.suggested_price_gst)}: reaches {config.target_margin_pct}% with {result.gst_rate}% GST
                </button>
              )}
            </div>
          )}
          <label className="block text-xs text-slate-300">GST rate, inside the price
            <select value={draft.gst_rate ?? DEFAULT_GST_PCT} onChange={e => change({ gst_rate: Number(e.target.value) })}
              className="mt-1 w-full bg-zinc-900 border border-zinc-700 rounded px-2 py-1.5 text-sm text-slate-100 focus:outline-none focus:border-orange-500">
              {GST_SLABS.map(r => <option key={r} value={r}>{r}%{r === 0 ? ' (nil-rated)' : ''}</option>)}
            </select>
            <span className="block mt-1 text-slate-400">
              {link.gst_live ? 'This business charges GST now.' : 'Set the real rate now. It is only charged from the GST start date set under Businesses.'}
            </span>
          </label>
          <Results result={result} />

          {error && <p role="alert" className="text-sm text-red-300">{error} The prices were not {link.embed ? 'sent' : 'saved'}.</p>}
          {saved && !link.embed && <p role="status" className="text-sm text-emerald-300">Saved. You can go back to Claude and say done.</p>}
          <button type="button" onClick={() => void finish()} disabled={busy || result.status !== 'ok'}
            className="w-full px-4 py-2.5 rounded-md bg-orange-600 hover:bg-orange-500 text-white text-sm font-semibold disabled:opacity-40 disabled:cursor-not-allowed">
            {busy ? 'Saving…' : link.embed ? 'Use these prices' : 'Save prices'}
          </button>
        </section>
      </div>
    </div>
  )
}

function Row({ label, now, after }: { label: ReactNode; now: ReactNode; after?: ReactNode }) {
  return (
    <tr>
      <th scope="row" className="py-1.5 pr-2 text-left font-normal text-slate-300">{label}</th>
      <td className="py-1.5 text-right tabular-nums text-slate-100">{now}</td>
      {after !== undefined && <td className="py-1.5 pl-3 text-right tabular-nums text-slate-300">{after}</td>}
    </tr>
  )
}

const money = (n: number) => <span className={n < 0 ? 'text-red-300 font-semibold' : undefined}>{formatINR(n)}</span>

function Results({ result }: { result: EstimateResult }) {
  const { values, order, order_after_gst: gst } = result
  if (result.status === 'no_cost' || !values || !order || !gst) {
    return <p className="text-sm text-slate-400">Add what goes into one unit to see prices.</p>
  }
  return (
    <div className="space-y-4">
      <table className="w-full text-sm">
        <tbody className="divide-y divide-zinc-800">
          <Row label="Cost price" now={formatINR(values.cost_price)} />
          <Row label="Selling price (B2C)" now={formatINR(values.b2c_price)} />
          <Row label="Business price (B2B)" now={formatINR(values.b2b_price)} />
          {values.tiers.map(t => <Row key={t.min_quantity} label={`${t.min_quantity}+ (${t.tier_label})`} now={<>{result.unsafe_tiers.includes(t.min_quantity)
            ? <span className="text-red-300 text-xs mr-2">below your floor</span>
            : result.unsafe_tiers_gst.includes(t.min_quantity) && <span className="text-amber-300 text-xs mr-2">below it with GST</span>}{t.discount_pct}% off</>} />)}
        </tbody>
      </table>
      <table className="w-full text-sm">
        <caption className="text-left text-xs text-slate-400 pb-1">One order of one unit, after packaging, courier and payment fee</caption>
        <thead>
          <tr className="text-xs text-slate-400">
            <th />
            <th scope="col" className="text-right font-medium">Without GST</th>
            <th scope="col" className="text-right font-medium pl-3">With {result.gst_rate}% GST</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-800">
          <Row label="Profit" now={money(order.profit)} after={money(gst.profit)} />
          <Row label="Margin" now={formatPct(order.margin_pct)} after={formatPct(gst.margin_pct)} />
          <Row label="Biggest safe discount" now={formatPct(order.max_safe_discount_pct)} after={formatPct(gst.max_safe_discount_pct)} />
          {result.discounts.map(d => <Row key={d.pct} label={`Profit at ${d.pct}% off`} now={money(d.profit)} after={money(d.profit_after_gst)} />)}
        </tbody>
      </table>
      {result.warnings.length > 0 && (
        <ul className="text-xs text-amber-300 space-y-1 list-disc pl-4">{result.warnings.map(w => <li key={w}>{w}</li>)}</ul>
      )}
    </div>
  )
}
