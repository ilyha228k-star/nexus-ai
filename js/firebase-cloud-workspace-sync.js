function cloudDocument() {
  const user = sirenaAuth?.currentUser;
  return user && sirenaDb ? sirenaDb.collection("users").doc(user.uid).collection("private").doc("workspace") : null;
}
function scheduleCloudSave() {
  if (!cloudSyncReady || cloudLoadInProgress || !sirenaAuth?.currentUser || !sirenaDb) return;
  clearTimeout(cloudSyncTimer);
  cloudSyncTimer = setTimeout(saveCloudWorkspace, 900);
}
async function saveCloudWorkspace() {
  if (!cloudSyncReady || cloudLoadInProgress || cloudWriteInProgress || !sirenaAuth?.currentUser) return;
  const ref = cloudDocument();
  if (!ref) return;
  cloudWriteInProgress = true;
  try {
    await ref.set({
      settings,
      chats,
      files: sirenaWorkspaceFiles,
      notes,
      memories: sirenaMemories,
      skills: sirenaSkills,
      activeSkillIds,
      currentChatId,
      updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    });
  } catch (error) {
    console.error("SIRENA cloud save:", error);
    setAuthMessage("Не удалось сохранить данные в облако. Проверь Firestore и правила доступа.", true);
  } finally {
    cloudWriteInProgress = false;
  }
}
async function loadCloudWorkspace(user) {
  if (!sirenaDb || !user) return;
  cloudLoadInProgress = true;
  cloudSyncReady = false;
  try {
    const snapshot = await cloudDocument().get();
    if (snapshot.exists) {
      const data = snapshot.data() || {};
      if (data.settings && typeof data.settings === "object") settings = { ...defaults, ...data.settings };
      if (Array.isArray(data.chats)) chats = data.chats;
      if (Array.isArray(data.files)) { sirenaWorkspaceFiles=data.files.filter(file=>file&&sirenaWorkspaceValidPath(file.path)&&typeof file.content==="string").slice(0,SIRENA_WORKSPACE_MAX_FILES); try{localStorage.setItem(SIRENA_WORKSPACE_KEY,JSON.stringify(sirenaWorkspaceFiles));}catch(_){} renderSirenaWorkspace(); }
      if (Array.isArray(data.notes)) notes = data.notes;
      if (Array.isArray(data.memories)) sirenaMemories = data.memories.filter(item => item && typeof item.text === "string");
      if (Array.isArray(data.skills)) sirenaSkills = data.skills.filter(item => item && typeof item.id === "string" && typeof item.name === "string" && typeof item.instructions === "string");
      if (Array.isArray(data.activeSkillIds)) activeSkillIds = data.activeSkillIds.filter(id => typeof id === "string").slice(0, 3);
      localStorage.setItem(MEMORY_STORAGE_KEY, JSON.stringify(sirenaMemories));
      localStorage.setItem(SKILLS_STORAGE_KEY, JSON.stringify(sirenaSkills));
      localStorage.setItem(ACTIVE_SKILLS_STORAGE_KEY, JSON.stringify(activeSkillIds));
      renderMemories();
      renderSkills();
      currentChatId = typeof data.currentChatId === "string" ? data.currentChatId : null;
      localStorage.setItem("nexus_settings", JSON.stringify(settings));
      localStorage.setItem("nexus_chats", JSON.stringify(chats));
      localStorage.setItem("nexus_notes", JSON.stringify(notes));
      applyTheme();
      renderNotes();
      if (currentChatId && chats.some(chat => chat.id === currentChatId)) openChat(currentChatId);
      else if (chats.length) openChat(chats.slice().sort((a,b) => b.updatedAt-a.updatedAt)[0].id);
      else { newChat(); renderHistory(); }
    } else {
      // First sign-in: move the existing local workspace into this account.
      await cloudDocument().set({
        settings, chats, files: sirenaWorkspaceFiles, notes, memories: sirenaMemories, skills: sirenaSkills, activeSkillIds, currentChatId,
        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
      });
    }
    cloudSyncReady = true;
    setAuthMessage("Аккаунт и данные синхронизированы.");
  } catch (error) {
    console.error("SIRENA cloud load:", error);
    setAuthMessage("Вход выполнен, но облачное хранилище недоступно. Включи Cloud Firestore и проверь правила доступа.", true);
  } finally {
    cloudLoadInProgress = false;
  }
}
