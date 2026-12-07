# Architecture

The editor uses Vite, strict TypeScript, DOM controls, and native SVG. Polygon clipping is the only runtime package. npm development dependencies and browser binaries support reproducible checks and contribute no runtime network services.

## Modules

| Module | Responsibility |
| --- | --- |
| `model.ts` | Document types, initial data, validation, and schema migration. |
| `geometry.ts` | Deterministic phase, polar coordinates, and exact SVG arc paths. |
| `regions.ts` | Polygon approximations, bounding tests, area, intersection, and subtraction. |
| `simulation.ts` | Window coverage, per-phase states, combined period, interval summaries, and CSV serialization. |
| `render.ts` | SVG preview and physical export rendering from the same geometry. |
| `state.ts` | Validated edits and bounded undo/redo history. Timeline navigation is separate from edit history. |
| `canvas.ts` | Viewport transforms, pan, zoom, and transactional pointer gestures. |
| `main.ts`, `properties.ts`, `forms.ts` | Browser editor wiring, layer order, property forms, file operations, and playback. |
| `analysis-ui.ts`, `export-ui.ts`, `references.ts` | Analysis presentation, export controls, and reference editing. |

## Document schema

Schema v2 stores `canvasDiameterMm`, `stepsPerCycle`, `stepUnit`, `currentStep`, `discs`, `references`, `nodes`, and `links`. The disc array is ordered back to front. IDs remain stable across edits and round trips. Track and segment IDs are local to their parent, and windows use document-level layer IDs to reference targets.

The importer validates and reconstructs known fields, rejects unsupported schema versions, and leaves the working document intact on error. Migrating v1 preserves rotation settings, sorts layers by descending diameter as the bootstrap renderer did, and converts its period-derived division markers to an editable track with at most 360 divisions. Future migrations can normalize older versions at the model boundary.

Text is inserted through DOM text nodes. Colors use six-digit hex notation. Reference assets are embedded as validated MIME types and base64 payloads in image elements. SVG references render in the browser's image context, including when embedded in an exported SVG, with active content disabled. Reference geometry is independent of the production shapes.

## Rendering and analysis coordinates

Geometry is expressed in millimeters around the shared origin in both the viewport and exported SVG. The preview changes viewBox to pan and zoom. Each rotating artwork group transforms by its phase at the current step. Stationary cutouts use luminance masks in shared coordinates, subtracting each aperture from its owning layer. Reordering controls which artwork appears through the physical aperture.

The analysis computes the portion of a window inside its owner and target, subtracts opaque intervening layers, and reports translucent overlaps. It intersects the remaining region with segment shapes from the frontmost target track backward. Window geometry is prepared once per document edit. Each window caches a bounded number of resolved phases. Interval analysis runs in a browser worker and is invalidated when the design changes. The arc approximation is confined to analysis. The exported SVG preserves exact vector primitives and uses equal numeric viewBox dimensions and millimeter page dimensions.

## Verification

Vitest covers direction, wraparound, schema migration and validation, cutout coverage, small intersections, and summary calculations. Playwright runs the compiled site in Chromium and covers core editing, timeline, save/open, CSV, dimensioned SVG, reference import, and narrow-screen layout. CI installs from the lockfile and runs type checking, unit tests, the production build, and the browser suite.
