# Rondell Editor

Design and simulate concentric rotating discs, segmented tracks, and stationary inspection windows in a browser. The editor runs locally with no backend, accounts, or runtime services.

## GitHub Pages

The CI workflow publishes successful builds from `main`. Set the repository's [Pages source](https://github.com/rjtg/rondell-editor/settings/pages) to **GitHub Actions**. The project URL is [rjtg.github.io/rondell-editor](https://rjtg.github.io/rondell-editor/).

## Quick start

Requires Node.js 22.12 or newer.

```sh
npm ci
npm run dev
```

Open the URL Vite prints. The editor starts with an abstract three-disc example. Choose **New** for a blank canvas.

## Design and simulate

1. Set the canvas diameter, steps per cycle, and time unit in **Document settings**.
2. Add discs and stationary layers. Select a layer to edit its name, diameter, phase, visibility, opacity, and motion. The Layers list runs front to back. Use **Raise**, **Lower**, and **Isolate** to arrange or inspect layers.
3. Add tracks and configure their radii, widths, starting angles, and segments. Equal segments fill the circle. Variable sweeps run consecutively from the track's start angle, leaving a gap when they total less than 360°. Configure each segment's text, value, fill, and symbol.
4. Add windows to a stationary layer. Position them with the canvas handle or the numerical fields, and choose a layer below the cover as the inspection target. SVG cutouts reveal the actual layers below the cover, including anything between the cover and the target.
5. Pan with Shift + drag and zoom with the toolbar or wheel. Drag the selected layer's diameter, rotation, track radius, or window handle. **Snap** rounds distances to 1 mm and angular gestures to the **Angle snap** increment. Use **Undo** and **Redo** for design edits.
6. Step or play through the timeline. The cycle counter follows the configured cycle length. Independent discs use their own periods, and coupled discs follow their drivers. The analysis panel reports the combined rotation period, window state and transition frequencies, unchanged intervals, and simultaneous changes. Download the full sample trace and aggregate statistics as CSV files.

Import optional SVG, PNG, JPEG, or WebP underlays from **Document settings**. Reference nodes and links provide separate layout annotations.

## Couple discs

Select a disc and choose **Coupled rotation** in **Motion**. Choose its **Driving disc**, enter the signed ratio numerator and positive denominator, and set **Coupling direction**. A ratio of 2/3 gives the follower 240° of displacement for each 360° the driver moves. A negative numerator reverses motion, and **Opposite** reverses it again. The **Initial angular offset** sets the follower orientation when driver displacement is zero.

Drag the rotation handle to turn a disc continuously through multiple revolutions. Dragging a coupled disc also turns its independent driver and any connected followers. Set **Manual rotation** on an independent driver to enter its accumulated offset precisely. That offset applies at every timeline step, so stepping, playing, and analyzing use the same pose. The position readout shows each revolution period and the effective ratio to the independent driver for a chain.

## Save and export

Use **Save JSON** and **Open JSON** for complete documents. The editor migrates v1 and v2 files to the current schema. Enable **Autosave** to keep one document in the current browser profile. Download JSON for a portable copy.

Use **Export SVG** for the selected component or the visible composition. SVG page units and viewBox coordinates map 1:1 to millimeters. Separate groups hold artwork, cutting outlines, alignment marks, and optional references. A component uses its initial orientation and can extend its background by the chosen bleed. The composition uses the current step and any manual rotation. PNG, JPEG, and WebP references remain embedded raster images when included in an SVG.

Before cutting, print at actual size, measure the 10 mm calibration bar, and inspect every contour, especially overlapping windows or windows that cross the disc edge. Test fit with a physical prototype.

## Verification

```sh
npm run check
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

See [requirements and limits](docs/requirements.md) and [technical architecture](docs/architecture.md).
