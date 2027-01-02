# Explicit two-action interface draft

This optional route is for App Promos and SaaS / Keynote Motion, 5–8 seconds, with exactly five literal quoted phrases in role order. English and Russian example inputs:

- `Screen “Choose a plan”, tap “Basic”, screen “Review”, tap “Confirm”, result “Done”.`
- `Экран «Выбрать задачу», нажми «Далее», экран «Проверка», нажми «Сохранить», результат «Сохранено».`

The existing generic route remains for unrelated, longer, attached-reference and nonmatching requests. The preflight rejects unreadable explicit copy before any model request. It estimates reading holds from characters and words, reserves an initial 0.20 seconds and two 0.38-second transitions, and gives the last result at least 1.15 seconds of readable hold. No invented labels or repeated narration captions.

The selected model returns one compact descriptor preserving the five strings verbatim. It chooses contrasting palette, phone or panel/split layout (according to style), card or stack composition, slide or rise transitions, and balanced or result-focused timing. The local Canvas engine draws one consistent original mock surface. Each button has a real visible tap target, then its own outgoing state, then the next state. The final state is neutral rather than an unrequested success claim.

Validation checks literal text and roles, text fit as whole words, reading holds, contrast, stage visibility and exclusivity, actual target geometry and frame bounds. A failed descriptor uses the existing bounded retry; an impossible prompt uses zero model requests. This is a short motion-design mockup, not an implemented application or a claim about its features. Full typography/art judgment and live provider quality remain unverified.

Tests: `node --test tests/interface-flow.unit.mjs` (144 combinations, plus strict negatives); Playwright `tests/interface-flow.spec.js` (actual browser and mocked model, sampled Canvas frames). Also run existing `tests/interface-compact.spec.js` and `tests/kinetic-sequence.spec.js` alongside the feature test. No real provider or final video encode is needed for these tests.
