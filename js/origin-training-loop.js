"use strict";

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
