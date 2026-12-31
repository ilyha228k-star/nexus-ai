"use strict";

// Contact sheets use the same local renderer as the actual MP4. No external
// imagery is fetched, only three small samples of the existing scene.
async function buildSirenaReviewContactSheet(scene,width,height,signal){
  signal?.throwIfAborted();
  if(!scene?.layers?.length||scene.objects?.length)throw Error("Визуальная проверка пока поддерживает 2D.");
  await prepareSirenaVectorArt(scene);signal?.throwIfAborted();
  const factor=320/Math.max(width,height),w=Math.max(2,Math.round(width*factor)),h=Math.max(2,Math.round(height*factor));
  const canvas=document.createElement("canvas"),sample=document.createElement("canvas");
  canvas.width=w*3;canvas.height=h;sample.width=w;sample.height=h;
  const output=canvas.getContext("2d",{alpha:false}),ctx=sample.getContext("2d",{alpha:false});
  if(!output||!ctx)throw Error("Не удалось подготовить кадры проверки.");
  try{
    const times=[.06,.5,.93];
    for(let i=0;i<times.length;i++){
      signal?.throwIfAborted();
      const t=times[i];drawSirenaSceneBackground(ctx,scene,w,h);
      for(const layer of scene.layers)drawSirena2DLayer(ctx,layer,t,w,h,t*scene.duration);
      drawSirenaSceneCaptions(ctx,scene.captions,t*scene.duration,w,h);
      output.drawImage(sample,i*w,0);
    }
    const url=canvas.toDataURL("image/jpeg",.82),base64=url.split(",")[1];
    if(!base64||base64.length>682000)throw Error("Контактный лист слишком большой.");
    return {name:"sirena-review.jpg",mime_type:"image/jpeg",data:base64};
  }finally{canvas.width=canvas.height=sample.width=sample.height=1;}
}

async function reviewSirenaPilotScene(scene,options,width,height,signal){
  const contact=await buildSirenaReviewContactSheet(scene,width,height,signal);
  const message="Проверь по 3 кадрам слева направо результат анимации. Главный критерий — соответствует ли визуал замыслу, узнаваемы ли предметы и взаимосвязь частей, читается ли требуемое движение, есть ли осмысленная композиция. Не оценивай художественный вкус вместо требований. Если вместо предметов случайные формы, герой обрезан или пропущен, существенное действие не читается — revise. Если всё основное различимо — pass. Не утверждай, что просмотрено видео, это три кадра. Ответ JSON verdict и issue. Замысел пользователя: "+String(options.idea||"").slice(0,6000)+(options.style?"\nВыбранный стиль: "+String(options.style).slice(0,100):"");
  const r=await requestSirenaChatApi({requestMessage:message,attachmentData:[contact],history:[],signal:AbortSignal.any([signal,AbortSignal.timeout(45000)]),requestOptions:{provider:"auto",thinkingLevel:"low",optimize:false,subagents:false},videoReview:true});
  let verdict;try{verdict=JSON.parse(r.reply);}catch(_){throw Error("Проверяющий не вернул JSON.");}
  if(!["pass","revise"].includes(verdict?.verdict)||typeof verdict.issue!=="string"||verdict.issue.length>180||(verdict.verdict==="revise"&&!verdict.issue.trim()))throw Error("Некорректный ответ проверяющего.");
  return {verdict:verdict.verdict,issue:verdict.issue,provider:r.provider};
}
