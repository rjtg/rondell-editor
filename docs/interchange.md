# JSON interchange format

Rondell Editor saves complete designs as JSON. New files use `"schemaVersion": 6`. Use **Open JSON** to open a file from an external tool and **Save JSON** to download the canonical document. Import and export run in the browser.

- [Version 6 JSON Schema](https://rjtg.github.io/rondell-editor/interchange/v6.schema.json) checks field names, types, enum values, and fixed bounds.
- [Minimal design](https://rjtg.github.io/rondell-editor/interchange/minimal.json) uses defaults to create a disc, one track, and a six-value pattern.
- [Multilayer design](https://rjtg.github.io/rondell-editor/interchange/assembly.json) demonstrates clear substrates, coupling, radial labels, aperture groups and borders, graph styling, and a reference image. It is also available as **8. Label, border, and graph styling** under **Built-in example**.
- [Pattern bundle](https://rjtg.github.io/rondell-editor/interchange/patterns.json) adds reusable patterns to an existing design.

Choose stable IDs, build patterns first, assign them to tracks using `patternId`, then add the remaining layers and objects. Validate the JSON against the schema and open it in the editor. The importer also validates reference integrity, uniqueness of IDs, rotation cycles, and dimensions relative to the design. Errors identify the affected collection, item, or field. If validation fails, the open design stays intact.

An asterisk (*) marks a required property. Other properties can be omitted. Defaults below apply to version 6. The editor expands authoring defaults on save. Colors are strings in `#RRGGBB` format.

## Coordinates and references

- Lengths are in millimeters, with a shared origin at the assembly center. Positive X points right and positive Y points down.
- Bearings increase clockwise from twelve o'clock. Rotation and offset angles are also clockwise when positive. A grouped window's position and angle are relative to its group. Other positions use the assembly origin.
- IDs are strings of 1–48 letters, digits, hyphens, or underscores. They are unique within each collection. Track, group, and window IDs are scoped to their owning disc, segment IDs to their pattern, and field IDs to their segment. Display names do not need to be unique.
- The `discs` array is ordered from back to front. Tracks are drawn in array order. Segments are ordered clockwise starting at the track's `startDeg`. Patterns and nodes can be referenced by ID independently of array order.

## Document

| Property | Type and default |
| --- | --- |
| `schemaVersion`* | Integer, exactly 6. |
| `canvasDiameterMm` | Number, 20–2000. Default 400. |
| `stepsPerCycle` | Integer, 1–100,000. Default 24. |
| `stepUnit` | String, 1–24 characters. Default `"step"`. |
| `currentStep` | Nonnegative safe integer. Default 0. |
| `discs`, `patterns` | Arrays, up to 30 discs and 600 patterns. Default empty. |
| `references`, `nodes`, `links` | Arrays, up to 8 images, 100 nodes, and 200 links. Default empty. |
| `recentColors` | Array of up to 16 palette colors. Default empty. |

## Discs and rotation

| Property | Type and default |
| --- | --- |
| `id`*, `name`* | ID and display name. Names are 1–80 characters. |
| `diameterMm`* | Number, at least 10 and at most the canvas diameter. |
| `initialAngleDeg` | Artwork angle at zero displacement. Default 0. |
| `visible` | Boolean. Default true. |
| `color` | Substrate color. Default `#dce4e6`. |
| `substrate` | `"opaque"` or `"transparent"`. Default opaque. |
| `opacity`, `substrateOpacity`, `inkOpacity` | Numbers from 0 to 1. Default 1. |
| `thicknessMm`, `spacingMm` | Thickness and gap below this disc. Defaults 0.5 and 0, respectively. |
| `rotation` | Rotation object. Default independent motion with period 24. |
| `tracks`, `groups`, `windows` | Arrays, up to 20 tracks, 30 groups, and 30 windows per disc. Default empty. Groups and windows require a stationary disc. |

A rotation object has a required `mode`. Direction is `1` or `-1` and defaults to `1` where present.

| `mode` | Other properties |
| --- | --- |
| `stationary` | None. The disc's printed tracks stay at their initial angle. |
| `independent` | `periodSteps` is an integer from 1 to 100,000 (default 24). `direction` sets clockwise or counterclockwise motion. `manualAngleDeg` is an accumulated angle within ±1,000,000,000° (default 0). |
| `indexed` | `detents`* is an integer from 2 to 360. `indexOffset` is a signed safe integer (default 0). `direction` controls the order of the detents. |
| `coupled` | `driverId`* identifies a different rotating disc. `numerator`* is a signed nonzero integer within ±1,000,000 and `denominator`* is a positive integer up to 1,000,000. Follower displacement is driver displacement × numerator ÷ denominator × `direction`. Chains are supported. Cycles are rejected. |

## Patterns, segments and tracks

A pattern has `id`*, `name`*, `segments`* (1–360 objects) and `uniform` (boolean, default true). Uniform patterns divide the circle equally. A variable pattern needs an explicit `sweepDeg` on every segment, between 0.001° and 360°. Its total can be less than 360° to leave an unprinted gap.

A segment has `id`*, `value` (number within the safe integer range, or null; default null), `color` (defaults to the repeating editor palette), `text` (0–100 characters, default empty), `symbol` (default `"none"`), `fields` (default empty), and `sweepDeg` (default 30 for a uniform pattern, where the actual sweep is computed). Supported symbols are `none`, `circle`, `square`, `triangle`, and `diamond`. A segment can have eight extra fields. Each has `id`*, `label` (0–40 characters), `value` (0–60 characters, string), and `symbol`. Field strings default to empty and the symbol defaults to `"none"`.

For consecutive values and optional colors, author one object per position. Repeated and negative values and zero are valid. A blank value is `null`. For example:

```json
[
  { "id": "s1", "value": 1 },
  { "id": "s2", "value": 1, "color": "#c5e0e7" },
  { "id": "s3", "value": -2 },
  { "id": "s4", "value": null }
]
```

A track has `id`*, `name`*, `patternId`*, `radiusMm`*, `widthMm`*, `startDeg` (default 0), `stroke` (lettering color, default `#273542`) and `labelOrientation` (default `"follow"`). The track extends by half its width on either side of the center radius and must fit the disc. Several tracks can share a pattern.

Optional `labelPlacement` and `labelFont` objects set how that track prints. If omitted, the appearance stays segment-centered and automatically sized.

| Property | Mode and fields |
| --- | --- |
| `labelPlacement` | `{"mode":"segment"}` places one label block at each sector center. `{"mode":"grid","count":24,"phaseDeg":-10}` spaces labels at `360 / count` degrees. `count` is an integer from 1 to 360 (default 12). `phaseDeg` is measured clockwise from the track's `startDeg`, within ±36,000° (default 0). Shifting by a full pitch gives the same positions. |
| `labelFont` | `{"mode":"auto"}` fits text and symbols to the allotted space. `{"mode":"fixed","sizeMm":3.2}` sets the SVG em size in millimeters, from 0.2 to 50 (default 3). The glyph height varies by character and font. Extra rows and symbols scale with the chosen em size, even if they exceed the available space. |

At a grid position exactly on a boundary, the clockwise sector supplies the content. The zero-angle seam repeats that rule, and grid positions in unfilled gaps print nothing. Printed copies leave the underlying colors, data segments, and rotation intact. Window simulation reports a field once when several copies of that field in the same sector are readable. The fixed-size SVG text retains its chosen size. Very long text that exceeds a full circumference can be clipped by the text path, and print size assumes 1:1 output.

## Window groups and windows

A display group has `id`*, `name`*, `widthMm`*, `heightMm`*, `xMm`, `yMm`, `angleDeg` (all three default 0), and `labelOrientation` (default `"follow"`). Its optional `borders` list contains one to four entries ordered from the outer edge inward. Each entry has `color`* and `widthMm`* (0.01–100). The gap between stroke edges is `borderSpacingMm` (default 0.6). The combined strokes and gaps must fit inside half of the shorter group dimension. Omission of `borders` preserves the legacy centered 0.5 mm outline in `#273542`. All group artwork is masked at the physical apertures.

A window has `id`*, `name`*, `shape`*, `xMm`, `yMm`, and `angleDeg` (all three default 0). `groupId` links to a group on the same stationary disc. Its coordinates are then local to that group. `targetId` refers to another disc, and `targetTrackId` refers to a track on that disc. Omit those references to inspect the actual stack. Targeting supplies diagnostic intent and leaves visibility up to the physical layers. Window `labelOrientation` defaults to `"follow"`.

Windows, display groups, and reference nodes each accept an optional boolean `showLabel`. It defaults to `true`, including in older files that omit it. Set it to `false` to omit the name from preview and print artwork while retaining the internal name, orientation, and object styling. A window's aperture still shows the underlying values, and its name is still used in simulation readouts. To keep a window name hidden in a file that previously omitted `labelOrientation`, set `"showLabel": false`.

| `shape.kind`* | Required shape properties |
| --- | --- |
| `rectangle` | `widthMm` and `heightMm` centered on the window position. |
| `circle` | `radiusMm` centered on the window position. |
| `sector` | `innerMm`, `outerMm`, and `sweepDeg`. Radii are measured from the window position and the sector starts at the window angle. |

## Label orientation

| Value | Meaning |
| --- | --- |
| `follow` | Follows the object's local orientation. Track lettering follows the clockwise arc. Object rotation and text orientation are separately editable. |
| `upright` | Keeps flat labels aligned to the screen or export page. Curved labels choose their tangent direction at the current pose for upright reading. |
| `outward` | Tangential, with glyph bottoms facing the rim. On tracks, field rows proceed from the inner radius outward. |
| `inward` | Tangential, with glyph bottoms facing the center. On tracks, field rows proceed inward. |
| `upright-initial` | Track-only mode. Fixes the curved reading direction using the initial disc pose, then rotates rigidly with the artwork. This preserves the appearance of version 5 files using `upright`. |

Inward and outward track lettering rotate rigidly without automatic flips. Radial object labels use their final anchor in disc or assembly coordinates after placement and parent transforms. A label whose anchor is exactly at the center uses a horizontal baseline. Component exports use the initial track angle and composition exports use the current pose. Window geometry stays fixed on a stationary cover.

## Reference images and graph

A reference image has `id`*, `name`*, `type`* (`image/svg+xml`, `image/png`, `image/jpeg`, or `image/webp`), `data`* (base64 payload without a data URL prefix), `widthMm`*, and `heightMm`*. `xMm` and `yMm` specify the center and default to 0. `opacity` defaults to 0.6, and `visible` defaults to true.

A node has `id`*, `name`*, `xMm`, `yMm` (default 0), `labelOrientation` (default `"upright"`), `fill` (default `#0c6788`), and optional `outline` color. Omit `outline` for the legacy solid node.

A link has `id`*, `from`*, `to`* (two distinct node IDs), `directed` (boolean, default false), and `color` (default `#0c6788`). A directed link points from `from` to `to`. Opposite directed links are drawn on separate sides of the centerline and stop at the node boundaries. Coincident nodes or directed endpoints without room for a visible shaft can hide arrows. References are optional in SVG export and do not participate in window analysis.

## Importing reusable patterns

Open **Document settings → Pattern library → Import patterns** and choose a JSON object with exactly `schemaVersion` and a nonempty `patterns` array. Use the same pattern definitions as a complete design. The schema's `#/$defs/patternBundle` fragment describes this scoped format. New patterns are added in one undoable edit. IDs that already exist in the design cause the import to fail. Assign the imported pattern using **Shared pattern** on an existing track or add a new track from the library.

## Versioning

The editor opens versions 1–5 and migrates them to version 6. Save a copy if an older tool still needs the old version. Version 6 rejects unknown properties so that spelling errors or unsupported settings do not disappear on save. A future format that changes semantics or required structure should introduce a new schema version. The current schema is for structural validation. The editor remains the source of truth for cross-references, physical fit, SVG rendering, and exact rotation dependencies.
