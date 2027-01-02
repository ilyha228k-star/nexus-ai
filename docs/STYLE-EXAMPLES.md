# Contextual style examples

Each of the twelve existing styles has one exact short example. Select a style as before, then open the compact **Пример** disclosure next to its name. It shows the complete selectable prompt, the actual evidence level, and the recommended 5-second portrait Auto-quality settings. The panel is closed by default and does not request inference, prepare local geometry, fetch TTS/codec assets, or alter the composer. The four familiar quick-start chips are retained, but now refuse to overwrite a nonempty draft or change its style when files are attached.

**Вставить с этими настройками** is a separate explicit action, available only in the current Animations view, while idle, with an empty prompt and no references. It sets only the visible animation form (exact prompt, 5s, 9:16, Auto quality, audio off, captions off except the local Geo test, review off). It does not send, save history, attach anything, or change the global model. For experimental model choices the AI examples remain copy-only until the user selects Auto/Qwen manually. Geo is local, needs no AI, and explicitly describes straight-line distance rather than road directions. When insertion is unavailable, copy the exact example or select its text manually; current draft, media and settings are untouched. The panel closes on view/account/reset/run changes.

Evidence wording distinguishes:
- actual sampled local Canvas/Three.js frames with mocked model JSON (most examples);
- actual local native MP4 exports with mocked model response (Kinetic Typography and App Promos);
- local deterministic map without model inference (Geo);
- component-only motivational stick grammar on older builds. When the newer exact `sirenaStickProgressIntent` route exists and recognizes its Russian tower prompt, the UI uses that locally frame-tested example instead.

None of these statements guarantees a live provider response, general artistic quality, full-length generation, or availability of browser codecs. The examples are request starting points, not canned clips.

`tests/style-examples.unit.cjs` checks exact catalog/route intent contracts without a browser. `tests/style-examples.spec.js` checks the actual local form, all twelve descriptions/settings, explicit insertion, no provider/render/asset calls, copy-only, draft protection, route/scoping and 320px layout.
