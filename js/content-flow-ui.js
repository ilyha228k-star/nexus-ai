(function(){
 const root=document.getElementById("animationsView");
 if(!root || root.dataset.ready==="1") return;
 root.dataset.ready="1";
 const $id=id=>document.getElementById(id);
 const prompt=$id("cfPrompt"),grid=$id("cfStyleGrid"),filters=$id("cfFilters"),search=$id("cfSearch");
 const refsInput=$id("cfReferences"),refsPreview=$id("cfRefPreview"),refCount=$id("cfRefCount");
 const createBtn=$id("cfCreate"),status=$id("cfStatus"),selectedWrap=$id("cfSelected"),selectedText=$id("cfSelectedText");
 const sessionOutput=document.createElement("section");
 sessionOutput.id="cfSessionOutput";
 sessionOutput.className="cf-session-output";
 sessionOutput.hidden=true;
 // Keep the generated video and run feed in the same visible workspace as its prompt.
 const shell=root.querySelector(".anim-chat-shell");
 const composerWrap=root.querySelector(".anim-composer-wrap");
 shell.insertBefore(sessionOutput,composerWrap);
 status.setAttribute("role","status");
 status.setAttribute("aria-live","polite");
 prompt.setAttribute("aria-label","Идея видео");
 prompt.placeholder="Опиши видео, которое хочешь создать…";
 const welcome=root.querySelector(".anim-welcome");
 const welcomeTitle=welcome.querySelector("h1");
 welcomeTitle.textContent="Что создадим?";
 welcome.querySelector("p").textContent="Опиши идею видео. Стиль можно выбрать ниже или доверить SIRENA.";
 const suggestions=welcome.querySelector(".anim-suggestions");
 composerWrap.after(suggestions);
 suggestions.setAttribute("aria-label","Примеры запросов");
 const mark='<svg viewBox="0 0 24 24" width="25" height="25" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="6.5" width="17" height="13" rx="3"/><path d="m10 10 5 3.2-5 3.3zM4.5 10.5h1.6M4.5 15h1.6M18 10.5h1.5M18 15h1.5M16.5 3v3M15 4.5h3"/></svg>';
 root.querySelector(".anim-brand-icon").innerHTML=mark;
 root.querySelector(".anim-welcome-mark").innerHTML=mark;
 root.querySelector(".anim-chat-brand small").textContent="SIRENA Studio";
 // Separate, tab-local run navigation. Text-chat controls and cloud history
 // remain untouched; these actions never call newChat() or renderHistory().
 const runActions=document.createElement("div");
 runActions.className="cf-run-actions";
 runActions.innerHTML='<button type="button" id="cfNewSession" title="Начать новую анимацию" aria-label="Новая анимация"><span aria-hidden="true">＋</span><span>Новая</span></button><button type="button" id="cfRecentSessions" aria-label="Недавние анимации" aria-expanded="false" aria-controls="cfRecentRuns"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3 2"/></svg><span>Недавние</span></button>';
 root.querySelector(".anim-chat-head").append(runActions);
 const recentPanel=document.createElement("section");
 recentPanel.id="cfRecentRuns";recentPanel.className="cf-recent-runs";recentPanel.hidden=true;
 recentPanel.setAttribute("aria-label","Недавние анимации");
 const recentHelp=document.createElement("p");recentHelp.textContent="До 5 запусков в этой вкладке и 5 сохранённых видео на этом устройстве · без синхронизации";
 const recentNotice=document.createElement("p");recentNotice.className="cf-recent-notice";
 recentNotice.setAttribute("role","status");recentNotice.hidden=true;
 const recentList=document.createElement("div");recentList.className="cf-recent-list";
 recentPanel.append(recentHelp,recentNotice,recentList);
 root.querySelector(".anim-chat-head").after(recentPanel);
 const newRunBtn=$id("cfNewSession"),recentRunBtn=$id("cfRecentSessions");
 const styleOpen=$id("cfOpenStyles");
 styleOpen.setAttribute("aria-haspopup","dialog");
 styleOpen.setAttribute("aria-controls","cfStyleOverlay");
 styleOpen.setAttribute("aria-expanded","false");
 const exampleOpener=$id("cfExampleOpen"),examplePanel=$id("cfExamplePanel"),exampleText=$id("cfExampleText");
 const exampleApply=$id("cfExampleApply"),exampleCopy=$id("cfExampleCopy"),exampleStatus=$id("cfExampleStatus");
 let exampleStyle=null;
 function closeExample(){
  examplePanel.hidden=true;exampleStyle=null;exampleOpener.setAttribute("aria-expanded","false");
  exampleText.value="";exampleStatus.textContent="";
 }
 function exampleBlockReason(recipe){
  if(!root.classList.contains("active")||activeRequest)return "Сейчас можно только скопировать пример. Дождись завершения задачи.";
  if(prompt.value.trim()||refs.length)return "Черновик или файлы уже есть. Пример можно скопировать, ничего не заменяя.";
  if(recipe.proof!=="local"&&sirenaExperimentalProvider(getSelectedProvider()))return "Для этого примера выбери Auto или Qwen вручную.";
  return "";
 }
 function syncExamplePanel(){
  const recipe=selected&&sirenaContentFlowExample(selected);
  exampleOpener.hidden=!recipe;
  if(examplePanel.hidden)return;
  if(!recipe||exampleStyle!==selected){closeExample();return;}
  const reason=exampleBlockReason(recipe);
  exampleApply.disabled=Boolean(reason);exampleStatus.textContent=reason;
 }
 exampleOpener.addEventListener("click",()=>{
  if(!root.classList.contains("active"))return;
  if(!examplePanel.hidden){closeExample();return;}
  const recipe=selected&&sirenaContentFlowExample(selected);if(!recipe)return;
  exampleStyle=selected;exampleText.value=recipe.prompt;
  $id("cfExampleEvidence").textContent=recipe.note+(recipe.proof==="local"?"":" Ответ реальной модели может отличаться.");
  $id("cfExampleSettings").textContent="Настройки примера: 5 сек · "+recipe.format+" · качество Auto · без аудио · субтитры "+(recipe.captions?"вкл":"выкл")+" · "+(recipe.proof==="local"?"без AI":"Auto/Qwen")+". Проверка плана выкл. Нажатие только заполнит форму.";
  examplePanel.hidden=false;exampleOpener.setAttribute("aria-expanded","true");syncExamplePanel();
 });
 exampleCopy.addEventListener("click",async()=>{
  const recipe=exampleStyle===selected&&sirenaContentFlowExample(selected);if(!recipe||examplePanel.hidden||!root.classList.contains("active"))return;
  const styleAtCopy=exampleStyle;
  try{
   if(!navigator.clipboard?.writeText)throw Error("Clipboard unavailable");
   await navigator.clipboard.writeText(recipe.prompt);
   if(!examplePanel.hidden&&exampleStyle===styleAtCopy)exampleStatus.textContent="Запрос скопирован.";
  }catch(_){
   if(!examplePanel.hidden&&exampleStyle===styleAtCopy){exampleText.focus();exampleText.select();exampleStatus.textContent="Текст выделен. Скопируй его вручную.";}
  }
 });
 exampleApply.addEventListener("click",()=>{
  const recipe=exampleStyle===selected&&sirenaContentFlowExample(selected);
  if(!recipe||examplePanel.hidden)return;
  const reason=exampleBlockReason(recipe);if(reason){syncExamplePanel();return;}
  prompt.value=recipe.prompt;$id("cfDuration").value=recipe.duration;$id("cfFormat").value=recipe.format;
  qualitySelect.value=recipe.quality;$id("cfVoice").checked=recipe.voice;$id("cfCaptions").checked=recipe.captions;
  reviewToggle.checked=false;speechToggle.checked=false;
  closeExample();render();syncRibbon();prompt.focus();
  status.textContent="Пример вставлен. Можно изменить идею и запустить вручную.";
 });
 const qualitySelect=$id("cfQuality"),reviewToggle=$id("cfReviewPlan"),reviewHint=$id("cfReviewHint"),speechToggle=$id("cfSuggestSpeech"),speechHint=$id("cfSuggestSpeechHint");
 function syncReviewOption(){
  const mediaEligible=planSirenaChatAttachments(refs).every(item=>item.inline&&/^image\//.test(item.mime)&&!isNarrationFile(item.file));
  const eligible=mediaEligible&&sirenaPlanReviewEligible({style:selected,duration:$id("cfDuration").value,idea:prompt.value,references:refs.map(file=>file.name)});
  const wanted=reviewToggle.checked;
  reviewToggle.disabled=Boolean(activeRequest)||!eligible;
  if(!eligible&&!activeRequest)reviewToggle.checked=false;
  reviewHint.textContent=!eligible?(wanted?"Проверка отключена: ":"")+(mediaEligible?"Только обычные 2D Cartoon Animation и 3D Render Animation · 15/30 сек.":"Проверка пока только без медиа или с небольшими изображениями."):"План можно просмотреть до первого рендера.";
  const speechEligible=eligible&&sirenaStoryboardSpeechEligible({style:selected,duration:$id("cfDuration").value,idea:prompt.value,reviewPlan:reviewToggle.checked,references:refs.map(file=>file.name),experimentalProvider:sirenaExperimentalProvider(getSelectedProvider())});
  speechToggle.disabled=Boolean(activeRequest)||!speechEligible;
  speechToggle.parentElement.hidden=speechHint.hidden=!reviewToggle.checked;
  if(!speechEligible&&!activeRequest)speechToggle.checked=false;
  speechHint.textContent=speechEligible?"Русский дикторский текст: без дополнительных запросов, озвучка после проверки.":"Только обычный проверяемый план 15 сек, русский текст, Auto/Qwen, без файлов.";
  syncExamplePanel();
 }
 if(Number(navigator.deviceMemory)>0&&Number(navigator.deviceMemory)<=2){
  qualitySelect.querySelector('[value="fullhd30"]').disabled=true;
  qualitySelect.querySelector('[value="fullhd30"]').textContent="Full HD · мало памяти";
 }
 qualitySelect.addEventListener("change",()=>{
  if(activeRequest)return;
  if(qualitySelect.value==="fullhd30")status.textContent="Full HD 30 FPS: рендер дольше, оставь вкладку открытой.";
  else if(qualitySelect.value==="hd30")status.textContent="720p · 30 FPS";
  else status.textContent="Автоматическое качество";
 });
 const refLabel=root.querySelector('label[for="cfReferences"]');
 // Narration is an optional local input, not an external generation service.
 refsInput.accept="image/*,video/*,audio/*,.mp3,.wav,.m4a,.ogg";
 refLabel.title="Добавить изображение, видео-референс или готовый аудиофайл озвучки";
 refLabel.setAttribute("aria-label","Добавить референсы или аудио озвучки");
 $id("cfVoice").parentElement.title="Загрузить готовую озвучку через референсы. Без неё будет создан видеочерновик без звука.";
 refLabel.tabIndex=0;
 refLabel.setAttribute("role","button");
 refLabel.addEventListener("keydown",event=>{
  if(event.key==="Enter"||event.key===" "){event.preventDefault();refsInput.click();}
 });
 $id("cfClear").setAttribute("aria-label","Сбросить выбранный стиль");
 const data=SIRENA_CONTENT_FLOW_STYLES.map(x=>({name:x[0],category:x[1],tag:x[2],desc:x[3],artwork:x[4]}));
 let selected=null,activeFilter="all",refs=[],objectUrls=[];
 const reducedMotion=matchMedia("(prefers-reduced-motion: reduce)");
 const finePointer=matchMedia("(hover: hover) and (pointer: fine)");
 const artworkPath=(index,extension)=>"./assets/animations/"+(extension==="webp"?"cover-":"style-")+String(data[index].artwork).padStart(2,"0")+"."+extension;
 const motionOff=()=>reducedMotion.matches||document.body.classList.contains("no-motion")||(typeof settings!=="undefined"&&settings.motion==="off");
 const escapeHtml=value=>String(value).replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
 const categories=[["all","Все"],["story","Истории"],["2d","2D"],["3d","3D / Объяснения"],["motion","Motion / VFX"],["commercial","Реклама"]];
 const ribbon=document.createElement("section");
 ribbon.className="cf-ribbon-section";
 ribbon.setAttribute("aria-label","Визуальные ориентиры");
 ribbon.innerHTML='<div class="cf-ribbon-head"><div><span class="cf-ribbon-kicker">STYLE LIBRARY</span><h2>Визуальные стили</h2><p>' + data.length + ' направлений · иллюстрации для вдохновения</p></div><div class="cf-ribbon-actions"><button type="button" id="cfRibbonPrev" aria-label="Предыдущие стили">‹</button><button type="button" id="cfRibbonNext" aria-label="Следующие стили">›</button><button type="button" id="cfRibbonPause" aria-label="Пауза перелистывания" aria-pressed="false">Ⅱ</button><button type="button" id="cfBrowseStyles" class="cf-browse-styles">Все ' + data.length + ' <span aria-hidden="true">↗</span></button></div></div><nav id="cfRibbonFilters" class="cf-ribbon-filters" aria-label="Категории визуальных стилей">'+categories.map(([id,label])=>'<button type="button" data-ribbon-filter="'+id+'" aria-pressed="'+(id==="all")+'" class="'+(id==="all"?"active":"")+'">'+escapeHtml(label)+'</button>').join("")+'</nav><div id="cfStyleRibbon" class="cf-ribbon" tabindex="0" aria-label="Горизонтальный список стилей"></div>';
 shell.appendChild(ribbon);
 const ribbonTrack=$id("cfStyleRibbon"),ribbonFilters=$id("cfRibbonFilters");
 const ribbonPause=$id("cfRibbonPause");
 let ribbonFilter="all",renderedRibbonFilter=null;
 let ribbonPaused=!finePointer.matches,ribbonHovered=false,ribbonFocused=false,ribbonVisible=true,ribbonTimer=0;
 function artworkMarkup(index,eager=false){
  // Paths are fixed by the original artwork ID; no remote URL or executable attribute.
  return '<img alt="" data-style-art="'+index+'" data-style-src="'+artworkPath(index,"webp")+'" width="480" height="360" loading="'+(eager?"eager":"lazy")+'" decoding="async">';
 }
 root.addEventListener("error",event=>{
  const img=event.target;
  if(!(img instanceof HTMLImageElement)||!img.hasAttribute("data-style-art"))return;
  const index=Number(img.dataset.styleArt);
  if(!Number.isInteger(index)||index<0||index>=data.length)return;
  if(!img.dataset.fallback){
   img.dataset.fallback="1";
   img.src=artworkPath(index,"svg");
  }
 },true);
 const ribbonCardsObserver=typeof IntersectionObserver==="function"?new IntersectionObserver(entries=>{
   entries.forEach(entry=>entry.target.classList.toggle("is-visible",entry.isIntersecting&&entry.intersectionRatio>=.35));
 },{root:ribbonTrack,threshold:[0,.35]}):null;
 function hydrateArtwork(container){
  // Do not trigger art downloads while the ordinary chat or hidden modal is open.
  container.querySelectorAll("img[data-style-src]").forEach(img=>{
   const source=img.dataset.styleSrc;delete img.dataset.styleSrc;img.src=source;
  });
 }
 function ribbonStep(){
  const first=ribbonTrack.firstElementChild;
  const gap=parseFloat(getComputedStyle(ribbonTrack).columnGap)||12;
  return first?first.getBoundingClientRect().width+gap:0;
 }
 function syncRibbon(){
  if(root.classList.contains("active")){hydrateArtwork(ribbonTrack);if(!overlay.hidden)hydrateArtwork(grid);}
  const disableAuto=motionOff()||!finePointer.matches;
  ribbonPause.hidden=disableAuto;
  ribbonPause.textContent=ribbonPaused?"▶":"Ⅱ";
  ribbonPause.setAttribute("aria-pressed",String(ribbonPaused));
  ribbonPause.setAttribute("aria-label",ribbonPaused?"Возобновить перелистывание":"Пауза перелистывания");
  const shouldRun=!disableAuto&&!ribbonPaused&&!ribbonHovered&&!ribbonFocused&&ribbonVisible&&!document.hidden&&root.classList.contains("active")&&!root.classList.contains("animation-has-session")&&overlay.hidden&&ribbonTrack.scrollWidth>ribbonTrack.clientWidth+4;
  ribbon.classList.toggle("ribbon-motion",shouldRun);
  if(!shouldRun&&ribbonTimer){clearInterval(ribbonTimer);ribbonTimer=0;}
  if(shouldRun&&!ribbonTimer){ribbonTimer=setInterval(()=>{
   const amount=ribbonStep();
   if(!amount)return;
   if(ribbonTrack.scrollLeft+ribbonTrack.clientWidth>=ribbonTrack.scrollWidth-4)ribbonTrack.scrollTo({left:0,behavior:"smooth"});
   else ribbonTrack.scrollBy({left:amount,behavior:"smooth"});
  },6800);}
 }
 function pauseRibbon(){ribbonPaused=true;syncRibbon();}
 function renderRibbon(){
  if(renderedRibbonFilter!==ribbonFilter){
   renderedRibbonFilter=ribbonFilter;
   ribbonCardsObserver?.disconnect();
   const visible=data.map((item,index)=>({item,index})).filter(x=>ribbonFilter==="all"||x.item.category===ribbonFilter);
   ribbonTrack.innerHTML=visible.map(({item,index},at)=>{
    return '<button type="button" class="cf-ribbon-card" data-ribbon-style="'+index+'" aria-label="'+escapeHtml(item.name)+'" aria-pressed="false">'+artworkMarkup(index,at<4)+'<span class="cf-ribbon-tag">'+escapeHtml(item.tag)+'</span><span class="cf-ribbon-caption"><strong>'+escapeHtml(item.name)+'</strong><span aria-hidden="true">↗</span></span><i aria-hidden="true">✓</i></button>';
   }).join("");
   ribbonTrack.scrollTo({left:0,behavior:"instant"});
   ribbonTrack.querySelectorAll("[data-ribbon-style]").forEach(card=>ribbonCardsObserver?.observe(card));
  }
  ribbonTrack.querySelectorAll("[data-ribbon-style]").forEach(btn=>{
   const active=data[Number(btn.dataset.ribbonStyle)].name===selected;
   btn.classList.toggle("selected",active);btn.setAttribute("aria-pressed",String(active));
  });
  ribbonFilters.querySelectorAll("[data-ribbon-filter]").forEach(btn=>{
   const active=btn.dataset.ribbonFilter===ribbonFilter;
   btn.classList.toggle("active",active);btn.setAttribute("aria-pressed",String(active));
  });
  syncRibbon();
 }
 function scrollRibbon(direction){
  pauseRibbon();
  ribbonTrack.scrollBy({left:direction*ribbonStep(),behavior:motionOff()?"instant":"smooth"});
 }
 $id("cfRibbonPrev").addEventListener("click",()=>scrollRibbon(-1));
 $id("cfRibbonNext").addEventListener("click",()=>scrollRibbon(1));
 ribbonPause.addEventListener("click",()=>{ribbonPaused=!ribbonPaused;syncRibbon();});
 ribbonFilters.addEventListener("click",event=>{
  const button=event.target.closest("[data-ribbon-filter]");
  if(!button)return;
  pauseRibbon();
  ribbonFilter=button.dataset.ribbonFilter;
  renderRibbon();
 });
 ribbonTrack.addEventListener("pointerenter",()=>{ribbonHovered=true;syncRibbon();});
 ribbonTrack.addEventListener("pointerleave",()=>{ribbonHovered=false;syncRibbon();});
 ribbonTrack.addEventListener("focusin",()=>{ribbonFocused=true;syncRibbon();});
 ribbonTrack.addEventListener("focusout",event=>{ribbonFocused=ribbonTrack.contains(event.relatedTarget);syncRibbon();});
 ribbonTrack.addEventListener("pointerdown",pauseRibbon,{passive:true});
 ribbonTrack.addEventListener("touchstart",pauseRibbon,{passive:true});
 ribbonTrack.addEventListener("wheel",pauseRibbon,{passive:true});
 ribbonTrack.addEventListener("keydown",event=>{
  if(event.key==="ArrowLeft"||event.key==="ArrowRight"){event.preventDefault();scrollRibbon(event.key==="ArrowRight"?1:-1);}
 });
 ribbonTrack.addEventListener("click",event=>{
  const btn=event.target.closest("[data-ribbon-style]");
  if(btn){pauseRibbon();chooseStyle(Number(btn.dataset.ribbonStyle));}
 });
 if(typeof IntersectionObserver==="function")new IntersectionObserver(entries=>{
  ribbonVisible=Boolean(entries[0]?.isIntersecting);syncRibbon();
 },{threshold:.1}).observe(ribbon);
 if(typeof ResizeObserver==="function")new ResizeObserver(syncRibbon).observe(ribbonTrack);
 document.addEventListener("visibilitychange",syncRibbon);
 reducedMotion.addEventListener?.("change",syncRibbon);
 finePointer.addEventListener?.("change",syncRibbon);
 new MutationObserver(()=>{if(!root.classList.contains("active")){closeRecentRuns();closeExample();}syncRibbon();}).observe(root,{attributes:true,attributeFilter:["class"]});
 new MutationObserver(syncRibbon).observe(document.body,{attributes:true,attributeFilter:["class"]});
 function render(){
  const q=search.value.trim().toLocaleLowerCase();
  const visible=data.map((item,index)=>({item,index})).filter(x=>(activeFilter==="all"||x.item.category===activeFilter)&&(!q||(x.item.name+" "+x.item.tag+" "+x.item.desc+" "+Object.keys(SIRENA_STYLE_ALIASES).filter(key=>SIRENA_STYLE_ALIASES[key]===x.item.name).join(" ")).toLocaleLowerCase().includes(q)));
  grid.innerHTML=visible.map(({item,index})=>'<button class="cf-style-card anim-style-card '+(selected===item.name?'selected':'')+'" type="button" data-style-index="'+index+'" aria-pressed="'+(selected===item.name)+'"><span class="anim-style-art">'+artworkMarkup(index)+'<i>'+escapeHtml(item.tag)+'</i><span class="cf-art-selected" aria-hidden="true">✓</span></span><span class="cf-card-info anim-style-copy"><strong>'+escapeHtml(item.name)+'</strong><small>'+escapeHtml(item.desc)+'</small></span></button>').join("");
  renderRibbon();
  $id("cfEmpty").hidden=visible.length!==0;
  selectedWrap.hidden=!selected;
  prompt.placeholder=selected==="Geo Explainer"?"Например: Маршрут: Кишинёв → Париж (5 сек) или опиши географическую идею…":"Опиши видео, которое хочешь создать…";
  selectedText.textContent=selected?"Стиль: "+selected:"";
  const label=$id("cfStyleButtonLabel");if(label)label.textContent=selected||"Авто";
  const count=$id("cfCatalogCount");if(count)count.textContent=visible.length+" / "+data.length+" стилей";
  syncReviewOption();
 }
 function chooseStyle(index){
  const item=data[index];if(!item)return;
  selected=item.name;render();if(!overlay.hidden)closeStyles();
  if(!activeRequest)status.textContent=item.name==="Geo Explainer"?"Для локальной карты выбери 5 сек и введи: Маршрут: Кишинёв → Париж. Другие идеи — обычное AI-планирование.":"Выбран стиль «"+item.name+"». Теперь опиши идею.";
 }
 function setFilter(value){
  activeFilter=value;
  filters.querySelectorAll("[data-filter]").forEach(btn=>{const active=btn.dataset.filter===value;btn.classList.toggle("active",active);btn.setAttribute("aria-pressed",String(active));});
  render();
 }
 async function videoReferenceFrame(file,signal){
  signal.throwIfAborted();
  const video=document.createElement("video"),url=URL.createObjectURL(file);
  video.muted=true;video.playsInline=true;video.preload="auto";
  try{
   const blob=await new Promise((resolve,reject)=>{
    let done=false,capturing=false;
    const finish=(error,result)=>{
     if(done)return;done=true;clearTimeout(timer);signal.removeEventListener("abort",onAbort);
     video.onloadeddata=video.onseeked=video.onerror=null;error?reject(error):resolve(result);
    };
    const onAbort=()=>finish(signal.reason||new DOMException("Stopped","AbortError"));
    const timer=setTimeout(()=>finish(Error("Не удалось прочитать видео-референс.")),8000);
    function capture(){
     if(done||capturing||signal.aborted)return;
     capturing=true;
     try{
      if(!video.videoWidth||!video.videoHeight)throw Error("Не удалось прочитать кадр.");
      const ratio=Math.min(1,640/Math.max(video.videoWidth,video.videoHeight));
      const canvas=document.createElement("canvas");
      canvas.width=Math.max(1,Math.round(video.videoWidth*ratio));canvas.height=Math.max(1,Math.round(video.videoHeight*ratio));
      canvas.getContext("2d").drawImage(video,0,0,canvas.width,canvas.height);
      canvas.toBlob(blob=>{canvas.width=canvas.height=1;blob?finish(null,blob):finish(Error("Кадр видео недоступен."));},"image/jpeg",.86);
     }catch(error){finish(error);}
    }
    signal.addEventListener("abort",onAbort,{once:true});
    if(signal.aborted){onAbort();return;}
    video.onerror=()=>finish(Error("Видео-референс не поддерживается браузером."));
    video.onloadeddata=()=>{
     const seek=Math.min(1.5,Math.max(0,(video.duration||0)*.25));
     if(Number.isFinite(seek)&&seek>.1){
      video.onseeked=capture;
      try{video.currentTime=seek;}catch(_){capture();}
     }else capture();
    };
    video.src=url;
   });
   signal.throwIfAborted();
   return new File([blob],file.name.slice(0,155)+"-frame.jpg",{type:"image/jpeg"});
  }finally{video.removeAttribute("src");video.load();URL.revokeObjectURL(url);}
 }
 async function prepareAnimationReferences(files,signal,options){
  const visual=[],unread=[];
  for(const file of files){
   signal.throwIfAborted();
   if(file.type.startsWith("video/")||/\.(mp4|webm|mov|mkv)$/i.test(file.name)){
    try{visual.push(await videoReferenceFrame(file,signal));options.videoReferenceFrames=(options.videoReferenceFrames||0)+1;}
    catch(error){
     signal.throwIfAborted();
     const saved=await sirenaLargeFileSave(file,signal);
     unread.push(saved);
    }
   }else visual.push(file);
  }
  const prepared=await prepareSirenaChatAttachments(visual,signal);
  return {...prepared,largeAttachmentRefs:[...(prepared.largeAttachmentRefs||[]),...unread]};
 }
 function isNarrationFile(file){return Boolean(file?.type?.startsWith("audio/")||/\.(mp3|wav|m4a|ogg|aac|flac)$/i.test(file?.name||""));}
 function releaseUrls(){objectUrls.forEach(url=>URL.revokeObjectURL(url));objectUrls=[];}
 function clearOutput(container){
  const urls=new Set([...container.querySelectorAll("[src],[href]")].map(node=>node.getAttribute("src")||node.getAttribute("href")).filter(url=>url?.startsWith("blob:")));
  for(const media of container.querySelectorAll("video,audio"))media.pause();
  for(const url of urls)URL.revokeObjectURL(url);
  container.replaceChildren();
 }
 function clearSessionOutput(){clearOutput(sessionOutput);}
 // Keep five run DOMs in this tab. Separately remember at most five
 // validated, already-saved File Transfer results per local account namespace.
 // No prompt, reference, file bytes, Blob URL or cloud-sync field is stored.
 const recentRuns=[];let currentRun=null,freshDraft=null,runSequence=0,pendingSavedRead=null,savedWriteIssue=false;
 const animationHistoryKey="sirena_animation_results_v1";
 const savedResultLabels=new Set(["Готовое видео","Карта из локальных геоданных","Черновик персонажа","Упрощённый видеочерновик","Сцена из 2D-набора","Видеочерновик без визуальной проверки","Частичный видеочерновик","Видеочерновик","Условная 3D-схема (черновик)","Процедурная 3D-анимация (черновик)","3D-видеочерновик без визуальной проверки","Черновик без озвучки","Сохранённый результат"]);
 function savedHistoryScope(){
  return {key:sirenaWorkspaceStorageKey(animationHistoryKey),epoch:sirenaWorkspaceSessionToken()};
 }
 function scopeStillCurrent(scope){
  const now=savedHistoryScope();
  return scope.key===now.key&&scope.epoch===now.epoch;
 }
 function canReadSavedHistory(){
  // During SDK initialization or a pending auth-state transition, never
  // expose the default guest history as if it belonged to a signed-in user.
  return !authInitPromise&&(!sirenaAuth||(sirenaAuth.currentUser?.uid||null)===sirenaLocalWorkspaceUid)&&
   !(sirenaAuth&&sirenaLocalWorkspaceUid===null&&$id("accountSyncStatus")?.dataset.state==="working");
 }
 function sanitizeSavedRecord(value){
  if(!value||typeof value!=="object"||typeof value.fileId!=="string"||!(/^[A-Za-z0-9_-]{1,180}$/).test(value.fileId))return null;
  if(!Number.isFinite(value.createdAt)||value.createdAt<=0||value.createdAt>Date.now()+86400000)return null;
  const style=sirenaContentCanonicalStyle(value.style);
  return {fileId:value.fileId,createdAt:value.createdAt,style,
   label:savedResultLabels.has(value.label)?value.label:"Сохранённый результат",audio:value.audio===true};
 }
 function readSavedResults(scope){
  if(!scopeStillCurrent(scope)||!canReadSavedHistory())return [];
  try{
   const raw=JSON.parse(localStorage.getItem(scope.key)||"[]");
   if(!Array.isArray(raw))return [];
   const seen=new Set();
   return raw.slice(0,25).map(sanitizeSavedRecord).filter(record=>{
    if(!record||seen.has(record.fileId))return false;
    seen.add(record.fileId);return true;
   }).sort((a,b)=>b.createdAt-a.createdAt).slice(0,5);
  }catch(_){return [];}
 }
 function savedTitle(record){
  const time=new Date(record.createdAt).toLocaleString("ru-RU",{dateStyle:"short",timeStyle:"short"});
  return (record.style||"Авто")+" · "+time;
 }
 function savedStatus(record){return record.label+(record.audio?"":" · без звука");}
 function rememberCompletedResult(job,options,controller,scope){
  if(activeRequest!==controller||controller.signal.aborted||!currentRun||!scopeStillCurrent(scope)||!canReadSavedHistory()||!job?.final?.id)return;
  const artifact=sessionOutput.querySelector(".sirena-generated-artifact-video");
  if(!artifact)return; // only published/validated final or explicitly marked draft
  const label=artifact.closest(".sirena-generated-artifact")?.querySelector(".sirena-generated-artifact-title")?.textContent;
  const record=sanitizeSavedRecord({fileId:job.final.id,createdAt:Date.now(),style:options.style,label,audio:job.final.audio===true});
  if(!record)return;
  try{
   const latest=[record,...readSavedResults(scope).filter(item=>item.fileId!==record.fileId)].slice(0,5);
   // Metadata eviction never deletes a File Transfer file.
   localStorage.setItem(scope.key,JSON.stringify(latest));
   currentRun.fileId=record.fileId;savedWriteIssue=false;
  }catch(_){savedWriteIssue=true;}
 }
 function setRecentNotice(message=""){
  recentNotice.textContent=message;recentNotice.hidden=!message;
 }
 function cancelSavedRead(){
  pendingSavedRead=null;
 }
 function renderSavedResult(file,record){
  const card=document.createElement("article");card.className="sirena-generated-artifact";
  card.style.cssText="display:flex;flex-direction:column;gap:9px;max-width:760px;margin:14px 0;padding:13px;border:1px solid var(--border);border-radius:14px;background:var(--surface,transparent)";
  const heading=document.createElement("strong");heading.className="sirena-generated-artifact-title";heading.textContent=record.label;
  const description=document.createElement("div");description.className="sirena-generated-artifact-name";description.textContent=file.name+" · "+formatFileSize(file.size);description.style.opacity=".75";
  const url=URL.createObjectURL(file.blob);
  const video=document.createElement("video");video.className="sirena-generated-artifact-video";video.src=url;video.controls=true;video.playsInline=true;video.preload="metadata";
  video.style.cssText="width:100%;max-height:360px;object-fit:contain;border-radius:12px;background:#000";
  const link=document.createElement("a");link.className="sirena-generated-artifact-download";link.href=url;link.download=file.name;link.textContent="Скачать файл";link.setAttribute("aria-label","Скачать "+file.name);
  link.style.cssText="align-self:flex-start;display:inline-flex;padding:8px 11px;border:1px solid var(--border);border-radius:9px;color:var(--text);text-decoration:none;font-weight:600";
  card.append(heading,description,video,link);
  return card;
 }
 async function openSavedResult(record){
  if(activeRequest||!canReadSavedHistory())return;
  if(currentRun?.persistentOnly&&currentRun.fileId===record.fileId){closeRecentRuns();revealRunResult();return;}
  const scope=savedHistoryScope(),token={};pendingSavedRead=token;
  const stillCurrent=()=>pendingSavedRead===token&&scopeStillCurrent(scope)&&canReadSavedHistory()&&root.classList.contains("active")&&!activeRequest&&!recentPanel.hidden;
  setRecentNotice("Открываю сохранённое видео…");
  try{
   const file=await sirenaLargeFileReadBlob(record.fileId,SIRENA_LARGE_MAX_FILE);
   if(!stillCurrent())return;
   if(!file||file.id!==record.fileId||!file.complete||!file.blob?.size||String(file.mime_type||file.blob.type)!=="video/mp4"||!/\.mp4$/i.test(file.name))throw Error("Недоступный MP4");
   const choices=formSnapshot();
   // Open one stored Blob lazily. It is released when leaving this saved
   // entry; only its ID is retained in the persistent recent list.
   parkRun();
   currentRun={persistentOnly:true,fileId:record.fileId,title:savedTitle(record),status:savedStatus(record),form:{...choices,idea:"",selected:record.style,refs:[]}};
   sessionOutput.append(renderSavedResult(file,record));
   sessionOutput.hidden=false;root.classList.add("animation-has-session");
   restoreForm(currentRun.form);status.textContent=currentRun.status;
   closeRecentRuns();renderRecentRuns();recentRunBtn.focus({preventScroll:true});revealRunResult();
  }catch(_){
   if(stillCurrent())setRecentNotice("Видео недоступно: файл удалён или локальное хранилище не отвечает. Проверь Мастерскую → Файлы проекта. Повторный рендер не запускался.");
  }finally{if(pendingSavedRead===token)pendingSavedRead=null;}
 }
 function formSnapshot(){
  return {idea:prompt.value,selected,refs:refs.slice(),format:$id("cfFormat").value,duration:$id("cfDuration").value,quality:qualitySelect.value,voice:$id("cfVoice").checked,captions:$id("cfCaptions").checked};
 }
 function restoreForm(form){
  closeExample();prompt.value=form.idea||"";selected=form.selected||null;refs=(form.refs||[]).slice();reviewToggle.checked=false;speechToggle.checked=false;
  $id("cfFormat").value=form.format;
  $id("cfDuration").value=form.duration;
  qualitySelect.value=form.quality;
  $id("cfVoice").checked=Boolean(form.voice);
  $id("cfCaptions").checked=Boolean(form.captions);
  render();renderRefs();syncRibbon();
 }
 function renderRecentRuns(){
  recentList.replaceChildren();
  const stored=!recentPanel.hidden&&canReadSavedHistory()?readSavedResults(savedHistoryScope()).filter(record=>!recentRuns.some(run=>run.fileId===record.fileId)):[];
  if(!recentRuns.length&&!stored.length){const empty=document.createElement("p");empty.textContent=canReadSavedHistory()?"Здесь появятся запущенные и сохранённые анимации.":"Подождите завершения входа, затем откройте список снова.";recentList.append(empty);}
  function heading(text){const label=document.createElement("p");label.className="cf-recent-heading";label.textContent=text;recentList.append(label);}
  if(recentRuns.length)heading("В этой вкладке");
  for(const record of recentRuns){
   const item=document.createElement("button");item.type="button";item.className="cf-recent-run";item.disabled=Boolean(activeRequest);
   const title=document.createElement("strong");title.textContent=record.title;
   const summary=document.createElement("small");summary.textContent=(record.status||"В работе")+(record.fileId?" · сохранено на устройстве":"");
   item.append(title,summary);if(record===currentRun)item.setAttribute("aria-current","true");
   item.addEventListener("click",()=>openRecentRun(record));
   recentList.append(item);
  }
  if(stored.length)heading("Сохранённые на устройстве");
  for(const record of stored){
   const item=document.createElement("button");item.type="button";item.className="cf-recent-run cf-saved-run";item.disabled=Boolean(activeRequest);
   const title=document.createElement("strong");title.textContent=savedTitle(record);
   const summary=document.createElement("small");summary.textContent=savedStatus(record);
   item.append(title,summary);
   if(currentRun?.persistentOnly&&currentRun.fileId===record.fileId)item.setAttribute("aria-current","true");
   item.addEventListener("click",()=>openSavedResult(record));recentList.append(item);
  }
  newRunBtn.disabled=Boolean(activeRequest);
  newRunBtn.title=activeRequest?"Сначала останови или дождись результата":"Начать новую анимацию";
 }
 function closeRecentRuns(){cancelSavedRead();setRecentNotice();recentPanel.hidden=true;recentRunBtn.setAttribute("aria-expanded","false");}
 recentRunBtn.addEventListener("click",()=>{
  recentPanel.hidden=!recentPanel.hidden;
  recentRunBtn.setAttribute("aria-expanded",String(!recentPanel.hidden));
  if(!recentPanel.hidden){
   setRecentNotice(savedWriteIssue?"Не удалось сохранить запись истории; видео остаётся в этой вкладке и локальном File Transfer.":"");renderRecentRuns();
   recentPanel.scrollIntoView({block:"start",behavior:"instant"});
  }else{cancelSavedRead();setRecentNotice();}
 });
 function parkRun(preserveDraft=true){
  if(currentRun?.persistentOnly){
   clearSessionOutput();currentRun=null;
  }else if(currentRun){
   // Completion status belongs to the run; editing the next run's quality
   // changes the composer hint but must not replace that saved outcome.
   currentRun.form=preserveDraft?formSnapshot():{...currentRun.form,idea:"",refs:[]};
   const fragment=document.createDocumentFragment();
   // Detach rather than cloning: keep video controls, download links and
   // Blob URL ownership, pause media so old runs don't play out of sight.
   for(const media of sessionOutput.querySelectorAll("video,audio"))media.pause();
   fragment.append(...sessionOutput.childNodes);
   currentRun.fragment=fragment;
   currentRun=null;
  }else if(preserveDraft){freshDraft=formSnapshot();}
  sessionOutput.hidden=true;root.classList.remove("animation-has-session");
 }
 function openRecentRun(record){
  if(activeRequest||!recentRuns.includes(record))return;
  narrationPilot?.close();
  cancelSavedRead();
  if(currentRun===record){closeRecentRuns();recentRunBtn.focus();return;}
  parkRun();currentRun=record;
  if(record.fragment){sessionOutput.append(record.fragment);record.fragment=null;}
  sessionOutput.hidden=false;root.classList.add("animation-has-session");
  restoreForm(record.form);
  status.textContent=record.status;closeRecentRuns();renderRecentRuns();
  recentRunBtn.focus({preventScroll:true});
  revealRunResult();
 }
 function revealRunResult(){
  if(!root.classList.contains("active"))return;
  const artifact=sessionOutput.querySelector(".sirena-generated-artifact");
  if(artifact)artifact.scrollIntoView({block:"start",behavior:"instant"});
 }
 function openFreshRun(){
  if(activeRequest)return;
  narrationPilot?.close();
  cancelSavedRead();
  const choices=formSnapshot();
  if(currentRun)parkRun();
  if(freshDraft){restoreForm(freshDraft);freshDraft=null;}
  else restoreForm({...choices,idea:"",selected:null,refs:[]});
  sessionOutput.hidden=true;root.classList.remove("animation-has-session");
  status.textContent="Не закрывай вкладку во время рендера.";
  closeRecentRuns();renderRecentRuns();syncRibbon();prompt.focus();
 }
 newRunBtn.addEventListener("click",openFreshRun);
 function beginRun(idea){
  // A second generation is a new run too, even if started directly from
  // the previous result's composer. Keep that result rather than replacing it.
  parkRun(false);freshDraft=null;
  currentRun={id:++runSequence,title:idea.slice(0,100),form:{...formSnapshot(),idea:"",refs:[]},status:"В работе",fragment:null};
  recentRuns.unshift(currentRun);
  while(recentRuns.length>5){const old=recentRuns.pop();if(old.fragment)clearOutput(old.fragment);}
  closeRecentRuns();renderRecentRuns();
 }
 function discardRunHistory(){
  for(const record of recentRuns)if(record.fragment)clearOutput(record.fragment);
  recentRuns.length=0;currentRun=null;freshDraft=null;runSequence=0;savedWriteIssue=false;
  closeRecentRuns();renderRecentRuns();
 }
 function renderRefs(){
  releaseUrls();refsPreview.replaceChildren();
  refs.forEach((file,index)=>{
   const url=URL.createObjectURL(file);objectUrls.push(url);
   const item=document.createElement("div");item.className="cf-ref-item";
   const media=isNarrationFile(file)?document.createElement("span"):file.type.startsWith("video/")?document.createElement("video"):document.createElement("img");
   if(isNarrationFile(file)){media.textContent="♪";media.title="Файл озвучки";media.style.cssText="display:grid;place-items:center;width:31px;height:31px;flex:none;color:#bed2e0;font-size:17px;border-radius:6px;background:#222d35";}
   else {media.src=url;if(media.tagName==="VIDEO"){media.muted=true;media.playsInline=true;}}
   const name=document.createElement("span");name.textContent=file.name;
   const remove=document.createElement("button");remove.type="button";remove.textContent="×";remove.setAttribute("aria-label","Удалить "+file.name);
   remove.addEventListener("click",()=>{refs.splice(index,1);renderRefs();});
   item.append(media,name,remove);refsPreview.appendChild(item);
  });
  refCount.textContent=refs.length?refs.length+" / 6 файлов":"до 6 файлов";
  syncReviewOption();
 }
 let activeRequest=null,narrationPilot=null,activeReview=null;
 function showPlanReview(scenes,controller,scope,suggestions,framePreview){
  const {signal}=controller;
  signal.throwIfAborted();
  if(activeRequest!==controller||!scopeStillCurrent(scope)||!root.classList.contains("active")){
   controller.abort(new DOMException("План отменён при смене режима.","AbortError"));signal.throwIfAborted();
  }
  return new Promise((resolve,reject)=>{
   const panel=document.createElement("section");panel.className="cf-plan-review";panel.setAttribute("aria-label","Проверка плана");
   const title=document.createElement("h2");title.textContent="Проверь план";panel.append(title);
   const help=document.createElement("p");help.textContent=(typeof framePreview==="function"&&!suggestions?
    "Структура проверена. По кнопке ниже можно увидеть два кадра до кодирования MP4; это не проверка движения или художественного качества. ":
    "Структура проверена. Это не предпросмотр кадров и не оценка художественного качества. ")+
    "При подтверждении будет использован тот же план, без новых запросов к модели. Время на проверку — 10 минут.";panel.append(help);
   const list=document.createElement("ol");
   for(const [i,scene] of scenes.entries()){
    const item=document.createElement("li"),h=document.createElement("strong");
    h.textContent="Сцена "+(i+1)+" · "+scene.duration+" сек";item.append(h);
    for(const [label,counts] of [["2D-слои",scene.layers],["3D-объекты",scene.objects]]){
     if(!counts.length)continue;
     const row=document.createElement("p");row.textContent=label+": "+counts.reduce((sum,x)=>sum+x.count,0)+" · "+counts.map(x=>x.label+" × "+x.count).join(", ");item.append(row);
    }
    for(const caption of scene.captions){
     const row=document.createElement("p");row.textContent="Подпись: "+caption;item.append(row);
    }
    if(suggestions){
     const row=document.createElement("p");row.textContent=suggestions[i]?"Предложенная реплика: "+suggestions[i]:"Реплика не предложена. Ничего не выдумано.";item.append(row);
    }
    list.append(item);
   }
   panel.append(list);
   const actions=document.createElement("div");actions.className="cf-plan-actions";
   const approve=document.createElement("button"),cancel=document.createElement("button");
   approve.type=cancel.type="button";approve.textContent=suggestions?"Рендерить без звука":"Рендерить этот план";cancel.textContent="Отменить";
   let disposeSpeech=()=>{},disposeFrames=()=>{};
   const stillCurrent=()=>!signal.aborted&&activeRequest===controller&&scopeStillCurrent(scope)&&root.classList.contains("active");
   if(typeof framePreview==="function"&&!suggestions){
    const box=document.createElement("section");box.className="cf-plan-frames";box.setAttribute("aria-label","Предпросмотр кадров");
    const previewBtn=document.createElement("button");previewBtn.type="button";previewBtn.className="option";previewBtn.textContent="Показать 2 кадра";
    const info=document.createElement("p");info.setAttribute("role","status");
    const gallery=document.createElement("div");gallery.className="cf-plan-frame-gallery";
    box.append(previewBtn,info,gallery);panel.append(box);
    let op=null,shown=[],disposed=false,attempted=false;
    previewBtn.addEventListener("click",async event=>{
     if(!event.isTrusted||disposed||attempted||op||!stillCurrent())return;
     attempted=true;previewBtn.disabled=approve.disabled=true;info.textContent="Рисую два выборочных кадра…";
     const own=new AbortController();op=own;
     try{
      const frames=await framePreview(own.signal);
      if(disposed||own.signal.aborted||op!==own||!stillCurrent()){disposeSirenaPlanFramePreviews(frames);return;}
      shown=frames;
      for(const frame of frames){
       const figure=document.createElement("figure"),caption=document.createElement("figcaption");
       const label="Сцена "+frame.scene+" · "+frame.time.toLocaleString("ru-RU",{maximumFractionDigits:2})+" сек внутри сцены";
       frame.canvas.setAttribute("role","img");frame.canvas.setAttribute("aria-label",label);
       caption.textContent=label;figure.append(frame.canvas,caption);gallery.append(figure);
      }
      info.textContent="Кадры уменьшены для просмотра. План не изменён; движение и итоговый MP4 ещё не проверены.";
     }catch(_){if(!disposed&&op===own&&stillCurrent()){
      disposeSirenaPlanFramePreviews(shown);shown=[];gallery.replaceChildren();
      info.textContent="Кадры недоступны. План не изменён; можно подтвердить или отменить.";
     }}
     finally{if(!disposed&&op===own){op=null;if(stillCurrent())approve.disabled=false;}}
    });
    disposeFrames=()=>{disposed=true;op?.abort();op=null;disposeSirenaPlanFramePreviews(shown);shown=[];gallery.replaceChildren();};
   }
   if(suggestions){
    const box=document.createElement("section");box.className="cf-storyboard-speech";box.setAttribute("aria-label","Дикторский текст");
    const title=document.createElement("h3");title.textContent="Дикторский текст (эксперимент)";
    const details=document.createElement("p");details.textContent="Свяжи реплики в общий текст. Он не синхронизирован по отдельным сценам; подписи в видео не меняются. Русский синтетический голос. По кнопке ниже впервые загрузится около 60 МБ проверенных ресурсов, бесплатно и без отправки текста в сеть.";
    const label=document.createElement("label");label.textContent="Утверждаемый текст";
    const text=document.createElement("textarea");text.id="cfStoryboardSpeechText";label.htmlFor=text.id;text.rows=4;text.maxLength=650;text.value=suggestions.filter(Boolean).join("\n");text.placeholder="Введи реплики на русском…";
    const voice=document.createElement("select");voice.setAttribute("aria-label","Голос диктора");for(const [v,n] of [["1","Мужской"],["0","Женский"]]){const o=document.createElement("option");o.value=v;o.textContent=n;voice.append(o);}
    const info=document.createElement("p");info.setAttribute("role","status");info.className="cf-storyboard-voice-status";
    const generate=document.createElement("button"),stopVoice=document.createElement("button"),useVoice=document.createElement("button");
    generate.type=stopVoice.type=useVoice.type="button";generate.textContent="Загрузить ресурсы и озвучить";stopVoice.textContent="Остановить озвучку";useVoice.textContent="Рендерить с этой озвучкой";
    const audio=document.createElement("audio");audio.controls=true;audio.preload="none";audio.hidden=true;
    const attr=document.createElement("a");attr.href="./docs/RU-NARRATION-LICENSES.md";attr.target="_blank";attr.rel="noopener";attr.textContent="Лицензии и синтетические голоса (Tiny-voca-ru)";
    const voiceActions=document.createElement("div");voiceActions.className="cf-plan-actions";voiceActions.append(generate,stopVoice,useVoice);
    box.append(title,details,label,text,voice,voiceActions,info,audio,attr);panel.append(box);
    let op=null,candidate=null,url=null,disposed=false;
    const clearPreview=()=>{audio.pause();audio.removeAttribute("src");audio.load();audio.hidden=true;if(url)URL.revokeObjectURL(url);url=null;candidate=null;};
    const unavailable=()=>window.sirenaStoryboardNarration?.availability()??"Локальная озвучка недоступна.";
    const valid=()=>text.value.trim().length>0&&text.value.trim().length<=650&&/[А-Яа-яЁё]/u.test(text.value);
    const update=()=>{
     const busy=Boolean(op);generate.disabled=busy||!valid()||Boolean(unavailable());stopVoice.hidden=!busy;
     useVoice.hidden=!candidate;useVoice.disabled=busy||!candidate;approve.disabled=busy;text.disabled=voice.disabled=busy;
    };
    const resetPreview=()=>{clearPreview();info.textContent=unavailable();update();};
    text.addEventListener("input",resetPreview);voice.addEventListener("change",resetPreview);
    stopVoice.addEventListener("click",()=>op?.abort(new DOMException("Озвучка отменена.","AbortError")));
    generate.addEventListener("click",async()=>{
     if(disposed||op||!stillCurrent()||!valid()||unavailable())return;
     clearPreview();const own=new AbortController();op=own;update();
     const report=message=>{if(!disposed&&op===own&&stillCurrent())info.textContent=message;};
     try{
      const result=await window.sirenaStoryboardNarration.generate(text.value.trim(),Number(voice.value),own.signal,report);
      own.signal.throwIfAborted();if(disposed||!stillCurrent()||op!==own)return;
      const duration=await sirenaReadNarrationDuration(result.file,own.signal);own.signal.throwIfAborted();
      if(disposed||!stillCurrent()||op!==own)return;
      if(!sirenaNarrationFitsDuration(duration,15)){
       info.textContent=sirenaNarrationTooLongMessage(duration,15)+" Укороти текст и попробуй снова, либо выбери рендер без звука.";return;
      }
      candidate=result.file;url=URL.createObjectURL(candidate);audio.src=url;audio.hidden=false;
      info.textContent="Готово: "+duration.toFixed(2)+" сек. Прослушай перед рендером. Отредактированный текст не отправляется к модели.";
     }catch(error){if(!disposed&&op===own&&stillCurrent())info.textContent=own.signal.aborted?"Озвучка отменена. План сохранён.":String(error?.message||"Не удалось озвучить.").slice(0,160);}
     finally{if(!disposed&&op===own){op=null;update();}}
    });
    useVoice.addEventListener("click",()=>{if(!stillCurrent()||op||!candidate)return;const narration=candidate;cleanup();resolve({narration});});
    disposeSpeech=()=>{disposed=true;op?.abort();op=null;clearPreview();text.value="";};
    info.textContent=unavailable();update();
   }
   actions.append(cancel,approve);panel.append(actions);sessionOutput.append(panel);
   status.textContent="План готов. Рендер ещё не начался.";
   const cleanup=()=>{clearTimeout(timer);signal.removeEventListener("abort",onAbort);disposeFrames();disposeSpeech();panel.remove();};
   const onAbort=()=>{cleanup();reject(signal.reason||new DOMException("План отменён","AbortError"));};
   const abort=message=>controller.abort(new DOMException(message,"AbortError"));
   const timer=setTimeout(()=>abort("Время проверки истекло. Идея сохранена."),10*60*1000);
   signal.addEventListener("abort",onAbort,{once:true});
   cancel.addEventListener("click",()=>abort("План отменён. Идея сохранена."));
   approve.addEventListener("click",()=>{
    if(!stillCurrent()){abort("План отменён при смене режима.");return;}
    if(approve.disabled)return;
    cleanup();resolve(true);
   });
   panel.scrollIntoView({block:"start",behavior:"instant"});approve.focus({preventScroll:true});
  });
 }
 prompt.addEventListener("input",syncReviewOption);
 $id("cfDuration").addEventListener("change",syncReviewOption);
 reviewToggle.addEventListener("change",syncReviewOption);
 $id("providerSelect").addEventListener("change",syncReviewOption);
 new MutationObserver(()=>{if(root.classList.contains("active"))syncReviewOption();})
  .observe($id("providerSelect"),{subtree:true,attributes:true,attributeFilter:["disabled"],childList:true});
 // The default autonomous flow keeps its existing navigation semantics.
 // Opt-in plans cannot be approved from another view or an old account.
 new MutationObserver(()=>{
  if(activeReview&&!root.classList.contains("active"))activeReview.abort(new DOMException("План отменён при смене режима. Идея сохранена.","AbortError"));
  if(root.classList.contains("active"))syncReviewOption();
 }).observe(root,{attributes:true,attributeFilter:["class"]});

 function finishFlow(controller,message){
  if(activeRequest!==controller)return;
  activeRequest=null;if(activeReview===controller)activeReview=null;qualitySelect.disabled=false;syncReviewOption();
  createBtn.textContent="↑";
  createBtn.setAttribute("aria-label","Отправить");
  status.textContent=message;
  if(currentRun)currentRun.status=message;
  renderRecentRuns();
 }
 async function launchFlow(){
  if(activeRequest)return;
  narrationPilot?.close();
  const idea=prompt.value.trim();
  if(!idea){status.textContent="Сначала опиши идею видео.";prompt.focus();return;}
  if(idea.length>5000){status.textContent="Сократи идею видео до 5000 символов.";prompt.focus();return;}
  const requestedReview=reviewToggle.checked,requestedSpeech=speechToggle.checked;
  syncReviewOption();
  if(requestedReview&&reviewToggle.disabled){status.textContent="Проверка плана недоступна для этих параметров. Проверь настройки перед запуском.";return;}
  if(requestedSpeech&&speechToggle.disabled){status.textContent="Предложение реплик недоступно для этих параметров.";return;}
  const controller=new AbortController();
  const reviewPlan=reviewToggle.checked&&!reviewToggle.disabled,suggestSpeech=speechToggle.checked&&!speechToggle.disabled;
  const {signal}=controller,historyOwner=savedHistoryScope();
  cancelSavedRead();
  // Archive before changing the visible status so a previous finished
  // run keeps its own completion message and download.
  beginRun(idea);
  activeRequest=controller;if(reviewPlan)activeReview=controller;qualitySelect.disabled=true;syncReviewOption();
  createBtn.textContent="■";
  createBtn.setAttribute("aria-label","Остановить");
  status.textContent="Подготавливаю видео…";
  renderRecentRuns();
  sessionOutput.hidden=false;
  root.classList.add("animation-has-session");
  const ideaCard=document.createElement("article");
  ideaCard.className="cf-idea-card";
  const ideaTitle=document.createElement("span");
  ideaTitle.textContent="Твоя идея";
  const ideaText=document.createElement("p");
  ideaText.textContent=idea;
  ideaCard.append(ideaTitle,ideaText);
  sessionOutput.append(ideaCard);
  syncRibbon();
  let typing;
  try{
   const attachments=refs.slice();
   const narration=attachments.find(isNarrationFile);
   const visualAttachments=attachments.filter(file=>!isNarrationFile(file));
   const options={
    idea,style:sirenaContentCanonicalStyle(selected),experimentalProvider:sirenaExperimentalProvider(getSelectedProvider()),format:$id("cfFormat").value,duration:$id("cfDuration").value,quality:qualitySelect.value,
    voice:$id("cfVoice").checked,captions:$id("cfCaptions").checked,
    narrationId:null,narrationName:narration?.name||null,narrationDuration:null,
    references:visualAttachments.map(file=>file.name),reviewPlan,suggestSpeech
   };
   typing=createThinking(sessionOutput);
   signal.addEventListener("abort",()=>typing.remove(),{once:true});
   // Measure before saving, clearing references or invoking any provider.
   // A user can correct the selected duration using the same attachment.
   if(options.voice&&narration){
    status.textContent="Проверяю длительность озвучки…";
    const duration=await sirenaReadNarrationDuration(narration,signal);
    signal.throwIfAborted();
    const {seconds}=splitSirenaContentDuration(options.duration);
    if(!sirenaNarrationFitsDuration(duration,seconds))throw Error(sirenaNarrationTooLongMessage(duration,seconds));
    options.narrationDuration=duration;
   }
   signal.throwIfAborted();
   // Do not discard edits made during asynchronous audio preflight.
   const clearSubmittedForm=()=>{
    if(prompt.value.trim()===idea&&refs.length===attachments.length&&refs.every((file,i)=>file===attachments[i])){
     prompt.value="";refs=[];renderRefs();
    }
   };
   // Keep the submitted idea and attachments on cancel, including a stop
   // during planning. Clear only when the user explicitly approves, and
   // never overwrite changes made while waiting.
   if(!reviewPlan)clearSubmittedForm();
   // Save supplied narration for browser-only mux; do not send its raw
   // audio bytes to a text model or include it in the reference context.
   if(options.voice&&narration){
    if(narration.size>100*1024*1024)throw Error("Озвучка превышает лимит 100 МБ.");
    const mime=narration.type.startsWith("audio/")?narration.type:({mp3:"audio/mpeg",wav:"audio/wav",m4a:"audio/mp4",ogg:"audio/ogg",aac:"audio/aac",flac:"audio/flac"})[narration.name.split(".").pop().toLowerCase()]||"audio/wav";
    const saved=await sirenaLargeFileSave(new File([narration],narration.name,{type:mime}),signal);
    signal.throwIfAborted();options.narrationId=saved.id;
   }
   const {attachmentData,largeAttachmentRefs}=await prepareAnimationReferences(visualAttachments,signal,options);
   signal.throwIfAborted();
   const job=createSirenaVideoJob(options,sessionOutput,status,signal);
   await job.run({
    attachments:visualAttachments,attachmentData,largeAttachmentRefs,history:[],signal,typing,animationsOutput:sessionOutput,
    ...(reviewPlan?{confirmPlan:async (scenes,suggestions,framePreview)=>{
     const approved=await showPlanReview(scenes,controller,historyOwner,suggestions,framePreview);
     signal.throwIfAborted();clearSubmittedForm();return approved;
    }}:{})
   });
   signal.throwIfAborted();
   if(job.final){
    // The media bridge already validated and saved this final/draft MP4.
    // Optional diagnostics cannot make its local history entry disappear.
    rememberCompletedResult(job,options,controller,historyOwner);
    status.textContent="Проверяю выборочные кадры…";
    await reportSirenaFinalDiagnostics(job,sessionOutput,signal);
   }
   signal.throwIfAborted();
   finishFlow(controller,job.completionMessage||"Задача завершена.");
   // Keep the actual result title, preview and download below the sticky
   // run header instead of pushing the user directly to the next composer.
   if(job.final)revealRunResult();
  }catch(error){
   const detail=String(error?.message||"").replace(/(?:https?:\/\/[^\s]+|[A-Za-z0-9_-]{45,})/g,"[скрыто]").slice(0,240);
   const reviewCancelled=reviewPlan&&/^(План|Время проверки)/.test(signal.reason?.message||"");
   finishFlow(controller,signal.aborted?(reviewCancelled?signal.reason.message:"Остановлено"):"Не удалось выполнить задачу Animations."+(detail?" "+detail:""));
  }finally{
   typing?.remove();
  }
 }
 const overlay=$id("cfStyleOverlay");
 let stylesOpener=null;
 function openStyles(opener){
  stylesOpener=opener;
  overlay.hidden=false;
  styleOpen.setAttribute("aria-expanded","true");
  syncRibbon();
  search.focus();
 }
 function closeStyles(){
  overlay.hidden=true;
  styleOpen.setAttribute("aria-expanded","false");
  syncRibbon();
  stylesOpener?.focus();
  stylesOpener=null;
 }
 $id("cfCatalogTitle").textContent="Визуальные стили";
 overlay.querySelector(".anim-catalog-head p").textContent=data.length+" визуальных направлений. Изображения — ориентиры стиля, не готовые ролики.";
 overlay.querySelector(".anim-catalog-head > div > span").textContent="SIRENA / БИБЛИОТЕКА";
 search.setAttribute("aria-label","Найти стиль");
 search.placeholder="Найти стиль…";
 styleOpen.addEventListener("click",()=>openStyles(styleOpen));
 $id("cfBrowseStyles").addEventListener("click",event=>{search.value="";setFilter("all");openStyles(event.currentTarget);});
 $id("cfCloseStyles").addEventListener("click",closeStyles);
 overlay.addEventListener("click",event=>{if(event.target.hasAttribute("data-close-styles"))closeStyles();});
 document.addEventListener("keydown",event=>{
  if(overlay.hidden)return;
  if(event.key==="Escape"){event.preventDefault();closeStyles();}
  if(event.key==="Tab"){
   const focusable=[...overlay.querySelectorAll("button, input, [tabindex]")]
    .filter(el=>!el.disabled&&el.tabIndex>=0&&el.getClientRects().length>0);
   const first=focusable[0],last=focusable[focusable.length-1];
   if(!first)return;
   if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}
   else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
  }
 });
 root.querySelectorAll("[data-anim-suggest]").forEach(btn=>btn.addEventListener("click",()=>{
  // Keep familiar quick starts, but never overwrite an unsent draft or
  // silently change its style/settings while it has references.
  if(activeRequest||!root.classList.contains("active"))return;
  if(prompt.value.trim()||refs.length){status.textContent="Черновик уже есть. Быстрый пример не заменил твою идею или файлы.";return;}
  const style=sirenaContentCanonicalStyle(btn.dataset.animStyle);
  const index=data.findIndex(item=>item.name===style);
  if(index>=0)chooseStyle(index);
  prompt.value=btn.dataset.animSuggest;
  syncReviewOption();prompt.focus();
 }));
 grid.addEventListener("click",event=>{const card=event.target.closest("[data-style-index]");if(card)chooseStyle(Number(card.dataset.styleIndex));});
 filters.addEventListener("click",event=>{const btn=event.target.closest("[data-filter]");if(btn)setFilter(btn.dataset.filter);});
 search.addEventListener("input",render);
 $id("cfClear").addEventListener("click",()=>{selected=null;render();status.textContent="Выбор стиля сброшен.";});
 $id("cfQuickStarts").addEventListener("click",event=>{
  const card=event.target.closest("[data-quick]");if(!card||activeRequest||!root.classList.contains("active"))return;
  if(prompt.value.trim()||refs.length){status.textContent="Черновик уже есть. Быстрый пример не заменил твою идею или файлы.";return;}
  const name=card.dataset.quick;const canonical=sirenaContentCanonicalStyle(name);const index=data.findIndex(item=>item.name===canonical);
  if(index>=0)chooseStyle(index);else{selected=null;render();}
  if(!prompt.value.trim())prompt.value=({ "3D Explainer":"Объясни, как работает [тема], через впечатляющие 3D-сцены и понятные визуальные метафоры.","Roblox Story Shorts":"В этом городе действует странное правило: [правило]. Покажи историю с неожиданным поворотом.","Short Film":"Короткая кинематографичная история о [герой] и [конфликт], с сильной атмосферой и финалом.","Product Ads":"Создай эффектный рекламный ролик для [продукт]: макросъёмка, выразительный свет и премиальный 3D-рендер."})[name]||"";
  prompt.focus();
  composerWrap.scrollIntoView({behavior:motionOff()?"instant":"smooth",block:"center"});
 });
 refsInput.addEventListener("change",()=>{
  const incoming=Array.from(refsInput.files||[]);
  const room=Math.max(0,6-refs.length);
  let narrationAttached=refs.some(isNarrationFile),duplicateNarration=false,accepted=0;
  for(const file of incoming){
   if(isNarrationFile(file)&&narrationAttached){duplicateNarration=true;continue;}
   if(accepted>=room)break;
   refs.push(file);accepted++;
   if(isNarrationFile(file))narrationAttached=true;
  }
  if(duplicateNarration)status.textContent="Для озвучки можно прикрепить один готовый аудиофайл.";
  else if(incoming.length>room)status.textContent="Можно добавить не больше 6 файлов.";
  else if(narrationAttached)status.textContent="Готовая озвучка прикреплена; включи озвучку, чтобы добавить её в MP4.";
  renderRefs();refsInput.value="";
 });
 createBtn.addEventListener("click",()=>{
  if(!activeRequest)return launchFlow();
  const controller=activeRequest;
  controller.abort();
  finishFlow(controller,"Остановлено");
 });
 prompt.addEventListener("keydown",event=>{if(event.key==="Enter"&&!event.isComposing&&event.keyCode!==229&&!event.shiftKey&&settings.enterToSend!==false){event.preventDefault();launchFlow();}});
 // Abort before Firebase switches the account-scoped local store.
 document.addEventListener("sirena-account-changing",()=>{
  const request=activeRequest;activeRequest=null;activeReview=null;request?.abort();
  closeExample();qualitySelect.disabled=false;qualitySelect.value="auto";reviewToggle.checked=false;speechToggle.checked=false;
  selected=null;activeFilter="all";ribbonFilter="all";refs=[];prompt.value="";search.value="";
  clearSessionOutput();discardRunHistory();sessionOutput.hidden=true;root.classList.remove("animation-has-session");
  createBtn.textContent="↑";createBtn.setAttribute("aria-label","Отправить");
  status.textContent="Не закрывай вкладку во время рендера.";
  if(!overlay.hidden)closeStyles();
  setFilter("all");renderRefs();syncRibbon();
 });
 narrationPilot=window.createSirenaRuNarrationPanel?.({
  root,anchor:refLabel,
  canGenerate:()=>!activeRequest&&root.classList.contains("active"),
  videoDuration:()=>splitSirenaContentDuration($id("cfDuration").value).seconds,
  onApply:(file,seconds)=>{
   if(activeRequest||!root.classList.contains("active"))return "Сначала завершите текущую задачу.";
   if(refs.some(isNarrationFile))return "Уже есть озвучка. Сначала удалите прикреплённый файл.";
   if(refs.length>=6)return "Можно прикрепить не больше 6 файлов.";
   refs.push(file);$id("cfVoice").checked=true;renderRefs();
   const target=splitSirenaContentDuration($id("cfDuration").value).seconds;
   status.textContent="Локальная озвучка прикреплена. "+(!sirenaNarrationFitsDuration(seconds,target)?"Озвучка длиннее выбранного видео; выберите более длинный ролик.":"Она будет добавлена при запуске видео.");
   return "";
  }
 });
 render();renderRefs();renderRecentRuns();syncRibbon();
})();
