import { savedResults } from '@/engine/estimateResult'
import { setDerived } from '@/lib/remoteStorage'
import { usePlannerStore } from '@/store/plannerStore'
import { useSettingsStore } from '@/store/settingsStore'

/** Saved beside the settings on every save, so what others read always matches them. */
export const RESULTS_KEY = 'pw-results'

export function registerResults() {
  setDerived(RESULTS_KEY, () => {
    const { products, config } = usePlannerStore.getState()
    return savedResults(products, useSettingsStore.getState(), config)
  })
}
