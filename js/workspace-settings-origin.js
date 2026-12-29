"use strict";

function addAttachments(files) {
  const incoming = Array.from(files || []);
  const available = Math.max(0, 5 - selectedAttachments.length);
  if (!available) {
    alert("Можно прикрепить не больше 5 файлов за одно сообщение.");
    return;
  }
  selectedAttachments.push(...incoming.slice(0, available));
  if (incoming.length > available) {
    alert("Лимит вложений — 5 файлов. Добавлены только первые доступные.");
  }
  renderAttachments();
}
function closeAttachMenu() {
  attachPicker.classList.remove("open");
}

let multiAiActivationTimer = null;
function activateMultiAi() {
  multiAiMode = true;
  document.body.classList.add("multi-ai-mode");
  $("multiAiOption").classList.add("multi-active");
  $("sidebarMultiAi")?.classList.add("active");
  document.querySelector('.nav-btn[data-view="chatView"]')?.classList.remove("active");
  $("multiAiOption").querySelector("small").textContent = "Команда активна";
  $("multiLaunch").querySelector(".multi-launch-label").textContent = "TEAM SYNCHRONIZED";
  window.setTimeout(() => $("multiLaunch")?.classList.remove("active"), 420);
}
$("multiAiOption").addEventListener("click", () => {
  if (busy) return;
  closeAttachMenu();
  const launch = $("multiLaunch");
  const button = $("multiAiOption");
  if (multiAiActivationTimer) { clearTimeout(multiAiActivationTimer); multiAiActivationTimer = null; }
  if (multiAiMode) {
    multiAiMode = false;
    document.body.classList.remove("multi-ai-mode");
    button.classList.remove("multi-active");
    $("sidebarMultiAi")?.classList.remove("active");
    document.querySelector('.nav-btn[data-view="chatView"]')?.classList.add("active");
    button.querySelector("small").textContent = "4 агента + субагенты по необходимости";
    launch.classList.remove("active");
    return;
  }
  const introEnabled = settings.motion !== "off" && settings.multiIntroAnimation !== false;
  if (introEnabled) {
    launch.querySelector(".multi-launch-label").textContent = "SYNCHRONIZING AGENTS";
    launch.classList.add("active");
    multiAiActivationTimer = window.setTimeout(() => {
      multiAiActivationTimer = null;
      activateMultiAi();
    }, 1550);
  } else {
    launch.classList.remove("active");
    activateMultiAi();
  }
});
attachTrigger.addEventListener("click", () => {
  attachPicker.classList.toggle("open");
});

$("addPhotoBtn").addEventListener("click", () => {
  closeAttachMenu();
  photoInput.click();
});

$("addFileBtn").addEventListener("click", () => {
  closeAttachMenu();
  fileInput.click();
});

photoInput.addEventListener("change", () => {
  addAttachments(photoInput.files);
  photoInput.value = "";
});

fileInput.addEventListener("change", () => {
  addAttachments(fileInput.files);
  fileInput.value = "";
});

document.addEventListener("click", event => {
  if (!attachPicker.contains(event.target)) {
    closeAttachMenu();
  }
});
$("prompt").addEventListener("keydown", event => {
  if (event.key === "Enter" && !event.shiftKey && settings.enterToSend !== false) {
    event.preventDefault();
    sendMessage();
  }
});

/* =========================
   NEW CHAT
========================= */

function newChat() {
  try {
  if (busy && currentController) {
    discardCurrentResponse = true;
    currentController.abort();
    busy = false;
    currentController = null;
    setSendButtonMode(false);
  }

  // Новый чат всегда возвращает интерфейс в обычный режим.
  multiAiMode = false;
  document.body.classList.remove("multi-ai-mode");
  $("multiAiOption")?.classList.remove("multi-active");
  $("sidebarMultiAi")?.classList.remove("active");
  document.querySelector('.nav-btn[data-view="chatView"]')?.classList.add("active");
  const multiLabel = $("multiAiOption")?.querySelector("small");
  if (multiLabel) multiLabel.textContent = "4 агента + субагенты по необходимости";
  const launch = $("multiLaunch");
  if (launch) launch.classList.remove("active");
  closeAttachMenu();

  currentChatId = null;
  $("chat").innerHTML = "";

  $("hero").style.display = "";
  if ($("agents")) $("agents").style.display = "";
  if ($("agentTitle")) $("agentTitle").style.display = "";
  $("suggestions").style.display = "";

  $("prompt").value = "";
  resizePrompt();
  $("pageName").textContent = "Новый чат";

  renderHistory();
  showView("chatView");
  $("chat").replaceChildren();
  $("prompt").value = "";
  $("prompt").focus();
  } catch (error) {
    console.error("SIRENA new chat reset failed:", error);
    currentChatId = null;
    $("chat")?.replaceChildren();
    if ($("prompt")) $("prompt").value = "";
    if ($("hero")) $("hero").style.display = "";
    if ($("suggestions")) $("suggestions").style.display = "";
    if ($("pageName")) $("pageName").textContent = "Новый чат";
    document.querySelector(".composer")?.style && (document.querySelector(".composer").style.display = "flex");
    document.body.classList.remove("multi-ai-mode");
    multiAiMode = false;
    document.querySelectorAll(".view").forEach(view => view.classList.toggle("active", view.id === "chatView"));
  }
}
window.sirenaStartNewChat = newChat;

$("newChatBtn").addEventListener("click", newChat);
$("newChatSidebar")?.addEventListener("click", newChat);
$("sidebarMultiAi")?.addEventListener("click", () => {
  showView("chatView");
  if (!multiAiMode) $("multiAiOption")?.click();
  $("sidebarMultiAi")?.classList.add("active");
});
/* =========================
   SUGGESTIONS
========================= */

document.querySelectorAll("[data-prompt]").forEach(button => {
  button.addEventListener("click", () => {
    $("prompt").value = button.dataset.prompt;
    sendMessage();
  });
});

/* =========================
   CALCULATOR
========================= */

/* =========================
   NOTES
========================= */

function renderNotes() {
  const list = $("notesList");
  list.innerHTML = "";

  notes.forEach((note, index) => {
    const item = document.createElement("div");
    item.className = "note-item";

    const text = document.createElement("span");
    text.textContent = note;

    const remove = document.createElement("button");
    remove.className = "note-delete";
    remove.textContent = "✕";

    remove.addEventListener("click", () => {
      notes.splice(index, 1);
      saveNotes();
      renderNotes();
    });

    item.append(text, remove);
    list.appendChild(item);
  });
}

$("noteBtn").addEventListener("click", () => {
  const value = $("noteInput").value.trim();

  if (!value) return;

  notes.unshift(value);
  $("noteInput").value = "";

  saveNotes();
  renderNotes();
});

$("noteInput").addEventListener("keydown", event => {
  if (event.key === "Enter") {
    $("noteBtn").click();
  }
});

$("clearNotes").addEventListener("click", () => {
  notes = [];
  saveNotes();
  renderNotes();
});

/* =========================
   SETTINGS
========================= */

document.querySelectorAll("[data-theme]").forEach(button => {
  button.addEventListener("click", () => {
    settings.theme = button.dataset.theme;
    applyTheme();
  });
});

document.querySelectorAll("[data-color]").forEach(button => {
  button.addEventListener("click", () => {
    settings.color = button.dataset.color;
    applyTheme();
  });
});

document.querySelectorAll("[data-effect]").forEach(button => {
  button.addEventListener("click", () => {
    settings.effect = button.dataset.effect;
    applyTheme();
  });
});

document.querySelectorAll("[data-motion]").forEach(button => {
  button.addEventListener("click", () => {
    settings.motion = button.dataset.motion;
    applyTheme();
  });
});

$("intensity").addEventListener("input", event => {
  settings.intensity = Number(event.target.value);
  $("intensityValue").textContent = settings.intensity + "%";
  saveSettings();
});
$("uiRadius").addEventListener("input", event => {
  settings.uiRadius = Number(event.target.value);
  $("radiusValue").textContent = settings.uiRadius + " px";
  applyTheme();
});
$("fontScale").addEventListener("input", event => {
  settings.fontScale = Number(event.target.value);
  $("fontScaleValue").textContent = settings.fontScale + "%";
  applyTheme();
});
document.querySelectorAll("[data-density]").forEach(button => button.addEventListener("click", () => {
  settings.uiDensity = button.dataset.density;
  applyTheme();
}));
["responseStyle","responseTone","responseLanguage"].forEach(id => $(id).addEventListener("change", event => {
  settings[id] = event.target.value;
  saveSettings();
}));
$("useEmoji").addEventListener("change", event => { settings.useEmoji = event.target.checked; saveSettings(); });
$("enterToSend").addEventListener("change", event => { settings.enterToSend = event.target.checked; saveSettings(); });
document.querySelectorAll("[data-settings-tab]").forEach(button => button.addEventListener("click", () => {
  document.querySelectorAll("[data-settings-tab]").forEach(tab => tab.classList.toggle("active", tab === button));
  document.querySelectorAll("[data-settings-section]").forEach(section => section.classList.toggle("active", section.dataset.settingsSection === button.dataset.settingsTab));
}));

$("resetSettings")?.addEventListener("click", () => {
  settings = { ...defaults };
  if ($("aiInstruction")) $("aiInstruction").value = "";
  applyTheme();
  $("instructionStatus").textContent = "Настройки сброшены";
  $("multiIntroMotion") && ($("multiIntroMotion").checked = true);
  $("answerFormat") && ($("answerFormat").value = defaults.answerFormat);
  $("technicalDepth") && ($("technicalDepth").value = defaults.technicalDepth);
  $("creativity") && ($("creativity").value = defaults.creativity);
  $("creativityValue") && ($("creativityValue").textContent = defaults.creativity + "%");
});
$("multiIntroMotion")?.addEventListener("change", () => {
  settings.multiIntroAnimation = $("multiIntroMotion").checked;
  applyTheme();
});
["answerFormat","technicalDepth"].forEach(id => $(id)?.addEventListener("change", () => {
  settings[id] = $(id).value;
  saveSettings();
}));
$("creativity")?.addEventListener("input", () => {
  settings.creativity = Number($("creativity").value);
  $("creativityValue").textContent = settings.creativity + "%";
});
$("creativity")?.addEventListener("change", saveSettings);

const instructionField = $("aiInstruction");
const instructionStatus = $("instructionStatus");
if (instructionField) instructionField.value = settings.aiInstruction || "";
$("saveInstruction")?.addEventListener("click", () => {
  settings.aiInstruction = instructionField.value.trim();
  saveSettings();
  instructionStatus.textContent = settings.aiInstruction ? "Инструкция сохранена и активна" : "Инструкция очищена";
});
$("clearInstruction")?.addEventListener("click", () => {
  instructionField.value = "";
  settings.aiInstruction = "";
  saveSettings();
  instructionStatus.textContent = "Инструкция сброшена";
});

/* Удаляем демонстрационный режим Team */

const modePanel = $("modeOptions")?.closest(".panel");

if (modePanel) {
  modePanel.remove();
}


/* SIRENA ORIGIN — Tiny causal Transformer */
let originModel=null,originStopRequested=false,originHistory=[];
const ORIGIN_STORAGE_KEY="sirena_origin_transformer_v2";
const originEl=id=>document.getElementById(id);
function originSetStatus(text,state){const l=originEl("originStatus"),d=originEl("originStatusDot");if(l)l.textContent=text;if(d)d.className="origin-dot "+(state||"");}
function originLog(line){const b=originEl("originLog");if(!b)return;const t=new Date().toLocaleTimeString();b.textContent=(b.textContent==="После запуска здесь появится журнал обучения."?"":b.textContent+"\n")+t+"  "+line;b.scrollTop=b.scrollHeight;}
function originDrawChart(){const cv=originEl("originChart");if(!cv)return;const c=cv.getContext("2d"),w=cv.width,h=cv.height;c.clearRect(0,0,w,h);c.strokeStyle="rgba(140,140,150,.22)";for(let i=1;i<=4;i++){const y=i*h/5;c.beginPath();c.moveTo(42,y);c.lineTo(w-12,y);c.stroke();}if(!originHistory.length){c.fillStyle="#999";c.font="18px sans-serif";c.fillText("График появится после первой эпохи",52,h/2);return;}const v=originHistory.map(x=>x.loss),lo=Math.min(...v),hi=Math.max(...v),range=Math.max(.001,hi-lo);c.strokeStyle=getComputedStyle(document.documentElement).getPropertyValue("--accent").trim()||"#b99be9";c.lineWidth=3;c.beginPath();v.forEach((x,i)=>{const px=42+(w-58)*(v.length===1?1:i/(v.length-1)),py=18+(h-42)*(1-(x-lo)/range);i?c.lineTo(px,py):c.moveTo(px,py);});c.stroke();}
async function originTrain(resume=false){
 if(!window.SirenaOriginEngine){originSetStatus("Модуль обучения не загрузился","");return;}
 const text=originEl("originDataset").value;if(text.trim().length<300){originSetStatus("Добавь минимум 300 символов обучающего текста","");originEl("originDataset").focus();return;}
 const epochs=Math.max(1,Math.min(30,Number(originEl("originEpochs").value)||5)),lr=Math.max(.0001,Math.min(.03,Number(originEl("originLearningRate").value)||.005));
 originStopRequested=false;if(!resume)originHistory=[];originEl("originLog").textContent="";
 let gpuTrainer=null,trainingBackend="cpu";
 try{
  const e=window.SirenaOriginEngine;
  if(resume){
    if(!originModel)throw new Error("Сначала импортируй или загрузи модель.");
    const missing=Array.from(new Set(Array.from(text).filter(ch=>originModel.charToId[ch]===undefined)));
    if(missing.length)throw new Error("В датасете есть символы, которых нет в алфавите модели. Для продолжения используй совместимый текст.");
  }else{originModel=e.create(text,originEl("originModelName").value.trim());originHistory=[];}
  const ids=Array.from(text).map(ch=>originModel.charToId[ch]).filter(x=>x!==undefined);
  const split=Math.max(e.config.context+2,Math.min(ids.length-2,Math.floor(ids.length*.9)));
  const trainIds=ids.slice(0,split),valIds=ids.slice(split-e.config.context);
  const samples=Math.min(1200,Math.max(120,trainIds.length-e.config.context-1));
  const samplePositions=Math.max(1,trainIds.length-e.config.context-1);
  if(e.getGPUStatus().state==="ready"&&typeof e.createGPUTrainer==="function"){
    try{
      gpuTrainer=await e.createGPUTrainer(originModel);
      trainingBackend="webgpu";
      originLog("GPU Training: WGSL-ядро с forward pass, backpropagation и SGD скомпилировано. Размер батча: 8.");const gpuBadge=originEl("originGpuStatus");if(gpuBadge)gpuBadge.textContent="WebGPU: проверка и обучение доступны; GPU Training активируется при запуске. Устройство: "+((e.getGPUStatus().adapter&&e.getGPUStatus().adapter.description)||"совместимый адаптер")+".";
    }catch(gpuInitError){
      originLog("GPU Training пока недоступен: "+gpuInitError.message+". Обучение продолжится на CPU; GPU-проверка останется доступна.");
    }
  }
  originSetStatus(trainingBackend==="webgpu"?"Tiny Transformer · обучение на GPU (экспериментальный режим)":"Tiny Transformer · обучение на CPU, проверка на GPU при наличии","running");
  ["originStart"].forEach(id=>originEl(id).disabled=true);originEl("originStop").disabled=false;originEl("originGenerate").disabled=true;originEl("originSave").disabled=true;originEl("originDownload").disabled=true;
  const count=["E","P","Wq","Wk","Wv","W1","b1","W2","b2","Wo","bo"].reduce((n,k)=>n+originModel[k].length,0);
  originLog("Архитектура: 1 слой causal self-attention, 1 голова, d_model="+e.config.dModel+", FFN="+e.config.ffSize+". Параметров: "+count.toLocaleString("ru-RU")+".");
  originLog("Разделение данных: 90% обучение / 10% проверка. Проверочная часть не участвует в обновлении весов.");
  const baseEpoch=resume?(Number(originModel.epochs)||0):0;
  for(let ep=1;ep<=epochs;ep++){
   if(originStopRequested)break;
   const epochNumber=baseEpoch+ep;let loss=0,correct=0,n=0;
   for(let j=0;j<samples;){
    if(originStopRequested)break;
    const batchCount=Math.min(gpuTrainer?gpuTrainer.batchSize:8,samples-j);
    const batch=new Uint32Array(batchCount*(e.config.context+1));
    for(let b=0;b<batchCount;b++){
      const sampleIndex=j+b;
      const p=Math.min(samplePositions-1,Math.floor((sampleIndex+Math.random())*samplePositions/samples)),base=b*(e.config.context+1);
      for(let k=0;k<e.config.context;k++)batch[base+k]=trainIds[p+k];
      batch[base+e.config.context]=trainIds[p+e.config.context];
    }
    let out;
    if(gpuTrainer){
      try{out=await gpuTrainer.trainBatch(batch,lr);}
      catch(gpuTrainError){
        try{await gpuTrainer.syncToModel();}catch(syncError){throw new Error("GPU-обучение прервалось, веса не удалось синхронизировать: "+syncError.message);}
        gpuTrainer.destroy();gpuTrainer=null;trainingBackend="cpu";
        originSetStatus("GPU Training остановлен — продолжение на CPU","running");
        originLog("Ошибка GPU-обучения: "+gpuTrainError.message+". Веса синхронизированы; продолжаю на CPU.");
      }
    }
    if(!gpuTrainer){
      let batchLoss=0,batchCorrect=0;
      for(let b=0;b<batchCount;b++){
        const base=b*(e.config.context+1),ctx=Array.from(batch.subarray(base,base+e.config.context)),target=batch[base+e.config.context];
        const item=e.trainSample(originModel,ctx,target,lr);batchLoss+=item.loss;batchCorrect+=item.correct;
      }
      out={loss:batchLoss/batchCount,correct:batchCorrect/batchCount,samples:batchCount};
    }
    loss+=out.loss*out.samples;correct+=out.correct*out.samples;n+=out.samples;j+=batchCount;
    if(j%40===0||j>=samples)await new Promise(resolve=>setTimeout(resolve,0));
   }
   if(gpuTrainer)await gpuTrainer.syncToModel();
   if(n){
    const avg=loss/n,acc=correct/n,val=await (e.getGPUStatus().state==="ready"?e.evaluateGPU(originModel,valIds,0,Math.min(200,Math.max(1,valIds.length-e.config.context-1))).catch(err=>{const badge=originEl("originGpuStatus");if(badge)badge.textContent="WebGPU: ошибка проверки — CPU fallback. "+err.message;originLog("WebGPU-проверка недоступна: "+err.message+"; переключаю оценку на CPU.");return e.evaluate(originModel,valIds,0,Math.min(200,Math.max(1,valIds.length-e.config.context-1)));}):Promise.resolve(e.evaluate(originModel,valIds,0,Math.min(200,Math.max(1,valIds.length-e.config.context-1)))));
    originModel.epochs=epochNumber;originModel.loss=avg;originModel.accuracy=acc;originModel.valLoss=val.loss;originModel.valAccuracy=val.accuracy;originHistory.push({epoch:epochNumber,loss:avg,accuracy:acc,valLoss:val.loss,valAccuracy:val.accuracy});originModel.history=originHistory.slice();originEl("originLoss").textContent=avg.toFixed(4);originEl("originAccuracy").textContent=(acc*100).toFixed(1)+"%";originEl("originValLoss").textContent=val.loss.toFixed(4);originEl("originEpoch").textContent=epochNumber+" (+"+ep+")";originDrawChart();originDrawAccuracyChart();originUpdateInsight();originLog("Эпоха "+epochNumber+": train loss="+avg.toFixed(4)+", val loss="+val.loss.toFixed(4)+", train acc="+(acc*100).toFixed(1)+"%, val acc="+(val.accuracy*100).toFixed(1)+"%, samples="+n+", backend="+(trainingBackend==="webgpu"?"GPU":"CPU")+".");
   }
  }
  if(gpuTrainer)await gpuTrainer.syncToModel();
  originModel.trainedAt=new Date().toISOString();originSetStatus(originStopRequested?"Обучение остановлено — веса можно сохранить":(trainingBackend==="webgpu"?"Обучение завершено на GPU":"Обучение завершено на CPU"),"ready");originEl("originGenerate").disabled=false;originEl("originSave").disabled=false;originEl("originDownload").disabled=false;if(originEl("originResume"))originEl("originResume").disabled=false;originEl("originOutput").textContent="Tiny Transformer готов. Проверь генерацию или открой чат.";
 }catch(err){originSetStatus("Ошибка обучения: "+err.message,"");originLog("Ошибка: "+err.stack);}
 finally{if(gpuTrainer){try{gpuTrainer.destroy();}catch(_){}}originEl("originStart").disabled=false;originEl("originStop").disabled=true;}
}
function originGenerate(){if(!originModel||!window.SirenaOriginEngine)return;const prompt=originEl("originPrompt").value||"",n=Math.max(1,Math.min(300,Number(originEl("originTokens").value)||120)),t=Math.max(.2,Math.min(2,Number(originEl("originTemperature").value)||.8));originEl("originOutput").textContent=window.SirenaOriginEngine.generate(originModel,prompt,n,t);}
function originSerialize(){return originModel?window.SirenaOriginEngine.serialize(originModel):null;}
function originLoadSaved(){try{const raw=localStorage.getItem(ORIGIN_STORAGE_KEY);if(!raw)return;originModel=window.SirenaOriginEngine.restore(JSON.parse(raw));originHistory=originModel.history||[];originDrawChart();originEl("originLoss").textContent=Number(originModel.loss).toFixed(4);originEl("originAccuracy").textContent=(Number(originModel.accuracy)*100).toFixed(1)+"%";if(originEl("originValLoss"))originEl("originValLoss").textContent=Number(originModel.valLoss||0).toFixed(4);originEl("originEpoch").textContent=String(originModel.epochs);originEl("originGenerate").disabled=false;originEl("originSave").disabled=false;originEl("originDownload").disabled=false;if(originEl("originResume"))originEl("originResume").disabled=false;originEl("originSavedModel").textContent=originModel.name+" · Tiny Transformer · "+originModel.epochs+" эпох. Сохранена локально.";originSetStatus("Загружена сохранённая Transformer-модель","ready");}catch(e){originSetStatus("Не удалось загрузить модель: "+e.message,"");}}
originEl("originLoadFile")?.addEventListener("click",()=>originEl("originFile").click());
originEl("originFile")?.addEventListener("change",async e=>{const f=e.target.files&&e.target.files[0];if(!f)return;if(f.size>500000){originSetStatus("Файл больше 500 КБ — уменьши датасет","");return;}originEl("originDataset").value=await f.text();originEl("originDataset").dispatchEvent(new Event("input",{bubbles:true}));originSetStatus("Загружен файл "+f.name,"ready");});
originEl("originExample")?.addEventListener("click",()=>{originEl("originDataset").value=("Сирена — экспериментальная система искусственного интеллекта. Нейронная сеть учится находить закономерности в данных. Во время обучения модель получает примеры, делает прогноз и сравнивает его с правильным ответом. Компактный Transformer использует механизм внимания, чтобы учитывать контекст предыдущих символов. ").repeat(5);originEl("originDataset").dispatchEvent(new Event("input",{bubbles:true}));});
originEl("originStart")?.addEventListener("click",()=>originTrain(false));
originEl("originResume")?.addEventListener("click",()=>originTrain(true));
originEl("originStop")?.addEventListener("click",()=>{originStopRequested=true;originSetStatus("Останавливаем обучение…","running");});
originEl("originGenerate")?.addEventListener("click",originGenerate);
originEl("originSave")?.addEventListener("click",()=>{try{localStorage.setItem(ORIGIN_STORAGE_KEY,JSON.stringify(originSerialize()));originEl("originSavedModel").textContent=originModel.name+" · Tiny Transformer · "+originModel.epochs+" эпох. Сохранена локально.";originSetStatus("Transformer-модель сохранена в браузере","ready");}catch(e){originSetStatus("Не удалось сохранить: возможно, закончилось место","");}});
originEl("originDownload")?.addEventListener("click",()=>{const d=originSerialize();if(!d)return;const blob=new Blob([JSON.stringify(d)],{type:"application/json"}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=(originModel.name.replace(/[^a-z0-9а-яё_-]/gi,"_")||"sirena-transformer")+".json";a.click();URL.revokeObjectURL(url);});
originEl("originImport")?.addEventListener("click",()=>originEl("originImportFile").click());
originEl("originImportFile")?.addEventListener("change",async e=>{const file=e.target.files&&e.target.files[0];if(!file)return;try{if(file.size>8000000)throw new Error("Файл больше 8 МБ.");const data=JSON.parse(await file.text()),loaded=window.SirenaOriginEngine.restore(data);originModel=loaded;originHistory=Array.isArray(loaded.history)?loaded.history:[];originEl("originModelName").value=loaded.name||"Импортированная модель";originDrawChart();originDrawAccuracyChart();originUpdateInsight();originEl("originLoss").textContent=Number(loaded.loss||0).toFixed(4);originEl("originAccuracy").textContent=(Number(loaded.accuracy||0)*100).toFixed(1)+"%";if(originEl("originValLoss"))originEl("originValLoss").textContent=Number(loaded.valLoss||0).toFixed(4);originEl("originEpoch").textContent=String(loaded.epochs||0);originEl("originGenerate").disabled=false;originEl("originSave").disabled=false;originEl("originDownload").disabled=false;if(originEl("originResume"))originEl("originResume").disabled=false;originEl("originSavedModel").textContent=(loaded.name||"Модель")+" · импортирована из JSON.";originSetStatus("Модель успешно импортирована","ready");}catch(err){originSetStatus("Ошибка импорта: "+err.message,"");}finally{e.target.value="";}});
originLoadSaved();
if(window.SirenaOriginEngine){
 window.SirenaOriginEngine.initGPU().then(status=>{
  const el=originEl("originGpuStatus"),info=window.SirenaOriginEngine.getGPUStatus();
  if(el)el.textContent=status==="ready"?"WebGPU: адаптер и WGSL проверены; GPU Training будет проверен при запуске обучения."+(info.adapter&&info.adapter.description?" Устройство: "+info.adapter.description+".":""):"WebGPU: не прошёл проверку — CPU fallback. "+(info.error||"");
 }).catch(err=>{const el=originEl("originGpuStatus");if(el)el.textContent="WebGPU: ошибка инициализации — CPU fallback. "+err.message;});
}



/* ORIGIN Multi-AI Teacher Mode: iterative, reviewed training-corpus builder. */
let originTeacherDraft="";
let originTeacherBlocks=0;
let originTeacherAddedChars=0;
const originTeacherGenerate=originEl("originTeacherGenerate");
const originTeacherAppend=originEl("originTeacherAppend");
const originTeacherTypeLabels={
  grade1:"базовый курс первого класса",
  balanced:"смешанный корпус",
  knowledge:"фундаментальные знания",
  dialogue:"естественные диалоги",
  reasoning:"логика и рассуждения",
  math:"математика",
  code:"программирование",
  correction:"исправление ошибок"
};
