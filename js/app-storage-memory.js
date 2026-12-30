"use strict";

/* =========================
   STORAGE
========================= */

function loadStorage() {
  try {
    localStorage.removeItem("nexus_notes");
    const savedMemories = JSON.parse(localStorage.getItem(MEMORY_STORAGE_KEY) || "[]");
    if (Array.isArray(savedMemories)) sirenaMemories = savedMemories.filter(item => item && typeof item.text === "string");
    const savedSkills = JSON.parse(localStorage.getItem(SKILLS_STORAGE_KEY) || "[]");
    if (Array.isArray(savedSkills)) sirenaSkills = savedSkills.filter(item => item && typeof item.id === "string" && typeof item.name === "string" && typeof item.instructions === "string");
    const savedActiveSkills = JSON.parse(localStorage.getItem(ACTIVE_SKILLS_STORAGE_KEY) || "[]");
    if (Array.isArray(savedActiveSkills)) activeSkillIds = savedActiveSkills.filter(id => typeof id === "string").slice(0, 12);
    const savedSettings = JSON.parse(
      localStorage.getItem("nexus_settings")
    );

    if (savedSettings && typeof savedSettings === "object") {
      settings = restoreSirenaSettings(savedSettings);
    }

    const savedChats = JSON.parse(
  localStorage.getItem("nexus_chats")
);

if (Array.isArray(savedChats)) {
  chats = savedChats;
      }
  } catch (error) {
    console.warn("Storage error:", error);
  }
}

function saveSettings() {
  try {
    localStorage.setItem(
      "nexus_settings",
      JSON.stringify(settings)
    );
    scheduleCloudSave();
  } catch (error) {
    console.warn(error);
  }
}

function saveChats() {
  localStorage.setItem("nexus_chats", JSON.stringify(chats));
  scheduleCloudSave();
}
function saveMemories() {
  localStorage.setItem(MEMORY_STORAGE_KEY, JSON.stringify(sirenaMemories));
  scheduleCloudSave();
  renderMemories();
}
function renderMemories() {
  const list=$("memoryList"),count=$("memoryCount");
  if(count) count.textContent=sirenaMemories.length+" фактов";
  if(!list)return;
  list.replaceChildren();
  if(!sirenaMemories.length){const empty=document.createElement("p");empty.className="memory-empty";empty.textContent="Пока ничего не сохранено. SIRENA будет автоматически добавлять полезный контекст из диалогов.";list.appendChild(empty);return;}
  sirenaMemories.forEach((item,index)=>{const card=document.createElement("div");card.className="memory-item";const body=document.createElement("div");body.className="memory-item-text";body.textContent=item.text;const actions=document.createElement("div");actions.className="memory-actions";const edit=document.createElement("button");edit.className="option";edit.type="button";edit.textContent="Изменить";edit.addEventListener("click",()=>{const next=prompt("Измени сохранённое сведение:",item.text);if(next!==null&&next.trim()){sirenaMemories[index].text=next.trim().slice(0,700);sirenaMemories[index].updatedAt=Date.now();saveMemories();}});const remove=document.createElement("button");remove.className="option memory-delete";remove.type="button";remove.textContent="Удалить";remove.addEventListener("click",()=>{sirenaMemories.splice(index,1);saveMemories();});actions.append(edit,remove);card.append(body,actions);list.appendChild(card);});
}
$("memoryClearBtn")?.addEventListener("click",()=>{if(!sirenaMemories.length||!confirm("Очистить всю долговременную память SIRENA?"))return;sirenaMemories=[];saveMemories();});
$("memoryAutoEnabled")?.addEventListener("change",event=>{settings.memoryAutoEnabled=event.target.checked;saveSettings();});
