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

## Physical assembly and editing

- Dimensions are in millimeters, with shared origins, positive X to the right, and positive Y downward. Angles increase clockwise from twelve o'clock.
- Clear substrate transmits lower artwork. Opaque substrate and printed ink occlude in stack order. Independent substrate and ink opacity model paint and material coverage. Overall layer opacity adjusts the combined sheet. The cross-section illustrates thickness and spacing with a magnified vertical scale.
- Named patterns define equal or variable segment sweeps, colors, and multiple labeled values and symbols. Tracks reference patterns and set independent radii, widths, and phases. Equal-width layouts preview inner and outer clearances and an optional gap before creating or redistributing tracks. Per-disc redistribution preserves radial order, stacking order, IDs, patterns, and phase. A fitted diameter is twice the outermost track edge plus the requested radial clearance, subject to the canvas limit, the 10 mm minimum diameter, and safe cover geometry. Cross-layer distribution assigns one shared annulus to selected tracks in alternating, grouped, or custom radial order. It retains layer ownership, checks unselected tracks, and enlarges discs only with explicit permission.
- A full-width horizontal segment workspace supports single-cell changes, keyboard navigation, row paste and copy, selection, and independent color operations. A shared scope applies to replacement, paste, and copy. The detailed editor edits the same underlying pattern. Blank CSV/tab cells and `_` represent null values. Validation errors leave the document intact.
- Segment text follows an SVG arc. Tracks offer object-following, screen-upright, inward, and outward orientation, plus a fixed upright reference pose. Window, group, and node labels use the same radial convention. Long or narrow track labels are sized to the available span and flagged when they fall below the readability threshold.
- A track can print at segment centers or on an independently phased angular grid. The grid samples sector content clockwise with deterministic gaps and boundaries. A fixed font size uses millimeters in preview and 1:1 SVG output. Layout warnings identify potential overlap and overflow.
- Stationary covers can contain standalone apertures or apertures linked to a labeled display group. A group's transform moves and rotates its member apertures together. A target layer or track supplies diagnostic intent. The renderer and analysis use the real stack.
- Display groups can print up to four independently colored, spaced outlines within the nominal frame. Printed borders and labels are clipped at apertures. Reference graphs support individual node styles, colored directed edges, and laterally separated reciprocal arrows. The graph remains an optional assembly annotation.
- Windows, display groups, and reference nodes can independently suppress their printed names. The checkbox preserves names and orientation in the document and does not change the apertures, track values, or other objects’ labels.
- The editor supports assembled, outlined construction, exploded, and isolated views. It reports aperture overlap, apertures beyond the sheet or group outline, intended tracks outside the read area, visible adjacent tracks, ambiguity, and occlusion.
- Indexed sheets advance one detent per timeline step in their configured direction. Manual integer offsets set individual actual indices, with mismatch relative to the expected index. Dragging previews continuous motion and settles to the nearest detent on release.
- Analysis separates exposed segment identities from readable printed fields. It compares values at sampled stops, reports simultaneous changes and unchanged durations, and compares repeated sequences and change cadences at small lags.
- Placement assistance ranks readable nearby poses and selected print phases for a chosen interval. Optional target substitutions evaluate alternative bands in the same real assembly. Every returned option must remain clear at all sampled stops. Apply a placement through ordinary undoable editing.
- Component exports keep clear space unpainted, use 1:1 millimeter units, and separate printable artwork from the cutting contours and optional alignment guides.

## Limits

Documents support 30 layers, 20 tracks per layer, 360 segments per track, 30 windows per stationary layer, and eight reference images of up to 2 MB per import. Analysis supports 5,000 time samples and 15,000 window observations per run. Local autosave capacity depends on the browser. Ratio terms are bounded to 1,000,000 in magnitude, and independent manual offsets to ±1,000,000,000°.

Window masks and cutting paths use exact SVG circles, lines, and arcs. Analysis approximates arcs with chords to a maximum sagitta of 0.02 mm and ignores intersections at or below 0.000001 mm². Readability requires the estimated footprint of each text or symbol mark to fit and its font or symbol size to reach 1.2 mm. Font substitution, optical clarity, and print contrast require review on a physical sample.

Placement searches a bounded set of nearby positions, phases, and overlapping track assignments across at most 120 sampled stops. It evaluates the specified interval and cadence. Repetition and phase comparison in the analysis table are limited to 24 samples of lag and the first 40 windows with changing readable values.

Overlapping cuts retain individual contours. Inspect and resolve seams and overlap before making a prototype. Bleed adds page margin, and reference images remain separate from production geometry.
