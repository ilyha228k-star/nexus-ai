"use strict";

/* Keep the ORIGIN dataset across page reloads in this browser. */
const ORIGIN_DATASET_STORAGE_KEY="sirena_origin_dataset_v1";
const originDatasetField=originEl("originDataset");
try{
  const savedDataset=localStorage.getItem(ORIGIN_DATASET_STORAGE_KEY);
  if(originDatasetField&&!originDatasetField.value&&savedDataset)originDatasetField.value=savedDataset.slice(0,120000);
}catch(_){}
originDatasetField?.addEventListener("input",()=>{
  try{localStorage.setItem(ORIGIN_DATASET_STORAGE_KEY,originDatasetField.value.slice(0,120000));}
  catch(_){originEl("originTeacherStatus").textContent="Не удалось сохранить датасет локально. Скачай резервную копию текста.";}
});

/* ORIGIN separate page navigation + local model chat */
function originSetTab(viewId){
  const names={originView:"Создать свою ИИ",originModelsView:"Мои модели",originAnalyticsView:"Аналитика",originChatView:"Чат с моей ИИ"};
  document.querySelectorAll("[data-origin-page]").forEach(btn=>btn.classList.toggle("active",btn.dataset.originPage===viewId));
  $("pageName").textContent=names[viewId]||"SIRENA ORIGIN";
}
document.querySelectorAll("[data-origin-page]").forEach(btn=>btn.addEventListener("click",()=>showView(btn.dataset.originPage)));
document.querySelector("[data-origin-exit]")?.addEventListener("click",()=>showView("chatView"));
function originDrawAccuracyChart(){
  const canvas=originEl("originAccuracyChart");if(!canvas)return;
  const c=canvas.getContext("2d"),w=canvas.width,h=canvas.height;c.clearRect(0,0,w,h);
  c.strokeStyle="rgba(140,140,150,.22)";for(let i=1;i<=4;i++){const y=i*h/5;c.beginPath();c.moveTo(42,y);c.lineTo(w-12,y);c.stroke();}
  if(!originHistory.length){c.fillStyle="#999";c.font="17px sans-serif";c.fillText("График появится после обучения",52,h/2);return;}
  const vals=originHistory.map(x=>x.accuracy*100);c.strokeStyle="#a78bfa";c.lineWidth=3;c.beginPath();
  vals.forEach((v,i)=>{const x=42+(w-58)*(vals.length===1?1:i/(vals.length-1)),y=18+(h-42)*(1-v/100);if(i===0)c.moveTo(x,y);else c.lineTo(x,y);});c.stroke();
  c.fillStyle="#999";c.font="11px sans-serif";c.fillText("100%",8,14);c.fillText("0%",8,h-8);
}
function originUpdateInsight(){
  const el=originEl("originInsight");if(!el)return;
  if(!originHistory.length){el.textContent="После обучения здесь появится разбор результатов.";return;}
  const first=originHistory[0],last=originHistory[originHistory.length-1],delta=first.loss-last.loss;
  const verdict=delta>0.01?"Ошибка снизилась — модель усваивает закономерности из датасета.":delta< -0.01?"Ошибка выросла. Попробуй снизить скорость обучения или улучшить датасет.":"Ошибка почти не изменилась. Попробуй другой текст или параметры обучения.";
  el.textContent="Разбор результатов\n• Эпох выполнено: "+originHistory.length+"\n• Изменение Loss: "+(delta>=0?"−":"+")+Math.abs(delta).toFixed(4)+"\n• Текущая точность: "+(last.accuracy*100).toFixed(1)+"%\n• Вывод: "+verdict+"\nВажно: это метрики компактного символьного Transformer, а не оценка большой языковой модели.";
}
function originFindDatasetAnswer(question){
  const raw=originEl("originDataset")?.value||"";
  if(!raw.trim())return null;
  const normalize=value=>value.toLocaleLowerCase("ru-RU").replace(/ё/g,"е").replace(/[^\p{L}\p{N}]+/gu," ").trim();
  const stop=new Set(["что","это","как","почему","зачем","когда","где","кто","чем","для","или","при","про","мне","можно","такое","такой","такая","будет","есть","ли","а","и","в","на","по","из","у","с","за","от","до","не","мой","моя","мое","расскажи","объясни","скажи"]);
  const terms=value=>normalize(value).split(/\s+/).filter(x=>x.length>1&&!stop.has(x));
  const q=terms(question);if(!q.length)return null;
  const records=[];
  const lines=raw.split(/\r?\n/);
  for(let i=0;i<lines.length;i++){
    const match=lines[i].match(/^\s*(?:Вопрос|Вопрос пользователя|Q)\s*:\s*(.+)$/i);
    if(!match)continue;
    let answer="";
    for(let j=i+1;j<lines.length;j++){
      const a=lines[j].match(/^\s*(?:Ответ|Ответ ассистента|A)\s*:\s*(.*)$/i);
      if(a){answer=a[1].trim();for(let k=j+1;k<lines.length&&!/^\s*(?:Вопрос|Вопрос пользователя|Q)\s*:/i.test(lines[k]);k++){if(lines[k].trim())answer+="\n"+lines[k].trim();}break;}
      if(/^\s*(?:Вопрос|Вопрос пользователя|Q)\s*:/i.test(lines[j]))break;
    }
    if(answer)records.push({question:match[1].trim(),answer});
  }
  let best=null,bestScore=0;
  const qset=new Set(q);
  for(const record of records){
    const candidate=terms(record.question);if(!candidate.length)continue;
    const overlap=candidate.filter(t=>qset.has(t)).length;
    const precision=overlap/candidate.length,recall=overlap/q.length;
    const exact=normalize(record.question)===normalize(question);
    const score=exact?1:(2*precision*recall/Math.max(.0001,precision+recall));
    if(score>bestScore){bestScore=score;best=record;}
  }
  return best&&bestScore>=.42?{...best,score:bestScore}:null;
}
originEl("originChatSend")?.addEventListener("click",()=>{
  const field=originEl("originChatInput"),feed=originEl("originChatFeed"),message=field.value.trim();
  if(!message)return;
  const empty=feed.querySelector(".origin-chat-empty");if(empty)empty.remove();
  const user=document.createElement("div");user.className="origin-chat-msg user";user.textContent=message;feed.appendChild(user);
  try{
    const match=originFindDatasetAnswer(message);
    const bot=document.createElement("div");bot.className="origin-chat-msg";
    if(match){
      bot.textContent=match.answer+"\n\nИсточник: обучающий датасет SIRENA ORIGIN.";
    }else if(originModel&&window.SirenaOriginEngine){
      const count=Math.max(20,Math.min(300,Number(originEl("originTokens").value)||120));
      const temperature=Math.max(.2,Math.min(2,Number(originEl("originTemperature").value)||.8));
      const generated=window.SirenaOriginEngine.generate(originModel,message,count,temperature);
      const continuation=Array.from(generated).slice(Array.from(message).length).join("").trim();
      bot.textContent=continuation
        ?"В датасете не найден подходящий ответ. Ниже — экспериментальное продолжение маленькой языковой модели, оно может быть бессмысленным:\n"+continuation
        :"Я пока не нашла подходящий ответ. Добавь в Teacher Mode пары вопрос-ответ по этой теме.";
    }else{
      bot.textContent="В датасете пока не найден подходящий ответ. Создай блоки с парами «Вопрос / Ответ» в Teacher Mode. После этого я смогу искать ответы в корпусе; для генерации текста отдельно создай и обучи модель.";
    }
    feed.appendChild(bot);field.value="";
  }catch(error){
    const bot=document.createElement("div");bot.className="origin-chat-msg";
    bot.textContent="Ошибка генерации: "+(error&&error.message?error.message:"неизвестная ошибка");feed.appendChild(bot);
  }
  feed.scrollTop=feed.scrollHeight;
});
originEl("originChatInput")?.addEventListener("keydown",e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();originEl("originChatSend").click();}});
const originDrawChartBase=originDrawChart;
originDrawChart=function(){originDrawChartBase();originDrawAccuracyChart();originUpdateInsight();};
