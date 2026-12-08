import { defaultBorderSpacingMm, defaultGroupBorder, type WindowGroup } from './model'

export function groupBorders(group: WindowGroup) {
  // Keep the original centered stroke for documents without an explicit border list.
  let inset = group.borders ? 0 : -defaultGroupBorder.widthMm / 2
  return (group.borders ?? [defaultGroupBorder]).map(border => {
    const center = inset + border.widthMm / 2
    inset += border.widthMm + (group.borderSpacingMm ?? defaultBorderSpacingMm)
    return {
      ...border,
      width: group.widthMm - 2 * center,
      height: group.heightMm - 2 * center,
      radius: Math.max(0, 1 - center),
    }
  })
}
