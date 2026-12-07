# Rondell Editor

A generic, browser-based editor for concentric rotating discs, tracks, and inspection windows. The application is intended for geometric prototyping, timeline simulation, and eventual vector export. It contains no domain-specific scenario data.

## Quick start

Requires Node.js 22.12+ and npm.

```bash
npm install
npm run dev
```

Open the URL printed by Vite.

```bash
npm run check
npm run test
npm run build
```

## Current functionality (v0.1)

- SVG preview of concentric rings with segment markers.
- Editable disc diameter, period, initial angle, rotation direction, and visibility.
- Configurable timeline resolution, with previous/next step and jump controls.
- Save and load configurations as JSON files in the browser.
- Download the current SVG preview.
- No backend, accounts, or network APIs.

## Scope of future work

See [docs/requirements.md](docs/requirements.md) and [docs/architecture.md](docs/architecture.md). Future iterations add freely positioned inspection windows, editable track content, geometric validation, configurable overlays, simulation summaries, and calibrated vector export.

## Conventions

See [AGENTS.md](AGENTS.md) for Codex instructions. Keep example data abstract (Disc A/B/C, Segment 1, Track 1); never add actual use-case scenarios, location names, routes, economic rules, or proprietary reference material.

## Disclaimer

The SVG download in v0.1 is a viewport drawing, **not** a fabrication-ready 1:1 export. Accurate unit conversion, layers, and print calibration belong to a later milestone.
