# Architecture

The editor uses Vite, strict TypeScript, DOM controls, and native SVG. Polygon clipping is the only runtime package. npm development dependencies and browser binaries support reproducible checks and contribute no runtime network services.

## Modules

| Module | Responsibility |
| --- | --- |
| `model.ts` | Document types, initial data, validation, and schema migration. |
| `assembly.ts` | Shared radial geometry, group poses, stacking checks, and elevations. |
| `arc-label.ts` | Arc layout, reading direction, and curved glyph footprints. |
| `radial-layout.ts`, `radial-layout-ui.ts` | Per-disc equal-width annular distribution, validation, and preview. |
| `assembly-layout.ts`, `assembly-layout-ui.ts` | Fit-to-tracks geometry, cross-layer track order and bounds, warnings, and preview. |
| `segment-sequence.ts`, `segment-band.ts` | Delimited row parsing, clipboard interaction, selection, and batch edits. |
| `examples.ts` | Synthetic assembly and track-editing fixtures exposed in the editor. |
| `placement.ts` | Bounded candidate generation and ranking through window inspection. |
| `geometry.ts` | Polar coordinates, signed pointer-angle changes, and exact SVG arc paths. |
| `rotation.ts` | Validates and resolves the driver graph, exact fractions, and shared poses. |
| `regions.ts` | Polygon approximations, bounding tests, area, intersection, and subtraction. |
| `simulation.ts` | Window coverage, per-phase states, combined period, interval summaries, and CSV serialization. |
| `render.ts` | SVG preview and physical export rendering from the same geometry. |
| `state.ts` | Validated edits and bounded undo/redo history. Timeline navigation is separate from edit history. |
| `canvas.ts` | Viewport transforms, pan, zoom, and transactional pointer gestures. |
| `main.ts`, `properties.ts`, `forms.ts` | Browser editor wiring, layer order, property forms, file operations, and playback. |
| `pattern-ui.ts`, `window-ui.ts` | Pattern library and instances, composite group controls, and aperture fitting. |
| `analysis-ui.ts`, `export-ui.ts`, `references.ts` | Analysis presentation, export controls, and reference editing. |

## Document schema

Schema v5 stores the document pattern library, physical disc stack, timeline, reference images, and reference graph. Track instances reference reusable pattern IDs, with stable local segment and track IDs. A cover stores its display groups and apertures. Grouped aperture poses use group-local millimeters and angles. Optional intended layer and track IDs belong to the diagnostic readout.

Imports reconstruct supported fields and check unique IDs, reference targets, the coupling graph, and valid ranges. The v1 migration sorts layers by descending diameter and preserves up to 360 period-derived sector marks. The v2 migration preserves stationary orientations and independent periods and directions. The v4 migration lifts each legacy track's inline sectors into a separate pattern, defaults the substrate to opaque, preserves the overall layer opacity, and gives each legacy layer a representative 0.5 mm thickness. V5 adds independent substrate opacity, per-track label orientation, and the document’s recent color palette. Earlier documents default to the track-following orientation and full opacity for opaque substrates.

Text is inserted through DOM text nodes. Colors use six-digit hex notation. Reference assets are embedded as validated MIME types and base64 payloads in image elements. SVG references render in the browser's image context, including when embedded in an exported SVG, with active content disabled. Reference geometry is independent of the production shapes.

## Rotation and timeline state

For an independent root, unwrapped displacement is its signed rate multiplied by the current step, plus its manual offset. A follower multiplies its driver's unwrapped displacement by its link ratio and adds its own initial angular offset to produce orientation. Downstream links use only driver displacement. A depth-first traversal detects cycles and resolves effective ratios independent of the stacking order.

Rates, chained ratios, and displacement arithmetic use reduced BigInt fractions. The effective period in steps is the reciprocal of the absolute rate in turns per step. If a reduced rate is `p/q` turns per step, phase repeats after `q` integer steps. The combined repeat is the least common multiple of those denominators. The solver reduces angles modulo a turn only for the final rendered or analyzed phase.

For an indexed root, the solver uses one signed detent per timeline step. The manual index offset is stored as a whole number. A pointer preview can use a fractional detent, and releasing the gesture settles the whole connected system to a valid stop. Inspection labels distinguish the temporary motion preview from readings evaluated at valid stops.

The canvas sums signed changes between pointer bearings to preserve full turns and uses one undoable edit on release. Dragging a follower maps its angular change back to the independent root. Preview and window inspection use the draft pose during the gesture. Playback pauses at drag start. Timeline navigation changes only the step, and manual offsets are saved and included in interval analysis and composition export. Component export uses the design's initial angle.

## Rendering and analysis coordinates

The SVG renderer draws substrate and ink separately inside the physical disc mask, with aperture transforms shared by the region engine. Assembled mode follows actual front-to-back ordering. Construction displays substrate and aperture outlines, while exploded mode offsets the sheet artwork and adds a cross-section computed from accumulated gaps and thickness. Component export omits the substrate fill and exports the preserved cut geometry separately.

Window analysis walks the front-facing physical coverage inside the cutout. Opaque paint removes painted regions from the remaining viewing area. Opaque substrate removes the full uncut disc region. Translucent coverage produces a blended diagnostic. The same arc-layout routine places SVG text on self-contained numbered paths and defines conservative sector footprints for readability. Upright-at-initial-angle mode chooses path direction at the reference pose. Outward mode uses counterclockwise paths in disc-local coordinates throughout the track. Both use the shared artwork rotation for animation and export. Segment IDs and readable field signatures are tracked independently. An analysis worker also ranks candidate placements by running the same inspection pipeline across the chosen steps, rejecting obstructed, ambiguous, or unreadable candidates. Draft geometry and rotation are rendered during pointer edits and committed as one undoable change.

## Track layout authority

Per-disc redistribution uses the current disc boundary. Fit takes the existing artwork geometry as fixed and calculates a proposed substrate diameter. Cross-layer layout uses the selected shared annulus inside the canvas, then checks each owning disc and its unselected tracks. The dialog offers explicit enlargement when a disc is too small. Layouts are transient until applied as one history edit. Aperture associations stay intact, with warnings for targets whose geometry or sheet boundary changes.

## Styling and interchange

`label-orientation.ts` defines radial direction for curved and flat text. Flat labels resolve their anchors in disc or assembly coordinates. The renderer and simulation share track mark layout, group border offsets, and label poses. The SVG layer mask cuts display artwork out of the apertures, and analysis subtracts the same holes from its ink geometry. The approximation for label occlusion is a rotated text box.

`graph-geometry.ts` calculates reciprocal offsets perpendicular to the actual edge and intersects them with the node circles. The editor and SVG export share the graph renderer.

The sequence panel and sidebar share one pattern editor and active segment. Bulk operations validate every cell before issuing a single history edit. The v6 importer expands concise source properties into the document model, checks object references and relative dimensions, and rejects unknown keyed properties. Tests validate the examples and canonical output against the published schema.

## Verification

Vitest covers direction, wraparound, schema migration and validation, cutout coverage, small intersections, and summary calculations. Playwright runs the compiled site in Chromium and covers core editing, timeline, save/open, CSV, dimensioned SVG, reference import, and narrow-screen layout. CI installs from the lockfile and runs type checking, unit tests, the production build, and the browser suite.
