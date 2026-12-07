import type { Disc } from './model'

export interface Fraction {
  numerator: bigint
  denominator: bigint
}

function absolute(value: bigint): bigint {
  return value < 0n ? -value : value
}

function gcd(a: bigint, b: bigint): bigint {
  while (b !== 0n) [a, b] = [b, a % b]
  return absolute(a)
}

function fraction(numerator: bigint, denominator = 1n): Fraction {
  const divisor = gcd(numerator, denominator)
  const sign = denominator < 0n ? -1n : 1n
  return { numerator: sign * numerator / divisor, denominator: sign * denominator / divisor }
}

function decimal(value: number): Fraction {
  const [mantissa, exponent = '0'] = value.toString().split('e')
  const [whole, digits = ''] = mantissa.split('.')
  const power = Number(exponent) - digits.length
  const integer = BigInt(whole + digits)
  return power >= 0
    ? fraction(integer * 10n ** BigInt(power))
    : fraction(integer, 10n ** BigInt(-power))
}

function multiply(a: Fraction, b: Fraction): Fraction {
  return fraction(a.numerator * b.numerator, a.denominator * b.denominator)
}

function add(a: Fraction, b: Fraction): Fraction {
  return fraction(a.numerator * b.denominator + b.numerator * a.denominator, a.denominator * b.denominator)
}

function numericValue({ numerator, denominator }: Fraction): number {
  if (numerator === 0n) return 0
  const digits = 18 + String(denominator).length - String(absolute(numerator)).length
  const significand = digits >= 0
    ? numerator * 10n ** BigInt(digits) / denominator
    : numerator / (denominator * 10n ** BigInt(-digits))
  return Number(`${significand}e${-digits}`)
}

export function formatFraction({ numerator, denominator }: Fraction): string {
  return denominator === 1n ? String(numerator) : `${numerator}/${denominator}`
}

export interface RotationDetails {
  rootId: string
  ratio: Fraction
  turnsPerStep: Fraction
  period: Fraction | null
  repetitionSteps: bigint
  manualDisplacement: Fraction
  initialAngle: Fraction
}

export function driverCandidates(discs: Disc[], followerId: string): Disc[] {
  const byId = new Map(discs.map(disc => [disc.id, disc]))
  return discs.filter(candidate => {
    if (candidate.id === followerId || candidate.rotation.mode === 'stationary') return false
    let driver = candidate
    while (driver.rotation.mode === 'coupled') {
      if (driver.rotation.driverId === followerId) return false
      const next = byId.get(driver.rotation.driverId)
      if (!next) return false
      driver = next
    }
    return true
  })
}

/** Resolve rates and manual displacements from the same graph for every pose consumer. */
export class RotationSystem {
  private entries = new Map<string, RotationDetails>()

  constructor(discs: Disc[]) {
    const byId = new Map(discs.map(disc => [disc.id, disc]))
    const visiting = new Set<string>()
    const resolve = (disc: Disc): RotationDetails => {
      const existing = this.entries.get(disc.id)
      if (existing) return existing
      if (visiting.has(disc.id)) throw new Error('Circular rotation coupling is not allowed.')
      visiting.add(disc.id)
      const motion = disc.rotation
      let rootId = disc.id
      let ratio = fraction(1n)
      let turnsPerStep = fraction(0n)
      let manualDisplacement = fraction(0n)
      if (motion.mode === 'independent') {
        turnsPerStep = fraction(BigInt(motion.direction), BigInt(motion.periodSteps))
        manualDisplacement = decimal(motion.manualAngleDeg)
      } else if (motion.mode === 'indexed') {
        turnsPerStep = fraction(BigInt(motion.direction), BigInt(motion.detents))
        manualDisplacement = multiply(decimal(motion.indexOffset), fraction(360n * BigInt(motion.direction), BigInt(motion.detents)))
      } else if (motion.mode === 'coupled') {
        const driver = byId.get(motion.driverId)
        if (!driver || driver.rotation.mode === 'stationary') {
          throw new Error(`${disc.name} must be coupled to an existing rotating driver. Reassign or disconnect it first.`)
        }
        const upstream = resolve(driver)
        const link = fraction(BigInt(motion.numerator) * BigInt(motion.direction), BigInt(motion.denominator))
        rootId = upstream.rootId
        ratio = multiply(upstream.ratio, link)
        turnsPerStep = multiply(upstream.turnsPerStep, link)
        manualDisplacement = multiply(upstream.manualDisplacement, link)
      }
      const rate = absolute(turnsPerStep.numerator)
      const details: RotationDetails = {
        rootId, ratio, manualDisplacement, initialAngle: decimal(disc.initialAngleDeg),
        turnsPerStep,
        period: rate === 0n ? null : fraction(turnsPerStep.denominator, rate),
        repetitionSteps: turnsPerStep.denominator,
      }
      this.entries.set(disc.id, details)
      visiting.delete(disc.id)
      return details
    }
    for (const disc of discs) resolve(disc)
  }

  details(id: string): RotationDetails {
    const entry = this.entries.get(id)
    if (!entry) throw new Error(`Unknown rotation layer ${id}`)
    return entry
  }

  displacement(id: string, step: number): Fraction {
    const entry = this.details(id)
    return add(entry.manualDisplacement, multiply(entry.turnsPerStep, fraction(360n * BigInt(step))))
  }

  phase(id: string, step: number): number {
    const entry = this.details(id)
    const withinRepeat = BigInt(step) % entry.repetitionSteps
    const { numerator, denominator } = add(entry.initialAngle, this.displacement(id, Number(withinRepeat)))
    const circle = 360n * denominator
    return numericValue({ numerator: (numerator % circle + circle) % circle, denominator }) % 360
  }

  driverDelta(id: string, degrees: number): number {
    const { numerator, denominator } = this.details(id).ratio
    return numericValue(multiply(decimal(degrees), fraction(denominator, numerator)))
  }

  repetitionPeriod(): bigint {
    return [...this.entries.values()].reduce(
      (period, entry) => period / gcd(period, entry.repetitionSteps) * entry.repetitionSteps, 1n,
    )
  }
}

export function indexedState(disc: Disc, step: number) {
  const motion = disc.rotation
  if (motion.mode !== 'indexed') return undefined
  const modulo = (value: number) => ((value % motion.detents) + motion.detents) % motion.detents
  const expected = modulo(step)
  const actual = modulo(expected + modulo(motion.indexOffset))
  return { expected, actual, mismatch: actual !== expected, atStop: Number.isInteger(motion.indexOffset) }
}

/** Unitless transmission magnitude. The caller retains the existing direction. */
export function ratioForPeriod(driver: Fraction, target: string, limit: number): Fraction {
  const text = target.trim()
  const pieces = text.match(/^(\d+)\s*\/\s*(\d+)$/)
  let period: Fraction
  if (pieces && pieces[1].length <= 30 && pieces[2].length <= 30 && BigInt(pieces[2]) > 0n) {
    period = fraction(BigInt(pieces[1]), BigInt(pieces[2]))
  } else if (/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(text) && text.length <= 60) {
    const [whole, digits = ''] = text.split('.')
    period = fraction(BigInt(whole + digits), 10n ** BigInt(digits.length))
  } else {
    throw new Error('Enter a positive period as a decimal or fraction, for example 12.5 or 25/2.')
  }
  if (period.numerator <= 0n) throw new Error('The effective period must be positive.')
  const ratio = multiply(driver, fraction(period.denominator, period.numerator))
  if (ratio.numerator > BigInt(limit) || ratio.denominator > BigInt(limit)) {
    throw new Error(`The exact ratio cannot be stored with terms limited to ${limit}. Choose a simpler period.`)
  }
  return ratio
}
