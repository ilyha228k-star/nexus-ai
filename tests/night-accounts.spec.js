const { test, expect } = require("@playwright/test");

const sampleChat = (id, text) => ({
  id, title: text, messages: [{ role: "user", text }], updatedAt: 100, multiAi: false
});
function installFirebaseMock() {
  const records = new Map(), listeners = new Map();
  let authCallback, delayedRead, deny = false, writes = [];
  const clone = value => JSON.parse(JSON.stringify(value));
  const snap = uid => ({
    exists: records.has(uid), data: () => records.has(uid) ? clone(records.get(uid)) : undefined,
    metadata: { hasPendingWrites: false, fromCache: false }
  });
  const auth = {
    currentUser: null,
    onAuthStateChanged(callback) { authCallback = callback; queueMicrotask(() => callback(auth.currentUser)); },
    signOut() { auth.currentUser = null; authCallback(null); return Promise.resolve(); }
  };
  const refFor = uid => ({
    uid, collection: () => ({ doc: () => refFor(uid) }),
    onSnapshot(callback) {
      listeners.set(uid, callback);
      queueMicrotask(() => callback(snap(uid)));
      return () => listeners.delete(uid);
    }
  });
  const db = {
    collection: () => ({ doc: uid => refFor(uid) }),
    async runTransaction(callback) {
      const pending = [];
      const result = await callback({
        async get(ref) {
          if (deny) throw Object.assign(new Error("Denied"), { code: "permission-denied" });
          if (delayedRead && delayedRead.uid === ref.uid) await delayedRead.promise;
          return snap(ref.uid);
        },
        set(ref, data) { pending.push([ref.uid, clone(data)]); }
      });
      for (const [uid, data] of pending) {
        if (auth.currentUser?.uid !== uid) throw Error("Mock scope mismatch");
        writes.push({ uid, data });
        records.set(uid, data);
        listeners.get(uid)?.(snap(uid));
      }
      return result;
    }
  };
  const firestore = () => db;
  firestore.FieldValue = { serverTimestamp: () => 100 };
  const authFactory = () => auth;
  authFactory.GoogleAuthProvider = function GoogleAuthProvider() {};
  window.firebase = { apps: [], initializeApp() { this.apps.push({}); }, auth: authFactory, firestore };
  window.mockAccount = {
    switch(uid) { auth.currentUser = uid ? { uid, email: uid + "@example.test" } : null; authCallback(auth.currentUser); },
    seed(uid, data) { records.set(uid, clone(data)); },
    read(uid) { return records.has(uid) ? clone(records.get(uid)) : null; },
    writes() { return clone(writes); },
    deny(value) { deny = value; },
    delay(uid) {
      let resume;
      const promise = new Promise(resolve => { resume = resolve; });
      delayedRead = { uid, promise, resume };
    },
    release() { delayedRead?.resume(); delayedRead = null; }
  };
}
test.beforeEach(async ({ page }) => {
  await page.addInitScript(installFirebaseMock);
  await page.route("https://**", route => route.abort());
  await page.goto("/");
  await expect.poll(() => page.evaluate(() => !!sirenaAuth)).toBeTruthy();
});

async function switchTo(page, uid, expectedState = "synced") {
  await page.evaluate(uid => window.mockAccount.switch(uid), uid);
  await expect.poll(() => page.evaluate(() => sirenaLocalWorkspaceUid)).toBe(uid);
  await expect(page.locator("#accountSyncStatus")).toHaveAttribute("data-state", uid ? expectedState : "local");
}

test("guest and signed-in workspaces never import or expose another scope", async ({ page }) => {
  const guest = sampleChat("guest-chat", "Личное гостевое");
  const alice = sampleChat("alice-chat", "Переписка Alice");
  const aliceFile = { path: "alice.txt", content: "содержимое Alice", encoding: "utf8" };
  await page.evaluate(({ guest, alice, aliceFile }) => {
    chats = [guest]; saveChats();
    settings.responseStyle = "concise"; saveSettings();
    sirenaMemories = [{ id: "guest-memory", text: "Гостевое сведение" }]; saveMemories();
    sirenaWorkspaceOperation({ operation: "write", path: "guest.txt", content: "guest" });
    mockAccount.seed("alice", { chats: [alice], files: [aliceFile], memories: [{ id: "alice-m", text: "Alice" }] });
  }, { guest, alice, aliceFile });
  await switchTo(page, "alice");
  expect(await page.evaluate(() => chats.map(chat => chat.id))).toEqual(["alice-chat"]);
  expect(await page.evaluate(() => sirenaWorkspaceFiles.map(file => file.path))).toEqual(["alice.txt"]);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("nexus_chats"))[0].id)).toBe("guest-chat");
  expect(await page.evaluate(() => mockAccount.read("alice").chats.map(chat => chat.id))).toEqual(["alice-chat"]);
  await page.evaluate(() => { chats[0].messages.push({ role: "assistant", text: "Alice edit" }); saveChats(); });
  await page.evaluate(() => saveCloudWorkspace());
  expect(await page.evaluate(() => mockAccount.read("alice").chats[0].messages.at(-1).text)).toBe("Alice edit");
  await switchTo(page, null);
  expect(await page.evaluate(() => chats.map(chat => chat.id))).toEqual(["guest-chat"]);
  expect(await page.evaluate(() => sirenaWorkspaceFiles.map(file => file.path))).toEqual(["guest.txt"]);
  expect(await page.evaluate(() => settings.responseStyle)).toBe("concise");
  await switchTo(page, "bob");
  expect(await page.evaluate(() => [chats.length, sirenaWorkspaceFiles.length, sirenaMemories.length])).toEqual([0, 0, 0]);
  // A first-time empty account must not publish guest data.
  expect(await page.evaluate(() => mockAccount.read("bob"))).toBeNull();
  await switchTo(page, null);
  expect(await page.evaluate(() => chats[0].id)).toBe("guest-chat");
  await switchTo(page, "alice");
  expect(await page.evaluate(() => chats[0].messages.at(-1).text)).toBe("Alice edit");
});

test("late previous-account read cannot replace the current account or write in its namespace", async ({ page }) => {
  await page.evaluate(({ a, b }) => {
    mockAccount.seed("alice", { chats: [a] });
    mockAccount.seed("bob", { chats: [b] });
    mockAccount.delay("alice");
    mockAccount.switch("alice");
  }, { a: sampleChat("alice", "Alice private"), b: sampleChat("bob", "Bob private") });
  await expect.poll(() => page.evaluate(() => sirenaLocalWorkspaceUid)).toBe("alice");
  await switchTo(page, "bob");
  await page.evaluate(() => mockAccount.release());
  await expect.poll(() => page.evaluate(() => chats[0]?.id)).toBe("bob");
  expect(await page.evaluate(() => mockAccount.writes().some(write => write.uid === "bob" &&
    JSON.stringify(write.data).includes("Alice private")))).toBe(false);
  await expect(page.locator("#accountSyncStatus")).toHaveAttribute("data-state", "synced");
});

test("distinct record edits from two devices merge; same record conflicts never overwrite", async ({ page }) => {
  const original = sampleChat("shared", "Original");
  await page.evaluate(original => mockAccount.seed("alice", { chats: [original] }), original);
  await switchTo(page, "alice");
  await page.evaluate(({ local, remote }) => {
    chats.push(local); saveChats();
    const next = mockAccount.read("alice");
    next.chats.push(remote);
    mockAccount.seed("alice", next);
  }, { local: sampleChat("local", "Device A"), remote: sampleChat("remote", "Device B") });
  await page.evaluate(() => saveCloudWorkspace());
  expect(await page.evaluate(() => mockAccount.read("alice").chats.map(chat => chat.id).sort())).toEqual(["local", "remote", "shared"]);
  expect(await page.evaluate(() => chats.map(chat => chat.id).sort())).toEqual(["local", "remote", "shared"]);
  await page.evaluate(() => {
    chats.find(chat => chat.id === "shared").messages[0].text = "A edit";
    saveChats();
    const next = mockAccount.read("alice");
    next.chats.find(chat => chat.id === "shared").messages[0].text = "B edit";
    mockAccount.seed("alice", next);
  });
  await page.evaluate(() => saveCloudWorkspace());
  await expect(page.locator("#accountSyncStatus")).toHaveAttribute("data-state", "conflict");
  expect(await page.evaluate(() => chats.find(chat => chat.id === "shared").messages[0].text)).toBe("A edit");
  expect(await page.evaluate(() => mockAccount.read("alice").chats.find(chat => chat.id === "shared").messages[0].text)).toBe("B edit");
});

test("Firestore permission denial is not success and offline local edits can be retried", async ({ page }) => {
  await page.evaluate(() => mockAccount.deny(true));
  await switchTo(page, "alice", "error");
  await page.evaluate(local => { chats.push(local); saveChats(); }, sampleChat("offline", "Local draft"));
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem(sirenaStorageKey("nexus_chats")))[0].id)).toBe("offline");
  expect(await page.evaluate(() => mockAccount.read("alice"))).toBeNull();
  await page.evaluate(() => { mockAccount.deny(false); return saveCloudWorkspace(); });
  await expect(page.locator("#accountSyncStatus")).toHaveAttribute("data-state", "synced");
  expect(await page.evaluate(() => mockAccount.read("alice").chats[0].id)).toBe("offline");
});

test("oversize cloud payload stays local without a destructive remote overwrite", async ({ page }) => {
  await page.evaluate(chat => mockAccount.seed("alice", { chats: [chat] }), sampleChat("original", "Original"));
  await switchTo(page, "alice");
  await page.evaluate(() => {
    chats[0].messages.push({ role: "assistant", text: "a".repeat(800000) });
    saveChats();
  });
  await page.evaluate(() => saveCloudWorkspace());
  await expect(page.locator("#accountSyncStatus")).toHaveAttribute("data-state", "error");
  expect(await page.evaluate(() => chats[0].messages.at(-1).text.length)).toBe(800000);
  expect(await page.evaluate(() => mockAccount.read("alice").chats[0].messages.length)).toBe(1);
});

test("account switch aborts pending generation and clears private attachments and previews", async ({ page }) => {
  await page.evaluate(() => {
    sirenaWorkspaceOperation({ operation: "write", path: "guest.html", content: "<main>Guest preview</main>" });
    sirenaWorkspacePreview("guest.html");
    window.trySirenaChatSpecialRoutes = async () => false;
    window.requestSirenaChatApi = () => new Promise(resolve => { window.finishGuestRequest = resolve; });
  });
  await expect(page.locator("#workspacePreviewFrame")).toBeAttached();
  await page.setInputFiles("#fileInput", { name: "private.txt", mimeType: "text/plain", buffer: Buffer.from("guest-only") });
  await page.fill("#prompt", "Private pending message");
  await page.click("#sendBtn");
  await expect.poll(() => page.evaluate(() => typeof finishGuestRequest === "function")).toBeTruthy();
  await switchTo(page, "alice");
  await page.evaluate(() => finishGuestRequest({ success: true, reply: "Late guest response", provider: "mock" }));
  await expect(page.locator("#workspacePreviewFrame")).toHaveCount(0);
  await expect(page.locator("#attachmentPreview")).toBeEmpty();
  await expect(page.locator("#chat")).toBeEmpty();
  expect(await page.evaluate(() => chats.length)).toBe(0);
  expect(await page.evaluate(() => busy)).toBe(false);
  await switchTo(page, null);
  expect(await page.evaluate(() => chats[0].messages.map(message => message.text))).toEqual(["Private pending message"]);
  expect(await page.evaluate(() => sirenaWorkspaceFiles.map(file => file.path))).toEqual(["guest.html"]);
});

test("guest and account large binaries remain in their own IndexedDB namespaces", async ({ page }) => {
  await page.evaluate(() => sirenaLargeFileSave(new File(["guest binary"], "guest.bin")));
  await switchTo(page, "alice");
  expect(await page.evaluate(async () => (await sirenaLargeFileOperation({ operation: "list" })).files)).toEqual([]);
  await page.evaluate(() => sirenaLargeFileSave(new File(["Alice binary"], "alice.bin")));
  await switchTo(page, null);
  expect(await page.evaluate(async () => (await sirenaLargeFileOperation({ operation: "list" })).files.map(file => file.name))).toEqual(["guest.bin"]);
  await switchTo(page, "alice");
  expect(await page.evaluate(async () => (await sirenaLargeFileOperation({ operation: "list" })).files.map(file => file.name))).toEqual(["alice.bin"]);
  expect(await page.evaluate(() => JSON.stringify(mockAccount.read("alice")))).not.toContain("alice.bin");
});

test("slow or blocked Firebase SDK startup does not block guest chat", async ({ browser, baseURL }) => {
  // A fresh browser context deliberately does not receive the mocked SDK above.
  const page = await browser.newPage({ baseURL });
  try {
    // Model a slow, never-completing dynamic script without network timing assumptions.
    await page.addInitScript(() => {
      const append = Node.prototype.appendChild;
      Node.prototype.appendChild = function(node) {
        if (node instanceof HTMLScriptElement && node.src.includes("firebase-app-compat.js")) {
          window.heldFirebaseSDK = node;
          return node;
        }
        return append.call(this, node);
      };
    });
    await page.route("https://**", route => route.abort());
    await page.route("**/chat-stream", route => route.fulfill({ contentType: "text/event-stream", body: 'data: {"t":"guest reply"}\n\n' }));
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect.poll(() => page.evaluate(() => !!window.heldFirebaseSDK)).toBe(true);
    await expect(page.locator("#prompt")).toBeVisible();
    await page.fill("#prompt", "Guest can chat");
    await page.click("#sendBtn");
    await expect(page.locator("#chat")).toContainText("guest reply");
    expect(await page.evaluate(() => sirenaAuth)).toBeNull();
    await page.evaluate(() => window.heldFirebaseSDK.dispatchEvent(new Event("error")));
    await expect(page.locator("#accountSyncStatus")).toHaveAttribute("data-state", "error");
  } finally { await page.close(); }
});
