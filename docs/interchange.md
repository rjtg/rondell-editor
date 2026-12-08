# JSON interchange notes

The editor opens and saves JSON through **Open JSON** and **Save JSON**. The current document version is `schemaVersion: 5`. The importer also migrates versions 1–4. To change the label orientation externally, start with an exported document and set the property on the desired physical track.

## Track label orientation

`discs[].tracks[].labelOrientation` is an optional string. Angles are in degrees clockwise from twelve o'clock, with each track centered on its disc.

| Value | Meaning |
| --- | --- |
| `follow` | Clockwise lettering along the track. This is the default when the property is omitted. |
| `upright` | Chooses the direction of each label at the disc's initial angle to keep it upright at that reference pose. |
| `outward` | Counterclockwise lettering along the local arc. Glyph tops face the center and glyph bottoms face the outer circumference. Multiple fields read from inner to outer radius when viewed from the rim. |

Example track in a v5 document, with `pattern-a` referring to an existing entry in `patterns`.

```json
{
  "id": "track-a",
  "name": "Track A",
  "radiusMm": 80,
  "widthMm": 20,
  "startDeg": -45,
  "stroke": "#273542",
  "patternId": "pattern-a",
  "labelOrientation": "outward"
}
```

All three modes rotate rigidly with the artwork. Outward mode keeps the same disc-local direction when you change the initial angle. Individual SVG exports use the initial disc angle, while the assembled export uses the current pose.
