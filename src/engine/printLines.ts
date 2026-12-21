import type { SettingsState } from '@/types'
import type { BomLine, PlannerProduct, PrintJob } from '@/types/planner'
import { productionCost } from '@/engine/pricingEngine'
import { round2 } from '@/engine/landedCost'

export const blankPrint: PrintJob = {
  material_key: 'pla_standard',
  weight_g: 0,
  print_hours: 0,
  complexity: 'simple',
  post_processing_keys: [],
}

// A print with no weight or time would still cost its setup labour, which looks like a
// real figure but is far too low. It counts as nothing until both are filled in.
// null = the filament is no longer in Settings, so the cost can't be worked out.
export function printUnitCost(job: PrintJob, settings: SettingsState): number | null {
  if (!settings.materials.some(m => m.key === job.material_key)) return null
  if (!(job.weight_g > 0 && job.print_hours > 0)) return 0
  return round2(productionCost(job, settings).production_cost)
}

// Print lines take today's cost from Settings; the stored figure is only the fallback
// for a filament that has since been removed.
export function resolveLines(bom: BomLine[], settings: SettingsState): BomLine[] {
  return bom.map(l => (l.print ? { ...l, unit_cost: printUnitCost(l.print, settings) ?? l.unit_cost } : l))
}

export function resolveProduct<T extends Pick<PlannerProduct, 'bom'>>(product: T, settings: SettingsState): T {
  return product.bom.some(l => l.print) ? { ...product, bom: resolveLines(product.bom, settings) } : product
}
