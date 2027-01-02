"use strict";
/**
 * SIRENA 2D asset kit, v1.
 * Original deterministic vector artwork. The only input is a bounded JSON
 * description; no external assets, script generation, eval, random or network.
 * Output is ordinary SIRENA scene data, using the existing rig / SVG tracks.
 */
const SIRENA_PROCEDURAL_KIT_VERSION=1;
const SIRENA_KIT_BIKE_RADIUS=55,SIRENA_KIT_BIKE_DRIVE_RATIO=1.30;
const SIRENA_PROCEDURAL_KIT_PALETTES=Object.freeze({
  storybook:{skyTop:"#87B8D9",skyBottom:"#F8E2BB",far:"#91A6AB",mid:"#75A0A1",ground:"#D6B391",road:"#ACB5AD",edge:"#F8DEC0",accent:"#E98C68",leaf:"#4C8174",leafLight:"#91B894",water:"#70AEBC",body:"#FFF4DB",wing:"#CFDDE0",beak:"#E8A74D",outline:"#344757",bike:"#B9574F",shirt:"#547D9A"},
  daylight:{skyTop:"#73B8D8",skyBottom:"#D9EEDB",far:"#A1C1C9",mid:"#7AA7B3",ground:"#D7C7A0",road:"#B7B8AD",edge:"#EAD9AF",accent:"#EEA65D",leaf:"#43866A",leafLight:"#91B878",water:"#4F9FB6",body:"#FFF9ED",wing:"#CFDCE1",beak:"#EAAF43",outline:"#344E59",bike:"#C05C4F",shirt:"#4C8A8D"},
  dusk:{skyTop:"#586F9B",skyBottom:"#F3B8A1",far:"#777DA1",mid:"#747F8C",ground:"#B5A49E",road:"#8F929F",edge:"#E5C6AB",accent:"#F0A36D",leaf:"#4C6972",leafLight:"#8DA39A",water:"#7396B0",body:"#F9EBDC",wing:"#C4CADB",beak:"#E7A46C",outline:"#3D465B",bike:"#D37F67",shirt:"#6884A7"},
  mint:{skyTop:"#A6D3D2",skyBottom:"#F6EAD1",far:"#97B8B2",mid:"#78ABAA",ground:"#CEC5A7",road:"#AABCAF",edge:"#EAD8B4",accent:"#E7A078",leaf:"#508E80",leafLight:"#9DC4A0",water:"#71B8BB",body:"#FFF2D9",wing:"#D2E2DE",beak:"#E8A24D",outline:"#38555C",bike:"#678F9D",shirt:"#D0806D"}
});
const SIRENA_PROCEDURAL_KIT_SCHEMA=Object.freeze({
  version:1,
  duration:[2,8],
  environment:{preset:["waterfront","forest","street","studio"],palette:["storybook","daylight","dusk","mint"],groundY:[0.67,0.86],parallax:[0,1]},
  actors:[{id:"unique ASCII identifier 1-24 characters",family:["bird","bicycle"],variant:["pelican","duck","gull"],rider:["none","pelican","duck","gull","human"],motion:["stand","walk","fly","park","ride"],palette:"preset or {preset,body,wing,beak,outline,bike,shirt} (#RRGGBB)",size:[0.25,0.86],x:[0.05,0.95],toX:[0.05,0.95],groundY:[0.67,0.86],flightY:[0.25,0.65],cadence:[0.65,1.8]}]
});
function sirenaKitRecord(value,keys,name){
  if(!value||typeof value!=="object"||Array.isArray(value)||![Object.prototype,null].includes(Object.getPrototypeOf(value)))throw Error(name+": expected JSON object");
  for(const k of Object.keys(value))if(!keys.includes(k))throw Error(name+": unexpected field "+k);
  return value;
}
function sirenaKitNumber(value,min,max,name,fallback){
  if(value===undefined)return fallback;
  if(typeof value!=="number"||!Number.isFinite(value)||value<min||value>max)throw Error(name+": number out of range "+min+".."+max);
  return value;
}
function sirenaKitChoice(value,choices,name,fallback){
  if(value===undefined)return fallback;
  if(typeof value!=="string"||!choices.includes(value))throw Error(name+": unsupported choice");
  return value;
}
const sirenaKitN=v=>Math.round(v*1000)/1000;
function sirenaKitPalette(value,actor=false,base="storybook"){
  const keys=Object.keys(SIRENA_PROCEDURAL_KIT_PALETTES);
  if(value===undefined||typeof value==="string")return {...SIRENA_PROCEDURAL_KIT_PALETTES[sirenaKitChoice(value,keys,"palette",base)]};
  if(!actor)throw Error("environment.palette: select one preset");
  const custom=sirenaKitRecord(value,["preset","body","wing","beak","outline","bike","shirt"],"actor.palette");
  const palette={...SIRENA_PROCEDURAL_KIT_PALETTES[sirenaKitChoice(custom.preset,keys,"palette.preset",base)]};
  for(const k of ["body","wing","beak","outline","bike","shirt"]){
    if(custom[k]===undefined)continue;
    if(typeof custom[k]!=="string"||!/^#[0-9a-f]{6}$/i.test(custom[k]))throw Error("palette."+k+": #RRGGBB required");
    palette[k]=custom[k];
  }
  return palette;
}
function sirenaKitTint(hex,t){
  const white=t>=0?255:0;
  return "#"+[1,3,5].map(i=>Math.round(parseInt(hex.slice(i,i+2),16)+(white-parseInt(hex.slice(i,i+2),16))*Math.abs(t)).toString(16).padStart(2,"0")).join("");
}
function sirenaKitSvg(viewW,viewH,body){
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+viewW+' '+viewH+'">'+body+'</svg>';
}
function sirenaKitLayer(body,w,h,tracks=[],viewW=400,viewH=360){
  const layer={type:"svg",x:0,y:0,w:sirenaKitN(w),h:sirenaKitN(h),svg:sirenaKitSvg(viewW,viewH,body)};
  if(tracks.length)layer.tracks=tracks;
  return layer;
}
function sirenaKitLine(x1,y1,x2,y2,color,width=2,opacity=1){
  return '<line x1="'+sirenaKitN(x1)+'" y1="'+sirenaKitN(y1)+'" x2="'+sirenaKitN(x2)+'" y2="'+sirenaKitN(y2)+'" stroke="'+color+'" stroke-width="'+width+'" stroke-linecap="round" opacity="'+opacity+'"/>';
}
function sirenaKitCircle(cx,cy,r,fill,stroke="none",sw=0){
  return '<circle cx="'+sirenaKitN(cx)+'" cy="'+sirenaKitN(cy)+'" r="'+r+'" fill="'+fill+'" stroke="'+stroke+'" stroke-width="'+sw+'"/>';
}
function sirenaKitPath(d,fill,stroke="none",sw=0,opacity=1){
  return '<path d="'+d+'" fill="'+fill+'" stroke="'+stroke+'" stroke-width="'+sw+'" stroke-linecap="round" stroke-linejoin="round" opacity="'+opacity+'"/>';
}
function sirenaKitRect(x,y,w,h,fill,rx=0,opacity=1){
  return '<rect x="'+sirenaKitN(x)+'" y="'+sirenaKitN(y)+'" width="'+sirenaKitN(w)+'" height="'+sirenaKitN(h)+'" rx="'+rx+'" fill="'+fill+'" opacity="'+opacity+'"/>';
}
function sirenaKitEllipse(cx,cy,rx,ry,fill,opacity=1){
  return '<ellipse cx="'+sirenaKitN(cx)+'" cy="'+sirenaKitN(cy)+'" rx="'+rx+'" ry="'+ry+'" fill="'+fill+'" opacity="'+opacity+'"/>';
}
function sirenaKitSpin(id,pivot,cycle){
  return {id,pivot,cycle,keys:[{t:0,rotation:0},{t:1,rotation:360}]};
}
function sirenaKitTrack(id,pivot,cycle,keys){
  return {id,pivot,cycle,keys};
}
function sirenaKitSamples(fn){
  return Array.from({length:13},(_,i)=>{const t=i/12;const sample=fn(t);return {t,...Object.fromEntries(Object.entries(sample).map(([key,val])=>[key,sirenaKitN(val)]))};});
}

/* Two-bone IK: the foot target is authored on the same crank circle (or
 * walking path) as the visible pedal. Knee always bends toward the front.
 * The 13 keyframes give smoothly interpolated, deterministic joint paths. */
function sirenaKitLegPose(hip,foot,l1,l2){
  const dx=foot[0]-hip[0],dy=foot[1]-hip[1],dist=Math.hypot(dx,dy);
  if(dist>l1+l2-.05||dist<Math.abs(l1-l2)+.05)throw Error("leg outside reachable joint range");
  const a=(l1*l1-l2*l2+dist*dist)/(2*dist),b=Math.sqrt(Math.max(0,l1*l1-a*a));
  const ux=dx/dist,uy=dy/dist;
  const knee=[hip[0]+a*ux+b*uy,hip[1]+a*uy-b*ux];
  return {knee,upper:Math.atan2(knee[1]-hip[1],knee[0]-hip[0])*180/Math.PI,lower:Math.atan2(foot[1]-knee[1],foot[0]-knee[0])*180/Math.PI};
}
function sirenaKitLegLayer({hip,target,cycle,l1,l2,palette,kind,rear,w,h}){
  const outline=palette.outline;
  const skin=kind==="human"?sirenaKitTint(palette.shirt,rear?-.32:-.16):sirenaKitTint(palette.beak,rear?-.25:-.07);
  const kneeBase=[hip[0]+l1,hip[1]],footBase=target(0);
  const thickness=kind==="human"?14:8,shoe=kind==="human"?outline:sirenaKitTint(palette.beak,-.12);
  // All three direct groups use stable reference poses; translations are SVG units.
  const upper='<g id="thigh">'+sirenaKitLine(hip[0],hip[1],kneeBase[0],kneeBase[1],outline,thickness+3)+sirenaKitLine(hip[0],hip[1],kneeBase[0],kneeBase[1],skin,thickness)+'</g>';
  const lower='<g id="shin">'+sirenaKitLine(kneeBase[0],kneeBase[1],kneeBase[0]+l2,kneeBase[1],outline,thickness+2)+sirenaKitLine(kneeBase[0],kneeBase[1],kneeBase[0]+l2,kneeBase[1],skin,thickness-1)+'</g>';
  const [fx,fy]=footBase;
  const footArt=kind==="human"?sirenaKitPath("M"+(fx-8)+" "+(fy-5)+" Q"+(fx+1)+" "+(fy-8)+" "+(fx+8)+" "+(fy-1)+" L"+(fx+18)+" "+(fy+2)+" Q"+(fx+20)+" "+(fy+6)+" "+(fx+13)+" "+(fy+7)+" L"+(fx-10)+" "+(fy+7)+"Z",shoe,outline,1.8)
    :sirenaKitPath("M"+(fx-5)+" "+(fy-3)+" Q"+(fx+3)+" "+(fy-5)+" "+(fx+9)+" "+fy+" L"+(fx+17)+" "+(fy+6)+" L"+(fx+10)+" "+(fy+7)+" L"+(fx+18)+" "+(fy+10)+" L"+(fx-6)+" "+(fy+10)+" Q"+(fx-9)+" "+(fy+6)+" "+(fx-5)+" "+(fy-3)+"Z",shoe,outline,1.5);
  const foot='<g id="foot">'+footArt+'</g>';
  if(!cycle){
    const pose=sirenaKitLegPose(hip,footBase,l1,l2);
    // two identical keyframes avoid dependence on the shot duration
    const constant=(fields)=>[{t:0,...fields},{t:1,...fields}];
    return sirenaKitLayer(upper+lower+foot,w,h,[
      {id:"thigh",pivot:hip,keys:constant({rotation:pose.upper})},
      {id:"shin",pivot:kneeBase,keys:constant({x:pose.knee[0]-kneeBase[0],y:pose.knee[1]-kneeBase[1],rotation:pose.lower})}
    ]);
  }
  const thighKeys=sirenaKitSamples(t=>({rotation:sirenaKitLegPose(hip,target(t),l1,l2).upper}));
  const shinKeys=sirenaKitSamples(t=>{const p=sirenaKitLegPose(hip,target(t),l1,l2);return {x:p.knee[0]-kneeBase[0],y:p.knee[1]-kneeBase[1],rotation:p.lower};});
  const footKeys=sirenaKitSamples(t=>{const p=target(t);return {x:p[0]-fx,y:p[1]-fy};});
  return sirenaKitLayer(upper+lower+foot,w,h,[sirenaKitTrack("thigh",hip,cycle,thighKeys),sirenaKitTrack("shin",kneeBase,cycle,shinKeys),sirenaKitTrack("foot",footBase,cycle,footKeys)]);
}

/* Three distinct silhouettes sharing the same sitting/standing hip anchor. */
function sirenaKitBirdVisual(variant,hip,palette,w,h,action){
  const [x,y]=hip,outline=palette.outline,body=variant==="duck"?sirenaKitTint(palette.body,-.025):palette.body;
  const wing=variant==="gull"?sirenaKitTint(palette.wing,-.18):palette.wing;
  const beak=palette.beak,shade=sirenaKitTint(body,-.10);
  const head=variant==="pelican"?[44,-112]:variant==="duck"?[40,-66]:[44,-78];
  const neckShape=variant==="pelican"
    ?"M-81 -34 Q-62 -53 -39 -54 C-10 -62 10 -41 20 -47 C31 -53 28 -74 28 -91 Q30 -117 45 -120 Q65 -115 59 -87 C53 -67 53 -40 35 -16 Q16 5 -14 0 Q-58 4 -74 -18Z"
    :variant==="duck"
    ?"M-76 -33 Q-52 -61 -14 -55 Q8 -54 19 -46 Q28 -45 29 -64 Q36 -82 52 -70 L62 -51 Q64 -18 35 -5 Q9 6 -22 2 Q-56 1 -76 -33Z"
    :"M-78 -31 Q-53 -54 -19 -48 Q10 -46 21 -56 L30 -74 Q49 -90 60 -68 C57 -47 48 -24 29 -12 Q7 3 -24 -1 Q-62 -1 -78 -31Z";
  const reach=action==="ride"?sirenaKitPath("M17 -38 Q46 -44 73 -32 L111 -24 Q124 -30 133 -21 Q134 -15 126 -14 L88 -22 Q51 -17 25 -13Z","url(#wingPaint)",outline,2.5)+sirenaKitPath("M53 -30 Q81 -27 104 -23 M89 -22 Q112 -17 125 -19","none",sirenaKitTint(outline,.25),1.45,.7):"";
  const torso=sirenaKitPath(neckShape,"url(#bodyPaint)",outline,2.8)+
    sirenaKitPath("M-72 -29 Q-52 -9 -25 -5 Q9 5 29 -11","none",sirenaKitTint(outline,.22),1.8,.45)+
    sirenaKitPath("M-77 -33 Q-93 -50 -97 -43 Q-91 -24 -74 -19","url(#bodyPaint)",outline,2.4)+
    sirenaKitPath("M-68 -27 Q-51 -20 -36 -19","none",shade,1.3)+reach;
  const wingPath=action==="fly"?"M-12 -35 Q-43 -72 -98 -91 Q-81 -68 -70 -57 L-105 -69 Q-88 -44 -67 -36 L-91 -38 Q-58 -15 -31 -15 Q-6 -17 8 -28Z":variant==="gull"?"M-39 -48 Q19 -49 25 -29 Q9 -8 -28 -9 L-67 -21 Q-55 -31 -39 -48Z":"M-42 -48 Q4 -51 19 -33 Q29 -15 -7 -9 Q-36 -2 -64 -20 Q-54 -34 -42 -48Z";
  const wingGroup='<g id="wing" transform="translate('+x+' '+y+')">'+sirenaKitPath(wingPath,"url(#wingPaint)",outline,2.5)+
    sirenaKitPath("M-53 -29 Q-29 -17 -5 -22 M-47 -22 Q-25 -11 -9 -15 M-37 -16 Q-22 -10 -14 -12","none",sirenaKitTint(outline,.28),1.5,.72)+'</g>';
  let bill="";
  if(variant==="pelican"){
    bill=sirenaKitPath("M17 -9 Q42 -15 82 -10 Q88 -8 83 -4 Q58 5 20 4Z",beak,outline,2.3)+
      sirenaKitPath("M19 4 Q48 12 83 -4 Q72 17 35 19 Q21 15 16 7Z",sirenaKitTint(beak,-.08),outline,2.2)+
      sirenaKitPath("M25 -4 Q51 -7 73 -7","none",sirenaKitTint(beak,.42),2.1);
  }else if(variant==="duck"){
    bill=sirenaKitPath("M17 -7 Q30 -13 52 -7 Q57 -3 50 4 L20 6 Q14 3 17 -7Z",beak,outline,2.3)+sirenaKitPath("M22 2 L48 1","none",sirenaKitTint(beak,-.18),1.5);
  }else{
    bill=sirenaKitPath("M16 -5 Q34 -9 50 -3 L42 4 L15 6Z",beak,outline,2.3)+sirenaKitPath("M40 0 L46 -2","none",sirenaKitTint(beak,-.22),1.2);
  }
  const hx=x+head[0],hy=y+head[1];
  const headGroup='<g id="head" transform="translate('+hx+' '+hy+')">'+
    sirenaKitPath("M-20 0 Q-25 -22 -6 -28 Q17 -32 24 -14 Q31 7 15 14 Q-5 26 -17 14Z","url(#bodyPaint)",outline,2.6)+
    sirenaKitPath("M-15 -24 Q-20 -35 -26 -35 M-8 -27 Q-9 -36 -15 -39","none",outline,2)+
    (variant==="gull"?sirenaKitPath("M-19 -12 Q-8 -25 6 -25 Q7 -22 -2 -17 Q-12 -12 -19 -12Z",sirenaKitTint(wing,-.1)):"")+
    bill+sirenaKitEllipse(6,-4,7,8,"#FFFDF8")+sirenaKitCircle(8,-4,4.5,outline)+sirenaKitCircle(9,-6,1.5,"#FFFDF8")+
    sirenaKitPath("M-9 -12 Q-1 -17 6 -14","none",outline,1.7)+sirenaKitEllipse(-2,10,7,3,sirenaKitTint(beak,.25),.55)+'</g>';
  const defs='<defs><linearGradient id="bodyPaint" x1="0%" y1="0%" x2="28%" y2="100%"><stop offset="0%" stop-color="'+sirenaKitTint(body,.22)+'"/><stop offset="100%" stop-color="'+shade+'"/></linearGradient><linearGradient id="wingPaint" x1="0%" y1="0%" x2="30%" y2="100%"><stop offset="0%" stop-color="'+sirenaKitTint(wing,.3)+'"/><stop offset="100%" stop-color="'+sirenaKitTint(wing,-.09)+'"/></linearGradient></defs>';
  const headKeys=action==="ride"?[{t:0,rotation:-2},{t:.33,rotation:4},{t:.66,rotation:-3},{t:1,rotation:-2}]:[{t:0,rotation:-2},{t:.5,rotation:3},{t:1,rotation:-2}];
  const wingKeys=action==="fly"?[{t:0,rotation:-38},{t:.5,rotation:32},{t:1,rotation:-38}]:[{t:0,rotation:0},{t:.5,rotation:4},{t:1,rotation:0}];
  return sirenaKitLayer(defs+'<g transform="translate('+x+' '+y+')">'+torso+'</g>'+wingGroup+headGroup,w,h,[
    {id:"wing",pivot:[x-11,y-34],cycle:action==="fly"?.72:2.1,easing:"smooth",keys:wingKeys},
    {id:"head",pivot:[hx-7,hy+11],cycle:1.65,easing:"smooth",keys:headKeys}
  ]);
}

function sirenaKitHumanVisual(hip,palette,w,h){
  const [x,y]=hip,o=palette.outline,shirt=palette.shirt,skin="#E3AD86";
  const base='<g transform="translate('+x+' '+y+')">'+
    sirenaKitPath("M-22 -6 Q-32 -26 -16 -57 Q-4 -76 25 -82 Q48 -80 53 -60 L29 -20 Q17 -7 20 1 Q-2 8 -22 -6Z","url(#shirtPaint)",o,3)+
    sirenaKitPath("M-10 -50 Q12 -38 28 -45 M-11 -35 L4 -28","none",sirenaKitTint(shirt,.35),2)+
    sirenaKitPath("M29 -80 Q37 -87 45 -83 L49 -69 L38 -62Z",skin,o,2.2)+
    sirenaKitPath("M20 -67 Q36 -73 49 -62 L69 -40 L112 -26 Q121 -22 116 -14 Q113 -10 104 -13 L58 -25 L39 -42","url(#shirtPaint)",o,3)+
    sirenaKitPath("M112 -27 Q124 -30 129 -22 Q132 -15 124 -13 L116 -15Z",skin,o,2.1)+
    sirenaKitPath("M35 -67 Q46 -54 44 -46","none",sirenaKitTint(shirt,.32),2)+'</g>';
  const hx=x+58,hy=y-94;
  const head='<g id="head" transform="translate('+hx+' '+hy+')">'+sirenaKitPath("M-17 -8 Q-21 -24 -4 -30 Q16 -31 20 -13 L24 -7 L19 -2 Q21 10 10 15 L1 13 Q-12 15 -17 -8Z",skin,o,2.5)+sirenaKitPath("M-21 -10 Q-23 -35 0 -37 Q21 -39 26 -19 L31 -13 L12 -12 Q-3 -15 -17 -7Z",palette.bike,o,2.6)+sirenaKitPath("M-13 -23 Q1 -32 15 -26","none",sirenaKitTint(palette.bike,.45),2.8)+sirenaKitCircle(12,-6,2.8,o)+sirenaKitPath("M11 5 Q15 7 18 4","none",sirenaKitTint(o,.15),1.4)+'</g>';
  const defs='<defs><linearGradient id="shirtPaint" x1="0%" y1="0%" x2="60%" y2="100%"><stop offset="0%" stop-color="'+sirenaKitTint(shirt,.14)+'"/><stop offset="100%" stop-color="'+sirenaKitTint(shirt,-.16)+'"/></linearGradient></defs>';
  return sirenaKitLayer(defs+base+head,w,h,[{id:"head",pivot:[hx-5,hy+13],cycle:2.3,easing:"smooth",keys:[{t:0,rotation:-1},{t:.5,rotation:2},{t:1,rotation:-1}]}]);
}

function sirenaKitWheel(cx,cy,r,ink,id,palette){
  let spokes="";
  for(let i=0;i<12;i++){const a=i*Math.PI/6;spokes+=sirenaKitLine(cx,cy,cx+Math.cos(a)*(r-7),cy+Math.sin(a)*(r-7),sirenaKitTint(ink,.62),1.6,.91);}
  const sparkle=sirenaKitPath("M"+(cx-r+5)+" "+cy+" A"+(r-5)+" "+(r-5)+" 0 0 1 "+cx+" "+(cy-r+5),"none","#A9B8C0",2.2,.65);
  return '<g id="'+id+'">'+sirenaKitCircle(cx,cy,r-4,"none",ink,8)+sirenaKitCircle(cx,cy,r-10,"none","#B3C3C5",2.8)+spokes+sparkle+
    sirenaKitCircle(cx,cy,6,palette.bike,ink,2)+sirenaKitCircle(cx,cy,2.2,"#F5E7C7")+'</g>';
}
function sirenaKitBicycleArtwork(w,h,palette,cycle,rider){
  const o=palette.outline,frame=palette.bike,light=sirenaKitTint(frame,.42),wheelY=265,r=SIRENA_KIT_BIKE_RADIUS,crank=[184,265],radius=17,hip=[165,159];
  const wheelBody=sirenaKitWheel(100,wheelY,r,o,"rearWheel",palette)+sirenaKitWheel(300,wheelY,r,o,"frontWheel",palette);
  const wheelTracks=cycle?[sirenaKitSpin("rearWheel",[100,wheelY],cycle/SIRENA_KIT_BIKE_DRIVE_RATIO),sirenaKitSpin("frontWheel",[300,wheelY],cycle/SIRENA_KIT_BIKE_DRIVE_RATIO)]:[];
  const wheels=sirenaKitLayer(wheelBody,w,h,wheelTracks);
  const chain=sirenaKitPath("M100 250 L184 251 A14 14 0 0 1 184 279 L100 276 Q89 265 100 250","none",sirenaKitTint(o,.24),3.2);
  function pipe(d,thickness=8){return sirenaKitPath(d,"none",o,thickness+3)+sirenaKitPath(d,"none",frame,thickness)+sirenaKitPath(d,"none",light,Math.max(1.6,thickness*.24),.75);}
  const frameArt=chain+pipe("M100 265 L165 177 L184 265 Z",7.6)+pipe("M165 177 L265 178 L184 265",7.6)+pipe("M265 178 L300 265",7.5)+pipe("M165 177 L165 160",5.8)+
    sirenaKitPath("M265 182 L265 140 Q266 131 277 131 L287 134","none",o,6.2)+sirenaKitPath("M265 182 L265 140 Q266 131 277 131 L287 134","none","#A7B4BC",3.6)+
    sirenaKitPath("M278 133 L291 137","none",o,7)+sirenaKitCircle(291,137,3,"#F4C88A")+
    sirenaKitPath("M143 157 Q162 153 183 158 L175 164 L151 164Z",o,"#263640",2)+sirenaKitPath("M148 157 L176 158","none","#A7BAC2",1.5)+
    sirenaKitCircle(184,265,18,"#A4B2B9",o,2.8)+sirenaKitCircle(184,265,11,"#CED6D5",o,1.8)+
    sirenaKitPath("M146 186 L158 180 L189 180","none",sirenaKitTint(frame,.62),2.2)+sirenaKitCircle(265,178,3.5,light,o,1.6);
  const frameLayer=sirenaKitLayer(frameArt,w,h);
  const pedalTarget=phase=>t=>{
    const a=(t+phase)*Math.PI*2;
    // Actual pedal surface is four units above its center.
    return [crank[0]+radius*Math.cos(a),crank[1]+radius*Math.sin(a)-8];
  };
  const crankBody='<g id="crank">'+sirenaKitLine(crank[0]-radius,crank[1],crank[0]+radius,crank[1],o,5)+sirenaKitLine(crank[0]-radius,crank[1],crank[0]+radius,crank[1],"#D7D8D0",2.4)+sirenaKitCircle(crank[0],crank[1],4,o)+'</g>';
  const pedalBody=(id,px)=>'<g id="'+id+'">'+sirenaKitRect(px-8,crank[1]-2,16,5,o,1.5)+sirenaKitLine(px-5,crank[1]-1,px+5,crank[1]-1,"#D5D2B6",1.2)+'</g>';
  const crankTracks=cycle?[sirenaKitSpin("crank",crank,cycle),...[0,.5].map((phase,i)=>{
    const p0=pedalTarget(phase)(0);
    return sirenaKitTrack("pedal"+i,[p0[0],crank[1]],cycle,sirenaKitSamples(t=>{const pt=pedalTarget(phase)(t);return {x:pt[0]-p0[0],y:pt[1]-p0[1]};}));
  })]:[];
  const pedals=sirenaKitLayer(crankBody+pedalBody("pedal0",crank[0]+radius)+pedalBody("pedal1",crank[0]-radius),w,h,crankTracks);
  const layers=[wheels];
  if(rider!=="none"){
    const leg=(phase,rear)=>sirenaKitLegLayer({hip,target:pedalTarget(phase),cycle,l1:64,l2:62,palette,kind:rider==="human"?"human":"bird",rear,w,h});
    layers.push(leg(.5,true),frameLayer,rider==="human"?sirenaKitHumanVisual(hip,palette,w,h):sirenaKitBirdVisual(rider,hip,palette,w,h,"ride"),leg(0,false),pedals);
  }else layers.push(frameLayer,pedals);
  return layers;
}
function sirenaKitStandaloneBird(w,h,palette,variant,action,cycle){
  const hip=[193,variant==="duck"?268:variant==="gull"?252:236],ground=320,footY=ground-10;
  const lengths=variant==="duck"?[30,31]:variant==="gull"?[36,36]:[43,43];
  const leg=(phase,rear)=>{
    const target=action==="walk"?t=>{
      const phaseTime=(t+phase)%1;
      let dx,dy;
      if(phaseTime<.56){dx=20-40*phaseTime/.56;dy=0;}
      else {const k=(phaseTime-.56)/.44;dx=-20+40*k;dy=-12*Math.sin(Math.PI*k);}
      return [hip[0]+(rear?-10:12)+dx,footY+dy];
    }:()=>action==="fly"?[hip[0]-23+(rear?-7:7),hip[1]+23]:[hip[0]+(rear?-13:17),footY];
    return sirenaKitLegLayer({hip,target,cycle:action==="walk"?cycle:null,l1:lengths[0],l2:lengths[1],palette,kind:"bird",rear,w,h});
  };
  const layers=[leg(.5,true),sirenaKitBirdVisual(variant,hip,palette,w,h,action),leg(0,false)];
  return layers;
}

function sirenaKitEnvLayer(body,{x=.5,toX=x,w=1,viewW=1000,cycle=null}={}){
  const layer={type:"svg",x,fromX:x,toX,y:.5,w,h:1,svg:sirenaKitSvg(viewW,1000,body)};
  if(cycle){layer.cycle=cycle;layer.keys=[{t:0,x},{t:1,x:toX}];}
  return layer;
}
function sirenaKitCloud(x,y,scale,colour){
  return '<g transform="translate('+x+' '+y+') scale('+scale+')">'+sirenaKitPath("M-92 8 Q-98 -13 -77 -20 Q-66 -43 -38 -30 Q-19 -65 11 -40 Q38 -47 48 -22 Q84 -27 92 -7 Q98 10 72 15 L-80 15Z",colour,"none",0,.72)+'</g>';
}
function sirenaKitTree(x,bottom,s,palette){
  return '<g transform="translate('+x+' '+bottom+') scale('+s+')">'+sirenaKitPath("M-15 0 Q-10 -68 -20 -121 L-9 -160 L5 -160 Q18 -109 13 0Z",sirenaKitTint(palette.outline,.13))+sirenaKitPath("M-8 -35 L-6 -130 M6 -55 L4 -99","none",sirenaKitTint(palette.accent,-.25),2.5,.45)+
    sirenaKitEllipse(-28,-149,58,77,palette.leaf)+sirenaKitEllipse(28,-160,65,73,palette.leaf)+sirenaKitEllipse(0,-201,66,58,palette.leafLight)+sirenaKitEllipse(-38,-185,42,52,palette.leafLight,.65)+sirenaKitPath("M-46 -139 Q-17 -179 3 -196 M10 -161 L35 -181","none",sirenaKitTint(palette.leaf,-.15),3,.5)+'</g>';
}
function sirenaKitWindow(x,y,w,h,p){
  return sirenaKitRect(x,y,w,h,sirenaKitTint(p.skyBottom,-.22),2)+sirenaKitLine(x+w/2,y,x+w/2,y+h,p.mid,1.8)+sirenaKitLine(x,y+h*.54,x+w,y+h*.54,p.mid,1.8);
}
// The compact single ridden bicycle uses one shared screen-space distance
// clock. Its track is the same wheel geometry and cadence rendered below;
// parallax only controls distant scenery, not the contact surface.
function sirenaKitBikeClock(actors,width,height,duration){
  if(!Array.isArray(actors)||actors.length!==1)return null;
  const a=actors[0];
  if(a?.family!=="bicycle"||!["pelican","duck","gull","human"].includes(a.rider)||(a.motion??"ride")!=="ride")return null;
  const size=sirenaKitNumber(a.size,.25,.86,"actor.size",.80),cadence=sirenaKitNumber(a.cadence,.65,1.8,"actor.cadence",1.15),x=sirenaKitNumber(a.x,.05,.95,"actor.x",.5),toX=sirenaKitNumber(a.toX,.05,.95,"actor.toX",x);
  // sirenaKitLayer rounds its normalized SVG layer width. Use exactly that
  // actual painted horizontal radius, rather than the unrounded estimate.
  const wheelRadius=SIRENA_KIT_BIKE_RADIUS*sirenaKitN(size*Math.min(width,height)/width)*width/400;
  const wheelPeriod=cadence/SIRENA_KIT_BIKE_DRIVE_RATIO,wheelSpeed=2*Math.PI*wheelRadius/wheelPeriod,actorDrift=(toX-x)*width/duration,groundSpeed=wheelSpeed-actorDrift;
  if(!Number.isFinite(groundSpeed)||groundSpeed<-.000001)throw Error("SIRENA_KIT_BIKE_CLOCK: перемещение героя быстрее вращения шин; уменьши смещение по кадру или увеличь темп педалей.");
  return {actorId:a.id,wheelRadius,wheelPeriod,wheelSpeed,actorDrift,groundSpeed:Math.max(0,groundSpeed),width,height,duration};
}
function sirenaKitRepeatPlane(body,speed,width,duration,role=null){
  const tileW=.5,span=tileW*width,drift=speed*duration/width;
  const cycle=speed>0&&drift>=tileW?span/speed:null;
  if(cycle!==null&&(cycle<.1||cycle>360))throw Error("SIRENA_KIT_BIKE_CLOCK: недопустимый период движения поверхности.");
  return Array.from({length:3},(_,i)=>{
    const x=.25+i*tileW;
    const layer=sirenaKitEnvLayer(body,{x,toX:x-(cycle?tileW:drift),w:tileW,viewW:500,cycle});
    return role?{...layer,bikeContactPlane:true,bikeContactTile:i}:layer;
  });
}
function sirenaKitBackground(spec){
  const p=spec.palette,ground=1000*spec.groundY,roadTop=ground-135,roadBottom=ground+112;
  const horizon=roadTop-100,shift=spec.parallax,aspect=spec.height/spec.width,clock=spec.bikeClock;
  const farShift=clock?Math.min(.04*shift,clock.groundSpeed*clock.duration/spec.width*.09*shift):.04*shift;
  const cloudColour=sirenaKitTint(p.skyBottom,.52);
  const sky='<defs><radialGradient id="sunHalo"><stop offset="0%" stop-color="'+sirenaKitTint(p.accent,.38)+'" stop-opacity=".5"/><stop offset="100%" stop-color="'+p.skyBottom+'" stop-opacity="0"/></radialGradient></defs>'+
    sirenaKitEllipse(735,210,100*aspect,100,"url(#sunHalo)")+sirenaKitEllipse(735,210,48*aspect,48,sirenaKitTint(p.accent,.55))+
    sirenaKitPath("M550 193 q10 -12 20 0 q10 -12 20 0 M600 247 q7 -8 14 0 q7 -8 14 0","none",p.far,2,.75)+
    sirenaKitPath("M0 "+(horizon+20)+" Q135 "+(horizon-140)+" 280 "+(horizon-30)+" Q430 "+(horizon-150)+" 640 "+(horizon-14)+" Q845 "+(horizon-155)+" 1000 "+(horizon-30)+" L1000 "+(horizon+75)+" L0 "+(horizon+75)+"Z",p.far);
  const clouds=sirenaKitCloud(175,180,.85,cloudColour)+sirenaKitCloud(520,276,.51,cloudColour)+sirenaKitCloud(920,148,.70,cloudColour);
  const layers=[];
  if(spec.preset!=="studio"){
    layers.push(sirenaKitEnvLayer(sky),sirenaKitEnvLayer(clouds,{x:.5,toX:.5-farShift}));
  }
  let groundArt="",detailTile="",contactArt="",tileW=.5,tileView=500,tileMovement=.28*shift;
  if(spec.preset==="waterfront"){
    let skyline="";
    for(let i=0;i<11;i++){
      const x=i*93+8,w=50+(i%3)*12,h=45+(i*37%95),y=horizon+30-h;
      skyline+=sirenaKitRect(x,y,w,h,sirenaKitTint(p.mid,i%2?.06:-.08),1)+sirenaKitRect(x+7,y-5,w-14,5,p.far);
      for(let j=0;j<3;j++)skyline+=sirenaKitRect(x+8+j*12,y+12,6,12,sirenaKitTint(p.skyBottom,.10),1,.7);
    }
    let waves="";
    for(let i=0;i<18;i++){
      const x=(i*137)%955,y=horizon+56+(i*31)%75;
      waves+=sirenaKitPath("M"+x+" "+y+" q22 -5 42 0 q16 3 31 0","none",sirenaKitTint(p.water,.5),2.2,.7);
    }
    groundArt=skyline+sirenaKitRect(0,horizon+30,1000,roadTop-horizon-30,p.water)+waves+
      sirenaKitRect(0,roadTop-22,1000,17,sirenaKitTint(p.ground,.13))+sirenaKitRect(0,roadTop-5,1000,roadBottom-roadTop+5,p.road)+
      sirenaKitRect(0,roadBottom,1000,1000-roadBottom,p.ground)+sirenaKitLine(0,roadBottom,1000,roadBottom,p.edge,9)+sirenaKitLine(0,roadTop+6,1000,roadTop+6,sirenaKitTint(p.road,.3),3);
    detailTile=sirenaKitLine(-15,roadTop-35,515,roadTop-35,p.outline,5,.78)+sirenaKitLine(-15,roadTop-9,515,roadTop-9,p.outline,3,.65);
    for(let i=0;i<5;i++){
      const x=15+i*105;
      detailTile+=sirenaKitRect(x,roadTop-86,6,80,p.outline,3,.9)+sirenaKitCircle(x+3,roadTop-91,7,p.outline)+sirenaKitRect(x-7,roadTop-8,20,9,sirenaKitTint(p.ground,-.16),2);
    }
    detailTile+=sirenaKitPath("M78 "+(roadTop-15)+" L78 "+(roadTop-186)+" Q78 "+(roadTop-222)+" 112 "+(roadTop-222)+" L138 "+(roadTop-222),"none",p.outline,6)+sirenaKitPath("M124 "+(roadTop-226)+" L151 "+(roadTop-226)+" L147 "+(roadTop-215)+" L129 "+(roadTop-215)+"Z",p.accent,p.outline,2);
    
  }else if(spec.preset==="forest"){
    let trees="";
    for(let i=0;i<8;i++)trees+=sirenaKitTree(i*145+30,roadTop-26,.58+(i%3)*.13,{...p,leaf:sirenaKitTint(p.leaf,.15),leafLight:sirenaKitTint(p.leafLight,.16)});
    // Separate far tile layer is transparent (sky remains underneath).
    layers.push(sirenaKitEnvLayer(trees,{x:.5,toX:.5-(clock?Math.min(.065*shift,clock.groundSpeed*clock.duration/spec.width*.12*shift):.065*shift)}));
    groundArt=sirenaKitPath("M0 "+(roadTop-89)+" Q185 "+(roadTop-125)+" 363 "+(roadTop-70)+" Q620 "+(roadTop-131)+" 1000 "+(roadTop-77)+" L1000 1000 L0 1000Z",p.leafLight)+
      sirenaKitRect(0,roadTop-8,1000,roadBottom-roadTop+8,p.ground)+
      sirenaKitPath("M0 "+(roadTop-9)+" Q210 "+(roadTop-30)+" 430 "+(roadTop-10)+" T1000 "+(roadTop-8)+" L1000 "+(roadTop+7)+" Q660 "+(roadTop+23)+" 430 "+(roadTop+7)+" T0 "+(roadTop+9)+"Z",sirenaKitTint(p.ground,-.12))+
      sirenaKitRect(0,roadBottom,1000,1000-roadBottom,p.leaf)+sirenaKitPath("M0 "+(roadBottom+8)+" Q180 "+(roadBottom-15)+" 420 "+(roadBottom+8)+" T1000 "+(roadBottom+5),"none",p.leafLight,5);
    detailTile=sirenaKitTree(65,roadTop-9,1.05,p)+sirenaKitTree(300,roadTop-8,.88,p)+
      sirenaKitPath("M150 "+(roadTop-22)+" Q163 "+(roadTop-67)+" 178 "+(roadTop-14)+" Q194 "+(roadTop-46)+" 208 "+(roadTop-14)+"Z",p.leaf);
    for(let i=0;i<9;i++){
      const x=i*57+5,y=roadBottom+34+(i%2)*13;
      const blades=sirenaKitPath("M"+x+" "+y+" q-5 -17 -15 -22 M"+x+" "+y+" q3 -18 13 -21 M"+x+" "+y+" l1 -22","none",p.leafLight,2.6)+(i%3===0?sirenaKitCircle(x+13,y-21,4,p.accent):"");
      if(clock)contactArt+=blades;else detailTile+=blades;
    }
  }else if(spec.preset==="street"){
    const buildings="";
    groundArt=sirenaKitRect(0,roadTop-12,1000,roadBottom-roadTop+12,p.road)+sirenaKitRect(0,roadBottom,1000,1000-roadBottom,p.ground)+sirenaKitRect(0,roadTop-61,1000,60,p.edge)+
      sirenaKitLine(0,roadTop,1000,roadTop,sirenaKitTint(p.ground,-.28),6)+sirenaKitLine(0,roadBottom,1000,roadBottom,p.edge,5);
    detailTile="";
    for(let i=0;i<3;i++){
      const x=i*169+2,w=165,h=200+(i*67%85),y=roadTop-60-h,paint=i%2?p.mid:sirenaKitTint(p.accent,.1);
      detailTile+=sirenaKitRect(x,y,w,h,sirenaKitTint(paint,.12),3)+sirenaKitRect(x-2,y-7,w+4,10,sirenaKitTint(paint,-.20),2)+
        sirenaKitRect(x+3,roadTop-140,w-6,80,sirenaKitTint(paint,-.08),1);
      for(let row=0;row<2;row++)for(let col=0;col<3;col++)detailTile+=sirenaKitWindow(x+17+col*45,y+19+row*48,31,35,p);
      detailTile+=sirenaKitWindow(x+12,roadTop-125,59,58,p)+sirenaKitWindow(x+91,roadTop-125,58,58,p)+
        sirenaKitRect(x+5,roadTop-140,w-10,13,p.accent,2);
    }
    detailTile+=sirenaKitPath("M78 "+(roadTop-5)+" L78 "+(roadTop-160)+" Q78 "+(roadTop-186)+" 107 "+(roadTop-186),"none",p.outline,5)+sirenaKitEllipse(111,roadTop-182,13,6,p.accent)+
      sirenaKitRect(392,roadTop-24,13,24,p.outline,2)+sirenaKitEllipse(399,roadTop-29,8,5,p.outline);
    for(let i=0;i<5;i++){
      const marking=sirenaKitRect(i*112+10,ground+58,55,6,p.edge,2,.75)+sirenaKitLine(i*112,roadBottom+10,i*112,roadBottom+62,sirenaKitTint(p.ground,-.14),2);
      if(clock)contactArt+=marking;else detailTile+=marking;
    }
  }else{
    const backdrop=sirenaKitRect(0,0,1000,1000,p.skyBottom)+
      sirenaKitPath("M70 0 L70 "+(roadTop+6)+" L930 "+(roadTop+6)+" L930 0","none",sirenaKitTint(p.far,.15),2)+
      sirenaKitRect(92,122,340,roadTop-120,p.far,15,.55)+sirenaKitPath("M520 "+roadTop+" L520 200 Q520 92 630 92 L820 92 Q930 92 930 200 L930 "+roadTop+"Z",sirenaKitTint(p.mid,.18))+
      sirenaKitRect(0,roadTop,1000,1000-roadTop,p.ground)+sirenaKitLine(0,roadTop,1000,roadTop,p.edge,6);
    layers.push(sirenaKitEnvLayer(backdrop));
    groundArt='<defs><radialGradient id="floorGlow"><stop offset="0%" stop-color="'+sirenaKitTint(p.edge,.25)+'" stop-opacity=".8"/><stop offset="100%" stop-color="'+p.ground+'" stop-opacity="0"/></radialGradient></defs>'+sirenaKitEllipse(510,ground-22,420,125,"url(#floorGlow)")+
      sirenaKitEllipse(500,ground+48,315,30,sirenaKitTint(p.outline,.35),.08);
    tileMovement=.10*shift;
    detailTile=sirenaKitLine(0,roadBottom+30,500,roadBottom+30,p.edge,2,.45)+sirenaKitLine(90,roadBottom+30,90,1000,p.edge,2,.28)+sirenaKitLine(310,roadBottom+30,310,1000,p.edge,2,.28);
    if(clock){contactArt=detailTile;detailTile="";}
  }
  layers.push(sirenaKitEnvLayer(groundArt));
  // Three overlapping decorative tiles, each at most 0.5 screen wide. Their
  // speed differs from the sky/far scenery; underlying art fills every pixel.
  if(clock){
    // Depth layers obey a slower fraction of the same camera distance. The
    // moving road markings/grass now live only on the contact plane.
    if(detailTile)layers.push(...sirenaKitRepeatPlane(detailTile,clock.groundSpeed*.40*shift,spec.width,clock.duration));
    const paint=spec.preset==="forest"||spec.preset==="studio"?p.ground:p.road;
    for(let i=0;i<6;i++){
      const x=12+i*82,y=ground+11+(i%3)*13;
      contactArt+=sirenaKitRect(x,y,19+(i%3)*9,2.5,sirenaKitTint(paint,-.20),1,.50);
      contactArt+=sirenaKitRect(x+31,y-15,9+(i%2)*7,2,sirenaKitTint(paint,-.11),1,.42);
      if(spec.preset==="waterfront")contactArt+=sirenaKitLine(x,roadBottom+25,x+55,roadBottom+25,sirenaKitTint(p.ground,-.14),2,.8);
    }
    layers.push(...sirenaKitRepeatPlane(contactArt,clock.groundSpeed,spec.width,clock.duration,true));
  }else for(let i=0;i<3;i++){
    const x=.25+i*tileW,loop=shift>0&&spec.preset!=="studio";
    layers.push(sirenaKitEnvLayer(detailTile,{x,toX:loop?x-tileW:x-tileMovement,w:tileW,viewW:tileView,cycle:loop?Math.max(.5,2.85/shift):null}));
  }
  if(!clock&&spec.preset==="waterfront"&&shift>0){
    // Near-ground texture moves faster than distant railing and skyline.
    let roadArt="";
    for(let i=0;i<5;i++){
      roadArt+=sirenaKitRect(12+i*105,ground+52,56,3,sirenaKitTint(p.road,-.13),1,.42);
      roadArt+=sirenaKitLine(i*105,roadBottom+25,i*105+68,roadBottom+25,sirenaKitTint(p.ground,-.14),2,.8);
    }
    for(let i=0;i<3;i++)layers.push(sirenaKitEnvLayer(roadArt,{x:.25+i*.5,toX:-.25+i*.5,w:.5,viewW:500,cycle:Math.max(.35,.64/shift)}));
  }
  return {background:p.skyTop,backgroundGradient:[p.skyTop,p.skyBottom],layers};
}

function resolveSirenaProceduralScene(spec,dimensions){
  const data=sirenaKitRecord(spec,["version","duration","environment","actors"],"asset scene");
  if(data.version!==1)throw Error("asset scene.version must be 1");
  const duration=sirenaKitNumber(data.duration,2,8,"duration",5);
  const dims=sirenaKitRecord(dimensions,["width","height"],"dimensions");
  const width=sirenaKitNumber(dims.width,2,1920,"width"),height=sirenaKitNumber(dims.height,2,1920,"height");
  if(!Number.isInteger(width)||!Number.isInteger(height))throw Error("width / height must be integer");
  const env=sirenaKitRecord(data.environment,["preset","palette","groundY","parallax"],"environment");
  const preset=sirenaKitChoice(env.preset,["waterfront","forest","street","studio"],"environment.preset","waterfront");
  const paletteName=sirenaKitChoice(env.palette,Object.keys(SIRENA_PROCEDURAL_KIT_PALETTES),"environment.palette","storybook");
  const groundY=sirenaKitNumber(env.groundY,.67,.86,"environment.groundY",.79);
  const parallax=sirenaKitNumber(env.parallax,0,1,"environment.parallax",.7);
  const bikeClock=sirenaKitBikeClock(data.actors,width,height,duration);
  const scene=sirenaKitBackground({preset,palette:sirenaKitPalette(paletteName),groundY,parallax,width,height,bikeClock});
  if(bikeClock)scene.bikeClock=bikeClock;
  scene.duration=duration;
  if(!Array.isArray(data.actors)||data.actors.length<1||data.actors.length>3)throw Error("actors must contain 1..3 entries");
  const ids=new Set();
  for(const raw of data.actors){
    const a=sirenaKitRecord(raw,["id","family","variant","rider","motion","palette","size","x","toX","groundY","flightY","cadence"],"actor");
    if(typeof a.id!=="string"||!/^[a-zA-Z0-9_-]{1,24}$/.test(a.id)||ids.has(a.id))throw Error("actor.id must be unique ASCII name");
    ids.add(a.id);
    const family=sirenaKitChoice(a.family,["bird","bicycle"],"actor.family");
    if(!family)throw Error("actor.family required");
    const isBike=family==="bicycle";
    if(isBike&&(a.variant!==undefined||a.flightY!==undefined)||!isBike&&a.rider!==undefined)throw Error("inapplicable actor fields");
    const variant=isBike?undefined:sirenaKitChoice(a.variant,["pelican","duck","gull"],"bird.variant","pelican");
    const rider=isBike?sirenaKitChoice(a.rider,["none","pelican","duck","gull","human"],"bicycle.rider","none"):undefined;
    const motion=isBike?sirenaKitChoice(a.motion,["park","ride"],"bicycle.motion","ride"):sirenaKitChoice(a.motion,["stand","walk","fly"],"bird.motion","stand");
    if(motion==="fly"&&a.groundY!==undefined||motion!=="fly"&&a.flightY!==undefined)throw Error("ground/flight coordinates don't match actor motion");
    const palette=sirenaKitPalette(a.palette,true,paletteName),bird=isBike?rider:variant;
    const custom=a.palette&&typeof a.palette==="object"?a.palette:{};
    if(bird==="duck"){if(!custom.body)palette.body="#F3D47F";if(!custom.wing)palette.wing="#DFAE65";if(!custom.beak)palette.beak="#E99251";}
    if(bird==="gull"){if(!custom.body)palette.body="#F2F4EE";if(!custom.wing)palette.wing="#AABDC7";}
    const size=sirenaKitNumber(a.size,.25,.86,"actor.size",isBike?.80:.75);
    const px=size*Math.min(width,height),w=px/width,h=px*360/400/height;
    const x=sirenaKitNumber(a.x,.05,.95,"actor.x",.5),toX=sirenaKitNumber(a.toX,.05,.95,"actor.toX",x);
    if((motion==="park"||motion==="stand")&&x!==toX)throw Error("stationary actor cannot translate");
    const maxExtent=isBike?.39:.37;
    if(Math.min(x,toX)-maxExtent*w<.012||Math.max(x,toX)+maxExtent*w>.988)throw Error("actor placement outside safe frame");
    const yGround=sirenaKitNumber(a.groundY,.67,.86,"actor.groundY",groundY);
    if(motion!=="fly"&&Math.abs(yGround-groundY)>.1)throw Error("actor and environment ground differ too much");
    const flightY=sirenaKitNumber(a.flightY,.25,.65,"actor.flightY",.41);
    const centerY=motion==="fly"?flightY:yGround-(320/360-.5)*h;
    if(centerY-h*.5<0.01||centerY+h*.45>.99)throw Error("actor too tall for frame");
    const cadence=sirenaKitNumber(a.cadence,.65,1.8,"actor.cadence",1.15);
    const cycle=motion==="stand"||motion==="park"?null:cadence;
    const layers=isBike?sirenaKitBicycleArtwork(w,h,palette,cycle,rider):sirenaKitStandaloneBird(w,h,palette,variant,motion,cycle);
    // This translucent shadow is behind the rig and is excluded from contact
    // measurements. It follows the actor in both stationary and tracking shots.
    const shadowWidth=isBike?w*.76:w*.43;
    if(motion!=="fly"){
      scene.layers.push({type:"ellipse",x,fromX:x,toX,y:yGround,rx:shadowWidth*width/Math.min(width,height)*.46,ry:.0105,color:palette.outline,opacity:.17});
    }
    const rig={type:"rig",rigId:a.id,x,fromX:x,toX,y:sirenaKitN(centerY),layers};
    if(motion!=="fly")rig.groundY=yGround;
    scene.layers.push(rig);
  }
  return scene;
}
// Validate actual emitted tracks, not only the input metadata: wheel angle,
// root drift, surface tile coverage and unwrapped speed at both loop seams.
function checkSirenaKitBikeClock(scene,width,height){
  const c=scene.bikeClock;if(!c)return null;
  const fail=()=>{throw Error("SIRENA_KIT_BIKE_CLOCK: скорость вращения шины, смещение героя и дорожка не совпадают.");};
  const rig=scene.layers.find(l=>l.type==="rig"&&l.rigId===c.actorId),wheel=rig?.layers?.[0],tracks=wheel?.tracks||[],rear=tracks.find(t=>t.id==="rearWheel"),front=tracks.find(t=>t.id==="frontWheel"),tiles=scene.layers.filter(l=>l.bikeContactPlane===true);
  if(!rig||!rear||!front||tiles.length!==3||new Set(tiles.map(t=>t.bikeContactTile)).size!==3||c.width!==width||c.height!==height||c.duration!==scene.duration||Math.abs(rear.cycle-front.cycle)>1e-9)fail();
  const radius=SIRENA_KIT_BIKE_RADIUS*wheel.w*width/400,sample=t=>sirenaRigPose(rig,t,t*c.duration),wrap=(d,span)=>d-Math.round(d/span)*span;
  let maxError=0,maxGap=0;
  for(let i=0;i<=100;i++){
    const t=i/100,a=Math.max(0,t-.0001),b=Math.min(1,t+.0001),dt=(b-a)*c.duration;
    const positions=tiles.map(l=>({x:sirenaRigPose(l,t,t*c.duration).x,w:l.w})).sort((u,v)=>u.x-v.x);
    maxGap=Math.max(maxGap,positions[0].x-positions[0].w/2,1-(positions.at(-1).x+positions.at(-1).w/2));
    for(let j=1;j<positions.length;j++)maxGap=Math.max(maxGap,positions[j].x-positions[j].w/2-(positions[j-1].x+positions[j-1].w/2));
    const vx=(sample(b).x-sample(a).x)*width/dt;
    const trackRate=q=>wrap(sirenaRigPose(q,b,b*c.duration,true).rotation-sirenaRigPose(q,a,a*c.duration,true).rotation,360)*Math.PI/180/dt;
    const omega=trackRate(rear),omegaFront=trackRate(front);
    for(const tile of tiles){
      const dx=sirenaRigPose(tile,b,b*c.duration).x-sirenaRigPose(tile,a,a*c.duration).x;
      const ground=-((tile.cycle?wrap(dx,tile.w):dx)*width/dt);
      maxError=Math.max(maxError,Math.abs(radius*omega-vx-ground),Math.abs(radius*omegaFront-vx-ground),Math.abs(ground-c.groundSpeed));
    }
  }
  if(maxGap>1e-6||maxError>.003||Math.abs(radius-c.wheelRadius)>1e-9)fail();
  return {maxError,maxGap};
}
if(typeof module==="object"&&module.exports)module.exports={resolveSirenaProceduralScene,SIRENA_PROCEDURAL_KIT_SCHEMA,SIRENA_PROCEDURAL_KIT_VERSION,sirenaKitBikeClock};
