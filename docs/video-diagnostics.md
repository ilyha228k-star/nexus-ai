# Optional local MP4 observations (no model call)

This helper is independent of the renderer, video job and visual-review pipeline. It neither generates media nor decides artistic/semantic quality. Input is the already-rendered MP4 Blob and optional active job AbortSignal. It returns `status: "sampled"` plus metrics/warnings, or `status: "unavailable"` with an honest reason and no observations. User cancellation rejects with the signal's reason. It never changes a file, rerenders, or consumes provider quota.

- Bounds: up to 100 MiB, 0.25–180 s, <=4096 per side and <=3840×2160 pixels; 3 sample locations on sub-second clips or 5 across the rest. Longest sampled canvas dimension <=96px, aspect retained, approximately 46,080 pixels maximum across 5 frames. Single 8s deadline shared across metadata and all seeks; browser scheduling can delay timers in background. No video playback, external URLs, frame capture callback or audio decoding claims. URL/decoder/canvas/listeners released in every exit.
- `frames` includes actual requested seek position returned by browser, RGB and luma variation and approximate luma edge magnitude. Time is the media position, not proof of unique physical frames.
- `almost_uniform`: sample luma σ≤1.8, RGB σ≤2.5 and mean luma edge≤0.6 (0–255 scale); flags very flat/possibly blank frames, not a certain blank-screen detector. Uniform colored backgrounds/fades may be intentional.
- `near_static`: all sample pairs have mean absolute RGB difference ≤2/255 and ≤1% pixels changing by at least 12/255 mean channel difference. Comparing all pairs catches gradual changes. Motion between sample locations can be missed; static graphic may be exactly intended. `very_dark`/ `very_bright` flag at least half the samples with mean luma <12/>243.
- Warnings never block valid MP4 output, change completion success, automatically retry a paid/free provider, or substitute for a visual reviewer. No semantic judgment (character coherence, scene composition, text/voice alignment or artistic taste) is made.

## Application integration
1. Load `./js/sirena-video-diagnostics.js?v=<content hash>` before `content-flow-video-job.js`. Keep existing container/duration/dimension/track validation authoritative.
2. Run exactly once per final **published** MP4; after the job's existing `job.final` plus actual artifact check, the UI reads the final local Blob using `sirenaLargeFileReadBlob(job.final.id, 32*1024*1024)` (actual file Blob, no base64). Larger files are preserved but skip the optional extra read. This covers single shot, concat, audio mux and fallback `publishDraft`; do not sample each segment or intermediate draft.
3. `const diagnostics = await diagnoseSirenaVideoBlob(file.blob, signal)` with the active signal, then verify job/session is still active before showing local output. If unavailable, show no claim of quality; skip on exception unrelated to cancellation, preserve video. Maintain cancellation behavior; do not apply a result to another account/chat.
4. Use a compact optional notice in the existing output detail panel, for example:
   - sampled without warnings: «Локальная проверка: просмотрено 5 выборочных кадров. Явных признаков однотонного или почти неподвижного видео в этих кадрах не найдено. Это не оценка художественного качества.»
   - almost_uniform: «В 3 из 5 выборочных кадров почти нет визуальных деталей. Это может быть заставка или пустой кадр; проверь видео.»
   - near_static: «Выбранные кадры почти одинаковые. Для статичного стиля это нормально; если ожидалось движение, проверь ролик.»
   - unavailable: «Автоматическая проверка кадров недоступна в этом браузере или для этого файла. Видео сохранено.»
   Do not label the whole movie blank or motionless; report sampled observations only. No auto-repair, no model calls.

## Tests and sources
`tests/video-diagnostics.spec.js`: pure pixel metrics, synthetic silent H264 fixture decoding, invalid/oversize file early rejection, actual abort during seek, cumulative deadline simulated after metadata and cleanup. Fixtures are original procedural colored rectangles authored with FFmpeg, 192×128, 12fps, 2s, 24 frames, no audio, 1.9–2.6 KB each; no external assets or music.

Actual local Chromium 158.0.8127.0 results, 6/6 PASS (including final-file one-time reporting and cancellation):
- motion: 5 samples; max mean RGB change 21.16/255, 18.75% changed; not near-static, no warnings.
- static graphic: 5 samples; max mean RGB change .2085/255, 0% changed; near-static warning only, nonuniform.
- uniform black: 5 samples, 5 almost uniform, mean luma 0, edges 0, near-static/dark warnings.
- Actual pre-abort and seek abort, URL and canvas release, and deterministic total 8s deadline (metadata 3.5s leaves 4.5s to seek) verified. No real model/provider/Firebase calls. No claim of mobile rendering/decoding performance until actual devices.

Primary browser references:
- https://developer.mozilla.org/en-US/docs/Web/API/CanvasRenderingContext2D/drawImage
- https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/seeked_event
- https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/readyState
- https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/load
- https://developer.mozilla.org/en-US/docs/Web/API/URL/revokeObjectURL_static
