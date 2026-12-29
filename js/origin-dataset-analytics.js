"use strict";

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
