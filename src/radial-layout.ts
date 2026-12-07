import type { Disc, Track } from './model'

export const MAX_TRACKS = 20

export interface Band {
  radiusMm: number
  widthMm: number
}

export function radialLayout(count: number, inner: number, outer: number, gap: number, discRadius: number, maxTracks = MAX_TRACKS): Band[] {
  if (!Number.isInteger(count) || count < 1 || count > maxTracks) throw new Error(`Choose 1–${maxTracks} tracks.`)
  if (![inner, outer, gap, discRadius].every(Number.isFinite) || inner < 0 || outer <= inner || outer > discRadius) {
    throw new Error(`Choose an inner radius below the outer radius, within 0–${discRadius} mm.`)
  }
  if (gap < 0) throw new Error('The track gap must be nonnegative.')
  const widthMm = (outer - inner - (count - 1) * gap) / count
  if (widthMm < 0.01 || inner + widthMm / 2 < 0.01) {
    throw new Error('The chosen range and gaps leave too little room for tracks.')
  }
  return Array.from({ length: count }, (_, index) => ({
    radiusMm: inner + widthMm / 2 + index * (widthMm + gap), widthMm,
  }))
}

export function bandsOverlap(first: Band, second: Band): boolean {
  return Math.abs(first.radiusMm - second.radiusMm) < (first.widthMm + second.widthMm) / 2 - 1e-9
}

/** Preserve stacking order in the array and assign the new bands in existing radial order. */
export function redistribute(disc: Disc, bands: Band[]): Track[] {
  if (disc.tracks.length !== bands.length) throw new Error('The track count changed. Preview the layout again.')
  const positions = new Map(
    [...disc.tracks].sort((a, b) => a.radiusMm - b.radiusMm).map((track, i) => [track.id, bands[i]]),
  )
  return disc.tracks.map(track => ({ ...track, ...positions.get(track.id)! }))
}
