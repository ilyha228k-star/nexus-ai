"use strict";

/* =========================
   STORAGE
========================= */

function loadStorage() {
  try {
    const savedMemories = JSON.parse(localStorage.getItem(MEMORY_STORAGE_KEY) || "[]");
    if (Array.isArray(savedMemories)) sirenaMemories = savedMemories.filter(item => item && typeof item.text === "string");
    const savedSkills = JSON.parse(localStorage.getItem(SKILLS_STORAGE_KEY) || "[]");
    if (Array.isArray(savedSkills)) sirenaSkills = savedSkills.filter(item => item && typeof item.id === "string" && typeof item.name === "string" && typeof item.instructions === "string");
    const savedActiveSkills = JSON.parse(localStorage.getItem(ACTIVE_SKILLS_STORAGE_KEY) || "[]");
    if (Array.isArray(savedActiveSkills)) activeSkillIds = savedActiveSkills.filter(id => typeof id === "string").slice(0, 3);
    const savedSettings = JSON.parse(
      localStorage.getItem("nexus_settings")
    );

    if (savedSettings && typeof savedSettings === "object") {
      settings = { ...defaults, ...savedSettings };
    }

    const savedNotes = JSON.parse(
      localStorage.getItem("nexus_notes")
    );

    if (Array.isArray(savedNotes)) {
  notes = savedNotes;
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

function saveNotes() {
  try {
    localStorage.setItem(
      "nexus_notes",
      JSON.stringify(notes)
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
  const list = $("memoryList"); const count = $("memoryCount"); if (!list) return;
  if (count) count.textContent = sirenaMemories.length + " сохранено"; list.replaceChildren();
  if (!sirenaMemories.length) { const empty=document.createElement("p"); empty.className="memory-empty"; empty.textContent="Пока пусто. Добавь важный факт — SIRENA будет учитывать его в новых чатах."; list.appendChild(empty); return; }
  sirenaMemories.forEach((item,index)=>{ const card=document.createElement("div");card.className="memory-item";const body=document.createElement("div");body.className="memory-item-text";body.textContent=item.text;const actions=document.createElement("div");actions.className="memory-actions";const edit=document.createElement("button");edit.className="option";edit.type="button";edit.textContent="Изменить";edit.addEventListener("click",()=>{const next=prompt("Измени сохранённый факт:",item.text);if(next!==null&&next.trim()){sirenaMemories[index].text=next.trim().slice(0,700);sirenaMemories[index].updatedAt=Date.now();saveMemories();}});const remove=document.createElement("button");remove.className="option memory-delete";remove.type="button";remove.textContent="Удалить";remove.addEventListener("click",()=>{sirenaMemories.splice(index,1);saveMemories();});actions.append(edit,remove);card.append(body,actions);list.appendChild(card);});
}
$("memoryAddBtn")?.addEventListener("click",()=>{const input=$("memoryInput");const text=input.value.trim();if(!text){$("memoryStatus").textContent="Напиши, что нужно запомнить.";return;}if(sirenaMemories.some(item=>item.text.toLocaleLowerCase()===text.toLocaleLowerCase())){$("memoryStatus").textContent="Такой факт уже сохранён.";return;}sirenaMemories.unshift({id:crypto.randomUUID?crypto.randomUUID():String(Date.now()),text:text.slice(0,700),createdAt:Date.now(),updatedAt:Date.now()});input.value="";$("memoryStatus").textContent="Сохранено. Память будет учитываться в новых ответах.";saveMemories();});
$("memoryClearBtn")?.addEventListener("click",()=>{if(!sirenaMemories.length||!confirm("Удалить всю долговременную память SIRENA?"))return;sirenaMemories=[];saveMemories();$("memoryStatus").textContent="Память очищена.";});
