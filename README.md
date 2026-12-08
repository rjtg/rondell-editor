# Rondell Editor

Design and simulate stacked concentric sheets with printed tracks and composite inspection displays in a browser. The editor runs locally with no backend, accounts, or runtime services.

## GitHub Pages

The CI workflow publishes successful builds from `main`. Set the repository's [Pages source](https://github.com/rjtg/rondell-editor/settings/pages) to **GitHub Actions**. The project URL is [rjtg.github.io/rondell-editor](https://rjtg.github.io/rondell-editor/).

## Quick start

Requires Node.js 22.12 or newer.

```sh
npm ci
npm run dev
```

Open the URL Vite prints. Choose **New** for a blank canvas or pick a **Built-in example** to explore interleaved sheets, composite displays, repeated values, coupling, manual indexing, placement search, or track layout and editing.

## Design and simulate

1. Set the canvas diameter, steps per cycle, and time unit in **Document settings**. Use **Pattern library** to create and name reusable segment patterns.
2. Add discs and stationary covers. Select **Opaque** or **Transparent** substrate, then set substrate and artwork opacity independently, along with thickness, and the gap below each sheet. The layer list runs front to back. Use **Raise**, **Lower**, and **Isolate** to arrange or inspect sheets.
3. Add tracks and set their radius, width, and phase. Assign an existing **Shared pattern**, or make a separate copy for one track. **Duplicate track** keeps the pattern linked and looks for an open radius. Edit sector sweeps and add labeled fields and symbols to a segment.
4. Add a **Display group** on a stationary cover and add apertures inside it. Set **Target layer** and **Target track** for diagnostics. **Fit aperture to target track** centers and sizes the selected aperture. The assembled view still follows the physical stack.
5. Pan with Shift + drag and zoom with the toolbar or wheel. Use canvas handles or numerical fields for placement. **Snap** uses 1 mm distances and the selected angular increment. Grouped apertures and display centers snap to the radial grid. **Construction** outlines the parts, and **Exploded** spreads the layers beside a cross-section with exaggerated heights.
6. Step or play through the timeline. **Manual indexing** assigns its own detent count to a layer. **Advance detents** moves each indexed sheet one position. Adjust an individual sheet with its detent buttons or drag and release; **Match timeline index** clears its mismatch.
7. In **Simulation analysis**, set a step range and use **Analyze interval** to compare sector crossings, readable value changes, simultaneous events, unchanged durations, and repeated or phase-shifted patterns. Choose a placement target and objective and select **Find placements** to try nearby track and aperture arrangements. **Apply placement** is undoable.

Import optional SVG, PNG, JPEG, or WebP underlays from **Document settings**. Reference nodes and links provide separate layout annotations.

## Lay out and edit tracks

Select a disc in **Layers**. The first section of **Properties**, **Disc and track tools**, contains the track selector and the layout actions.

- **Distribute tracks evenly** previews equal-width bands within the disc's current diameter. Set usable inner and outer radii and an optional gap. Create tracks in a free annulus or redistribute existing tracks in radial order.
- **Fit disc to tracks** previews a diameter based on the outermost track edge plus your clearance. Review any aperture warnings and choose **Apply fitted diameter**. The fit is a one-time edit.
- **Distribute across layers** also appears under **Document settings**. Choose the tracks to include, then use alternating, grouped, or custom order from inside to outside. The shared annulus controls spacing. Allow disc enlargement explicitly if an assigned band needs more room. Review the diameter and occlusion warnings before applying.

Choose a track and click **Segment sequence** to open the full-width **Sequence editor** and focus its active cell. Collapse the panel by clicking its heading. **Built-in example → 7. Track layout and editing** provides a six-segment pattern to try.

The band runs in angular order from the track's start angle. Tab and Shift+Tab move through values, and the left and right arrows move between cells. Select nonconsecutive segments with the checkboxes, or Shift-click for a range. The **Sequence scope** controls whether paste, copy, and replacement use the entire sequence or the selection. Paste a CSV, whitespace-separated line, or spreadsheet row into the band, or enter it into **Sequence row** and click **Replace values** or **Replace colors**. Supply the exact number of cells for the scope. Use `_` or an empty comma/tab-delimited cell for a blank value. Colors use six-digit hex notation. Palette swatches apply the stored color to the selection, with a single undo for the operation.

Curved text follows each sector's annular centerline. Choose **Outward (printed)** to put glyph bottoms toward the rim or **Inward (printed)** to put them toward the center. Both rotate rigidly with the disc. **Upright** uses the current pose, while **Upright at initial angle** fixes the curved text at its reference orientation on the artwork. Review undersized marks under **Assembly checks**.

In **Track labels**, choose **Angular grid** to repeat the underlying segment's labels at evenly spaced positions. Set the position count and phase, and check the displayed angular pitch. **Fixed size in mm** gives the same printed font size on any track. **Assembly checks** flags labels that may overlap or extend outside the track. Try **Built-in example → 9. Angular label grid and fixed type** and step through the window readouts. Switch to **Construction** to inspect the full rings.

## Style labels, displays, and reference graphs

Select a stationary cover to set label orientation for a display group or an individual window. Use **Show label** independently on each object to control whether its name is printed. The editor keeps the name in its controls and simulation readouts. Add and style up to four display borders from outside inward. Stroke widths and spacing use millimeters, and all display ink is clipped at the physical apertures.

Under **Document settings → Reference nodes and links**, set node fill, outline, label orientation, and **Show label**. Turn on **Directed link** and set its color. To show both directions, create another directed link and use **Reverse endpoints**. Add the reference graph to a print export by enabling **Reference images and graph**. Try **Built-in example → 8. Label, border, and graph styling** to explore the settings together.

## Couple discs

Select a disc and choose **Coupled rotation** in **Motion**. Choose its **Driving disc**, enter the signed ratio numerator and positive denominator, and set **Coupling direction**. A ratio of 2/3 gives the follower 240° of displacement for each 360° the driver moves. A negative numerator reverses motion, and **Opposite** reverses it again. Enter an **Effective period (steps)** as a decimal or fraction to compute an exact ratio while preserving the chosen direction. The **Initial angular offset** sets the follower orientation when driver displacement is zero.

Drag the rotation handle to turn a disc continuously through multiple revolutions. Dragging a coupled disc also turns its independent driver and any connected followers. Set **Manual rotation** on an independent driver to enter its accumulated offset precisely. That offset applies at every timeline step, so stepping, playing, and analyzing use the same pose. The position readout shows each revolution period and the effective ratio to the independent driver for a chain.

## Save and export

Use **Save JSON** and **Open JSON** for complete documents. The editor migrates v1 through v5 files to schema v6. The [JSON interchange specification](docs/interchange.md) includes the machine-readable schema and downloadable examples. Use **Import patterns** in **Pattern library** to add reusable patterns to an open design. Enable **Autosave** to keep one document in the current browser profile.

Use **Export SVG** for the selected component or the visible composition. SVG page units and viewBox coordinates map 1:1 to millimeters. Separate groups hold artwork, cutting outlines, alignment marks, and optional references. A component exports its initial artwork orientation on a clear page. Enable cutting outlines for the substrate and aperture contours. Bleed expands the page margin. The composition uses the current step and any manual rotation. PNG, JPEG, and WebP references remain embedded raster images when included in an SVG.

Before cutting, print at actual size, measure the 10 mm calibration bar, and inspect every contour, especially overlapping windows or windows that cross the disc edge. Test fit with a physical prototype.

## Verification

```sh
npm run check
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

To check the published build, set `RONDELL_EDITOR_TEST_URL=https://rjtg.github.io/rondell-editor/` when running the browser suite.

See [requirements and limits](docs/requirements.md) and [technical architecture](docs/architecture.md).

See the [backlog implementation report](docs/backlog-verification.md) and [physical assembly report](docs/issue-2-verification.md) for acceptance coverage, example walkthroughs, and model limits.
