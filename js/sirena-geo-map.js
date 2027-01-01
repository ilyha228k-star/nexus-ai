"use strict";

/*
 * Geographic scene builder: pinned local Natural Earth data, not AI-generated
 * coordinates or outlines. Produces only ordinary 2D path/line/text/rig layers.
 * Explicit route request with source city IDs. No geocoder, network tile calls,
 * generated JS, claims of road routing or automatic inference of place names.
 */
const SIRENA_GEO_DATA_PATH = "assets/geo/natural-earth-110m-v5.1.2.json";
const SIRENA_GEO_DETAIL_PATH = "assets/geo/natural-earth-50m-land-v5.1.2.json";
let sirenaGeoDataPromise,sirenaGeoDetailPromise;
async function loadSirenaGeoData({detail=false}={}) {
  // Loaded only when requested; no startup or third-party request.
  if (!sirenaGeoDataPromise) sirenaGeoDataPromise=fetch(SIRENA_GEO_DATA_PATH,{signal:AbortSignal.timeout(15000)}).then(response=>{
    if(!response.ok)throw Error("Геоданные недоступны.");
    return response.json();
  }).then(data=>{
    validateSirenaGeoData(data);return data;
  }).catch(error=>{sirenaGeoDataPromise=undefined;throw error;});
  const data=await sirenaGeoDataPromise;
  if(!detail)return data;
  if(!sirenaGeoDetailPromise)sirenaGeoDetailPromise=fetch(SIRENA_GEO_DETAIL_PATH,{signal:AbortSignal.timeout(15000)}).then(response=>{
    if(!response.ok)throw Error("Детализированные геоданные недоступны.");
    return response.json();
  }).then(validateSirenaGeoDetail).catch(error=>{sirenaGeoDetailPromise=undefined;throw error;});
  return {...data,detail:await sirenaGeoDetailPromise};
}
function validateSirenaGeoDetail(data){
  if(!data||data.source!=="Natural Earth 1:50m land, release v5.1.2"||!Array.isArray(data.land)||data.land.length!==1421)
    throw Error("Не подтверждена версия детализированных геоданных.");
  return data;
}
function validateSirenaGeoData(data){
  if(!data || data.source!=="Natural Earth 1:110m, release v5.1.2" ||
    !Array.isArray(data.land)||data.land.length!==127||
    !data.countries||Object.keys(data.countries).length!==177||
    !data.cities||Object.keys(data.cities).length!==243)throw Error("Не подтверждена версия геоданных.");
  return data;
}
function sirenaGeoCity(data,id){
  if(typeof id!=="string"||!/^Q[1-9][0-9]{0,13}$/.test(id)||!Object.hasOwn(data.cities,id))throw Error("Город не найден в локальном наборе Natural Earth.");
  const c=data.cities[id];
  if(!Number.isFinite(c.lon)||!Number.isFinite(c.lat)||Math.abs(c.lon)>180||Math.abs(c.lat)>90)throw Error("Некорректные координаты города.");
  return c;
}
const sirenaGeoRad = Math.PI/180;
function sirenaGeoVector(c){const a=c.lat*sirenaGeoRad,b=c.lon*sirenaGeoRad;return [Math.cos(a)*Math.cos(b),Math.cos(a)*Math.sin(b),Math.sin(a)];}
function sirenaGeoArc(a,b,count=12){
  const u=sirenaGeoVector(a),v=sirenaGeoVector(b),dot=Math.max(-1,Math.min(1,u.reduce((s,x,i)=>s+x*v[i],0))),angle=Math.acos(dot);
  if(angle<1e-7||angle>Math.PI-1e-5)throw Error("Выбери две разные неантиподальные точки.");
  const sin=Math.sin(angle),points=[];
  for(let i=0;i<=count;i++){
    const p=i/count,x=u.map((n,k)=>(Math.sin((1-p)*angle)*n+Math.sin(p*angle)*v[k])/sin);
    points.push({lon:Math.atan2(x[1],x[0])/sirenaGeoRad,lat:Math.atan2(x[2],Math.hypot(x[0],x[1]))/sirenaGeoRad});
  }
  return {points,distanceKm:6371*angle};
}
function sirenaGeoProjection(points,width,height){
  const west=Math.min(...points.map(p=>p.lon)),east=Math.max(...points.map(p=>p.lon)),
        south=Math.min(...points.map(p=>p.lat)),north=Math.max(...points.map(p=>p.lat)),
        lon=(west+east)/2,lat=(south+north)/2,cos=Math.cos(lat*sirenaGeoRad);
  // Local equirectangular projection with latitude correction. Zoom restricted
  // to regional, nonpolar maps; reject date-line crossings, not a fake line.
  if(east-west>100||north>70||south< -70||cos<.3)throw Error("Для этого маршрута нужен другой географический вид.");
  const scale=Math.min(width*.42/Math.max((east-west)*cos,1),height*.24/Math.max(north-south,1),width/4);
  const project=(p)=>[(p.lon-lon)*cos*scale+width/2,(lat-p.lat)*scale+height/2];
  // Only the stage between opaque header and footer is visible. At the
  // minimum 0.85 zoom its farthest edge needs 0.414 canvas heights; avoid
  // demanding invisible polar geometry for a wide east-west route on mobile.
  const bbox=[lon-width*.62/(cos*scale),lat-height*.45/scale,lon+width*.62/(cos*scale),lat+height*.45/scale];
  if(bbox[0]<-180||bbox[2]>180||bbox[1]<-85||bbox[3]>85)throw Error("Маршрут пересекает край доступной проекции.");
  return {project,bbox,center:[lon,lat],scale};
}
function sirenaGeoClipRing(ring,box) {
  // Clip continuous lon/lat polygon to the rectangular camera coverage before
  // fitting a bounded numeric path. Source ring order and holes are preserved.
  let out=ring;
  for(const [axis,bound,side] of [[0,box[0],1],[0,box[2],-1],[1,box[1],1],[1,box[3],-1]]){
    if(!out.length)break;
    const input=out;out=[];
    let previous=input.at(-1);
    const inside=p=>(p[axis]-bound)*side>=0;
    for(const current of input){
      const was=inside(previous),is=inside(current);
      if(was!==is){
        const d=current[axis]-previous[axis];
        if(Math.abs(d)>1e-12){
          const t=(bound-previous[axis])/d;
          const crossing=[previous[0]+t*(current[0]-previous[0]),previous[1]+t*(current[1]-previous[1])];
          crossing[axis]=bound;out.push(crossing);
        }
      }
      if(is)out.push(current);
      previous=current;
    }
  }
  return out;
}
// Pixel-space Ramer-Douglas-Peucker for bounded map path size. Maximum
// tolerance remains subpixel at normal zoom; do not rescale or relocate vertices.
function sirenaGeoSimplifyRing(points,tolerance=.35){
  if(points.length<5)return points;
  const closed=points.slice();if(closed[0][0]!==closed.at(-1)[0]||closed[0][1]!==closed.at(-1)[1])closed.push(closed[0]);
  const keep=new Uint8Array(closed.length);keep[0]=1;keep[closed.length-1]=1;
  const stack=[[0,closed.length-1]],threshold=tolerance*tolerance;
  while(stack.length){
    const [a,b]=stack.pop(),p=closed[a],q=closed[b],dx=q[0]-p[0],dy=q[1]-p[1],length=dx*dx+dy*dy;
    let far=-1,dist=threshold;
    for(let i=a+1;i<b;i++){
      const z=closed[i],t=length?Math.max(0,Math.min(1,((z[0]-p[0])*dx+(z[1]-p[1])*dy)/length)):0;
      const d=(z[0]-p[0]-dx*t)**2+(z[1]-p[1]-dy*t)**2;
      if(d>dist){dist=d;far=i;}
    }
    if(far>0){keep[far]=1;stack.push([a,far],[far,b]);}
  }
  const concise=closed.filter((_,i)=>keep[i]);return concise.length>=4?concise:points;
}
function sirenaGeoPaths(polygons,projection,width,height,color,stroke){
  const {project,bbox}=projection;
  function ringPath(ring){
    const clipped=sirenaGeoClipRing(ring,bbox);
    if(clipped.length<3)return "";
    const projected=clipped.map(point=>project({lon:point[0],lat:point[1]}));
    return sirenaGeoSimplifyRing(projected).map(([x,y],i)=>
      (i?"L":"M")+Number(x.toFixed(2))+" "+Number(y.toFixed(2))
    ).join("")+"Z";
  }
  const groups=[];
  let path="";
  for(const polygon of polygons){
    const exterior=ringPath(polygon[0]);
    if(!exterior)continue;
    const one=exterior+polygon.slice(1).map(ringPath).join("");
    if(one.length>11800)throw Error("Слишком сложный участок карты для выбранного масштаба.");
    if(path.length+one.length>11800){groups.push(path);path="";}
    path+=one;
  }
  if(path)groups.push(path);
  return groups.map(path=>({type:"path",x:0,y:0,w:1,h:1,viewBox:"0 0 "+width+" "+height,path,color,fillRule:"evenodd",...(stroke?{stroke,strokeWidth:1.15}:{})}));
}
function buildSirenaGeoRouteScene(data,spec,{width=720,height=1280}={}){
  validateSirenaGeoData(data);
  if(!spec||typeof spec!=="object"||Array.isArray(spec)||Object.keys(spec).some(k=>!["version","duration","locale","from","to","highlights","detail"].includes(k))||
    (spec.detail!==undefined&&typeof spec.detail!=="boolean")||spec.version!==1||!Number.isInteger(width)||!Number.isInteger(height)||width<320||height<320||width>1920||height>1920)
    throw Error("Некорректный формат географической сцены.");
  if(!["ru","en"].includes(spec.locale)|| !Number.isFinite(spec.duration)||spec.duration<3||spec.duration>5)throw Error("Геосцена: 3–5 секунд, язык ru/en.");
  const a=sirenaGeoCity(data,spec.from),b=sirenaGeoCity(data,spec.to);
  const arc=sirenaGeoArc(a,b,12);
  if(arc.distanceKm>5000)throw Error("Поддерживаются только региональные маршруты до 5000 км.");
  const projection=sirenaGeoProjection(arc.points,width,height);
  const {project}=projection;
  const p=arc.points.map(project);
  const local=([x,y])=>[x/width-.5,y/height-.5];
  const highlight=spec.highlights===undefined?[]:spec.highlights;
  if(!Array.isArray(highlight)||highlight.length>2||new Set(highlight).size!==highlight.length)throw Error("Выбери не более двух областей из набора.");
  const detailed=spec.detail===true;
  if(detailed&&(!data.detail||highlight.length))throw Error("Детализированный берег доступен только без политических границ.");
  const terrain=detailed?validateSirenaGeoDetail(data.detail).land:data.land;
  const land=sirenaGeoPaths(terrain,projection,width,height,"#526a61","#769289");
  if(!land.length)throw Error("Нет суши в географическом кадре; проверь маршрут.");
  const overlays=highlight.flatMap(id=>{
    if(typeof id!=="string"||!Object.hasOwn(data.countries,id)||![a.country,b.country].includes(id))throw Error("Неизвестная или не относящаяся к маршруту область.");
    return sirenaGeoPaths(data.countries[id].polygons,projection,width,height,"#718a76", "#9ba99b");
  });
  // Dark underlay and twelve short reveal segments along a real great circle.
  const line=(i,color,size,extra={})=>{
    const [x1,y1]=local(p[i]),[x2,y2]=local(p[i+1]);
    return {type:"line",x:0,y:0,x1,y1,x2,y2,color,stroke:color,lineWidth:size,...extra};
  };
  // Real geographic graticule, limited to 8 subtle lines; no invented features.
  const [west,south,east,north]=projection.bbox;
  const grid=[];
  const addGrid=(a,b)=>{
    const [x1,y1]=local(project(a)),[x2,y2]=local(project(b));
    grid.push({type:"line",x:0,y:0,x1,y1,x2,y2,stroke:"#a6b9ad",lineWidth:.001,opacity:.16});
  };
  const niceStep=span=>[.5,1,2,5,10,20,30,45,60].find(v=>v>=span/4)||90;
  const lonStep=niceStep(east-west),latStep=niceStep(north-south);
  for(let x=Math.ceil(west/lonStep)*lonStep;x<east&&grid.length<4;x+=lonStep)addGrid({lon:x,lat:south},{lon:x,lat:north});
  for(let y=Math.ceil(south/latStep)*latStep;y<north&&grid.length<8;y+=latStep)addGrid({lon:west,lat:y},{lon:east,lat:y});
  const under=Array.from({length:12},(_,i)=>line(i,"#283d40",.011));
  const reveal=Array.from({length:12},(_,i)=>line(i,"#6fe9d5",.006,{start:.16+.54*i/12,end:1}));
  const marker=([x,y],label,isStart)=>{
    const anchor=(.5+(x+(isStart?-.028:.028))*1.26)*width;
    const room=(isStart?anchor:width-anchor)-width*.04;
    const maxFont=room=>Math.floor(Math.min(34,width*.045,room/(1.26*Math.max(1,label.length)*.78)));
    let fontSize=maxFont(room),tx=isStart?-.028:.028,ty=-.008,align=isStart?"right":"left";
    // On portrait east/west routes there is more room over the city marker
    // than beside it. Keep the coordinate and move only the label.
    if(fontSize<15){
      const cx=(.5+x*1.26)*width;
      fontSize=maxFont(2*Math.min(cx,width-cx)-width*.08);
      tx=0;ty=-.036;align="center";
    }
    if(fontSize<15)throw Error("Подпись города не помещается; выбери более широкий кадр.");
    return {type:"rig",x,y,layers:[
      {type:"circle",x:0,y:0,r:.017,color:"#102e35",stroke:"#e0fff5",strokeWidth:2},
      {type:"circle",x:0,y:0,r:.009,color:"#68eed7"},
      {type:"text",x:tx,y:ty,text:label,color:"#fffef4",fontSize,fontWeight:"700",textAlign:align,shadowColor:"#0b2126",shadowBlur:4}
    ]};
  };
  const names=[spec.locale==="ru"?a.ru:a.name,spec.locale==="ru"?b.ru:b.name];
  const localPoints=p.map(local),start=localPoints[0],end=localPoints.at(-1);
  // Keep marker labels on the outside of route endpoints; for a westbound line,
  // swap alignment without changing real geographic locations.
  const left=start[0]<=end[0];
  const moving={type:"circle",r:.011,color:"#f9ffef",stroke:"#0f3640",strokeWidth:2,
    keys:localPoints.map(([x,y],i)=>({t:.16+.54*i/12,x,y})),start:.16,end:.70};
  const rig={type:"rig",x:.5,y:.53,fromScale:.85,toScale:1.26,easing:"smooth",
    layers:[...land,...overlays,...grid,...under,...reveal,marker(start,names[0],left),marker(end,names[1],!left),moving]};
  // Avoid clipped labels for long names or route layouts. The projection gate
  // checks marker centers at worst zoom; text widths can be audited in Canvas.
  for(const [x,y] of [start,end]){
    if(.5+x*1.26<.10||.5+x*1.26>.90||.53+y*1.26<.25||.53+y*1.26>.74)
      throw Error("Географические точки выходят из безопасного кадра.");
  }
  if(rig.layers.length>48)throw Error("Превышен бюджет геометрии карты.");
  const ru=spec.locale==="ru", km=Math.round(arc.distanceKm);
  const unit=Math.min(width,height), title=Math.round(unit*.065), base=Math.round(unit*.025);
  const titleText=names.join(" → ");
  const titleSize=Math.floor(Math.min(title,width*.86/(titleText.length*.70)));
  if(titleSize<16)throw Error("Заголовок маршрута не помещается.");
  const text=(y,label,size,color="#eef8f3",weight="600")=>({type:"text",x:.5,y,text:label,fontSize:size,color,fontWeight:weight});
  const scene={duration:spec.duration,background:"#1a3a46",layers:[
    rig,
    // Opaque header/footer mask naturally clips the expanding map outside its stage.
    {type:"rect",x:.5,y:.089,w:1,h:.178,color:"#122832"},
    {type:"rect",x:.5,y:.902,w:1,h:.196,color:"#122832"},
    {type:"rect",x:.5,y:.178,w:1,h:.002,color:"#36525a"},
    {type:"rect",x:.5,y:.804,w:1,h:.002,color:"#36525a"},
    text(.043,ru?"ГЕОГРАФИЯ   /   МАРШРУТ":"GEOGRAPHY   /   ROUTE",base,"#78d9ca","600"),
    text(.110,titleText,titleSize),
    text(.853,"≈ "+km+" "+(ru?"км":"km"),Math.round(unit*.073),"#81f1d7","700"),
    text(.902,ru?"По прямой, не дорожный маршрут":"Great circle, not a road route",Math.round(unit*.031),"#edf8f5","500"),
    text(.948,highlight.length?(ru?"Natural Earth v5.1.2 · границы де-факто":"Natural Earth v5.1.2 · de facto boundaries"):("Natural Earth v5.1.2 · "+(detailed?(ru?"берег 1:50m":"1:50m shoreline"):"1:110m")),Math.max(14,base),"#9cbab9","500")
  ]};
  return {scene,metadata:{source:detailed?data.detail.source:data.source,projection:"local equirectangular with latitude correction",distanceKm:arc.distanceKm,from:{id:spec.from,...a},to:{id:spec.to,...b},boundaries:highlight.length?data.boundaryPolicy:"physical land only",projectedPoints:p,cameraBounds:projection.bbox}};
}

// Integration entry point: call only from an explicit Geo Explainer action
// after the local city picker has resolved both IDs; the ordinary chat and
// Animations startup do not fetch this module or either dataset.
async function prepareSirenaGeoRoute(spec,{width=720,height=1280,fps=24,quality,filename="sirena_geo_route.mp4"}={}){
  const data=await loadSirenaGeoData({detail:spec?.detail===true});
  const {scene,metadata}=buildSirenaGeoRouteScene(data,spec,{width,height});
  return {renderArgs:normalizeSirenaVideoRenderArgs({scenes:[scene],width,height,fps,quality,filename}),metadata};
}

/* Explicit typed user request. Return null for ordinary prompts; reject a
 * malformed local intention rather than guessing a place or calling AI. */
function parseSirenaGeoRoutePrompt(prompt){
  if(typeof prompt!=="string")return null;
  const value=prompt.trim();
  if(!/^(маршрут|route)\s*:/iu.test(value))return null;
  const match=/^(маршрут|route)\s*:\s*([^→\r\n]{1,80})\s*→\s*([^→\r\n]{1,80})$/iu.exec(value);
  if(!match)throw Error("Напиши два точных названия городов через →: Маршрут: Кишинёв → Париж.");
  const city=/^[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N} .’'–-]{0,79}$/u;
  const from=match[2].trim(),to=match[3].trim();
  if(!city.test(from)||!city.test(to))throw Error("Используй только точные названия двух городов без дополнительных инструкций.");
  return {from,to,locale:match[1].toLowerCase()==="route"?"en":"ru"};
}
function resolveSirenaGeoCityName(data,name){
  const key=name.normalize("NFC").trim().toLocaleLowerCase("und");
  const matches=Object.entries(data.cities).filter(([,c])=>[c.name,c.ru].some(label=>
    typeof label==="string"&&label.normalize("NFC").trim().toLocaleLowerCase("und")===key));
  if(matches.length!==1)throw Error(matches.length?"В наборе есть несколько городов с таким названием. Уточни запрос.":"Город «"+name+"» не найден в локальном наборе Natural Earth. Проверь точное название.");
  return matches[0][0];
}
// Shared immutable data fetch may continue into the local cache after Stop,
// but a stopped job does not wait for it, construct a scene or reach rendering.
function waitSirenaGeoAbortable(promise,signal){
  if(!signal)return promise;
  signal.throwIfAborted();
  return new Promise((resolve,reject)=>{
    const abort=()=>reject(signal.reason||new DOMException("Stopped","AbortError"));
    signal.addEventListener("abort",abort,{once:true});
    promise.then(resolve,reject).finally(()=>signal.removeEventListener("abort",abort));
  });
}
async function prepareSirenaGeoRouteFromPrompt(prompt,{width=720,height=1280,fps=24,quality,filename="sirena.mp4",signal}={}){
  const parsed=parseSirenaGeoRoutePrompt(prompt);
  if(!parsed)return null;
  signal?.throwIfAborted();
  const base=await waitSirenaGeoAbortable(loadSirenaGeoData(),signal);
  signal?.throwIfAborted();
  const spec={version:1,duration:5,locale:parsed.locale,from:resolveSirenaGeoCityName(base,parsed.from),to:resolveSirenaGeoCityName(base,parsed.to),highlights:[]};
  const args={width,height};
  let result=buildSirenaGeoRouteScene(base,spec,args);
  let detailNotice="";
  // Regional wide routes use base map. A short local route can benefit from
  // finer shoreline; the source label always tells which layer was used.
  if(result.metadata.distanceKm<=500){
    try{
      const detail=await waitSirenaGeoAbortable(loadSirenaGeoData({detail:true}),signal);
      signal?.throwIfAborted();
      result=buildSirenaGeoRouteScene(detail,{...spec,detail:true},args);
    }catch(error){
      signal?.throwIfAborted();
      detailNotice="Детализированный берег не поместился или недоступен; использована базовая карта Natural Earth 1:110m.";
    }
  }
  signal?.throwIfAborted();
  const {scene,metadata}=result;
  return {renderArgs:normalizeSirenaVideoRenderArgs({scenes:[scene],width,height,fps,quality,filename}),metadata,detailNotice};
}
