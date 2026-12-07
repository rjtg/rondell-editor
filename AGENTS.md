# Codex instructions

## Goal
Build a generic browser-based visual editor for concentric rotating discs, radial tracks, and stationary inspection windows. Use only repository documentation as product context.

## Confidentiality
This is a public repository. Do not copy or infer private project details from external conversations, files, or other repositories. Never commit application-specific maps, location names, routes, economy or game mechanics, private assets, secrets, or identifying datasets. All demos and fixtures must use generic labels (Disc A, Track 1, Window 1, Node A).

## Scope
An SVG-first, browser-only geometry and timeline editor; not a game engine, manufacturing CAD suite, or mechanical physics simulator. Independent rotation periods describe abstract kinematic motion; they are not validated gear ratios. Avoid suggesting that the visualization proves physical feasibility.

## Technology
Vite + vanilla TypeScript (strict). Native SVG for visual output. Separate pure geometry and validation from DOM UI. Small dependency footprint, no backend, accounts, telemetry, runtime network APIs, or private-data integrations. Imported JSON is untrusted: validate structure, never evaluate code, use textContent for labels, construct export SVG from safe geometric primitives.

## Working method
1. Read README.md and docs/requirements.md before implementation.
2. Keep changes incremental and tied to the described milestones.
3. Add deterministic tests for mathematical boundaries, schema validation, and serialization.
4. Run npm run check, npm test, and npm run build; report actual results.
5. Update documentation for behavior changes and explain remaining limitations.
6. Never commit node_modules, dist, secrets, or user-specific configuration.
7. For unclear domain semantics, implement generic configurable interfaces instead of inventing details.
