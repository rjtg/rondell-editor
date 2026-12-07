# Requirements

## Purpose

Provide a browser-based geometric and kinematic editor for concentric discs with independent and coupled rotation, configurable tracks, and stationary inspection windows. Examples and fixtures use generic labels and synthetic values. Mechanics, material tolerances, backend services, accounts, and synchronization are outside the scope.

## Milestones

| Milestone | Workflows |
| --- | --- |
| v0.1 | Preview a three-disc example with periods 24, 22, and 26; edit physical dimensions and phase; navigate discrete time; import and save JSON. |
| v0.2 | Build from a blank document; add, duplicate, delete, rename, and reorder layers; edit circular tracks and fixed inspection windows; control visibility, opacity, isolation, direct manipulation, snapping, alignment, and history. |
| v0.3 | Edit equal or variable segment values and styles; import reference images and add nodes and links; play across cycles; inspect target contents and analyze state changes; export CSV. |
| v0.4 | Produce 1:1 SVG component and composition exports with separate printable, cut, alignment, and optional reference groups; use adjustable bleed and the calibration checklist. |

## Coupled rotation

- Each disc is stationary, independent, or driven by another rotating disc. A driver can have several followers, and a follower can itself be a driver. The editor prevents circular dependencies and rejects attempts to remove or make a driver stationary while it has followers.
- The transmission ratio is follower angular displacement divided by driver angular displacement. A signed numerator and positive denominator define an exact fraction. The same/opposite direction setting multiplies that fraction by +1/−1. The initial angular offset is the follower's orientation at zero displacement.
- A manual drag adds unwrapped rotation to the independent driver. Dragging a follower applies the inverse effective ratio to turn the driver. Numerical manual rotation on the driver and optional angular snapping support precise positioning. The timeline step remains fixed during the drag. Manual offsets carry across timeline steps, playback, window inspection, and analysis.
- A disc's effective period measures steps per revolution and can be fractional. The combined repetition period is the smallest positive whole number of steps after which all layers return to their starting orientations, including hidden discs. Both use exact rational rates.

## Physical and temporal conventions

- Dimensions are in millimeters. Discs share the origin. Positive X is right and positive Y is down.
- Angles are clockwise from twelve o'clock. Phase is independent of track start angles and all segment sweeps.
- A layer's place in the stack controls occlusion. Windows belong to stationary layers and use fixed positions relative to the origin. Their target must be another layer and should sit below the cover.
- The timeline spans nonnegative safe integer steps. A design cycle groups steps for navigation and display.
- Combined window states use stable segment identities. Matching labels or values on two different segments still count as separate states. A transition compares consecutive samples at the chosen cadence. An unchanged interval spans two or more successive samples with the same combined state.

## Limits

Documents support 30 layers, 20 tracks per layer, 360 segments per track, 30 windows per stationary layer, and eight reference images of up to 2 MB per import. Analysis supports 5,000 time samples and 15,000 window observations per run. Local autosave capacity depends on the browser. Ratio terms are bounded to 1,000,000 in magnitude, and independent manual offsets to ±1,000,000,000°.

Window masks and cutting paths use exact SVG circles, lines, and arcs. Analysis approximates arcs with chords to a maximum sagitta of 0.02 mm and ignores intersections at or below 0.000001 mm². Tangencies and features at the tolerance scale require visual inspection. Analysis concerns the geometric areas occupied by the segment and its background and treats translucent overlaps as blended. Reference images and annotations are independent of inspection coverage.

Cut paths follow each component's geometry. Windows that overlap or extend past the edge still have individual contours in the cutting group. Inspect and resolve those contours before production. Composition bleed adds page margin. Component bleed also extends the printable background beyond the nominal disc diameter. A component's window interiors remain printable until cut. Fonts remain SVG text and are subject to font substitution by external tools.
