# Physical assembly implementation report

This report maps [Issue #2](https://github.com/rjtg/rondell-editor/issues/2) to the editor controls, implementation, and verification.

| Requirement | Implementation | Evidence |
| --- | --- | --- |
| Transparent and opaque sheets, independent ink, true occlusion, thickness and spacing | Physical layer properties, separate SVG material and ink groups, front-to-back region inspection, illustrated cross-section | Equal-diameter unit fixture checks substrate, opaque print, translucent print, and invisible ink. Chromium samples actual SVG colors through clear areas. Cross-section unit tests check cumulative dimensions. |
| Reusable patterns and interleaved instances | Pattern library and per-track pattern references, widths, radii, phase, sector sweeps, and multi-field segment marks | Example 3 shares one six-sector pattern across two tracks. Unit tests edit the shared data and distinguish repeated values from sector changes. |
| Composite apertures and editing | Group-local aperture transforms, common label and outline, group and aperture handles, Cartesian and polar values, target-track fitting, separate assembly views | Example 2 reads two labeled values and a symbol. Unit tests rotate the group and detect a distant track. Chromium moves the group, undoes the edit, and checks construction and exploded views. |
| Explicit coupling and manual indexing | Shared rational solver, signed transmission, accumulated drag, optional angular snap, exact timeline phase, synchronized detents and per-sheet offsets | Existing coupling tests include cycle rejection and multi-turn continuity. Examples 4 and 5 verify exact displacement, equivalent manual and timeline states, 8/9/10 detents, index mismatch, and stop readability. |
| Visible value analysis and placement | Physical cutout tracing, separate segment and value signatures, cadence comparisons, objective-ranked candidate search with optional target substitutions | Examples 3 and 6 cover value transitions, repeated sequences, clear candidates, and rejection of an obstructing upper print. Chromium runs the analysis worker and applies a placement. |
| Persistence and 1:1 component output | Schema v4 migration, transactional edits, stable references, physical SVG output in separate printable and cut groups | All six examples round-trip through validated JSON. Chromium reopens designs, checks production SVG dimensions and aperture contours, and samples transparent artwork pixels. |
| Browser-only and Pages compatibility | Existing Vite relative assets and worker bundles, static deployment, no additional dependencies | Production build and Chromium run under the Pages project subpath. The repository workflow deploys a verified main build using the existing Pages setup. |

## Explore the examples

1. **Interleaved sheets**. Inspect the four rings from above, change Disc B to opaque, then restore transparency. Move its 30 mm track to 50 mm to create a diagnostic overlap.
2. **Composite display**. Select Cover and Display A. Its two apertures show the two labeled values and the symbol. Drag the group or edit its center to see a placement warning.
3. **Repeated values**. Analyze steps 0–12 at stride 1. Compare simultaneous segment crossings with simultaneous value changes. Disc A's two tracks share one library pattern and differ in radius and phase.
4. **Coupled motion**. Jump to step 24. Disc A completes one turn, Disc B advances 240°, and Disc C reverses by 270° to a displayed phase of 90°. Reset the step to zero and enter 360° as Disc A's manual rotation to compare.
5. **Indexed sheets**. Advance detents together, then advance one selected sheet independently. Its index mismatch appears beside the actual and expected stops. Use **Match timeline index** to restore the expected stop.
6. **Placement comparison**. Search Display A over steps 0–5 with the simultaneous-value objective. Compare Display B, where upper artwork blocks an intended target. Display C uses another combination of copies from the same pattern library. Inspect the result, apply a candidate, save and reopen the JSON, then export an individual layer.

## Limits

Readability is a geometric estimate using glyph and symbol bounds. Actual legibility depends on fonts, print contrast, and material clarity. Clear layers are idealized optically. Thickness and spacing are illustrative. Placement checks sampled stops with bounded candidate offsets, phases, and assignments. A rejected search only describes those candidates. Inspect exported contours and verify scale with a physical sample.
