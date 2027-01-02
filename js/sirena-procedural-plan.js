"use strict";

// This experimental router only offers assets that the kit actually includes.
// Models must select their combination; there is no prompt-to-hardcoded film.
function sirenaKitBriefSubjects(idea){
 const text=String(idea||"");
 const species=[]
 if(/пеликан|pelican/i.test(text))species.push("pelican");
 if(/утк[а-яё]*|duck/i.test(text))species.push("duck");
 if(/чайк[а-яё]*|gull|seagull/i.test(text))species.push("gull");
 if(!species.length&&/птиц[а-яё]*|\bbird\b/i.test(text))species.push("bird");
 const bike=/велосипед|\bbicycl|\bbike\b|\bcyclist\b|\bbiking\b/i.test(text);
 const ride=/ед[еу]т|езд[иея]|ката[ею]|педал|rides?|riding|cycling|biking/i.test(text);
 const walk=/ходит|шага|ид[её]т|walk/i.test(text);
 const fly=/лет[аиею]|крыл[ьая]|flying|flies|fly/i.test(text)&&!bike;
 const human=/человек|девочк|мальчик|мужчин|женщин|human|person|boy|girl/i.test(text);
 const environment=/набережн|берег|море|waterfront|coast|seashore/i.test(text)?"waterfront":/лес|forest|woods/i.test(text)?"forest":/улиц|город|street|town|city/i.test(text)?"street":/студи|studio/i.test(text)?"studio":null;
 const conflicting=/машин[аыуе]|автомобил|собак|кошк|кот[аеуы]|слон|жираф|самол[её]т|car |automobile|dog |cat |elephant|giraffe|airplane|robot|робот/i.test(text);
 return {species,bike,ride,walk,fly,human,environment,conflicting};
}
// A conservative grammar for the kit's actual capabilities. Tokens outside
// this small vocabulary may be meaningful props, styles, identities, copy or
// narrative requirements; leave those briefs to the existing general planner.
function sirenaKitSimpleContract(idea){
 const text=String(idea||"").trim().toLowerCase();
 if(!text||text.length>220||/["'“”«»‘’:\n;\d]/u.test(text.replace(/\b2d\b/gi,"")))return null;
 const tokens=text.replace(/\b2d\b/gi,"").match(/[\p{L}]+/gu)||[];
 const species=[],humans=[],bikes=[],actions=new Set(),environments=new Set();
 let vehicleRider=false,road=false;
 const any=(s,re)=>re.test(s);
 for(const token of tokens){
  if(any(token,/^(pelican|пеликан(?:а)?)$/u)){species.push("pelican");continue;}
  if(any(token,/^(duck|утк(?:а|у))$/u)){species.push("duck");continue;}
  if(any(token,/^(gull|seagull|чайк(?:а|у))$/u)){species.push("gull");continue;}
  if(any(token,/^(bird|птиц(?:а|у))$/u)){species.push("any");continue;}
  if(any(token,/^(human|person|человек(?:а)?)$/u)){humans.push(token);continue;}
  if(any(token,/^(cyclist|велосипедист(?:а)?)$/u)){humans.push(token);vehicleRider=true;continue;}
  if(any(token,/^(bicycle|bike|велосипед(?:е|а|ом)?)$/u)){bikes.push(token);continue;}
  if(any(token,/^(rides?|riding|cycling|pedal(?:s|ing|ling)?|едет|катается|педалирует|едущ(?:ий|ая)|крутит|вращает)$/u)){actions.add("ride");continue;}
  if(any(token,/^(walks?|walking|ид[её]т|ходит|гуляет|шагает)$/u)){actions.add("walk");continue;}
  if(any(token,/^(fly|flies|flying|летит|летает|парит)$/u)){actions.add("fly");continue;}
  if(any(token,/^(stands?|standing|parked|park|sits?|sitting|стоит|припаркован|сидит|стоящий|стоящая)$/u)){actions.add("stand");continue;}
  if(any(token,/^(waterfront|coast|seashore|sea|набережн(?:ая|ой|ую)|берег(?:у|а)?|мор(?:е|я))$/u)){environments.add("waterfront");continue;}
  if(any(token,/^(forest|woods|лес(?:у|а|ом)?)$/u)){environments.add("forest");continue;}
  if(any(token,/^(street|town|city|улиц(?:а|е|у|ой)|город(?:е|у|а)?)$/u)){environments.add("street");continue;}
  if(any(token,/^(studio|студи(?:я|и|ю))$/u)){environments.add("studio");continue;}
  if(any(token,/^(road|дорог(?:а|е|у|ой))$/u)){road=true;continue;}
  if(any(token,/^(wheels?|pedals|кол[её]са|педали|крутятся|вращаются)$/u)){vehicleRider=true;continue;}
  if(any(token,/^(a|an|the|one|single|funny|cute|simple|cartoon|animated|animation|animate|create|make|show|short|video|clip|of|with|on|along|through|in|at|by|near|across|over|around|to|and|smooth|smoothly|vertical|сделай|создай|покажи|анимируй|анимаци[яю]|мультфильм|мультик|мультяшн(?:ый|ая|ое)|коротк(?:ий|ая|ое)|видео|ролик|забавн(?:ый|ая|ое)|смешн(?:ой|ая|ое)|мил(?:ый|ая|ое)|плавно|на|по|в|через|вдоль|у|около|рядом|и)$/u))continue;
  return null;
 }
 if(species.length>1||humans.length>1||bikes.length>1||species.length&&humans.length||actions.size!==1||environments.size>1)return null;
 const bike=bikes.length>0||humans.some(t=>/^(cyclist|велосипедист)/u.test(t));
 const bird=species[0]||null,human=humans.length>0;
 if(vehicleRider&&!bike)return null;
 const action=[...actions][0],environment=[...environments][0]||(road?"street":null);
 if(road&&environment==="studio")return null;
 if(bike){
  const rider=bird|| (human?"human":"none");
  if(!["ride","stand"].includes(action)||action==="ride"&&rider==="none")return null;
  if(action==="stand"&&rider!=="none"&&(!tokens.some(t=>/^(sits?|sitting|сидит)$/u.test(t))||!tokens.some(t=>/^(on|на)$/u.test(t))))return null;
  return {family:"bicycle",rider,motion:action==="stand"?"park":"ride",environment};
 }
 if(!bird||human||!["walk","fly","stand"].includes(action))return null;
 // "Sitting" alone is not implemented by the standalone bird geometry.
 if(tokens.some(t=>/^(sits?|sitting|сидит)$/u.test(t)))return null;
 return {family:"bird",variant:bird,motion:action,environment};
}
function sirenaKitEligible(options,request={}){
 const style=String(options?.style||"");
 const canonical=typeof sirenaContentCanonicalStyle==="function"?sirenaContentCanonicalStyle(style)||style:style;
 return (!style||/^(?:auto|авто)$/i.test(style)||canonical==="2D Cartoon Animation")&&!!sirenaKitSimpleContract(options.idea)&&!(request.attachmentData?.length||request.largeAttachmentRefs?.length||options.videoReferenceFrames);
}
function buildSirenaKitPlannerPrompt(idea,format,style){
 const contract=sirenaKitSimpleContract(idea);if(!contract)throw Error("Набор не поддерживает все требования идеи.");
 const moving=!["stand","park"].includes(contract.motion);
 const actor={id:"subject",family:contract.family,...(contract.family==="bicycle"?{rider:contract.rider==="any"?"duck":contract.rider}:{variant:contract.variant==="any"?"duck":contract.variant}),motion:contract.motion,size:.75,x:moving?.44:.5,toX:moving?.55:.5,cadence:1.15};
 const example={scenes:[{layers:[{type:"kit",spec:{version:1,duration:5,environment:{preset:contract.environment||"street",palette:"daylight",groundY:.79,parallax:moving?.6:0},actors:[actor]}}]}],continuity:"short visual note"};
 return "ARTIST PASS — compact 2D kit selector. Use exactly one kit descriptor (no raw SVG, drawing code or text). JSON syntax: "+JSON.stringify(example)+". Required subject/action: "+JSON.stringify(contract)+". "+(contract.variant==="any"||contract.rider==="any"?"Choose pelican/duck/gull for the unspecified bird. ":"")+(contract.environment?"Preserve requested environment. ":"Choose environment waterfront/forest/street/studio. ")+"Choose palette storybook/daylight/dusk/mint, size .65–.86, x/toX .30–.70 (nondecreasing; equal for stand/park), groundY .67–.86, cadence .65–1.8, parallax 0–1 (0 for stand/park). Choose actual values according to the idea, not blindly copy sample. "+(contract.family==="bicycle"&&contract.motion==="ride"?"For riding, parallax only controls distant scenery; the road follows cadence and travel. ":"")+"No extra actors, props, words or claims. One complete 5s shot, "+format+". Keep output under 300 tokens. Idea: "+idea;
}
function parseSirenaKitResponse(reply,options,width,height,fps,quality){
 let plan;try{const s=String(reply||""),a=s.indexOf("{"),b=s.lastIndexOf("}");plan=JSON.parse(s.slice(a,b+1));}catch(_){return null;}
 const items=plan?.scenes?.[0]?.layers;
 if(!items?.some(x=>x?.type==="kit"))return null;
 if(plan.scenes.length!==1||items.length!==1||items[0].type!=="kit")throw Error("План набора должен содержать одну цельную сцену.");
 const spec=items[0].spec,contract=sirenaKitSimpleContract(options.idea),actors=spec?.actors;
 if(!contract||!Array.isArray(actors)||actors.length!==1)throw Error("Набор не соответствует простой идее с одним поддерживаемым предметом/героем.");
 const a=actors[0],modelBird=contract.family==="bird"?a?.variant:a?.rider;
 if(a?.family!==contract.family||a?.motion!==contract.motion)throw Error("Набор изменил запрошенную семью героя или действие.");
 const wanted=contract.family==="bird"?contract.variant:contract.rider;
 if(wanted==="any"? !["pelican","duck","gull"].includes(modelBird):modelBird!==wanted)throw Error("Набор изменил запрошенного героя/велосипедиста.");
 if(contract.environment&&spec.environment?.preset!==contract.environment)throw Error("Набор не содержит запрошенного окружения.");
 if(!["waterfront","forest","street","studio"].includes(spec.environment?.preset)||!["storybook","daylight","dusk","mint"].includes(spec.environment?.palette))throw Error("Набор должен выбрать окружение и палитру.");
 const moving=!["stand","park"].includes(a.motion);
 const x=a.x??.5,toX=a.toX??x;
 if(moving&&toX<x)throw Error("Набор: движение в кадре должно соответствовать направлению героя.");
 if(!moving&&(spec.environment?.parallax??.7)!==0)throw Error("Неподвижная сцена не должна прокручивать окружение.");
 if(a.groundY!==undefined&&Math.abs(a.groundY-(spec.environment?.groundY??.79))>.01)throw Error("Опора героя и дорога должны совпадать.");
 const scene=resolveSirenaProceduralScene(spec,{width,height});
 checkSirenaKitBikeClock(scene,width,height);
 if(scene.duration!==5)throw Error("План набора должен соответствовать пяти секундам.");
 // A toolkit scene is not a fabricated caption/voice. It must pass the same
 // geometry and raster checks as a regular artist/director scene.
 return {scene:normalizeSirenaVideoRenderArgs({scenes:[scene],width,height,fps,quality}).scenes[0],spec};
}

// One bounded local camera/framing repair for a single kit actor. Keep its
// identity, action, environment, motion direction and cycle unchanged.
// The visual critic must approve the new contact sheet before export.
function reframeSirenaSingleActorKit(spec,issue=""){
 const a=spec?.actors?.[0];if(!a||spec.actors.length!==1)return null;
 const revised=structuredClone(spec),target=revised.actors[0];
 const size=Number(a.size??(a.family==="bicycle"?.80:.75)),x=Number(a.x??.5),toX=Number(a.toX??x);
 if(![size,x,toX].every(Number.isFinite))return null;
 // Tiny characters need enlargement, not the same shrink as a crop.
 const tooSmall=/слишком (?:мал|мелк)|мелкий герой|poor scale|too small|tiny/i.test(issue);
 target.size=tooSmall?Math.min(.86,Math.max(.68,size*1.18)):Math.max(.60,Math.min(.72,size*.91));
 target.x=.5+(x-.5)*.6;target.toX=.5+(toX-.5)*.6;
 if(target.size===size&&target.x===x&&target.toX===toX)return null;
 return revised;
}


// Restrict local correction to framing complaints: changing the camera cannot
// fix a missing species, the wrong requested action or an incorrect style.
function sirenaKitFramingIssue(issue){
 return /обрез|расколот|границ|композиц|видна только|слишком (?:мал|мелк)|framing|cropp|cut off|too small|tiny/i.test(String(issue||""));
}

// The authored kit deliberately keeps each component (wheels, legs, rider,
// frame, pedals) visible inside the shot. A whole-rig alpha mask alone could
// pass when only one large component remains. Check the component masks too;
// this is geometry validation, not a semantic substitute for the AI critic.
function checkSirenaKitComponents(scene,width,height){
 const rigs=(scene.layers||[]).filter(layer=>layer.type==="rig"&&layer.rigId);
 for(const rig of rigs){
  for(const t of [.06,.5,.93]){
   for(const [i,part] of rig.layers.entries()){
    const bounds=measureSirenaRigBounds({...rig,layers:[part]},t,t*scene.duration,width,height);
    if(!bounds.painted||bounds.left<.004||bounds.right>.996||bounds.top<.004||bounds.bottom>.996){
      throw Error("SIRENA_CHARACTER_GATE: часть "+(i+1)+" героя "+rig.rigId+" скрыта или выходит за кадр.");
    }
   }
  }
 }
}
