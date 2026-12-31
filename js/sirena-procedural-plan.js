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
function sirenaKitEligible(options,request){
 const b=sirenaKitBriefSubjects(options.idea);
 return !b.conflicting&&(b.species.length>0||b.bike)&&!(request.attachmentData?.length||request.largeAttachmentRefs?.length||options.videoReferenceFrames);
}
function buildSirenaKitPlannerPrompt(idea,format,style){
 return "ARTIST PASS — reusable 2D scene kit. Return only valid compact JSON {\"scenes\":[{\"layers\":[{\"type\":\"kit\",\"spec\":{\"version\":1,\"duration\":5,\"environment\":{\"preset\":\"waterfront\",\"palette\":\"storybook\",\"groundY\":0.79,\"parallax\":0.7},\"actors\":[{\"id\":\"rider\",\"family\":\"bicycle\",\"rider\":\"pelican\",\"motion\":\"ride\",\"size\":0.82,\"x\":0.48,\"toX\":0.53,\"cadence\":1.15}]}}]}],\"continuity\":\"description\"}. Example syntax, choose the actual combination from the idea (do not copy example automatically). Environment preset waterfront/forest/street/studio, palette storybook/daylight/dusk/mint, groundY .67-.86, parallax 0..1. Each actor family bicycle rider none/pelican/duck/gull/human motion park/ride, or family bird variant pelican/duck/gull motion stand/walk/fly. 1-3 actors; id unique ASCII; size .25-.86, x/toX .05-.95 (stand/park x=toX), cadence .65-1.8 seconds. Keep every important subject/action of the idea; if matching is impossible return original SVG rig plan instead, do NOT substitute another concept. 5s, format "+format+", style "+(style||"2D cartoon")+". Idea: "+idea;
}
function parseSirenaKitResponse(reply,options,width,height,fps,quality){
 let plan;try{const s=String(reply||""),a=s.indexOf("{"),b=s.lastIndexOf("}");plan=JSON.parse(s.slice(a,b+1));}catch(_){return null;}
 const items=plan?.scenes?.[0]?.layers;
 if(!items?.some(x=>x?.type==="kit"))return null;
 if(plan.scenes.length!==1||items.length!==1||items[0].type!=="kit")throw Error("План набора должен содержать одну цельную сцену.");
 const spec=items[0].spec,scene=resolveSirenaProceduralScene(spec,{width,height});
 if(scene.duration!==5)throw Error("План набора должен соответствовать пяти секундам.");
 const b=sirenaKitBriefSubjects(options.idea),actors=spec.actors||[];
 const birdIs=(a,s)=>a.family==="bird"?(s==="bird"||a.variant===s):a.family==="bicycle"&&(s==="bird"?["pelican","duck","gull"].includes(a.rider):a.rider===s);
 if(b.species.some(s=>!actors.some(a=>birdIs(a,s))))throw Error("Набор не содержит запрошенного вида птицы.");
 if(b.bike&&!actors.some(a=>a.family==="bicycle"&&(!b.ride||a.motion==="ride")&&(!b.species.length||b.species.some(s=>birdIs(a,s)))&&(!b.human||a.rider==="human")))throw Error("Набор не содержит нужного велосипедиста и движения.");
 if(b.fly&&!actors.some(a=>a.family==="bird"&&a.motion==="fly"))throw Error("В наборе нет запрошенного полёта.");
 if(b.walk&&!b.bike&&!actors.some(a=>a.family==="bird"&&a.motion==="walk"))throw Error("В наборе нет запрошенной ходьбы.");
 if(b.environment&&spec.environment.preset!==b.environment)throw Error("Набор не содержит запрошенного окружения.");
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
