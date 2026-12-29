/* =========================
   SKILLS & PLUGINS
========================= */
let editingSkillId = null;
function setExtensionsTab(tab){
  const selected=tab==="plugins"?"plugins":"skills";
  document.querySelectorAll("[data-extension-tab]").forEach(button=>{const active=button.dataset.extensionTab===selected;button.classList.toggle("active",active);button.setAttribute("aria-selected",String(active));});
  $("skillsPane").classList.toggle("active",selected==="skills");
  $("pluginsPane").classList.toggle("active",selected==="plugins");
}
document.querySelectorAll("[data-extension-tab]").forEach(button=>button.addEventListener("click",()=>setExtensionsTab(button.dataset.extensionTab)));
function renderSkills(){
 const grid=$("skillsGrid");if(!grid)return;
 const validSkillIds=new Set(getAllSkills().map(skill=>skill.id));
 activeSkillIds=activeSkillIds.filter((id,index)=>validSkillIds.has(id)&&activeSkillIds.indexOf(id)===index).slice(0,12);
 const query=($("skillsSearch")?.value||"").trim().toLocaleLowerCase();
 const category=$("skillsCategoryFilter")?.value||"all";
 const all=getAllSkills().filter(skill=>(category==="all"||skill.category===category)&&(skill.name+" "+skill.category+" "+skill.description).toLocaleLowerCase().includes(query));
 grid.replaceChildren();const count=$("activeSkillsCount");if(count)count.textContent=activeSkillIds.length+" активных навыков";
 if(!all.length){const empty=document.createElement("p");empty.className="settings-help";empty.textContent="Ничего не найдено. Попробуй другой запрос.";grid.appendChild(empty);return;}
 all.forEach(skill=>{
  const active=activeSkillIds.includes(skill.id),card=document.createElement("article");card.className="skill-card"+(active?" active":"");
  const head=document.createElement("div");head.className="skill-card-head";const icon=document.createElement("div");icon.className="skill-card-icon";icon.textContent=skill.icon||"✦";
  const info=document.createElement("div");info.style.minWidth="0";const title=document.createElement("h3");title.textContent=skill.name;const category=document.createElement("div");category.className="skill-card-meta";category.textContent=skill.category+(skill.builtin?" · встроенный":" · мой навык");info.append(title,category);head.append(icon,info);
  const desc=document.createElement("p");desc.textContent=skill.description||"Пользовательский навык SIRENA.";
  const actions=document.createElement("div");actions.className="skill-card-actions";const toggle=document.createElement("button");toggle.type="button";toggle.className=active?"option selected":"primary-btn";toggle.textContent=active?"Отключить":"Использовать";
  toggle.addEventListener("click",()=>{if(activeSkillIds.includes(skill.id))activeSkillIds=activeSkillIds.filter(id=>id!==skill.id);else if(activeSkillIds.length>=12){alert("Можно активировать максимум 12 навыков одновременно.");return;}else activeSkillIds.push(skill.id);saveSkills();});actions.appendChild(toggle);
  if(!skill.builtin){const edit=document.createElement("button");edit.type="button";edit.className="option";edit.textContent="Изменить";edit.addEventListener("click",()=>openSkillEditor(skill));const remove=document.createElement("button");remove.type="button";remove.className="option";remove.textContent="Удалить";remove.addEventListener("click",()=>{if(!confirm("Удалить навык «"+skill.name+"»?"))return;sirenaSkills=sirenaSkills.filter(item=>item.id!==skill.id);activeSkillIds=activeSkillIds.filter(id=>id!==skill.id);if(editingSkillId===skill.id)resetSkillForm();saveSkills();});actions.append(edit,remove);}
  card.append(head,desc,actions);grid.appendChild(card);
 });
}
function openSkillEditor(skill){editingSkillId=skill?skill.id:null;$("skillForm").hidden=false;$("skillFormTitle").textContent=skill?"Изменить навык":"Новый навык";$("skillName").value=skill?.name||"";$("skillCategory").value=skill?.category||"Разработка";$("skillDescription").value=skill?.description||"";$("skillInstructions").value=skill?.instructions||"";$("skillFormStatus").textContent="";$("saveSkillBtn").textContent=skill?"Сохранить изменения":"Сохранить навык";$("skillName").focus();}
function resetSkillForm(){editingSkillId=null;if(!$("skillForm"))return;$("skillForm").hidden=true;$("skillName").value="";$("skillDescription").value="";$("skillInstructions").value="";$("skillFormStatus").textContent="";$("saveSkillBtn").textContent="Сохранить навык";}
function saveSkillFromForm(){
 const name=$("skillName").value.trim(),category=$("skillCategory").value,description=$("skillDescription").value.trim(),instructions=$("skillInstructions").value.trim();
 if(!name||!instructions){$("skillFormStatus").textContent="Укажи название и инструкции.";return;}
 if(instructions.length<30){$("skillFormStatus").textContent="Добавь чуть больше инструкций (минимум 30 символов).";return;}
 if(sirenaSkills.some(item=>item.name.toLocaleLowerCase()===name.toLocaleLowerCase()&&item.id!==editingSkillId)||BUILTIN_SKILLS.some(item=>item.name.toLocaleLowerCase()===name.toLocaleLowerCase())){$("skillFormStatus").textContent="Навык с таким названием уже существует.";return;}
 const id=editingSkillId||("custom-"+(crypto.randomUUID?crypto.randomUUID():String(Date.now()))),next={id,name,category,description:description.slice(0,180),instructions:instructions.slice(0,8000),updatedAt:Date.now()};
 const index=sirenaSkills.findIndex(item=>item.id===id);if(index>=0)sirenaSkills[index]=next;else sirenaSkills.unshift(next);saveSkills();resetSkillForm();
}
$("createSkillBtn")?.addEventListener("click",()=>openSkillEditor(null));$("cancelSkillBtn")?.addEventListener("click",resetSkillForm);$("saveSkillBtn")?.addEventListener("click",saveSkillFromForm);$("skillsSearch")?.addEventListener("input",renderSkills);$("skillsCategoryFilter")?.addEventListener("change",renderSkills);
