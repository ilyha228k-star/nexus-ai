# Manual local HTML game diagnostic

In Workshop select a **saved** HTML file, then **Проверить игру**. Choose a 1280×720
or 390×844 test window and explicitly click Запустить. Unsaved drafts and stale
copies are refused; save or reopen the file yourself first. The diagnostic does
not alter the workspace, send content to a model, use an API key, or enable CDN
scripts. Closing/cancelling, edits, dependency changes, selecting another file,
leaving the view, and account changes discard the in-memory diagnostic.

The isolated iframe runs the existing Game Test bootstrap with zero simulated
game actions. It reports JS and console errors, detected layout warnings,
optional game-authored checks and AABB data, and an optional local screenshot.
The report is bounded and labelled as smoke diagnostics, **not proof of gameplay,
physical correctness, mobile device performance, or art quality**. The exact
JSON is expandable. Screen dimensions are browser emulation, not phone hardware.

Use only trusted HTML. The local resource CSP blocks network resource requests
and disables external CDNs and workers, but a browser sandbox is not a general
network firewall against malicious scripts (e.g. self-navigation). No model is
needed for this feature. Three.js or other dependencies must already be local
in the workspace; the manual test does not download them. Existing ordinary
preview behavior and explicit CDN setting are unchanged.

Tests: `tests/workspace-manual-game-check.spec.js` exercises real local JS,
CSP-blocked external resources, saved-state preservation, dirty/stale rejection,
cancellation, dependency/file/view/account invalidation, and 390/320px layout.
