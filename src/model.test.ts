import { describe, expect, it } from 'vitest'
import { defaultDocument, validateDocument } from './model'

describe('document schema', () => {
  it('round-trips through JSON', () => {
    const doc = defaultDocument()
    expect(validateDocument(JSON.parse(JSON.stringify(doc)))).toEqual(doc)
  })
  it('rejects invalid period', () => {
    const doc = defaultDocument()
    doc.discs[0].periodSteps = 0
    expect(() => validateDocument(doc)).toThrow()
  })
  it('rejects duplicate IDs', () => {
    const doc = defaultDocument()
    doc.discs[1].id = doc.discs[0].id
    expect(() => validateDocument(doc)).toThrow()
  })
  it('rejects invalid versions', () => {
    const doc = { ...defaultDocument(), schemaVersion: 999 }
    expect(() => validateDocument(doc)).toThrow()
  })
})
