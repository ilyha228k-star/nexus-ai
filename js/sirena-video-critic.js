"use strict";

// Contact sheets use the same local renderer as the actual MP4. No external
// imagery is fetched, only three small samples of the existing scene.
async function buildSirenaReviewContactSheet(scene,width,height,signal){
  signal?.throwIfAborted();
  if(!scene?.layers?.length||scene.objects?.length)throw Error("Визуальная проверка пока поддерживает 2D.");
  await prepareSirenaVectorArt(scene);signal?.throwIfAborted();
  // Draw at export resolution, then scale the finished frame. Rendering
  // directly at thumbnail size changes pixel-sized text, strokes, and
  // captions compared with the exported MP4.
  const factor=Math.min(1,576/Math.max(width,height)),w=Math.max(2,Math.round(width*factor)),h=Math.max(2,Math.round(height*factor));
  // Separate, labeled stills. Without gutters the critic can confuse the
  // edges of adjacent frames with disconnected parts of a single scene.
  const gap=8,header=23,cols=w>h?2:3,rows=Math.ceil(3/cols);
  const canvas=document.createElement("canvas"),sample=document.createElement("canvas");
  canvas.width=cols*w+(cols+1)*gap;canvas.height=rows*(h+header)+(rows+1)*gap;sample.width=width;sample.height=height;
  const output=canvas.getContext("2d",{alpha:false}),ctx=sample.getContext("2d",{alpha:false});
  if(!output||!ctx)throw Error("Не удалось подготовить кадры проверки.");
  try{
    const times=[.06,.5,.93];
    output.fillStyle="#101522";output.fillRect(0,0,canvas.width,canvas.height);
    for(let i=0;i<times.length;i++){
      signal?.throwIfAborted();
      const t=times[i];drawSirenaSceneBackground(ctx,scene,width,height);
      for(const layer of scene.layers)drawSirena2DLayer(ctx,layer,t,width,height,t*scene.duration);
      drawSirenaSceneCaptions(ctx,scene.captions,t*scene.duration,width,height);
      const x=gap+(i%cols)*(w+gap),y=gap+Math.floor(i/cols)*(h+header+gap);
      output.fillStyle="#252b35";output.fillRect(x,y,w,header);
      output.fillStyle="#ffffff";output.font="bold 12px sans-serif";output.textBaseline="middle";
      output.fillText("FRAME "+(i+1)+"  |  "+(t*scene.duration).toFixed(1)+"s",x+7,y+header/2);
      output.drawImage(sample,x,y+header,w,h);
      output.strokeStyle="#8293aa";output.lineWidth=1;output.strokeRect(x+.5,y+header+.5,w-1,h-1);
    }
    let base64="";
    for(const quality of [.88,.78,.65]){
      base64=canvas.toDataURL("image/jpeg",quality).split(",")[1];
      if(base64&&base64.length<=682000)break;
    }
    if(!base64||base64.length>682000)throw Error("Контактный лист слишком большой.");
    return {name:"sirena-review.jpg",mime_type:"image/jpeg",data:base64};
  }finally{canvas.width=canvas.height=sample.width=sample.height=1;}
}

async function reviewSirenaPilotScene(scene,options,width,height,signal){
  const contact=await buildSirenaReviewContactSheet(scene,width,height,signal);
  const message="Проверь три отдельные пронумерованные рамки FRAME 1, FRAME 2, FRAME 3; внутри каждой находится полный кадр, тёмные просветы и заголовки между ними — только оформление листа, не элементы сцены. Не соединяй части разных рамок и не трактуй границы листа как обрезание персонажа. Оцени каждую рамку отдельно, затем согласованность героя между тремя кадрами. Главный критерий — соответствует ли визуал замыслу, узнаваемы ли предметы и взаимосвязь частей, читается ли требуемое движение, есть ли осмысленная композиция. Не оценивай художественный вкус вместо требований. Если вместо предметов случайные формы, герой обрезан или пропущен, существенное действие не читается — revise. Если всё основное различимо — pass. Не утверждай, что просмотрено видео, это три кадра. Ответ JSON verdict и issue. Замысел пользователя: "+String(options.idea||"").slice(0,6000)+(options.style?"\nВыбранный стиль: "+String(options.style).slice(0,100):"");
  const r=await requestSirenaChatApi({requestMessage:message,attachmentData:[contact],history:[],signal:AbortSignal.any([signal,AbortSignal.timeout(45000)]),requestOptions:{provider:"auto",thinkingLevel:"low",optimize:false,subagents:false},videoReview:true});
  let verdict;try{verdict=JSON.parse(r.reply);}catch(_){throw Error("Проверяющий не вернул JSON.");}
  if(!["pass","revise"].includes(verdict?.verdict)||typeof verdict.issue!=="string"||verdict.issue.length>180||(verdict.verdict==="revise"&&!verdict.issue.trim()))throw Error("Некорректный ответ проверяющего.");
  return {verdict:verdict.verdict,issue:verdict.issue,provider:r.provider,contact};
}

// Retain the exact small locally generated preview after a rejection. This
// is not a video or an accepted output; it is inspectable diagnostic evidence.
function showSirenaReviewPreview(output,contact){
  if(!output||contact?.mime_type!=="image/jpeg"||typeof contact.data!=="string"||
     contact.data.length>682000||!/^[-_A-Za-z0-9+/=]+$/.test(contact.data))return;
  const box=document.createElement("figure");box.className="sirena-review-preview";
  box.style.cssText="max-width:760px;margin:12px 0;padding:12px;border:1px solid var(--border);border-radius:14px;overflow:hidden";
  const title=document.createElement("figcaption");title.textContent="Пробные кадры, отклонённые проверкой (не готовое видео)";
  const img=document.createElement("img");img.alt="Три проверенных кадра анимации";img.src="data:image/jpeg;base64,"+contact.data;
  img.style.cssText="display:block;width:100%;height:auto;object-fit:contain;margin-top:9px;border-radius:8px";
  box.append(title,img);output.appendChild(box);
}
