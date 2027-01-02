# SIRENA v1 procedural assets (2D pilot only)

The model may select a parameterized asset scene as JSON. It does not write HTML, SVG, code or coordinates for individual parts.

```json
{
  "scenes": [
    {
      "layers": [
        {
          "type": "kit",
          "spec": {
            "version": 1,
            "duration": 5,
            "environment": {
              "preset": "waterfront",
              "palette": "storybook",
              "groundY": 0.79,
              "parallax": 0.7
            },
            "actors": [
              {
                "id": "lead",
                "family": "bicycle",
                "rider": "pelican",
                "motion": "ride",
                "size": 0.82,
                "x": 0.48,
                "toX": 0.53,
                "cadence": 1.15
              }
            ]
          }
        }
      ]
    }
  ],
  "continuity": "Short description of the actual scene"
}
```

The wrapper `type:kit` is proposed integration; standalone kit accepts only the inner `spec`. Call `resolveSirenaProceduralScene(spec,{width,height})` and validate returned scene with the existing renderer. Do not evaluate generated code. Strict fields only; unknown fields are rejected.

- Spec: `version:1` required; `duration` 2–8 seconds (default 5); `environment` required object and `actors` array 1–3 required.
- Environment: `preset` waterfront/forest/street/studio (default waterfront); `palette` storybook/daylight/dusk/mint (default storybook); `groundY` normalized 0.67–0.86 (default .79); `parallax` 0–1 (default .7).
- Actor required: unique ASCII id (1–24 letters/digits/_/-), family bird/bicycle. Bird: `variant` pelican/duck/gull (default pelican), `motion` stand/walk/fly (default stand). Bicycle: `rider` none/human/pelican/duck/gull (default none), `motion` park/ride (default ride).
- Actor appearance: palette preset string, inherited environment default, or object with optional `preset` and `body,wing,beak,outline,bike,shirt` exact #RRGGBB colors. Duck and gull have distinct default pigmentation unless overridden.
- Actor movement: `size` 0.25–0.86 of shorter frame dimension; `x,toX` 0.05–0.95 normalized; bounds must keep whole actor in frame. `cadence` 0.65–1.8s for one walking/pedaling loop; stationary park/stand cannot translate. `groundY` optional 0.67–0.86, within .10 of environment ground; fly must not specify groundY and can specify `flightY` 0.25–0.65 (default .41).
- Dimensions must be provided by local renderer (integer width/height 2–1920), not chosen by the model.

Kit preserves deterministic identity and art, pre-authored two-bone leg motion and pedals on the same crank, visible tire/foot contact, and safe local SVG. Environment tiles move at different rates. It is a limited 2D illustrated asset vocabulary rather than open-ended animation generation. Unsupported subjects/actions must fall back to ordinary scene planner with explicit limitations, never silently substitute a bird or bicycle. No automatic sound or text.

Reference MP4 is a hand-authored kit test using the existing SIRENA Canvas and native FFmpeg: 6.0s, 1080×1920, 30fps, 180 frames, silent. It is not proof of live model selection. Tests validate strict input, deterministic output, five actual rendered scene cases, visibility across keyframes, foot/pedal contact and ground position.


### Single ridden bicycle: shared contact distance clock

For exactly one bicycle with a supported rider and riding action, the actual painted tire radius (55 SVG units, scaled using the emitted layer width) and wheel period (pedal cadence / 1.30) define rolling distance. Screen actor drift and contact-plane scroll sum to the tire speed. The road/paving/near-ground pattern uses this distance clock with a bounded seamless repeat; landscape detail travels at a slower fraction selected by the existing parallax parameter. Parallax zero can leave distant scenery still, not turn a spinning tire into a sliding bike. When a proposed actor drift exceeds the available rolling distance, reject that unsupported placement. No new JSON fields, provider calls, extra effects, new actor identity or change to parked bicycles, other animals, multiple actor descriptors or generic raw scene paths.

The strict parser verifies actual wheel angle, root and road tile position tracks over 101 sample times including wraps. Tests also compare pedal/foot phase, component visibility and actual Canvas contact texture at its seam across aspect ratios. The motion is a stylized side-view contact-plane illusion, not a real-world physics/speed simulation. This is still one short illustrated bicycle ride, not arbitrary storytelling or production-level visual judgment.
