import { useState } from 'react'
import { NumInput } from '@/components/planner/ui'

const split = (hours: number) => {
  const total = Math.round(hours * 60)
  return { h: Math.floor(total / 60), m: total % 60 }
}

// Print time as hours + minutes, the way a slicer shows it. The job itself keeps
// decimal hours, which is what the pricing engine works in.
export function PrintTimeInput({ hours, onChange, className }: {
  hours: number
  onChange: (hours: number) => void
  className?: string
}) {
  const [time, setTime] = useState<{ h?: number; m?: number }>(() => split(hours))

  const update = (next: { h?: number; m?: number }) => {
    setTime(next)
    onChange((next.h ?? 0) + (next.m ?? 0) / 60)
  }

  // Tidy "90 min" or "2.5 h" only on leaving the field, so typing is never interrupted.
  const tidy = () => {
    const { h = 0, m = 0 } = time
    if (h >= 0 && m >= 0 && (m >= 60 || !Number.isInteger(h) || !Number.isInteger(m))) {
      const next = split(h + m / 60)
      update(next)
    }
  }

  return (
    <div className="grid grid-cols-2 gap-2">
      <label className="relative block">
        <NumInput aria-label="Print time hours" min={0} value={time.h} onBlur={tidy}
          onChange={h => update({ ...time, h })} placeholder="0" className={`${className} pr-7`} />
        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400 pointer-events-none">h</span>
      </label>
      <label className="relative block">
        <NumInput aria-label="Print time minutes" min={0} value={time.m} onBlur={tidy}
          onChange={m => update({ ...time, m })} placeholder="0" className={`${className} pr-10`} />
        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400 pointer-events-none">min</span>
      </label>
    </div>
  )
}
