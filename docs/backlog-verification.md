# Backlog implementation and verification

| Issue | Status and implementation | Acceptance evidence |
| --- | --- | --- |
| [#2 Physical assemblies](https://github.com/rjtg/rondell-editor/issues/2) | Implemented in PR #6. Layers separate substrate and ink, tracks share patterns, composite windows follow the actual stack, and indexed and coupled motion share the same timeline. The backlog update adds independently adjustable substrate opacity and exact period-to-ratio conversion. | The [physical assembly report](issue-2-verification.md) maps all six examples to their controls and tests. The same browser suite retests window readings, occlusion, indexed dragging, and exported transparency with the new label geometry. |
| [#3 Curved labels](https://github.com/rjtg/rondell-editor/issues/3) | Implemented. Track-based SVG arcs use the actual segment start, sweep, and radius. Labels can follow the track or be oriented upright at the initial pose. Sized labels stay within their available span, and assembly checks flag undersized marks. | Unit tests cover an 80 mm centerline through zero, a full circle, orientation, and narrow sectors. Chromium verifies a 60° sector crossing zero, label rotation, unique references, and a standalone component SVG. |
| [#4 Equal-width radial layout](https://github.com/rjtg/rondell-editor/issues/4) | Implemented. A per-disc preview creates tracks or redistributes existing tracks in radial order. Inner and outer radii and the gap are configurable. Redistribution preserves the physical track IDs and their pattern and phase data. | Unit tests prove the 30/50/70/90 mm and 30/55/80 mm examples and reject invalid bounds, counts, and gaps. Chromium checks the preview, rejection without applying, artwork preservation, and undo. |
| [#5 Segment sequence and colors](https://github.com/rjtg/rondell-editor/issues/5) | Implemented. The horizontal band synchronizes with detailed segment properties and shared patterns. Keyboard navigation, selections, clipboard rows, independent value and color edits, and a document palette work through the same undoable model. | Unit tests cover delimiter formats and malformed, mismatched, repeated, negative, zero, and blank cells. Chromium exercises real clipboard paste, per-cell editing, Tab and arrow navigation, range colors, picker undo, and JSON reopen. |

## Architecture and deployment

The browser-only editor retains the existing stack and dependencies. Schema v5 adds track label orientation, substrate opacity, and document colors. Older documents migrate automatically. The curved glyph geometry is shared by rendering and window analysis.

The production build retains relative asset and worker URLs. Chromium exercises the compiled editor under the GitHub Pages project subpath. The repository deploys from `main` after CI verifies it. PR #6 groups all four issues and leaves publication to the existing merge workflow.

## Limits

Font bounds and translucency are geometric estimates. Upright orientation applies at the initial pose, and the lettering rotates thereafter with the print. Placement search remains bounded to its candidate set and chosen sample times. The editor supports one clipboard row at a time. Bulk paste rejects count mismatches; the separate segment count control changes the pattern size explicitly.
