"use strict";

/* Explicit long typography scripts only. The user owns the literal copy;
 * the model owns the aesthetic choices. Local scheduling prevents the model
 * from regenerating the entire script in every shot. */
function sirenaKineticSequenceReadingSeconds(text){
 const chars=Array.from(text).length,words=text.trim().split(/\s+/u).filter(Boolean).length;
 return Math.max(1.0,chars/14.5,words/2.35);
}
function sirenaKineticSequenceContract(options,seconds,request={}){
 if(sirenaMotionDesignStyle(options)!=="kinetic"||seconds<=8||options.references?.length||options.videoReferenceFrames||request.attachmentData?.length||request.largeAttachmentRefs?.length||request.attachments?.length||sirenaKineticStaticIntent(options.idea))return null;
 const idea=String(options.idea||""),matches=[...idea.matchAll(/"([^"\r\n]*)"|“([^”\r\n]*)”|«([^»\r\n]*)»/gu)];
 if(!matches.length)return null;
 const prefix=idea.slice(0,matches[0].index),last=matches.at(-1),suffix=idea.slice(last.index+last[0].length);
 const outside=idea.replace(/"[^"\r\n]*"|“[^”\r\n]*”|«[^»\r\n]*»/gu," ");
 // Never infer a script from incidental quotes, examples, mixed directions,
 // or reference material. Marked, direct verbatim display instructions only.
 const exact=/\bexact(?:ly)?\b|\bverbatim\b|дословно|точно|точный текст/i.test(outside);
 const ordered=matches.length>1&&/\b(?:then|next|followed by|in order)\b|затем|потом|далее|по порядку|последовател|[→➜]/iu.test(outside);
 const directive=/\b(?:show|display|animate|use|text|words|phrases|lines|sequence|kinetic|typography)\b|типограф|покаж|анимиру|вывед|текст|фраз|надпис|слова|последовател/i.test(prefix);
 if(!(exact||ordered)||!directive&&prefix.trim()&&!/^(?:[\s:;,.→➜-])*$/u.test(prefix))return null;
 const constraintsRemoved=outside.replace(/\b(?:no|without|do not|don’t|don't|never)\s+(?:extra (?:words?|text|labels?|copy)|repeats?|repeating|repeat (?:words?|phrases?)|translations?|translate|paraphrase|add (?:words?|text|labels?))\b/giu,"").replace(/(?:без (?:лишн[а-яё]* (?:слов[а-яё]*|текст[а-яё]*|надпис[а-яё]*)|повтор[а-яё]*|перевод[а-яё]*)|не (?:повтор[а-яё]*|перевод[а-яё]*|добавл[а-яё]*))/giu,"");
 if(/["“”«»]/u.test(outside)||outside.length>500||/\b(?:example|reference|translate|paraphrase|add|extra|explain|dialogue|narrat\w*|story|repeat|except|skip|omit|timing)\b|пример|референс|перевед|перевод|перефраз|добав|дополн|объясн|диалог|озвуч|диктор|сюжет|повтор|кроме|пропус|тайминг/i.test(constraintsRemoved))return null;
 const durations=[...outside.matchAll(/(\d+)\s*[-–]?\s*(?:seconds?|secs?\b|секунд[а-яё]*|сек\b)/giu)];
 if(durations.some(m=>Number(m[1])!==seconds))return null;
 const tail=suffix.trim().replace(/^[,.;:!?\s]+/u,"");
 if(tail&&!/^(?:in\b|with\b|using\b|style\b|visual\b|palette\b|colors?\b|exactly\b|verbatim\b|no\b|without\b|do not\b|for\s+\d+|на\s+\d+|в\s|с\s|стиль|цвет|палитр|оформ|дословно|точно|без\s|не\s)/iu.test(tail))return null;
 for(let i=1;i<matches.length;i++){
  const between=idea.slice(matches[i-1].index+matches[i-1][0].length,matches[i].index).trim();
  if(!/^(?:(?:[,.!?;:→➜>\-–—/]|\s)+|\d{1,2}[.)]|\b(?:and|then|next|followed by|finally)\b|(?:и|затем|потом|далее|следом|после этого|в конце|в финале))*$/iu.test(between))return null;
 }
 const phrases=matches.map(m=>m[1]??m[2]??m[3]);
 const visualContext=[prefix.trim(),suffix.trim()].filter(Boolean).join(" ").slice(0,500);
 return {phrases,visualContext};
}
function planSirenaKineticSequence(options,seconds,baselineParts,request={}){
 const contract=sirenaKineticSequenceContract(options,seconds,request);if(!contract)return null;
 const fail=message=>{throw Error("SIRENA_KINETIC_SEQUENCE: "+message);};
 const {phrases}=contract,shots=baselineParts.length;
 if(phrases.length<shots)fail("Для "+seconds+" сек нужно не меньше "+shots+" отдельных фраз. Сократи длительность или добавь нужный текст; фразы не будут повторены автоматически.");
 if(phrases.length>shots*4)fail("В одной сцене допускается до четырёх фраз. Сократи текст или увеличь длительность.");
 // The local Canvas wrapper normalizes ordinary whitespace; unsupported
 // literal spacing/control characters are rejected rather than rewritten.
 if(phrases.some(s=>!s.trim()||s!==s.trim()||/\s{2,}|[^\S ]/u.test(s)||s.length>96||/[\u0000-\u001f\u007f]/u.test(s)||/<(?:\/?[a-z][^<>\n]{0,100}>|!|\?)/i.test(s)||/(?:https?:|javascript:|data:|file:|blob:|www\.)/i.test(s)))fail("Каждая дословная фраза должна быть обычным текстом от 1 до 96 символов, без ссылок, разметки и лишних пробелов.");
 const minimum=phrases.map(text=>sirenaKineticSequenceReadingSeconds(text)+.40),slackTarget=(seconds-minimum.reduce((n,x)=>n+x,0))/phrases.length;
 if(slackTarget< -1e-8||minimum.some(x=>x>8))fail("Текст не помещается в выбранную длительность с читаемыми паузами. Сократи фразы или увеличь длительность.");
 // Contiguous partition, same number of calls as the legacy split. Search
 // integer-duration 5..8s groups, balance spare reading time per phrase.
 const memo=new Map(),N=phrases.length,ideal=seconds/shots;
 function solve(at,left,time){
  if(!left)return at===N&&time===0?{cost:0,groups:[]}:null;
  const remaining=N-at;if(remaining<left||remaining>left*4||time<left*5||time>left*8)return null;
  const key=at+"/"+left+"/"+time;if(memo.has(key))return memo.get(key);
  let best=null;
  for(let count=1;count<=4&&at+count<=N;count++){
   const copy=phrases.slice(at,at+count),mins=minimum.slice(at,at+count),need=mins.reduce((sum,n)=>sum+n,0);
   if(copy.join("").length>220)continue;
   for(let duration=8;duration>=5;duration--){
    if(need>duration+1e-8)continue;
    const next=solve(at+count,left-1,time-duration);if(!next)continue;
    const extra=Math.max(0,duration-need),cost=next.cost+.20*(duration-ideal)**2+count*(extra/count-slackTarget)**2;
    if(best&&cost>=best.cost-1e-9)continue;
    const beats=mins.map(x=>x+extra/count);beats[beats.length-1]=duration-beats.slice(0,-1).reduce((n,x)=>n+x,0);
    best={cost,groups:[{startIndex:at,duration,phrases:copy,beats},...next.groups]};
   }
  }
  memo.set(key,best);return best;
 }
 const allocated=solve(0,shots,seconds);
 if(!allocated)fail("Не удалось разместить фразы в сценах по 5–8 сек без сокращений. Сократи текст или увеличь длительность.");
 return {...contract,groups:allocated.groups,seconds};
}
function sirenaKineticSequencePrompt(group,sequence,format,index,previousStyle){
 const example={scenes:[{layers:[{type:"motionDesign",v:1,phrases:group.phrases,palette:["#14252d","#f8faf9","#c8ef69"],align:"left",layout:"replace",motion:"rise",accent:[0]}]}]};
 return "KINETIC TYPOGRAPHY, exact ordered copy. Shot "+(index+1)+"/"+sequence.groups.length+", "+group.duration+"s, "+format+". Return JSON only in this shape: "+JSON.stringify(example)+". The phrases array is locked to the exact strings above in this order; do not add/remove/split/merge/translate/repeat any phrase. Layout replace only; engine schedules readable holds. Choose your own 3 high contrast HEX palette colors, align left/center/right, motion rise/slide/pop and accent indexes for THIS shot. No other layers, labels, narration or captions. "+(previousStyle?"Previous verified visual style (not copy): "+JSON.stringify(previousStyle)+". Keep a coherent visual identity. ":"")+(sequence.visualContext?"User's non-copy direction: "+sequence.visualContext+". ":"")+"Target ≤350 output tokens.";
}
function sirenaKineticSequenceSame(a,b){return Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((x,i)=>x===b[i]);}
function validateSirenaKineticSequenceScene(scene,group){
 const fail=()=>{throw Error("SIRENA_KINETIC_SEQUENCE: сцена нарушает точный порядок, длительность или читаемую паузу фраз.");};
 if(!scene.motionDesignCompiled||!scene.kineticSequenceStyle||scene.duration!==group.duration||scene.captions?.length||scene.objects?.length||scene.layers?.some(l=>!["text","rect"].includes(l.type)))fail();
 const text=scene.layers.filter(l=>l.type==="text");if(!sirenaKineticSequenceSame(text.map(l=>l.text),group.phrases))fail();
 let elapsed=0;
 for(let i=0;i<text.length;i++){
  const layer=text[i],start=elapsed/group.duration;elapsed+=group.beats[i];const end=elapsed/group.duration;
  const visible=(layer.keys||[]).filter(k=>k.opacity===1&&k.scale===1);
  if(layer.keepWords!==true||Math.abs(layer.start-start)>1e-7||Math.abs(layer.end-end)>1e-7||visible.length<2||(visible.at(-1).t-visible[0].t)*group.duration+1e-6<sirenaKineticSequenceReadingSeconds(layer.text))fail();
 }
 if(Math.abs(elapsed-group.duration)>1e-7)fail();
}
function validateSirenaKineticSequenceFinal(scenes,sequence,partial){
 if(!scenes.length||scenes.length>sequence.groups.length||!partial&&scenes.length!==sequence.groups.length)throw Error("SIRENA_KINETIC_SEQUENCE: неполная последовательность фраз.");
 for(let i=0;i<scenes.length;i++)validateSirenaKineticSequenceScene(scenes[i],sequence.groups[i]);
 const expected=sequence.groups.slice(0,scenes.length).flatMap(g=>g.phrases),actual=scenes.flatMap(s=>s.layers.filter(l=>l.type==="text").map(l=>l.text));
 if(!sirenaKineticSequenceSame(actual,expected)||!partial&&!sirenaKineticSequenceSame(actual,sequence.phrases))throw Error("SIRENA_KINETIC_SEQUENCE: расхождение списка фраз.");
 return {count:actual.length,total:sequence.phrases.length};
}
