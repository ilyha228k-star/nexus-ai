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
 recentPanel.setAttribute("aria-label","Недавние анимации в этой вкладке");
 const recentHelp=document.createElement("p");recentHelp.textContent="До 5 последних анимаций · только в этой вкладке";
 const recentList=document.createElement("div");recentList.className="cf-recent-list";
 recentPanel.append(recentHelp,recentList);
 root.querySelector(".anim-chat-head").after(recentPanel);
 const newRunBtn=$id("cfNewSession"),recentRunBtn=$id("cfRecentSessions");
 const styleOpen=$id("cfOpenStyles");
 styleOpen.setAttribute("aria-haspopup","dialog");
 styleOpen.setAttribute("aria-controls","cfStyleOverlay");
 styleOpen.setAttribute("aria-expanded","false");
 const qualitySelect=$id("cfQuality");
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
 new MutationObserver(syncRibbon).observe(root,{attributes:true,attributeFilter:["class"]});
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
 // Keep at most five run DOMs in this tab, rather than serializing videos,
 // object URLs, prompts or references into ordinary chat or account storage.
 const recentRuns=[];let currentRun=null,freshDraft=null,runSequence=0;
 function formSnapshot(){
  return {idea:prompt.value,selected,refs:refs.slice(),format:$id("cfFormat").value,duration:$id("cfDuration").value,quality:qualitySelect.value,voice:$id("cfVoice").checked,captions:$id("cfCaptions").checked};
 }
 function restoreForm(form){
  prompt.value=form.idea||"";selected=form.selected||null;refs=(form.refs||[]).slice();
  $id("cfFormat").value=form.format;
  $id("cfDuration").value=form.duration;
  qualitySelect.value=form.quality;
  $id("cfVoice").checked=Boolean(form.voice);
  $id("cfCaptions").checked=Boolean(form.captions);
  render();renderRefs();syncRibbon();
 }
 function renderRecentRuns(){
  recentList.replaceChildren();
  if(!recentRuns.length){const empty=document.createElement("p");empty.textContent="Здесь появятся запущенные анимации.";recentList.append(empty);}
  for(const record of recentRuns){
   const item=document.createElement("button");item.type="button";item.className="cf-recent-run";item.disabled=Boolean(activeRequest);
   const title=document.createElement("strong");title.textContent=record.title;
   const summary=document.createElement("small");summary.textContent=record.status||"В работе";
   item.append(title,summary);if(record===currentRun)item.setAttribute("aria-current","true");
   item.addEventListener("click",()=>openRecentRun(record));
   recentList.append(item);
  }
  newRunBtn.disabled=Boolean(activeRequest);
  newRunBtn.title=activeRequest?"Сначала останови или дождись результата":"Начать новую анимацию";
 }
 function closeRecentRuns(){recentPanel.hidden=true;recentRunBtn.setAttribute("aria-expanded","false");}
 recentRunBtn.addEventListener("click",()=>{
  recentPanel.hidden=!recentPanel.hidden;
  recentRunBtn.setAttribute("aria-expanded",String(!recentPanel.hidden));
  if(!recentPanel.hidden){
   renderRecentRuns();
   recentPanel.scrollIntoView({block:"start",behavior:"instant"});
  }
 });
 function parkRun(preserveDraft=true){
  if(currentRun){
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
  recentRuns.length=0;currentRun=null;freshDraft=null;runSequence=0;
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
 }
 let activeRequest=null;
 function finishFlow(controller,message){
  if(activeRequest!==controller)return;
  activeRequest=null;qualitySelect.disabled=false;
  createBtn.textContent="↑";
  createBtn.setAttribute("aria-label","Отправить");
  status.textContent=message;
  if(currentRun)currentRun.status=message;
  renderRecentRuns();
 }
 async function launchFlow(){
  if(activeRequest)return;
  const idea=prompt.value.trim();
  if(!idea){status.textContent="Сначала опиши идею видео.";prompt.focus();return;}
  if(idea.length>5000){status.textContent="Сократи идею видео до 5000 символов.";prompt.focus();return;}
  const controller=new AbortController();
  const {signal}=controller;
  // Archive before changing the visible status so a previous finished
  // run keeps its own completion message and download.
  beginRun(idea);
  activeRequest=controller;qualitySelect.disabled=true;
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
    narrationId:null,narrationName:narration?.name||null,
    references:visualAttachments.map(file=>file.name)
   };
   typing=createThinking(sessionOutput);
   signal.addEventListener("abort",()=>typing.remove(),{once:true});
   prompt.value="";
   refs=[];renderRefs();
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
    attachments:visualAttachments,attachmentData,largeAttachmentRefs,history:[],signal,typing,animationsOutput:sessionOutput
   });
   signal.throwIfAborted();
   if(job.final){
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
   finishFlow(controller,signal.aborted?"Остановлено":"Не удалось выполнить задачу Animations."+(detail?" "+detail:""));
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
  const style=sirenaContentCanonicalStyle(btn.dataset.animStyle);
  const index=data.findIndex(item=>item.name===style);
  if(index>=0)chooseStyle(index);
  prompt.value=btn.dataset.animSuggest;
  prompt.focus();
 }));
 grid.addEventListener("click",event=>{const card=event.target.closest("[data-style-index]");if(card)chooseStyle(Number(card.dataset.styleIndex));});
 filters.addEventListener("click",event=>{const btn=event.target.closest("[data-filter]");if(btn)setFilter(btn.dataset.filter);});
 search.addEventListener("input",render);
 $id("cfClear").addEventListener("click",()=>{selected=null;render();status.textContent="Выбор стиля сброшен.";});
 $id("cfQuickStarts").addEventListener("click",event=>{
  const card=event.target.closest("[data-quick]");if(!card)return;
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
 prompt.addEventListener("keydown",event=>{if(event.key==="Enter"&&!event.shiftKey){event.preventDefault();launchFlow();}});
 // Abort before Firebase switches the account-scoped local store.
 document.addEventListener("sirena-account-changing",()=>{
  const request=activeRequest;activeRequest=null;request?.abort();
  qualitySelect.disabled=false;qualitySelect.value="auto";
  selected=null;activeFilter="all";ribbonFilter="all";refs=[];prompt.value="";search.value="";
  clearSessionOutput();discardRunHistory();sessionOutput.hidden=true;root.classList.remove("animation-has-session");
  createBtn.textContent="↑";createBtn.setAttribute("aria-label","Отправить");
  status.textContent="Не закрывай вкладку во время рендера.";
  if(!overlay.hidden)closeStyles();
  setFilter("all");renderRefs();syncRibbon();
 });
 render();renderRefs();renderRecentRuns();syncRibbon();
})();
