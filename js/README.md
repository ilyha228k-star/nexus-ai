# SIRENA JavaScript architecture

This folder uses **classic browser scripts**, not ES modules. Scripts share the page's global scope and are loaded in the order declared in the root `index.html`.

## Rules for future changes

1. Put new behavior in a focused file under `js/`; keep `main.js` limited to shared app state, constants, and tiny core helpers.
2. Name files by domain and responsibility, for example `chat-attachment-encoding.js` or `workspace-file-operations.js`.
3. Add the script to `index.html` **after its dependencies and before its consumers**. Do not use `async` or `defer` for these ordered classic scripts.
4. Top-level `let` and `const` declarations share one global lexical scope. Avoid duplicate names across files.
5. A function may call a function declared by a later script only when the call happens after page initialization; avoid immediate top-level calls that depend on later files.
6. When changing a script, bump its query-string version in `index.html` to avoid stale browser caches.
7. Run the Playwright smoke workflow and verify the matching Cloudflare Pages deployment before calling a change complete.

## Module map

### Core and initialization
- `main.js` — shared application state and core helpers.
- `app-background-effects.js` — canvas background effects.
- `app-initialization-background.js` — application startup after feature scripts load.
- `app-storage-memory.js` — local settings, chats, notes, and memory persistence.
- `theme-settings.js`, `ui-view-navigation.js`, `ui-navigation-chat.js` — theme and view navigation.

### Authentication, cloud, and skills
- `skills-data.js` — built-in/custom skill data and skill persistence helpers.
- `firebase-auth-cloud-sync.js` — Firebase authentication and account UI.
- `firebase-cloud-workspace-sync.js` — cloud workspace synchronization.
- `skills-mcp-init.js` — skills UI and management.
- `plugins-catalog-ui.js` — plugin catalog UI.

### Chat
- `chat-request-context.js`, `chat-attachment-processing.js`, `chat-request-routing.js` — prepare and route requests.
- `chat-api-request.js`, `chat-api-response.js`, `chat-error-handling.js`, `chat-request-lifecycle.js` — network request lifecycle.
- `chat-streaming.js` — streamed responses.
- `chat-markdown-renderer.js`, `chat-artifact-rendering.js`, `chat-message-attachments.js`, `chat-response-details.js`, `chat-message-action-buttons.js`, `chat-message-rendering.js` — message presentation.
- `chat-composer-events.js`, `chat-session-navigation.js`, `chat-navigation-history.js`, `chat-quick-actions.js` — composer and chat navigation.

### Workspace and file handling
- `workspace-large-file-core.js` → `workspace-large-file-storage.js` → `workspace-large-file-ui.js` — large-file storage layers.
- `workspace-file-operations.js` → `workspace-files-markdown.js` — project file operations and UI.
- `workspace-archive-tools.js` — ZIP and generated artifacts.
- `workspace-game-test-bootstrap.js` → `workspace-game-testing.js` — isolated game test runtime and host runner.
- `text-normalization.js` — display-text normalization.

### Multi-AI and MCP
- `multi-ai-live-ui.js` — live team activity panel.
- `multi-ai-workspace-tools.js`, `multi-ai-media-tools.js` — local tool execution; media tools enforce staged Animations approvals.
- `multi-ai-tool-execution.js` — tool dispatcher.
- `multi-ai-live-session.js` — WebSocket session and final response.
- `mcp-connection-storage.js`, `mcp-api-client.js`, `mcp-hub-ui.js`, `mcp-hub-actions.js`, `mcp-hub.js` — MCP storage, transport, UI, actions, and startup.

### Media and Content Flow
- `sirena-ffmpeg-engine.js` → `sirena-three-scene-engine.js` → `sirena-video-renderer.js` / `sirena-ffmpeg-operations.js` — FFmpeg engine, structured Three.js scenes with 2D title overlays, multi-segment MP4 rendering and FFmpeg concat (up to 64 seconds) and mux_audio and mix_audio for voiceover, music and sound-effect tracks.
- `content-flow-catalog.js` → `content-flow-prompt-builder.js` → `content-flow-ui.js` — style catalog, prompt assembly, and Content Flow interface.
- `provider-integrations-media.js`, `provider-selection-ui.js` — provider and media integration UI.

### SIRENA ORIGIN
- `origin-model-training.js` → `origin-training-loop.js` — model state/UI and training loop.
- `origin-teacher-dataset.js` → `origin-teacher-mode.js` — Teacher Mode dataset state and generation.
- `origin-dataset-analytics.js` → `origin-dataset-chat.js` — dataset analytics and local model chat.
- `origin-engine.js` remains the separate Transformer engine.

## Dependency principle

Keep each module responsible for one domain layer: **data/state → service/operations → UI → orchestration**. Prefer adding a new focused module over appending unrelated behavior to an existing file. Split a file only when it contains distinct responsibilities; do not fragment a cohesive small feature just to reduce line count.
