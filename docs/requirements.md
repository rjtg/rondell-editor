# Requirements

## Purpose
Interactive 2D browser editor for concentric discs rotating about a shared center, arbitrary radial tracks, and stationary inspection windows. Users explore geometric layouts and discrete-time rotational patterns before creating physical models.

## Non-goals
No domain-specific application data, gameplay, map or economic logic. No tooth-level gear design, friction, torque, manufacturing tolerances, or claim of mechanical feasibility. No backend, accounts, telemetry, or synchronization.

## Model
- Versioned JSON document; editable canvas diameter in millimeters.
- Discs: stable ID, name, diameter (mm), period (positive integer steps per full turn), initial angle (degrees), direction (+1 clockwise, -1 counterclockwise), visibility.
- Configurable timeline: steps per cycle and nonnegative integer current step.
- Zero degrees at 12 o'clock; angles increase clockwise.
- Disc rotation is angle = initial angle + direction * 360 * step / period (modulo 360). Each period is independent.
- Later: radial tracks, independently styled segments and editable stationary windows with angle/radius constraints.

## v0.1 acceptance
- SVG preview with concentric discs and division marks.
- Editable disc diameter/period/phase/direction/visibility.
- Editable canvas diameter and timeline cycle length; previous/next/jump navigation.
- Three abstract sample discs with periods 24/22/26 steps.
- Validated JSON import/export and viewport SVG preview export.
- Usable on desktop/mobile; labelled inputs; clear error feedback.
- Unit tests cover wraparound, reverse rotation, nonmatching cycles, invalid data.
- Preview SVG export is **not** dimensionally calibrated for fabrication.

## Future milestones
### v0.2
Add/delete/reorder discs and circular tracks, add/delete/edit fixed inspection windows (start angle, sweep, inner/outer radius, target layer), interaction handles and numeric precision, clipping and layering, undo/redo.
### v0.3
Generic optional SVG underlays and user-defined nodes/links, editable visual segment values, time playback, state change summaries, export of generic statistics.
### v0.4
Calibrated 1:1 SVG exports with millimeter coordinates, separate production/reference layers, alignment indicators, configurable bleed and verification checklist. Physical prototype remains necessary to validate fit.

## Constraints
All defaults and examples must remain abstract. Export JSON must have a stable schema and imports must validate bounds. No design-specific assets or diagrams bundled with the app.
