export interface Disc {
  id: string
  name: string
  diameterMm: number
  periodSteps: number
  initialAngleDeg: number
  direction: 1 | -1
  visible: boolean
}

export interface DocumentConfig {
  schemaVersion: 1
  canvasDiameterMm: number
  stepsPerCycle: number
  currentStep: number
  discs: Disc[]
}

export const defaultDocument = (): DocumentConfig => ({
  schemaVersion: 1,
  canvasDiameterMm: 400,
  stepsPerCycle: 24,
  currentStep: 0,
  discs: [
    { id: 'disc-a', name: 'Disc A', diameterMm: 360, periodSteps: 24, initialAngleDeg: 0, direction: 1, visible: true },
    { id: 'disc-b', name: 'Disc B', diameterMm: 290, periodSteps: 22, initialAngleDeg: 0, direction: 1, visible: true },
    { id: 'disc-c', name: 'Disc C', diameterMm: 215, periodSteps: 26, initialAngleDeg: 0, direction: 1, visible: true },
  ],
})

const finite = (n: unknown, min: number, max: number): n is number =>
  typeof n === 'number' && Number.isFinite(n) && n >= min && n <= max

export function validateDocument(raw: unknown): DocumentConfig {
  if (!raw || typeof raw !== 'object') throw new Error('Invalid document object')
  const d = raw as Record<string, unknown>
  if (d.schemaVersion !== 1) throw new Error('Unsupported schema version')
  if (!finite(d.canvasDiameterMm, 20, 2000)) throw new Error('Canvas diameter must be 20–2000 mm')
  if (!finite(d.stepsPerCycle, 1, 100000) || !Number.isInteger(d.stepsPerCycle)) throw new Error('Steps per cycle must be a positive integer')
  if (!finite(d.currentStep, 0, 1000000) || !Number.isInteger(d.currentStep)) throw new Error('Current step must be a nonnegative integer')
  if (!Array.isArray(d.discs) || d.discs.length < 1 || d.discs.length > 30) throw new Error('Must contain 1–30 discs')
  const seen = new Set<string>()
  const discs: Disc[] = d.discs.map((item: unknown) => {
    if (!item || typeof item !== 'object') throw new Error('Invalid disc')
    const o = item as Record<string, unknown>
    if (typeof o.id !== 'string' || !/^[a-zA-Z0-9_-]{1,48}$/.test(o.id) || seen.has(o.id)) throw new Error('Disc IDs must be unique and safe')
    seen.add(o.id)
    if (typeof o.name !== 'string' || o.name.length < 1 || o.name.length > 80) throw new Error('Disc name must be 1–80 characters')
    if (!finite(o.diameterMm, 10, d.canvasDiameterMm as number)) throw new Error('Invalid disc diameter')
    if (!finite(o.periodSteps, 1, 100000) || !Number.isInteger(o.periodSteps)) throw new Error('Period must be a positive integer')
    if (!finite(o.initialAngleDeg, -36000, 36000)) throw new Error('Invalid initial angle')
    if (o.direction !== 1 && o.direction !== -1) throw new Error('Direction must be +1 or -1')
    if (typeof o.visible !== 'boolean') throw new Error('Visibility must be true or false')
    return { id: o.id, name: o.name, diameterMm: o.diameterMm, periodSteps: o.periodSteps, initialAngleDeg: o.initialAngleDeg, direction: o.direction, visible: o.visible }
  })
  return {
    schemaVersion: 1,
    canvasDiameterMm: d.canvasDiameterMm,
    stepsPerCycle: d.stepsPerCycle,
    currentStep: d.currentStep,
    discs,
  }
}
