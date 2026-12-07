# Architecture

The editor uses Vite, strict TypeScript, DOM controls, and native SVG. Polygon clipping is the only runtime package. npm development dependencies and browser binaries support reproducible checks and contribute no runtime network services.

## Modules

| Module | Responsibility |
| --- | --- |
| `model.ts` | Document types, initial data, validation, and schema migration. |
| `geometry.ts` | Polar coordinates, signed pointer-angle changes, and exact SVG arc paths. |
| `rotation.ts` | Validates and resolves the driver graph, exact fractions, and shared poses. |
| `regions.ts` | Polygon approximations, bounding tests, area, intersection, and subtraction. |
| `simulation.ts` | Window coverage, per-phase states, combined period, interval summaries, and CSV serialization. |
| `render.ts` | SVG preview and physical export rendering from the same geometry. |
| `state.ts` | Validated edits and bounded undo/redo history. Timeline navigation is separate from edit history. |
| `canvas.ts` | Viewport transforms, pan, zoom, and transactional pointer gestures. |
| `main.ts`, `properties.ts`, `forms.ts` | Browser editor wiring, layer order, property forms, file operations, and playback. |
| `analysis-ui.ts`, `export-ui.ts`, `references.ts` | Analysis presentation, export controls, and reference editing. |

## Document schema

Schema v3 stores `canvasDiameterMm`, `stepsPerCycle`, `stepUnit`, `currentStep`, `discs`, `references`, `nodes`, and `links`. The disc array is ordered back to front. IDs remain stable across edits and round trips. Track and segment IDs are local to their parent, and windows use document-level layer IDs to reference targets.

The importer validates and reconstructs known fields, rejects unsupported schema versions, and leaves the working document intact on error. Migrating v1 preserves rotation settings, sorts layers by descending diameter as the bootstrap renderer did, and converts its period-derived division markers to an editable track with at most 360 divisions. Migrating v2 keeps saved stationary orientations and independent periods and directions. V3 stores a discriminated `rotation` object per disc, with a manual angle for independent discs or a driver ID, signed fraction, and direction for coupled discs. Manual offsets default to zero on migration.

Text is inserted through DOM text nodes. Colors use six-digit hex notation. Reference assets are embedded as validated MIME types and base64 payloads in image elements. SVG references render in the browser's image context, including when embedded in an exported SVG, with active content disabled. Reference geometry is independent of the production shapes.

## Rotation and timeline state

For an independent root, unwrapped displacement is its signed rate multiplied by the current step, plus its manual offset. A follower multiplies its driver's unwrapped displacement by its link ratio and adds its own initial angular offset to produce orientation. Initial angles never enter downstream displacement. A depth-first traversal detects cycles and resolves effective ratios independent of the stacking order.

Rates, chained ratios, and displacement arithmetic use reduced BigInt fractions. The effective period in steps is the reciprocal of the absolute rate in turns per step. If a reduced rate is `p/q` turns per step, phase repeats after `q` integer steps. The combined repeat is the least common multiple of those denominators. The solver reduces angles modulo a turn only for the final rendered or analyzed phase.

The canvas sums signed changes between pointer bearings to preserve full turns and uses one undoable edit on release. Dragging a follower maps its angular change back to the independent root. Preview and window inspection use the draft pose during the gesture. Playback pauses at drag start. Timeline navigation changes only the step, and manual offsets are saved and included in interval analysis and composition export. Component export uses the design's initial angle.

## Rendering and analysis coordinates

Geometry is expressed in millimeters around the shared origin in both the viewport and exported SVG. The preview changes viewBox to pan and zoom. Each rotating artwork group transforms by its phase at the current step. Stationary cutouts use luminance masks in shared coordinates, subtracting each aperture from its owning layer. Reordering controls which artwork appears through the physical aperture.

The analysis computes the portion of a window inside its owner and target, subtracts opaque intervening layers, and reports translucent overlaps. It intersects the remaining region with segment shapes from the frontmost target track backward. Window geometry is prepared once per document edit. Each window caches a bounded number of resolved phases. Interval analysis runs in a browser worker and is invalidated when the design changes. The arc approximation is confined to analysis. The exported SVG preserves exact vector primitives and uses equal numeric viewBox dimensions and millimeter page dimensions.

## Verification

Vitest covers direction, wraparound, schema migration and validation, cutout coverage, small intersections, and summary calculations. Playwright runs the compiled site in Chromium and covers core editing, timeline, save/open, CSV, dimensioned SVG, reference import, and narrow-screen layout. CI installs from the lockfile and runs type checking, unit tests, the production build, and the browser suite.
