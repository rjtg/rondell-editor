import { analyze, type Analysis } from './simulation'
import type { DocumentConfig } from './model'

export interface AnalysisRequest { config: DocumentConfig; start: number; end: number; interval: number }
export type AnalysisResponse = { report: Analysis } | { error: string }

self.addEventListener('message', (event: MessageEvent<AnalysisRequest>) => {
  const { config, start, end, interval } = event.data
  let response: AnalysisResponse
  try {
    response = { report: analyze(config, start, end, interval) }
  } catch (error) {
    response = { error: error instanceof Error ? error.message : 'Analysis failed.' }
  }
  self.postMessage(response)
})
