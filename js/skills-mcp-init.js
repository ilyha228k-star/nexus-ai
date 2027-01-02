/* Built-in instruction skills and editable personal skills. */
let editingSkillId = null;
let skillsActiveOnly = false;

function setExtensionsTab(tab){
 if(tab!=="plugins"&&typeof clearSirenaWorkspaceDiff==="function")clearSirenaWorkspaceDiff();
 if(tab!=="plugins"&&typeof clearSirenaManualGameCheck==="function")clearSirenaManualGameCheck();
 const selected = tab === "plugins" ? "plugins" : "skills";
 const enteringPlugins=selected==="plugins"&&!$("pluginsPane")?.classList.contains("active")&&$("extensionsView")?.classList.contains("active");
 document.querySelectorAll("[data-extension-tab]").forEach(button => {
  const active = button.dataset.extensionTab === selected;
  button.classList.toggle("active",active);
  button.setAttribute("aria-selected",String(active));
 });
 $("skillsPane")?.classList.toggle("active",selected==="skills");
 $("pluginsPane")?.classList.toggle("active",selected==="plugins");
 if (selected === "plugins" && typeof renderPlugins === "function") renderPlugins();
 if (enteringPlugins && typeof renderSirenaLargeFiles === "function") void renderSirenaLargeFiles();
}
document.querySelectorAll("[data-extension-tab]").forEach(button => button.addEventListener("click",()=>setExtensionsTab(button.dataset.extensionTab)));

function setSkillsFeedback(message, error = false) {
 const node = $("skillsFeedback");
 if (!node) return;
 node.textContent = message;
 node.style.color = error ? "#ff8290" : "var(--muted)";
}
function skillsSaveFeedback(message) {
 const saved = saveSkills();
 setSkillsFeedback(saved ? message : "Изменение применено в этой сессии, но браузер не сохранил его.", !saved);
}
function initSkillsControls() {
 const toolbar = $("skillsSearch")?.closest(".extensions-toolbar");
 if (!toolbar || $("skillsActiveOnly")) return;
 const help = toolbar.parentElement?.querySelector(".settings-help");
 if (help) help.textContent = "Навыки — встроенные бесплатные наборы инструкций. Можно включить до 12 навыков. Их инструкции добавляются к запросу в пределах общего бюджета контекста; длинные инструкции могут сокращаться. Они не дают дополнительных разрешений и не требуют отдельной подписки.";
 const filter = document.createElement("button");
 filter.type = "button"; filter.id = "skillsActiveOnly"; filter.className = "option";
 filter.textContent = "Только активные"; filter.setAttribute("aria-pressed","false");
 filter.addEventListener("click",()=>{
  skillsActiveOnly = !skillsActiveOnly;
  filter.classList.toggle("selected",skillsActiveOnly); filter.setAttribute("aria-pressed",String(skillsActiveOnly));
  renderSkills();
 });
 toolbar.appendChild(filter);
 const feedback = document.createElement("p");
 feedback.id = "skillsFeedback"; feedback.className = "settings-help"; feedback.setAttribute("role","status");
 feedback.style.margin = "8px 0"; toolbar.after(feedback);
 const instructions = $("skillInstructions");
 if (instructions) {
  const hint = document.createElement("small");
  hint.className = "settings-help"; hint.textContent = "Не вставляй токены, пароли или другие секреты. Инструкции отправляются выбранной модели.";
  instructions.after(hint);
 }
}
function renderSkills(){
 const grid=$("skillsGrid");
 if(!grid)return;
 initSkillsControls();
 reconcileActiveSkills();
 const query=normalizeSkillText($("skillsSearch")?.value||"");
 const category=$("skillsCategoryFilter")?.value||"all";
 const all=getAllSkills().filter(skill =>
  (category==="all" || skill.category===category) &&
  (!skillsActiveOnly || activeSkillIds.includes(skill.id)) &&
  query.split(" ").every(term=>normalizeSkillText([skill.name,skill.category,skill.description,skill.keywords,skill.instructions].join(" ")).includes(term))
 );
 grid.replaceChildren();
 const count=$("activeSkillsCount"); if(count) count.textContent=activeSkillIds.length+" активных навыков";
 const filter=$("skillsActiveOnly");
 if(filter){filter.classList.toggle("selected",skillsActiveOnly);filter.setAttribute("aria-pressed",String(skillsActiveOnly));}
 if (!all.length) {
  const empty=document.createElement("p");empty.className="settings-help";
  empty.textContent=skillsActiveOnly?"Нет активных навыков по этому фильтру.":"Ничего не найдено. Попробуй другой запрос.";
  grid.appendChild(empty);return;
 }
 all.forEach(skill=>{
  const active=activeSkillIds.includes(skill.id),card=document.createElement("article");card.className="skill-card"+(active?" active":"");card.dataset.skillId=skill.id;
  const head=document.createElement("div");head.className="skill-card-head";
  const icon=document.createElement("div");icon.className="skill-card-icon";icon.textContent=skill.icon||"✦";icon.setAttribute("aria-hidden","true");
  const info=document.createElement("div");info.style.minWidth="0";
  const title=document.createElement("h3");title.textContent=skill.name;
  const meta=document.createElement("div");meta.className="skill-card-meta";
  meta.textContent=skill.category+(skill.builtin?" · встроенный · бесплатно":" · мой навык")+(active?" · активен":"");
  info.append(title,meta);head.append(icon,info);
  const desc=document.createElement("p");desc.textContent=skill.description||"Пользовательский навык SIRENA.";
  const actions=document.createElement("div");actions.className="skill-card-actions";
  const toggle=document.createElement("button");toggle.type="button";toggle.className=active?"option selected":"primary-btn";
  toggle.textContent=active?"Отключить":"Использовать";
  toggle.setAttribute("aria-pressed",String(active));
  toggle.addEventListener("click",()=>{
   if(activeSkillIds.includes(skill.id)) activeSkillIds=activeSkillIds.filter(id=>id!==skill.id);
   else if(activeSkillIds.length>=MAX_ACTIVE_SKILLS){setSkillsFeedback("Можно активировать максимум "+MAX_ACTIVE_SKILLS+" навыков одновременно.",true);return;}
   else activeSkillIds.push(skill.id);
   skillsSaveFeedback((active?"Отключён: ":"Активирован: ")+skill.name);
  });
  actions.appendChild(toggle);
  if(!skill.builtin){
   const edit=document.createElement("button");edit.type="button";edit.className="option";edit.textContent="Изменить";
   edit.addEventListener("click",()=>openSkillEditor(skill));
   const remove=document.createElement("button");remove.type="button";remove.className="option";remove.textContent="Удалить";
   remove.addEventListener("click",()=>{
    if(!confirm("Удалить навык «"+skill.name+"»?"))return;
    sirenaSkills=sirenaSkills.filter(item=>item.id!==skill.id);
    activeSkillIds=activeSkillIds.filter(id=>id!==skill.id);
    if(editingSkillId===skill.id)resetSkillForm();
    skillsSaveFeedback("Навык удалён.");
   });actions.append(edit,remove);
  }
  const details=document.createElement("details");details.className="settings-help";
  const summary=document.createElement("summary");summary.textContent="Инструкции";summary.style.cursor="pointer";
  const text=document.createElement("p");text.textContent=skill.instructions;
  text.style.whiteSpace="pre-wrap";text.style.overflowWrap="anywhere";text.style.maxHeight="160px";text.style.overflow="auto";
  details.append(summary,text);card.append(head,desc,actions,details);grid.appendChild(card);
 });
}
function openSkillEditor(skill){
 editingSkillId=skill?skill.id:null;
 $("skillForm").hidden=false;$("skillFormTitle").textContent=skill?"Изменить навык":"Новый навык";
 $("skillName").value=skill?.name||"";$("skillCategory").value=skill?.category||"Разработка";
 $("skillDescription").value=skill?.description||"";$("skillInstructions").value=skill?.instructions||"";
 $("skillFormStatus").textContent="";$("saveSkillBtn").textContent=skill?"Сохранить изменения":"Сохранить навык";
 $("skillName").focus();
}
function resetSkillForm(){
 editingSkillId=null;skillsActiveOnly=false;
 if(!$("skillForm"))return;
 $("skillForm").hidden=true;$("skillName").value="";$("skillDescription").value="";$("skillInstructions").value="";
 $("skillFormStatus").textContent="";$("saveSkillBtn").textContent="Сохранить навык";
}
function saveSkillFromForm(){
 const name=$("skillName").value.trim(),category=$("skillCategory").value,description=$("skillDescription").value.trim(),instructions=$("skillInstructions").value.trim();
 const error = message => { $("skillFormStatus").textContent = message; };
 if(!name||!instructions){error("Укажи название и инструкции.");return;}
 if(name.length>60||instructions.length>8000){error("Название — до 60, инструкции — до 8000 символов.");return;}
 if(instructions.length<30){error("Добавь чуть больше инструкций (минимум 30 символов).");return;}
 if(!SKILL_CATEGORIES.includes(category)){error("Выбери категорию из списка.");return;}
 const normalized = normalizeSkillText(name);
 if(sirenaSkills.some(item=>normalizeSkillText(item.name)===normalized&&item.id!==editingSkillId)||BUILTIN_SKILLS.some(item=>normalizeSkillText(item.name)===normalized)){error("Навык с таким названием уже существует.");return;}
 if(!editingSkillId&&sirenaSkills.length>=MAX_CUSTOM_SKILLS){error("Достигнут лимит личных навыков (100). Удали ненужный навык.");return;}
 const id=editingSkillId||("custom-"+(crypto.randomUUID?crypto.randomUUID():String(Date.now())+Math.random().toString(36).slice(2)));
 const next={id,name,category,description:description.slice(0,180),instructions,updatedAt:Date.now()};
 const index=sirenaSkills.findIndex(item=>item.id===id);
 if(index>=0)sirenaSkills[index]=next;else sirenaSkills.unshift(next);
 resetSkillForm();skillsSaveFeedback("Навык сохранён. Включи его кнопкой «Использовать». Длинные инструкции могут сокращаться по бюджету контекста.");
}
$("createSkillBtn")?.addEventListener("click",()=>openSkillEditor(null));
$("cancelSkillBtn")?.addEventListener("click",()=>{resetSkillForm();renderSkills();});
$("saveSkillBtn")?.addEventListener("click",saveSkillFromForm);
$("skillsSearch")?.addEventListener("input",renderSkills);
$("skillsCategoryFilter")?.addEventListener("change",renderSkills);
