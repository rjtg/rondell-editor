import { MAX_STEP } from './model'

function cells(input: string): string[] {
  const line = input.replace(/[\r\n]+$/, '')
  if (/[\r\n]/.test(line)) throw new Error('Paste a single row of segments.')
  if (line.includes('\t') || line.includes(',') || line.trim().startsWith('"')) {
    return line.split(line.includes('\t') ? '\t' : ',').map(cell => {
      const token = cell.trim()
      return token.startsWith('"') && token.endsWith('"') ? token.slice(1, -1) : token
    })
  }
  return line.trim().split(/\s+/)
}

export function segmentValue(input: string): number | null {
  const value = input.trim()
  if (value === '' || value === '_') return null
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value)) throw new Error('Enter a number or _ for an empty value.')
  const parsed = Number(value)
  if (!Number.isFinite(parsed) || Math.abs(parsed) > MAX_STEP) throw new Error('The segment value is out of range.')
  return parsed === 0 ? 0 : parsed
}

export function segmentColor(input: string): string {
  const value = input.trim()
  if (!/^#[a-f0-9]{6}$/i.test(value)) throw new Error('Enter a color as #RRGGBB.')
  return value.toLowerCase()
}

export function segmentSequence<T>(input: string, count: number, parse: (token: string) => T): T[] {
  const tokens = cells(input)
  if (tokens.length !== count) throw new Error(`Expected ${count} cells, received ${tokens.length}. The sequence was left unchanged.`)
  return tokens.map((token, index) => {
    try { return parse(token) }
    catch (error) { throw new Error(`Cell ${index + 1}: ${error instanceof Error ? error.message : 'Invalid input.'}`) }
  })
}
