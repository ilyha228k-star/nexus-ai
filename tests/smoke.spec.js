const { test, expect } = require("@playwright/test");

async function openApp(page) {
  const response = await page.goto("/", { waitUntil: "domcontentloaded", timeout: 30_000 });
  expect(response && response.status(), "SIRENA should return a successful HTTP response").toBeLessThan(400);
  await expect(page.locator("#chatView")).toBeVisible({ timeout: 15_000 });
  await expect(page.locator("#prompt")).toBeVisible();
  await expect(page.locator("#sendBtn")).toBeVisible();
}

test("Python Runner worker asset is available and input validation is enforced", async ({ page }) => {
  await openApp(page);
  const result = await page.evaluate(async () => {
    const response = await fetch("./js/python-worker.js");
    const source = await response.text();
    let validationError = "";
    try { await runSirenaPythonForAgent(""); } catch (error) { validationError = String(error.message || error); }
    return { status: response.status, workerReady: source.includes("loadPyodide") && source.includes("runPythonAsync"), validationError };
  });
  expect(result.status).toBe(200);
  expect(result.workerReady).toBe(true);
  expect(result.validationError).toContain("Некорректный Python-код");
});

test("app loads with the main chat composer", async ({ page }) => {
  await openApp(page);
  await expect(page).toHaveTitle("SIRENA AI");
  await expect(page.locator("#newChatBtn")).toBeVisible();
});

test("provider picker opens and exposes provider options", async ({ page }) => {
  await openApp(page);
  await page.locator("#providerTrigger").click();
  await expect(page.locator("#providerMenu")).toBeVisible();
  await expect(page.locator("#providerMenu .provider-item").first()).toBeAttached();
});

test("sidebar navigation switches between all primary workspaces", async ({ page }) => {
  await openApp(page);
  for (const viewId of ["toolsView", "extensionsView", "mcpHubView", "memoryView", "animationsView", "settingsView", "chatView"]) {
    const nav = page.locator('.nav-btn[data-view="' + viewId + '"]');
    await expect(nav).toBeVisible();
    await nav.click();
    await expect(page.locator("#" + viewId)).toHaveClass(/active/, { timeout: 5_000 });
    await expect(page.locator("#" + viewId)).toBeVisible();
  }
});

test("settings workspace opens and returns to chat", async ({ page }) => {
  await openApp(page);
  await page.locator('.nav-btn[data-view="settingsView"]').click();
  await expect(page.locator("#settingsView")).toBeVisible();
  await expect(page.locator("#settingsView h2")).toHaveText("Настройки");
  await page.locator('.nav-btn[data-view="chatView"]').click();
  await expect(page.locator("#chatView")).toBeVisible();
});

test("new chat resets the composer and exits Multi-AI mode", async ({ page }) => {
  test.setTimeout(30_000);
  await openApp(page);
  await page.locator("#prompt").fill("temporary text");
  await page.locator("#newChatBtn").click();
  await expect(page.locator("#prompt")).toHaveValue("");
  await expect(page.locator("#pageName")).toHaveText("Новый чат");
  await page.locator("#attachTrigger").click();
  await expect(page.locator("#attachPicker")).toHaveClass(/open/);
  await expect(page.locator("#multiAiOption")).toBeVisible();
  await page.locator("#multiAiOption").click();
  await expect(page.locator("body")).toHaveClass(/multi-ai-mode/, { timeout: 5_000 });
  await page.locator("#newChatSidebar").click();
  await expect(page.locator("body")).not.toHaveClass(/multi-ai-mode/);
  await expect(page.locator("#chatView")).toBeVisible();
  await expect(page.locator("#prompt")).toHaveValue("");
});

test("attachment menu opens and closes without leaving chat", async ({ page }) => {
  await openApp(page);
  await page.locator("#attachTrigger").click();
  await expect(page.locator("#attachPicker")).toHaveClass(/open/);
  await expect(page.locator("#addPhotoBtn")).toBeVisible();
  await expect(page.locator("#addFileBtn")).toBeVisible();
  await page.locator("#prompt").click();
  await expect(page.locator("#attachPicker")).not.toHaveClass(/open/);
});

test("Animations style library opens, filters, and selects a style", async ({ page }) => {
  await openApp(page);
  await page.locator('.nav-btn[data-view="animationsView"]').click();
  await expect(page.locator("#animationsView")).toBeVisible();
  await page.locator("#cfOpenStyles").click();
  await expect(page.locator("#cfStyleOverlay")).toBeVisible();
  await expect(page.locator("#cfStyleGrid .cf-style-card")).toHaveCount(31);
  await page.locator('#cfFilters [data-filter="3d"]').click();
  await expect(page.locator("#cfStyleGrid .cf-style-card").first()).toBeVisible();
  await page.locator("#cfStyleGrid .cf-style-card").first().click();
  await expect(page.locator("#cfStyleOverlay")).toBeHidden();
  await expect(page.locator("#cfSelected")).toBeVisible();
});

test("mobile layout keeps composer and primary controls inside the viewport", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openApp(page);
  const metrics = await page.evaluate(() => {
    const composer = document.querySelector(".composer").getBoundingClientRect();
    const prompt = document.querySelector("#prompt").getBoundingClientRect();
    const attach = document.querySelector("#attachTrigger").getBoundingClientRect();
    const send = document.querySelector("#sendBtn").getBoundingClientRect();
    return {
      viewportWidth: document.documentElement.clientWidth,
      documentWidth: document.documentElement.scrollWidth,
      composerLeft: composer.left,
      composerRight: composer.right,
      promptLeft: prompt.left,
      promptRight: prompt.right,
      attachRight: attach.right,
      sendLeft: send.left,
      composerBottom: composer.bottom,
      viewportHeight: window.innerHeight
    };
  });
  expect(metrics.documentWidth).toBeLessThanOrEqual(metrics.viewportWidth + 1);
  expect(metrics.composerLeft).toBeGreaterThanOrEqual(0);
  expect(metrics.composerRight).toBeLessThanOrEqual(metrics.viewportWidth + 1);
  expect(metrics.promptLeft).toBeGreaterThanOrEqual(metrics.attachRight - 1);
  expect(metrics.promptRight).toBeLessThanOrEqual(metrics.sendLeft + 1);
  expect(metrics.composerBottom).toBeLessThanOrEqual(metrics.viewportHeight + 1);
});

test("mobile navigation drawer opens and closes", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openApp(page);
  await page.locator("#menuBtn").click();
  await expect(page.locator("#sidebar")).toHaveClass(/open/);
  await page.locator('.nav-btn[data-view="settingsView"]').click();
  await expect(page.locator("#settingsView")).toBeVisible();
  await expect(page.locator("#sidebar")).not.toHaveClass(/open/);
});

test("Multi-AI live session completes and renders its final response", async ({ page }) => {
  await openApp(page);
  const result = await page.evaluate(async () => {
    const originalWebSocket = window.WebSocket;
    const originalAddMessage = window.addMessage;
    const originalPythonWarmup = window.ensureSirenaPythonWorker;
    let capturedMessage = null;

    class MockWebSocket {
      static OPEN = 1;
      constructor() {
        this.readyState = 1;
        queueMicrotask(() => this.onopen && this.onopen());
      }
      send(raw) {
        const message = JSON.parse(raw);
        if (message.type === "start") {
          queueMicrotask(() => this.onmessage && this.onmessage({
            data: JSON.stringify({ type: "complete", reply: "Multi-AI test response", provider: "mock" })
          }));
        }
      }
      close() { this.readyState = 3; }
    }

    window.WebSocket = MockWebSocket;
    window.addMessage = (...args) => { capturedMessage = args; };
    window.ensureSirenaPythonWorker = async () => true;
    try {
      const typing = document.createElement("div");
      typing.innerHTML = "<span>Thinking</span>";
      document.querySelector("#chat").appendChild(typing);
      const completed = await tryMultiAiLive({ messages: [] }, null, typing);
      return { completed, capturedMessage, panelCount: document.querySelectorAll(".multi-live-panel").length };
    } finally {
      window.WebSocket = originalWebSocket;
      window.addMessage = originalAddMessage;
      window.ensureSirenaPythonWorker = originalPythonWarmup;
    }
  });

  expect(result.completed).toBe(true);
  expect(result.capturedMessage).not.toBeNull();
  expect(result.capturedMessage[1]).toBe("Multi-AI test response");
  expect(result.panelCount).toBe(1);
});

test("ordinary chat falls back from unavailable streaming to the chat API", async ({ page }) => {
  await page.route("https://nexusaiapi.ilyha228k.workers.dev/chat-stream", route =>
    route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ error: "stream unavailable" }) })
  );
  await page.route("https://nexusaiapi.ilyha228k.workers.dev/chat", route =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, reply: "Mocked SIRENA reply", provider: "mock", model: "smoke-test" }) })
  );

  await openApp(page);
  await page.locator("#prompt").fill("Проверка обычного чата");
  await page.locator("#sendBtn").click();
  await expect(page.locator("#chat .message.user .bubble").last()).toContainText("Проверка обычного чата");
  await expect(page.locator("#chat .message.assistant .bubble").last()).toContainText("Mocked SIRENA reply", { timeout: 10_000 });
  await expect(page.locator("#sendBtn")).toHaveAttribute("aria-label", "Отправить");
  await page.locator("#newChatBtn").click();
  await expect(page.locator("#pageName")).toHaveText("Новый чат");
  await expect(page.locator("#chat")).toBeEmpty();
  const savedChat = page.locator("#chatHistory .history-item").filter({ hasText: "Проверка обычного чата" });
  await expect(savedChat).toBeVisible();
  await savedChat.click();
  await expect(page.locator("#chat .message.user .bubble").last()).toContainText("Проверка обычного чата");
  await expect(page.locator("#chat .message.assistant .bubble").last()).toContainText("Mocked SIRENA reply");
});

test("Multi-AI tool dispatcher executes Python and rejects unknown tools", async ({ page }) => {
  await openApp(page);
  const result = await page.evaluate(async () => {
    const originalRunner = window.runSirenaPythonForAgent;
    const calls = [];
    window.runSirenaPythonForAgent = async code => "python output: " + code;
    try {
      const context = {
        payload: {},
        feed: document.createElement("div"),
        state: document.createElement("span"),
        addEvent: (...args) => calls.push({ type: "event", args }),
        sendToolResult: (...args) => calls.push({ type: "result", args })
      };
      const handled = await handleMultiAiToolRequest({
        type: "tool_request", name: "python_execute", id: "py-test",
        agent: "Developer", arguments: { code: "print(2 + 2)" }
      }, context);
      const unsupported = await handleMultiAiToolRequest({
        type: "tool_request", name: "unknown_tool", id: "unknown-test", arguments: {}
      }, context);
      return { handled, unsupported, calls };
    } finally {
      window.runSirenaPythonForAgent = originalRunner;
    }
  });

  expect(result.handled).toBe(true);
  expect(result.unsupported).toBe(false);
  expect(result.calls.some(call => call.type === "result" && call.args[0] === "py-test" && call.args[1] === true && call.args[2].includes("python output"))).toBe(true);
});

test("3D video scene normalizer accepts structured geometry and camera motion", async ({ page }) => {
  await openApp(page);
  const result = await page.evaluate(() => {
    const normalized = normalizeSirenaThreeScene({
      duration: 3,
      environment: { skyColor: "#17243b", horizonColor: "#e3b17c", terrain: true, weather: "snow", weatherDensity: 120 },
      camera: { fromPosition: [0, 4, 12], toPosition: [3, 5, 9], fromTarget: [0, 1, 0], toTarget: [0, 1, 0], fov: 45 },
      objects: [{ type: "tree", position: [0, 0, 0], fromPosition: [0, 0, 0], toPosition: [2, 0, 0], color: "#35734b" }]
    });
    const plane = normalizeSirenaThreeScene({ duration: 1, objects: [{ type: "plane" }] }).objects[0];
    let rejectsUnsafeGeometry = false;
    try { normalizeSirenaThreeScene({ duration: 1, objects: [{ type: "arbitrary-code" }] }); }
    catch (_) { rejectsUnsafeGeometry = true; }
    return {
      normalized,
      planeRotation: plane.rotation[0],
      detectsThreeD: isSirenaThreeScene({ objects: [{ type: "box" }] }),
      keepsTwoDOnCanvas: !isSirenaThreeScene({ layers: [{ type: "text" }] }),
      rejectsUnsafeGeometry
    };
  });
  expect(result.normalized.objects).toHaveLength(1);
  expect(result.normalized.objects[0].type).toBe("tree");
  expect(result.normalized.objects[0].fromRotation).toBeNull();
  expect(result.normalized.camera.toPosition).toEqual([3, 5, 9]);
  expect(result.normalized.environment.weather).toBe("snow");
  expect(result.normalized.environment.horizonColor).toBe("#e3b17c");
  expect(result.planeRotation).toBeCloseTo(-Math.PI / 2);
  expect(result.detectsThreeD).toBe(true);
  expect(result.keepsTwoDOnCanvas).toBe(true);
  expect(result.rejectsUnsafeGeometry).toBe(true);
});

test("3D video render dispatches to Three.js and encodes an MP4", async ({ page }) => {
  await openApp(page);
  const result = await page.evaluate(async () => {
    const originalLoad = window.loadSirenaThree;
    const originalEnsure = window.ensureSirenaFFmpeg;
    const written = [];

    class Vector3 {
      set(x, y, z) { this.x = x; this.y = y; this.z = z; }
    }
    class Node3D {
      constructor() { this.children = []; this.position = new Vector3(); this.rotation = new Vector3(); this.scale = new Vector3(); }
      add(child) { this.children.push(child); }
      traverse(callback) { callback(this); this.children.forEach(child => child.traverse ? child.traverse(callback) : callback(child)); }
    }
    class Geometry { dispose() {} }
    class Material {
      constructor(options) { this.options = options; }
      clone() { return new Material(this.options); }
      dispose() {}
    }
    class Mesh extends Node3D {
      constructor(geometry, material) { super(); this.geometry = geometry; this.material = material; }
    }
    class DirectionalLight extends Node3D {
      constructor() { super(); this.shadow = { mapSize: new Vector3() }; this.target = new Node3D(); }
    }
    class Renderer {
      constructor() {
        this.domElement = document.createElement("canvas");
        this.domElement.toBlob = callback => callback(new Blob(["frame"], { type: "image/jpeg" }));
        this.shadowMap = {};
      }
      setPixelRatio() {}
      setSize() {}
      render() {}
      dispose() {}
      forceContextLoss() {}
    }
    class Camera extends Node3D { lookAt() {} }
    const THREE = {
      WebGLRenderer: Renderer, Scene: Node3D, Color: class { constructor(value) { this.value = value; } },
      Fog: class {}, MeshStandardMaterial: Material, ShaderMaterial: Material, BoxGeometry: Geometry, PlaneGeometry: Geometry,
      SphereGeometry: Geometry, BackSide: 2, Mesh, HemisphereLight: Node3D, DirectionalLight, PerspectiveCamera: Camera,
      PCFSoftShadowMap: 1, ACESFilmicToneMapping: 1, SRGBColorSpace: "srgb"
    };
    const engine = {
      on() {}, off() {},
      async writeFile(name, bytes) { written.push({ name, size: bytes.length }); },
      async exec() { return 0; },
      async readFile() { return new Uint8Array([1, 2, 3]); },
      async deleteFile() {}
    };
    window.loadSirenaThree = async () => THREE;
    window.ensureSirenaFFmpeg = async () => engine;
    try {
      let rejectsOversizedResolution = false;
      try {
        await runSirenaVideoRender({
          scenes: [{ duration: 0.5, objects: [{ type: "box" }] }],
          width: 1281, height: 320, fps: 12
        });
      } catch (_) { rejectsOversizedResolution = true; }
      const output = await runSirenaVideoRender({
        scenes: [{ duration: 0.5, environment: { skyColor: "#17243b", horizonColor: "#c18d69", terrain: false }, objects: [{ type: "box", position: [0, 0, 0] }], layers: [{ type: "text", text: "SIRENA", x: 0.5, y: 0.1, color: "#ffffff", fontSize: 32 }, { type: "circle", x: 0.5, y: 0.5, r: 0.08, color: "#ffcc88" }, { type: "rect", x: 0.5, y: 0.85, w: 0.6, h: 0.08, color: "#202a3a" }, { type: "line", x: 0.5, y: 0.9, w: 0.004, color: "#ffffff" }] }],
        width: 320, height: 320, fps: 12, filename: "sirena-3d-smoke.mp4"
      });
      return { name: output.name, frames: output.frames, bytes: output.bytes, writtenFrames: written.length, mime: output.blob.type, rejectsOversizedResolution };
    } finally {
      window.loadSirenaThree = originalLoad;
      window.ensureSirenaFFmpeg = originalEnsure;
    }
  });

  expect(result.name).toBe("sirena-3d-smoke.mp4");
  expect(result.frames).toBe(6);
  expect(result.writtenFrames).toBe(6);
  expect(result.bytes).toBe(3);
  expect(result.mime).toBe("video/mp4");
  expect(result.rejectsOversizedResolution).toBe(true);
});

test("Animations quality gate requires approval between style frame and animatic", async ({ page }) => {
  await openApp(page);
  const result = await page.evaluate(() => {
    const chatId = "smoke-animations-gate";
    const initial = { messages: [{ role: "user", content: "[SIRENA ANIMATIONS — CONTENT FLOW] Make a cinematic short." }] };
    const first = getSirenaAnimationsGate(initial, chatId);
    setSirenaAnimationsStage(first, "awaiting_style_approval");
    const waiting = getSirenaAnimationsGate(initial, chatId);
    const styleApproved = getSirenaAnimationsGate({
      messages: [{ role: "user", content: "Подтверждаю направление." }]
    }, chatId);
    const correction = getSirenaAnimationsGate({
      messages: [...initial.messages, { role: "assistant", content: "Style frame preview is ready." }, { role: "user", content: "Не утверждаю, измени освещение." }]
    }, chatId);
    const previewLimit = validateSirenaAnimationsRenderGate(first, { scenes: [{ duration: 2 }], width: 720, height: 1280, fps: 24 });
    const animaticLimit = validateSirenaAnimationsRenderGate(styleApproved, { scenes: [{ duration: 3 }], width: 540, height: 960, fps: 12 });
    setSirenaAnimationsStage(styleApproved, "final");
    const finalStage = getSirenaAnimationsGate({
      messages: [...initial.messages, { role: "assistant", content: "Animatic checked and ready." }, { role: "user", content: "Утверждаю, продолжай." }]
    }, chatId);
    const finalLimit = validateSirenaAnimationsRenderGate(finalStage, { scenes: [{ duration: 8 }], width: 720, height: 1280, fps: 24 });
    setSirenaAnimationsStage(finalStage, "complete");
    const completeStage = getSirenaAnimationsGate(initial, chatId);
    clearSirenaAnimationsStage(finalStage);
    return { first: first.stage, waiting: waiting.stage, styleApproved: styleApproved.stage, finalStage: finalStage.stage, completeStage: completeStage.stage, correction: correction.stage, previewBlocked: Boolean(previewLimit), animaticAllowed: !animaticLimit, finalAllowed: !finalLimit };
  });
  expect(result.first).toBe("style_preview");
  expect(result.waiting).toBe("awaiting_style_approval");
  expect(result.styleApproved).toBe("animatic");
  expect(result.finalStage).toBe("final");
  expect(result.correction).toBe("awaiting_style_approval");
  expect(result.previewBlocked).toBe(true);
  expect(result.animaticAllowed).toBe(true);
  expect(result.finalAllowed).toBe(true);
  expect(result.completeStage).toBe("complete");
});

test("Multi-AI media artifacts appear as playable videos outside the hidden thinking panel", async ({ page }) => {
  await openApp(page);
  const result = await page.evaluate(() => {
    const { panel, addArtifact } = createMultiAiLivePanel(null);
    const url = URL.createObjectURL(new Blob(["demo"], { type: "video/mp4" }));
    const card = addArtifact("Style frame preview", "preview.mp4", url, "preview.mp4", "video/mp4");
    return {
      panelHidden: panel.hidden,
      videoControls: Boolean(card.querySelector("video")?.controls),
      videoInline: Boolean(card.querySelector("video")?.playsInline),
      downloadName: card.querySelector("a")?.download,
      cardVisible: Boolean(card.isConnected)
    };
  });
  expect(result.panelHidden).toBe(true);
  expect(result.videoControls).toBe(true);
  expect(result.videoInline).toBe(true);
  expect(result.downloadName).toBe("preview.mp4");
  expect(result.cardVisible).toBe(true);
});

test("FFmpeg concat combines generated MP4 file IDs from local storage", async ({ page }) => {
  await openApp(page);
  const result = await page.evaluate(async () => {
    const originalRead = window.sirenaLargeFileReadBlob;
    const originalEnsure = window.ensureSirenaFFmpeg;
    const writes = [];
    let execArgs = null;
    window.sirenaLargeFileReadBlob = async id => ({
      id, name: id + ".mp4", size: 5, mime_type: "video/mp4", complete: true,
      blob: new Blob(["clip-" + id], { type: "video/mp4" })
    });
    window.ensureSirenaFFmpeg = async () => ({
      async writeFile(name, bytes) { writes.push({ name, text: new TextDecoder().decode(bytes) }); },
      async exec(args) { execArgs = args; return 0; },
      async readFile() { return new Uint8Array([1, 2, 3]); },
      async deleteFile() {}
    });
    try {
      const output = await runSirenaFFmpegForAgent({ operation: "concat", inputs: ["segment-a", "segment-b"], output: "joined.mp4" }, {}, () => {});
      const list = writes.find(item => item.name === "sirena_concat_list.txt");
      return { name: output.name, operation: output.operation, bytes: output.bytes, mime: output.blob.type, list: list?.text, args: execArgs };
    } finally {
      window.sirenaLargeFileReadBlob = originalRead;
      window.ensureSirenaFFmpeg = originalEnsure;
    }
  });
  expect(result.name).toBe("joined.mp4");
  expect(result.operation).toBe("concat");
  expect(result.bytes).toBe(3);
  expect(result.mime).toBe("video/mp4");
  expect(result.list).toContain("file 'sirena_concat_input_0.mp4'");
  expect(result.list).toContain("file 'sirena_concat_input_1.mp4'");
  expect(result.args).toContain("-f");
  expect(result.args).toContain("concat");
});

test("large file storage can read generated MP4 blobs by file ID", async ({ page }) => {
  await openApp(page);
  const result = await page.evaluate(async () => {
    const file = new File(["sirena-local-video-segment"], "sirena-read-test.mp4", { type: "video/mp4" });
    const saved = await sirenaLargeFileSave(file);
    try {
      const loaded = await sirenaLargeFileReadBlob(saved.id);
      let enforcesReadLimit = false;
      try { await sirenaLargeFileReadBlob(saved.id, 1); } catch (_) { enforcesReadLimit = true; }
      return {
        idMatches: loaded.id === saved.id,
        name: loaded.name,
        mime: loaded.mime_type,
        size: loaded.size,
        text: await loaded.blob.text(),
        enforcesReadLimit
      };
    } finally {
      await sirenaLargeFileOperation({ operation: "delete", id: saved.id });
    }
  });
  expect(result.idMatches).toBe(true);
  expect(result.name).toBe("sirena-read-test.mp4");
  expect(result.mime).toBe("video/mp4");
  expect(result.size).toBe("sirena-local-video-segment".length);
  expect(result.text).toBe("sirena-local-video-segment");
  expect(result.enforcesReadLimit).toBe(true);
});

test("FFmpeg mux_audio combines a stored voice track with an MP4", async ({ page }) => {
  await openApp(page);
  const result = await page.evaluate(async () => {
    const originalRead = window.sirenaLargeFileReadBlob;
    const originalEnsure = window.ensureSirenaFFmpeg;
    const writes = [];
    let execArgs = null;
    window.sirenaLargeFileReadBlob = async id => id === "video-id"
      ? { id, name: "segment.mp4", size: 4, mime_type: "video/mp4", blob: new Blob(["video"], { type: "video/mp4" }) }
      : { id, name: "voice.mp3", size: 4, mime_type: "audio/mpeg", blob: new Blob(["voice"], { type: "audio/mpeg" }) };
    window.ensureSirenaFFmpeg = async () => ({
      async writeFile(name, bytes) { writes.push({ name, size: bytes.length }); },
      async exec(args) { execArgs = args; return 0; },
      async readFile() { return new Uint8Array([1, 2, 3]); },
      async deleteFile() {}
    });
    try {
      const output = await runSirenaFFmpegForAgent({ operation: "mux_audio", video_id: "video-id", audio_id: "audio-id", output: "final.mp4" }, {}, () => {});
      return { name: output.name, operation: output.operation, mime: output.blob.type, audioPath: writes.find(item => item.name.endsWith(".mp3"))?.name, args: execArgs };
    } finally {
      window.sirenaLargeFileReadBlob = originalRead;
      window.ensureSirenaFFmpeg = originalEnsure;
    }
  });
  expect(result.name).toBe("final.mp4");
  expect(result.operation).toBe("mux_audio");
  expect(result.mime).toBe("video/mp4");
  expect(result.audioPath).toBe("sirena_mux_audio.mp3");
  expect(result.args).toContain("0:v:0");
  expect(result.args).toContain("1:a:0");
  expect(result.args).toContain("apad");
});

test("FFmpeg mux_audio can use an attached voiceover file", async ({ page }) => {
  await openApp(page);
  const result = await page.evaluate(async () => {
    const originalRead = window.sirenaLargeFileReadBlob;
    const originalEnsure = window.ensureSirenaFFmpeg;
    let audioPath = "";
    window.sirenaLargeFileReadBlob = async id => ({
      id, name: "segment.mp4", size: 5, mime_type: "video/mp4",
      blob: new Blob(["video"], { type: "video/mp4" })
    });
    window.ensureSirenaFFmpeg = async () => ({
      async writeFile(name) { if (name.endsWith(".mp3")) audioPath = name; },
      async exec() { return 0; },
      async readFile() { return new Uint8Array([1, 2, 3]); },
      async deleteFile() {}
    });
    try {
      const output = await runSirenaFFmpegForAgent({
        operation: "mux_audio", video_id: "video-id", audio_input: "voice.mp3", output: "voiceover.mp4"
      }, { attachments: [{ name: "voice.mp3", mime_type: "audio/mpeg", data: btoa("voice") }] }, () => {});
      return { name: output.name, operation: output.operation, audioPath, mime: output.blob.type };
    } finally {
      window.sirenaLargeFileReadBlob = originalRead;
      window.ensureSirenaFFmpeg = originalEnsure;
    }
  });
  expect(result.name).toBe("voiceover.mp4");
  expect(result.operation).toBe("mux_audio");
  expect(result.audioPath).toBe("sirena_mux_audio.mp3");
  expect(result.mime).toBe("video/mp4");
});

test("FFmpeg mix_audio combines voiceover and music with independent volumes", async ({ page }) => {
  await openApp(page);
  const result = await page.evaluate(async () => {
    const originalRead = window.sirenaLargeFileReadBlob;
    const originalEnsure = window.ensureSirenaFFmpeg;
    let execArgs = null;
    window.sirenaLargeFileReadBlob = async id => id === "video-id"
      ? { id, name: "segment.mp4", size: 4, mime_type: "video/mp4", blob: new Blob(["video"], { type: "video/mp4" }) }
      : { id, name: id + ".mp3", size: 4, mime_type: "audio/mpeg", blob: new Blob(["audio"], { type: "audio/mpeg" }) };
    window.ensureSirenaFFmpeg = async () => ({
      async writeFile() {},
      async exec(args) { execArgs = args; return 0; },
      async readFile() { return new Uint8Array([1, 2, 3]); },
      async deleteFile() {}
    });
    try {
      const output = await runSirenaFFmpegForAgent({
        operation: "mix_audio", video_id: "video-id", audio_ids: ["voice-id", "music-id"], volumes: [1, 0.2], output: "mixed.mp4"
      }, {}, () => {});
      return { name: output.name, operation: output.operation, tracks: output.audioTracks, mime: output.blob.type, filter: execArgs[execArgs.indexOf("-filter_complex") + 1] };
    } finally {
      window.sirenaLargeFileReadBlob = originalRead;
      window.ensureSirenaFFmpeg = originalEnsure;
    }
  });
  expect(result.name).toBe("mixed.mp4");
  expect(result.operation).toBe("mix_audio");
  expect(result.tracks).toBe(2);
  expect(result.mime).toBe("video/mp4");
  expect(result.filter).toContain("amix=inputs=2");
  expect(result.filter).toContain("volume=0.2");
  expect(result.filter).toContain("normalize=0");
});
test("Python Runner executes code and returns stdout plus last expression", async ({ page }) => {
  test.setTimeout(90_000);
  await openApp(page);
  const output = await page.evaluate(async () => await runSirenaPythonForAgent("import asyncio\nawait asyncio.sleep(0)\nprint('hello Python')\n6 * 7"));
  expect(output).toContain("hello Python");
  expect(output).toContain("42");
});

test("Content Flow enforces style-frame approval and staged render limits", async ({ page }) => {
  await openApp(page);
  const prompt = await page.evaluate(() => buildSirenaContentFlowPrompt({
    idea: "A cinematic storm over a futuristic city",
    style: "Cinematic 3D",
    format: "9:16",
    duration: "20 seconds",
    voice: true,
    captions: true,
    references: []
  }));
  expect(prompt).toContain("остановись до явного подтверждения пользователя");
  expect(prompt).toContain("Если пользователь даёт правки вместо подтверждения, оставайся на этапе style frame");
  expect(prompt).toContain("style frame создай только preview MP4 общей длительностью 0.5-1 сек");
  expect(prompt).toContain("animatic максимум 3 сек.");
  expect(prompt).toContain("после успешной проверки animatic можно сразу делать финальный рендер");
  expect(prompt).toContain("раздели финал на последовательные сегменты по 2-8 секунд");
  expect(prompt).toContain("не отдавай сегменты по отдельности как финальный результат");
});


test("Content Flow prompt preserves the user's brief and production requirements", async ({ page }) => {
  await openApp(page);
  const prompt = await page.evaluate(() => buildSirenaContentFlowPrompt({
    idea: "A tiny robot discovers an ocean",
    style: "Blender Cinematic",
    format: "9:16",
    duration: "30 seconds",
    voice: false,
    captions: true,
    references: ["robot-reference.png", "ocean-color.mp4"]
  }));
  for (const expected of [
    "ИДЕЯ: A tiny robot discovers an ocean",
    "ВИЗУАЛЬНЫЙ СТИЛЬ: Blender Cinematic",
    "ФОРМАТ КАДРА: 9:16",
    "ДЛИТЕЛЬНОСТЬ: 30 seconds",
    "ОЗВУЧКА: не нужна",
    "СУБТИТРЫ: нужны",
    "РЕФЕРЕНСЫ: robot-reference.png, ocean-color.mp4",
    "креативный директор, сценарист, режиссёр/оператор",
    "Не выдумывай аудиофайлы",
    "Не передавай исполняемый JavaScript",
    "никогда не утверждай, что видео уже отрендерено"
  ]) expect(prompt).toContain(expected);
});


test("video render validation rejects malformed scenes and unsafe render budgets", async ({ page }) => {
  await openApp(page);
  const result = await page.evaluate(() => {
    const valid = normalizeSirenaVideoRenderArgs({
      scenes: [{ duration: 2, layers: [{ type: "text", text: "SIRENA" }] }],
      width: 540, height: 960, fps: 12, filename: "preview.mp4"
    });
    const cases = [
      { scenes: [], width: 540, height: 960, fps: 12 },
      { scenes: [{ duration: 0 }], width: 540, height: 960, fps: 12 },
      { scenes: [{ duration: 9 }], width: 540, height: 960, fps: 12 },
      { scenes: [{ duration: 1 }], width: 1281, height: 320, fps: 12 },
      { scenes: [{ duration: 1 }], width: 540, height: 960, fps: 25 },
      { scenes: [{ duration: 1, layers: {} }], width: 540, height: 960, fps: 12 },
      { scenes: [{ duration: 8 }, { duration: 1 }], width: 540, height: 960, fps: 24 },
      { scenes: [{ duration: 1 }], width: 540, height: 960, fps: 12, filename: "../bad.mp4" }
    ];
    const rejected = cases.map(args => {
      try { normalizeSirenaVideoRenderArgs(args); return false; }
      catch (_) { return true; }
    });
    return { normalized: [valid.width, valid.height, valid.fps, valid.frameCount, valid.filename], rejected };
  });
  expect(result.normalized).toEqual([540, 960, 12, 24, "preview.mp4"]);
  expect(result.rejected).toEqual(Array(8).fill(true));
});
