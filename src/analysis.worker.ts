import { suggestPlacements, type Placement, type PlacementRequest } from './placement'
import { analyze, type Analysis } from './simulation'
import type { DocumentConfig } from './model'

export interface AnalysisRequest { config: DocumentConfig; start: number; end: number; interval: number; placement?: PlacementRequest }
export type AnalysisResponse = { report: Analysis } | { placements: Placement[] } | { error: string }

self.addEventListener('message', (event: MessageEvent<AnalysisRequest>) => {
  const { config, start, end, interval, placement } = event.data
  let response: AnalysisResponse
  try {
    response = placement ? { placements: suggestPlacements(config, placement) } : { report: analyze(config, start, end, interval) }
  } catch (error) {
    response = { error: error instanceof Error ? error.message : 'Analysis failed.' }
  }
  self.postMessage(response)
})
