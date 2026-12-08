import Ajv2020 from 'ajv/dist/2020'
import { describe, expect, it } from 'vitest'
import assembly from '../public/interchange/assembly.json'
import minimal from '../public/interchange/minimal.json'
import patterns from '../public/interchange/patterns.json'
import schema from '../public/interchange/v6.schema.json'
import { examples } from './examples'
import { groupLabelPose, windowLabelPose } from './label-orientation'
import { defaultDocument, readPatternBundle, validateDocument } from './model'

const ajv = new Ajv2020({ allErrors: true, strictRequired: false, strictTypes: false })
const check = ajv.compile(schema)
const plain = (value: unknown) => JSON.parse(JSON.stringify(value))

describe('published JSON interchange format', () => {
  it('accepts both concise documents and canonical exports', () => {
    for (const raw of [minimal, assembly, defaultDocument(), ...examples.map(example => example.make())]) {
      expect(check(plain(raw)), ajv.errorsText(check.errors)).toBe(true)
      const current = validateDocument(plain(raw))
      expect(check(plain(current)), ajv.errorsText(check.errors)).toBe(true)
      expect(validateDocument(plain(current))).toEqual(current)
    }
    expect(validateDocument(minimal).patterns[0].segments.map(segment => segment.value)).toEqual([1, 1, 2, 4, 4, 2])
    expect(validateDocument(minimal).discs[0].rotation).toEqual({ mode: 'independent', periodSteps: 24, direction: 1, manualAngleDeg: 0 })
  })

  it('describes the pattern bundle and prevents replacing a complete design through that importer', () => {
    const checkBundle = ajv.getSchema(`${schema.$id}#/$defs/patternBundle`)!
    expect(checkBundle(patterns)).toBe(true)
    expect(readPatternBundle(patterns)).toEqual(validateDocument(minimal).patterns)
    expect(checkBundle(minimal)).toBe(false)
    expect(() => readPatternBundle(minimal)).toThrow('Unknown property "discs"')
  })

  it('rejects invalid properties, styling and variable sweeps with contextual errors', () => {
    const cases: [unknown, string][] = [
      [{ ...minimal, typo: 42 }, 'Unknown property "typo"'],
      [{ ...assembly, nodes: [{ ...assembly.nodes[0], fill: 'orange' }] }, 'reference nodes[0]'],
      [{ ...assembly, links: [{ ...assembly.links[0], directed: 'yes' }] }, 'reference links[0]'],
      [{ ...minimal, patterns: [{ ...minimal.patterns[0], uniform: false }] }, 'patterns[0]: segments[0]: Variable segments require sweepDeg'],
      [{ ...assembly, discs: [assembly.discs[0], { ...assembly.discs[1], tracks: [{ ...assembly.discs[1].tracks![0],
        labelOrientation: 'sideways' }] }] }, 'discs[1]: tracks[0]: Invalid track label orientation'],
      [{ ...minimal, discs: [{ ...minimal.discs[0], tracks: [{ ...minimal.discs[0].tracks[0],
        labelPlacement: { mode: 'grid', count: 18.5 } }] }] }, 'Label grid position count must be an integer'],
      [{ ...minimal, discs: [{ ...minimal.discs[0], tracks: [{ ...minimal.discs[0].tracks[0],
        labelFont: { mode: 'fixed', sizeMm: 0 } }] }] }, 'Track font size must be between'],
    ]
    for (const [invalid, error] of cases) {
      expect(check(invalid)).toBe(false)
      expect(() => validateDocument(invalid)).toThrow(error)
    }
  })

  it('checks reference integrity and border fit beyond structural schema checks', () => {
    const invalid = validateDocument(assembly)
    invalid.discs[2].groups[0].borderSpacingMm = 40
    expect(check(plain(invalid))).toBe(true)
    expect(() => validateDocument(plain(invalid))).toThrow('groups[0]: Group borders and their spacing exceed')
    invalid.discs[2].groups[0].borderSpacingMm = 0.7
    invalid.discs[1].tracks[0].patternId = 'missing'
    expect(() => validateDocument(plain(invalid))).toThrow('track "track-b": missing pattern "missing"')
  })

  it('preserves version 5 track and styling settings while migrating to version 6', () => {
    const config = validateDocument(assembly)
    config.discs[0].tracks[0].labelOrientation = 'upright'
    config.discs[2].groups[0].borders = undefined
    config.discs[2].windows[0].labelOrientation = undefined
    config.nodes[0].fill = undefined
    config.links[0].directed = undefined
    const migrated = validateDocument({ ...plain(config), schemaVersion: 5 })
    expect(migrated.schemaVersion).toBe(6)
    expect(migrated.discs[0].tracks[0].labelOrientation).toBe('upright-initial')
    expect(migrated.discs[2].groups[0].borders).toBeUndefined()
    expect(migrated.discs[2].windows[0].labelOrientation).toBeUndefined()
    expect(windowLabelPose(migrated.discs[2].windows[0])).toBeDefined()
    expect(groupLabelPose(migrated.discs[2].groups[0])).toBeDefined()
    expect(migrated.nodes[0].fill).toBeUndefined()
    expect(migrated.links[0].directed).toBeUndefined()
  })

  it('round-trips explicit visibility independently from names and orientation', () => {
    const config = validateDocument(assembly)
    config.discs[2].groups[0].showLabel = false
    config.discs[2].windows[0].showLabel = true
    config.nodes[0].showLabel = false
    const raw = plain(config)
    expect(check(raw)).toBe(true)
    const reopened = validateDocument(raw)
    expect(reopened).toEqual(config)
    expect(groupLabelPose(reopened.discs[2].groups[0])).toBeUndefined()
    expect(windowLabelPose(reopened.discs[2].windows[0])).toBeDefined()
    expect(windowLabelPose(reopened.discs[2].windows[1])).toBeUndefined()

    raw.discs[2].windows[0].showLabel = 'false'
    expect(check(raw)).toBe(false)
    expect(() => validateDocument(raw)).toThrow('Invalid window showLabel')
  })
})
