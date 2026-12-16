import type { ReactNode } from 'react'
import wolf from '@/assets/pw-icon.webp'
import { dateWording } from '@/lib/delivery'
import { formatINR } from '@/lib/formatters'
import type { QuoteTotals } from '@/engine/quoteTotals'

export interface QuoteOption {
  key: string
  label: string
  pickup: boolean
  /** Paid faster delivery (express, rush): the date reads as a deadline, not an estimate. */
  priority: boolean
  date: Date | null
  /** Rupees including any priority surcharge; null means not worked out, which the client is told. */
  charge: number | null
  totals: QuoteTotals
}

export interface QuoteSheetProps {
  client: string
  company: string
  mobile: string
  address: string
  project: string
  material: string
  finishing: string[]
  details: string
  options: QuoteOption[]
  date: Date
  validUntil: Date | null
  qty: number
  unitPrice: number
  /** Price of a single unit before the bulk discount. */
  fullUnitPrice: number
  discountPct: number
  goodsTotal: number
  gstPct: number
  terms: string
}

// A real date replaces the general "(5-7 days)" estimate in the label.
const optionName = (o: QuoteOption) => (o.date ? o.label.replace(/\s*\(.*\)$/, '') : o.label)
const chargeText = (o: QuoteOption) => (o.charge === null ? 'Not Included' : o.charge === 0 ? 'Free' : formatINR(o.charge))

const longDate = (d: Date) => d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })

function Detail({ label, wide, children }: { label: string; wide?: boolean; children: ReactNode }) {
  return (
    <div className={wide ? 'min-w-0 col-span-2 sm:col-span-1' : 'min-w-0'}>
      <dt className="text-xs text-[#4a5568]">{label}</dt>
      <dd className="mt-0.5 text-sm font-semibold text-[#0A0E1A] break-words">{children}</dd>
    </div>
  )
}

function SumRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-6 py-1.5 text-sm">
      <span className="text-[#4a5568]">{label}</span>
      <span className="text-[#0A0E1A] tabular-nums">{value}</span>
    </div>
  )
}

// Angular planes taken from the wolf in the logo, behind the heading.
function Facets() {
  return (
    <svg aria-hidden viewBox="0 0 400 130" preserveAspectRatio="none" className="absolute inset-y-0 right-0 h-full w-3/5 sm:w-1/2">
      <polygon points="70,130 190,0 260,130" fill="#0c1a45" />
      <polygon points="190,0 260,130 330,0" fill="#0f2a78" />
      <polygon points="260,130 330,0 400,78 400,130" fill="#0D47D4" />
      <polygon points="330,0 400,0 400,78" fill="#1E6FFF" />
    </svg>
  )
}

// The page the client receives. Always light, whatever the app theme, and sized as
// one A4 sheet. Colours are fixed here on purpose: this is a document, not app UI.
export function QuoteSheet(p: QuoteSheetProps) {
  const saved = (p.fullUnitPrice - p.unitPrice) * p.qty
  // One option reads as a plain total; several become a list to choose from.
  const only = p.options.length === 1 ? p.options[0] : null
  const rounded = p.options.some(o => o.totals.round_off !== 0)
  const when = (o: QuoteOption) => o.date && (
    <span className="block font-normal text-[#334155]">
      {dateWording(o)} <span className="whitespace-nowrap">{longDate(o.date)}</span>
    </span>
  )

  return (
    <article className="quote-sheet flex flex-col bg-white text-[#334155] overflow-hidden rounded-sm shadow-2xl sm:min-h-[1120px]">
      <header className="relative bg-[#0A0E1A] px-6 sm:px-10 py-7 print:py-5 flex items-center justify-between gap-4 overflow-hidden">
        <Facets />
        <div className="relative flex items-center gap-3 sm:gap-4 min-w-0">
          <img src={wolf} alt="" className="h-16 sm:h-20 print:h-16 w-auto shrink-0" />
          <div>
            <p className="font-display text-xl sm:text-2xl font-bold text-white leading-tight">Print Wolves</p>
            <p className="text-xs sm:text-sm text-[#C8D0E0]">Where Ideas Take Form</p>
          </div>
        </div>
        <h1 className="relative font-display text-2xl sm:text-4xl font-semibold text-white">Quotation</h1>
      </header>

      <dl className="bg-[#eef4ff] px-6 sm:px-10 py-5 print:py-4 grid grid-cols-2 sm:grid-cols-[minmax(0,1fr)_auto_auto_auto] gap-x-6 sm:gap-x-10 gap-y-4">
        <Detail label="Prepared For" wide>
          {/* A company with no contact person takes the name line itself. */}
          {p.client.trim() || p.company.trim() || 'Client Name'}
          {p.client.trim() && p.company.trim() && <span className="block font-medium">{p.company.trim()}</span>}
          {p.address.trim() && (
            <span className="block font-normal text-[#334155] whitespace-pre-line">{p.address.trim()}</span>
          )}
          {p.mobile.trim() && <span className="block font-normal text-[#334155] tabular-nums">{p.mobile.trim()}</span>}
        </Detail>
        <Detail label="Quote Date">{longDate(p.date)}</Detail>
        {p.validUntil && <Detail label="Valid Until">{longDate(p.validUntil)}</Detail>}
        {only && <Detail label="Delivery">{optionName(only)}{when(only)}</Detail>}
      </dl>

      <div className="px-6 sm:px-10 pb-8 print:pb-6 flex-1 flex flex-col">
        <table className="w-full mt-8 print:mt-5 text-sm">
          <thead>
            <tr className="border-b-2 border-[#0A0E1A] text-[#4a5568]">
              <th className="pb-2 text-left font-medium">Item</th>
              <th className="pb-2 pl-3 text-right font-medium">Qty</th>
              <th className="pb-2 pl-3 text-right font-medium">Unit Price</th>
              <th className="pb-2 pl-3 text-right font-medium">Amount</th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-b border-[#dde0e6] align-top">
              <td className="py-4">
                <p className="font-display text-base font-semibold text-[#0A0E1A] break-words">{p.project || '3D Printed Part'}</p>
                {p.details.trim() && <p className="mt-1 whitespace-pre-line break-words">{p.details}</p>}
                <p className="mt-1">3D Printed in {p.material}</p>
                {p.finishing.length > 0 && <p>Finishing: {p.finishing.join(', ')}</p>}
              </td>
              <td className="py-4 pl-3 text-right tabular-nums text-[#0A0E1A]" data-testid="quote-quantity">{p.qty}</td>
              <td className="py-4 pl-3 text-right tabular-nums">
                {saved > 0 && <p className="text-xs text-[#5b6579] line-through">{formatINR(p.fullUnitPrice)}</p>}
                <p className="text-[#0A0E1A]">{formatINR(p.unitPrice)}</p>
              </td>
              <td className="py-4 pl-3 text-right tabular-nums text-[#0A0E1A]">
                <p className="font-semibold">{formatINR(p.goodsTotal)}</p>
                {saved > 0 && (
                  <p className="mt-1 text-xs font-medium text-[#14612f]">
                    {p.discountPct}% Bulk Discount<br />You Save {formatINR(saved)}
                  </p>
                )}
              </td>
            </tr>
          </tbody>
        </table>

        {only && <div className="mt-5 print:mt-4 flex justify-end">
          <div className="w-full sm:w-72">
            {only && (
              <>
                <div className="px-4 pb-2">
                  <SumRow label="Printing" value={formatINR(p.goodsTotal)} />
                  {!only.pickup && <SumRow label="Delivery" value={chargeText(only)} />}
                  {p.gstPct > 0 && !!only.charge && <SumRow label="Subtotal Before GST" value={formatINR(only.totals.subtotal)} />}
                  {p.gstPct > 0 && <SumRow label={`GST (${p.gstPct}%)`} value={formatINR(only.totals.gst)} />}
                  {only.totals.round_off !== 0 && (
                    <SumRow label="Round Off" value={`${only.totals.round_off > 0 ? '+' : ''}${formatINR(only.totals.round_off)}`} />
                  )}
                </div>
                <div className="bg-[#0D47D4] text-white rounded px-4 py-3 flex items-baseline justify-between gap-4">
                  <span className="text-sm font-medium">{p.gstPct > 0 ? 'Total With GST' : 'Total'}</span>
                  <span data-testid="quote-total" className="text-2xl font-bold tabular-nums">{formatINR(only.totals.total)}</span>
                </div>
              </>
            )}
          </div>
        </div>}

        {!only && (
          <section className="mt-8 print:mt-5 break-inside-avoid">
            <h2 className="font-display text-lg font-semibold text-[#0A0E1A]">Choose Your Delivery</h2>
            <p className="text-sm mt-0.5 mb-3">Tell us which option you prefer when you confirm the order.</p>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b-2 border-[#0D47D4] text-[#0D47D4]">
                  <th className="pb-2 text-left font-semibold">Option</th>
                  <th className="pb-2 px-3 text-right font-semibold">Delivery</th>
                  {p.gstPct > 0 && <th className="hidden sm:table-cell pb-2 px-3 text-right font-semibold">GST ({p.gstPct}%)</th>}
                  <th className="pb-2 pl-3 pr-4 text-right font-semibold">You Pay</th>
                </tr>
              </thead>
              <tbody>
                {p.options.map(o => (
                  <tr key={o.key} data-testid={`option-${o.key}`} className="border-b border-[#dde0e6]">
                    <td className="py-3 print:py-2 font-semibold text-[#0A0E1A]">{optionName(o)}{when(o)}</td>
                    <td className="py-3 print:py-2 px-3 text-right tabular-nums">{chargeText(o)}</td>
                    {p.gstPct > 0 && <td className="hidden sm:table-cell py-3 print:py-2 px-3 text-right tabular-nums">{formatINR(o.totals.gst)}</td>}
                    <td className="py-3 print:py-2 pl-3 pr-4 text-right tabular-nums text-[#0A0E1A] bg-[#eef4ff]">
                      <span className="text-lg font-bold">{formatINR(o.totals.total)}</span>
                      {o.charge === null && <span className="block text-xs">Plus Delivery</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-2 text-xs text-[#4a5568]">
              You Pay = Printing {formatINR(p.goodsTotal)} + Delivery{p.gstPct > 0 && ' + GST'}{rounded && ', rounded off'}.
            </p>
          </section>
        )}

        {p.terms.trim() && (
          <section className="mt-10 print:mt-6">
            <h2 className="font-display text-base font-semibold text-[#0A0E1A] mb-2">Terms &amp; Conditions</h2>
            <div className="space-y-1.5 print:space-y-1 text-[13px] leading-snug">
              {p.terms.split('\n').map((line, i) => {
                const numbered = line.match(/^(\d+\.)\s+(.*)$/)
                return numbered ? (
                  <div key={i} className="flex gap-2">
                    <span className="w-5 shrink-0 text-right tabular-nums text-[#5b6579]">{numbered[1]}</span>
                    <p className="min-w-0 break-words">{numbered[2]}</p>
                  </div>
                ) : <p key={i} className="min-h-[1em] break-words">{line}</p>
              })}
            </div>
          </section>
        )}

        <footer className="mt-auto pt-10 print:pt-5 break-inside-avoid">
          <div className="border-t border-[#dde0e6] pt-4 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 text-sm print:text-[13px]">
            <p className="font-medium text-[#0A0E1A]">Questions about this quote? Call or WhatsApp +91 93443 14499</p>
            <p>info@printwolves.com<span className="inline-block w-4" />printwolves.com</p>
          </div>
        </footer>
      </div>
    </article>
  )
}
