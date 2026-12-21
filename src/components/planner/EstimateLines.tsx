import { Trash2 } from 'lucide-react'
import { NumInput } from '@/components/planner/ui'
import { PrintTimeInput } from '@/components/PrintTimeInput'
import { blankPrint, printUnitCost } from '@/engine/printLines'
import { useSettingsStore } from '@/store/settingsStore'
import { formatINR } from '@/lib/formatters'
import type { Complexity } from '@/types'
import type { BomLine, PrintJob } from '@/types/planner'

const box = 'w-full min-w-0 bg-zinc-900 border border-zinc-700 rounded px-2 py-1 text-sm text-slate-100 focus:outline-none focus:border-orange-500'
const COMPLEXITY: Record<Complexity, string> = { simple: 'Simple', moderate: 'Moderate', complex: 'Complex', very_complex: 'Very complex' }

// Everything that goes into one unit: bought parts, time, and 3D prints costed from Settings.
export function EstimateLines({ bom, onChange }: { bom: BomLine[]; onChange: (bom: BomLine[]) => void }) {
  const settings = useSettingsStore()
  const setLine = (i: number, patch: Partial<BomLine>) => onChange(bom.map((l, j) => (j === i ? { ...l, ...patch } : l)))
  const setPrint = (i: number, job: PrintJob) => setLine(i, { print: job, unit_cost: printUnitCost(job, settings) ?? bom[i].unit_cost })

  return (
    <div className="space-y-2">
      {bom.length > 0 && (
        <div className="hidden sm:grid grid-cols-[minmax(0,1fr)_60px_80px_76px_20px] gap-2 text-[10px] uppercase tracking-wider text-slate-400">
          <span>Part, print or time</span><span>Qty</span><span>Unit ₹</span><span className="text-right">Line</span><span />
        </div>
      )}
      {bom.map((l, i) => {
        const missing = l.print && printUnitCost(l.print, settings) === null
        const unit = l.print ? printUnitCost(l.print, settings) ?? l.unit_cost : l.unit_cost
        return (
          <div key={i} className={l.print ? 'border border-zinc-800 rounded-md p-2 space-y-2' : ''}>
            {/* On a phone the name takes its own row: quantity, unit cost and total sit under it. */}
            <div className="grid grid-cols-[1fr_1fr_1fr_20px] sm:grid-cols-[minmax(0,1fr)_60px_80px_76px_20px] gap-2 items-center">
              <input aria-label={`Line ${i + 1} name`} placeholder="e.g. ESP32-S3 module, assembly labour (hr)" value={l.name}
                onChange={e => setLine(i, { name: e.target.value })} className={`${box} col-span-4 sm:col-span-1`} />
              <NumInput aria-label={`Line ${i + 1} quantity`} min={0} step={0.01} empty={0} value={l.quantity}
                onChange={v => setLine(i, { quantity: v ?? 0 })} className={`${box} tabular-nums`} />
              {l.print ? (
                <span className="text-sm text-slate-300 tabular-nums px-2" title="Worked out from the print details and Settings">{unit.toFixed(2)}</span>
              ) : (
                <NumInput aria-label={`Line ${i + 1} unit cost`} min={0} step={0.01} empty={0} value={l.unit_cost}
                  onChange={v => setLine(i, { unit_cost: v ?? 0 })} className={`${box} tabular-nums`} />
              )}
              <span className="text-right text-sm text-slate-300 tabular-nums">{formatINR(l.quantity * unit)}</span>
              <button type="button" aria-label={`Remove line ${i + 1}`} onClick={() => onChange(bom.filter((_, j) => j !== i))}
                className="text-slate-400 hover:text-red-400"><Trash2 size={14} /></button>
            </div>
            {l.print && <PrintFields job={l.print} missing={!!missing} onChange={job => setPrint(i, job)} />}
          </div>
        )
      })}
      <div className="flex gap-4">
        <button type="button" onClick={() => onChange([...bom, { name: '', quantity: 1, unit_cost: 0 }])}
          className="text-xs text-orange-400 hover:underline">+ Add a part or time</button>
        <button type="button" onClick={() => onChange([...bom, { name: '3D print', quantity: 1, unit_cost: 0, print: blankPrint }])}
          className="text-xs text-orange-400 hover:underline">+ Add a 3D print</button>
      </div>
    </div>
  )
}

function PrintFields({ job, missing, onChange }: { job: PrintJob; missing: boolean; onChange: (job: PrintJob) => void }) {
  const { materials, post_processing_options } = useSettingsStore()
  const toggle = (key: string) =>
    onChange({
      ...job,
      post_processing_keys: job.post_processing_keys.includes(key)
        ? job.post_processing_keys.filter(k => k !== key)
        : [...job.post_processing_keys, key],
    })

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2">
        <label className="text-[11px] text-slate-400">Filament
          <select value={missing ? '' : job.material_key} onChange={e => onChange({ ...job, material_key: e.target.value })} className={box}>
            {missing && <option value="">Removed from Settings</option>}
            {materials.map(m => <option key={m.key} value={m.key}>{m.name} (₹{m.cost_per_kg}/kg)</option>)}
          </select>
        </label>
        <label className="text-[11px] text-slate-400">Weight (g)
          <NumInput min={0} empty={0} value={job.weight_g} onChange={v => onChange({ ...job, weight_g: v ?? 0 })} className={`${box} tabular-nums`} />
        </label>
        <div className="text-[11px] text-slate-400">Print time
          <PrintTimeInput hours={job.print_hours} onChange={print_hours => onChange({ ...job, print_hours })} className={`${box} tabular-nums`} />
        </div>
        <label className="text-[11px] text-slate-400">Complexity
          <select value={job.complexity} onChange={e => onChange({ ...job, complexity: e.target.value as Complexity })} className={box}>
            {Object.entries(COMPLEXITY).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </select>
        </label>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {post_processing_options.map(o => {
          const on = job.post_processing_keys.includes(o.key)
          return (
            <button key={o.key} type="button" aria-pressed={on} onClick={() => toggle(o.key)}
              className={`px-2 py-0.5 rounded text-[11px] border ${on ? 'bg-orange-600/20 border-orange-600 text-orange-300' : 'bg-zinc-800 border-zinc-700 text-slate-400 hover:text-slate-200'}`}>
              {o.label}
            </button>
          )
        })}
      </div>
    </div>
  )
}
