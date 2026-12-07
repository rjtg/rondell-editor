# Architecture

## Stack
Vite, vanilla TypeScript, DOM controls, native SVG. No backend.

## Modules
- src/model.ts: versioned model, defaults, validation.
- src/geometry.ts: pure angle and coordinate calculations.
- src/render.ts: safe SVG preview generation.
- src/main.ts: UI and browser file operations.
- src/style.css: responsive styling.
- src/*.test.ts: unit tests.

## Coordinates
Angles in degrees: zero at top, clockwise positive. The physical model uses millimeters; the preview uses SVG viewport units scaled independently. Do not infer printing scale from the preview.

## Schema example
```json
{
  "schemaVersion": 1,
  "canvasDiameterMm": 400,
  "stepsPerCycle": 24,
  "currentStep": 0,
  "discs": [
    {
      "id": "disc-a",
      "name": "Disc A",
      "diameterMm": 360,
      "periodSteps": 24,
      "initialAngleDeg": 0,
      "direction": 1,
      "visible": true
    }
  ]
}
```

JSON imports are treated as untrusted data. The renderer creates element/attribute nodes, with labels inserted as text; it must not embed arbitrary markup or evaluate imported data.
