"use strict";

/* Optional explicitly-3D, single-shot, ordinary corridor action. The AI returns
 * bounded semantic choices. Geometry, camera and hand contact are authored here,
 * not executable model code or a generic substitute for a different plot. */
function sirenaPovCorridorIntent(options){
 const idea=String(options?.idea||""),seconds=Number.parseInt(String(options?.duration||"5"),10);
 if(String(options?.style||"")!=="POV Story Shorts"||seconds<3||seconds>5||idea.length>260||options.references?.length||options.videoReferenceFrames||options.sculptureTextOnly===false)return null;
 if(!/\b3d\b|3д|тр[её]хмер/i.test(idea)||/\b2d\b|2д|двумер|рисован|["«»“”]/i.test(idea))return null;
 // Deliberately small positive vocabulary: no longer story, named places,
 // additional actions/characters, chase, combat, exterior or specific asset.
 const words=idea.toLowerCase().match(/[a-zа-яё0-9]+/gu)||[];
 if(!words.length||!words.every(w=>/^(?:3|d|3d|3д|pov|first|person|view|from|of|the|a|an|i|me|my|we|our|through|down|in|into|along|to|at|and|with|short|simple|show|clip|video|animation|walk|walking|approach|approaching|open|opening|door|doors?|hall|hallway|corridor|office|home|house|gallery|room|interior|wooden|wood|warm|cool|neutral|sunlit|daylight|quiet|modern|cozy|steady|gentle|camera|hand|hands|right|left|normal|wide|cinematic|one|shot|от|первого|лица|вид|я|мы|в|по|к|через|и|с|на|тр[её]хмер[а-яё]*|видео|коротк[а-яё]*|прост[а-яё]*|анимаци[а-яё]*|покаж[а-яё]*|ид[уёе][а-яё]*|иду|ходьб[а-яё]*|прогулк[а-яё]*|прохож[а-яё]*|подход[а-яё]*|подой[а-яё]*|откры[а-яё]*|двер[а-яё]*|коридор[а-яё]*|прихож[а-яё]*|офис[а-яё]*|дом[а-яё]*|квартир[а-яё]*|галере[а-яё]*|комнат[а-яё]*|интерьер[а-яё]*|деревян[а-яё]*|т[её]пл[а-яё]*|холодн[а-яё]*|нейтральн[а-яё]*|солнечн[а-яё]*|дневн[а-яё]*|тих[а-яё]*|уютн[а-яё]*|современн[а-яё]*|плавн[а-яё]*|камер[а-яё]*|рук[а-яё]*|прав[а-яё]*|лев[а-яё]*|од[иное]*н[а-яё]*|кадр[а-яё]*)$/u.test(w)))return null;
 const walk=/\bwalk(?:ing)?\b|иду|ходьб|прогулк|прохож/i.test(idea);
 const open=/(?:\bopen(?:ing)?\b|откры[а-яё]*)/i.test(idea)&&/\bdoor\b|двер/i.test(idea);
 if(!/\bcorridor\b|\bhall(?:way)?\b|коридор|прихож/i.test(idea)||(!open&&!walk))return null;
 // No promise of entering a room/through the door or visible walk-only hands.
 if(/\binto (?:a |the |my |our )?room\b|\bthrough (?:a |the )?door\b|в комнат[ауе]/i.test(idea)||(!open&&/\bhands?\b|рук/i.test(idea)))return null;
 // The door has a left-side hinge and a right hand. Exact sidedness or other
 // unsupported geometry cannot be replaced with a contradictory template.
 if(/\b(?:left|right)\b|лев[а-яё]*|прав[а-яё]*|\bdoors\b|двери\b/i.test(idea))return null;
 const settings=[[/\b(?:office)\b|офис/i,"office"],[/\b(?:home|house)\b|дом|квартир|прихож/i,"home"],[/\bgallery\b|галере/i,"gallery"]].filter(([re])=>re.test(idea)).map(x=>x[1]);
 if(settings.length>1)return null;
 const lighting=/\bsunlit\b|\bdaylight\b|солнечн|дневн/i.test(idea)?"day":/\bwarm\b|т[её]пл/i.test(idea)?"warm":/\bcool\b|холодн/i.test(idea)?"neutral":null;
 return {action:open?"openDoor":"walk",setting:settings[0]||null,lighting};
}
function sirenaPovCorridorPrompt(options,format,duration,intent){
 return 'Return one compact JSON object, no code: {"scenes":[{"objects":[{"type":"povCorridor","setting":"home","action":"'+intent.action+'","palette":{"wall":"#d4cab7","wood":"#8a593c","accent":"#466c64","sleeve":"#344858","skin":"#d8ac8e"},"lighting":"day","lens":"wide","motion":"gentle"}]}],"continuity":"short"}. Original eye-level 3D hallway, real distance travel, no exterior cut, no third-person. The engine owns geometry, real hinged door motion and hand-to-lever contact. Select setting home/office/gallery'+(intent.setting?' (must be '+intent.setting+')':'')+', lighting day/warm/neutral'+(intent.lighting?' (must be '+intent.lighting+')':'')+', lens normal/wide, motion steady/gentle, five distinct harmonious HEX colors. Action must be '+intent.action+'. Do not add other objects, camera, environment, lights or layers. If brief is unsupported, return {"unsupported":true}; never replace another story. Frame '+format+', '+duration+' seconds. '+(options.captions?'Optional brief caption in language of idea. ':'')+'Idea: '+options.idea;
}
function normalizeSirenaPovCorridor(item){
 const keys=["type","setting","action","palette","lighting","lens","motion"];
 if(!item||typeof item!=="object"||Array.isArray(item)||Object.keys(item).some(k=>!keys.includes(k))||item.type!=="povCorridor")throw Error("Некорректный POV-набор.");
 const {setting,action,lighting,lens,motion}=item;
 if(!["home","office","gallery"].includes(setting)||!["walk","openDoor"].includes(action)||!["day","warm","neutral"].includes(lighting)||!["normal","wide"].includes(lens)||!["steady","gentle"].includes(motion))throw Error("Неверный параметр POV-сцены.");
 const fields=["wall","wood","accent","sleeve","skin"],p=item.palette;
 if(!p||typeof p!=="object"||Array.isArray(p)||Object.keys(p).length!==fields.length||fields.some(k=>typeof p[k]!=="string"||!/^#[0-9a-f]{6}$/i.test(p[k])))throw Error("POV требует пять цветов HEX.");
 const palette=Object.fromEntries(fields.map(k=>[k,p[k].toLowerCase()]));
 const lum=c=>.2126*parseInt(c.slice(1,3),16)+.7152*parseInt(c.slice(3,5),16)+.0722*parseInt(c.slice(5,7),16);
 if(lum(palette.wall)<85||Math.abs(lum(palette.wall)-lum(palette.wood))<24||Math.abs(lum(palette.skin)-lum(palette.sleeve))<20)throw Error("Для читаемого POV нужен контраст стен, дерева и рукава.");
 return {type:"povCorridor",setting,action,palette,lighting,lens,motion};
}
// Authored deterministic grayscale micro-surface maps; the palette still
// controls color. No downloaded image or shader from the model.
function sirenaPovSurface(THREE,kind){
 const w=96,h=160,data=new Uint8Array(w*h*4),fract=n=>n-Math.floor(n);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const noise=fract(Math.sin(x*12.9898+y*78.233)*43758.5453),u=x/w,v=y/h;
  const grain=kind==="wood"?Math.sin((u*31+.18*Math.sin(v*9)+.10*Math.sin(v*27))*2*Math.PI)*.045+Math.sin((u*6+.12*Math.sin(v*7))*2*Math.PI)*.045:Math.sin(u*21)*Math.cos(v*16)*.022;
  const value=Math.round(Math.max(0,Math.min(1,.91+grain+(noise-.5)*.06))*255),i=(y*w+x)*4;data[i]=data[i+1]=data[i+2]=value;data[i+3]=255;
 }
 const tex=new THREE.DataTexture(data,w,h,THREE.RGBAFormat);tex.needsUpdate=true;tex.magFilter=THREE.LinearFilter;tex.minFilter=THREE.LinearFilter;tex.wrapS=tex.wrapT=THREE.RepeatWrapping;return tex;
}
const sirenaPovSmooth=(a,b,t)=>{const v=Math.max(0,Math.min(1,(t-a)/(b-a)));return v*v*(3-2*v);};
function createSirenaPovCorridor(THREE,s){
 const root=new THREE.Group();root.name="Authored first-person corridor";
 const p=s.palette,mat=(c,r=.8,m=0)=>new THREE.MeshStandardMaterial({color:c,roughness:r,metalness:m});
 const wall=mat(p.wall),wood=mat(p.wood,.52),accent=mat(p.accent,.68),cream=mat("#f6eee0"),trim=mat(new THREE.Color(p.wall).lerp(new THREE.Color("#f5e8d1"),.60)),dark=mat("#343b3c"),brass=mat("#c6a46c",.32,.65),floor=mat("#ffffff",.62),fabr=mat(new THREE.Color(p.accent).multiplyScalar(.72),.9),plant=mat("#426d44"),leaf=mat("#83a45a"),skin=mat(p.skin,.62),sleeve=mat(p.sleeve,.85);
 const grain=sirenaPovSurface(THREE,"wood"),plaster=sirenaPovSurface(THREE,"plaster");wood.map=floor.map=grain;wall.map=plaster;
 const doorBevel=mat(new THREE.Color(p.wood).lerp(new THREE.Color("#e4c3a0"),.23),.47),doorInset=mat(new THREE.Color(p.wood).multiplyScalar(.88),.60);doorBevel.map=doorInset.map=grain;
 const b=(parent,name,size,pos,m,r=0)=>{const mesh=new THREE.Mesh(r?createSirenaRoundedBlock(THREE,...size,r):new THREE.BoxGeometry(...size),m);mesh.name=name;mesh.position.set(...pos);mesh.castShadow=true;mesh.receiveShadow=true;parent.add(mesh);return mesh;};
 const ball=(parent,name,pos,scale,m)=>{const mesh=new THREE.Mesh(new THREE.SphereGeometry(1,12,8),m);mesh.name=name;mesh.position.set(...pos);mesh.scale.set(...scale);mesh.castShadow=true;parent.add(mesh);return mesh;};
 const cyl=(parent,name,r1,r2,length,pos,m)=>{const mesh=new THREE.Mesh(new THREE.CylinderGeometry(r1,r2,length,12),m);mesh.name=name;mesh.position.set(...pos);mesh.castShadow=mesh.receiveShadow=true;parent.add(mesh);return mesh;};
 const group=(parent,name,pos=[0,0,0])=>{const g=new THREE.Group();g.name=name;g.position.set(...pos);parent.add(g);return g;};
 const segment=(parent,name,a,c,r1,r2,m)=>{const va=new THREE.Vector3(...a),vc=new THREE.Vector3(...c),v=vc.clone().sub(va);const mesh=cyl(parent,name,r1,r2,v.length(),va.clone().lerp(vc,.5).toArray(),m);mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),v.normalize());return mesh;};
 const panel=(parent,x,y,z,w,h,material,base=trim)=>{
  b(parent,"panel backing",[w,h,.045],[x,y,z],base,.008);b(parent,"inset panel",[w-.075,h-.075,.035],[x,y,z+.026],material,.006);
  for(const sign of [-1,1]){b(parent,"vertical bevel",[.025,h-.08,.025],[x+sign*(w-.07)/2,y,z+.045],base,.003);b(parent,"horizontal bevel",[w-.07,.025,.025],[x,y+sign*(h-.07)/2,z+.045],base,.003);}
 };
 // Actual enclosing architecture: corridor z=-3..3, clear passage 2.55m,
 // doorway aperture, end room with side/back walls. No flattened background.
 b(root,"subfloor",[3.02,.12,10.2],[0,-.07,-1.4],wood);
 for(const sign of [-1,1]){
  b(root,"plaster wall",[.18,2.8,6.25],[sign*1.37,1.40,.08],wall);
  b(root,"lower wall treatment",[.055,.83,6.05],[sign*1.265,.43,.07],s.setting==="gallery"?trim:accent,.005);
  b(root,"baseboard",[.085,.13,6.08],[sign*1.235,.073,.06],trim,.008);
  b(root,"chair rail",[.075,.075,6.08],[sign*1.244,.89,.06],trim,.008);
  b(root,"crown molding",[.13,.085,6.1],[sign*1.225,2.68,.06],trim,.008);
 }
 b(root,"corridor ceiling",[2.9,.14,6.22],[0,2.80,.07],cream);
 b(root,"doorway left",[.74,2.8,.18],[-.94,1.40,-3.04],wall);b(root,"doorway right",[.74,2.8,.18],[.94,1.40,-3.04],wall);b(root,"doorway header",[1.14,.55,.18],[0,2.52,-3.04],wall);
 for(const sign of [-1,1])b(root,"door casing",[.10,2.25,.09],[sign*.57,1.125,-2.92],trim,.009);
 b(root,"lintel casing",[1.25,.11,.10],[0,2.22,-2.92],trim,.009);b(root,"threshold",[1.18,.035,.21],[0,.025,-3.0],brass,.006);
 // Instanced actual floor strips, lightly varied wood tones. Set exact bounds
 // once; no random texture fetch or per-frame allocation.
 const plankWidth=.24,plankLength=1.18,rows=11,cols=6,boards=new THREE.InstancedMesh(new THREE.BoxGeometry(plankWidth-.009,.03,plankLength-.018),floor,rows*cols);
 const matrix=new THREE.Matrix4(),tint=new THREE.Color(p.wood);let idx=0;
 for(let x=0;x<rows;x++)for(let z=0;z<cols;z++){
  const stagger=(x%2)*.57,posZ=-3.15+z*plankLength+stagger;
  matrix.makeTranslation(-1.2+x*.24,.007,posZ);boards.setMatrixAt(idx,matrix);boards.setColorAt(idx++,tint.clone().multiplyScalar(.82+.22*((x*17+z*11)%13)/12));
 }
 boards.instanceMatrix.needsUpdate=true;boards.instanceColor.needsUpdate=true;boards.receiveShadow=true;boards.computeBoundingSphere();boards.name="staggered plank floor";root.add(boards);
 // Long runner breaks the corridor symmetry, with a restrained border.
 if(s.setting!=="office"){
  b(root,"woven runner",[.84,.022,2.62],[0,.034,.84],fabr,.007);
  for(const side of [-1,1])b(root,"runner border",[.028,.008,2.51],[side*.355,.049,.84],cream);
  for(const z of [-.36,2.04])b(root,"runner edge",[.74,.008,.028],[0,.049,z],cream);
 }else{
  b(root,"office runner",[1.10,.022,3.1],[0,.034,.8],dark,.007);
  for(const side of [-1,1])b(root,"runner inlay",[.026,.008,2.96],[side*.48,.048,.8],accent);
 }
 // Recess-style side doors and original framed geometry mounted to the wall.
 for(const sign of [-1,1]){
  const side=group(root,"side doorway",[sign*1.245,0,1.30]);side.rotation.y=sign===1?-Math.PI/2:Math.PI/2;
  b(side,"side door outer casing",[.80,2.14,.055],[0,1.07,0],trim,.008);b(side,"side door leaf",[.68,2.00,.055],[0,1.02,.04],wood,.009);
  panel(side,0,1.52,.07,.52,.63,wood,accent);panel(side,0,.58,.07,.52,.65,wood,accent);
  b(side,"side lever",[.13,.035,.06],[.22,1.0,.12],brass,.01);
  const art=group(root,"abstract frame",[sign*1.235,1.72,-.72]);art.rotation.y=sign===1?-Math.PI/2:Math.PI/2;
  b(art,"frame",[.65,.76,.035],[0,0,0],dark,.006);b(art,"mat board",[.59,.70,.02],[0,0,.025],cream);
  const artwork=group(art,"original abstract print",[0,0,.047]);b(artwork,"paper",[.47,.57,.012],[0,0,0],trim);
  const shape=b(artwork,"colored motif",[.24,.26,.015],[-.09,.12,.013],accent,.004);shape.rotation.z=sign*.25;
  ball(artwork,"circle motif",[.12,-.10,.018],[.12,.12,.007],wood);b(artwork,"ink motif",[.29,.035,.015],[0,-.21,.02],dark);
 }
 // Room beyond aperture: warm reveal, actual window mullions, console/bench
 // and plants. The open doorway shows new depth instead of a blank plane.
 b(root,"room floor",[3.1,.07,3.9],[0,-.017,-5.0],wood);
 for(const sign of [-1,1]){b(root,"room side wall",[.15,2.8,3.9],[sign*1.58,1.4,-5.04],wall);b(root,"room baseboard",[.06,.10,3.8],[sign*1.49,.05,-5.04],trim);}
 b(root,"room ceiling",[3.2,.14,3.9],[0,2.8,-5.04],cream);
 b(root,"room back lower wall",[3.2,.88,.13],[0,.44,-6.96],accent);b(root,"room back header",[3.2,.55,.13],[0,2.52,-6.96],wall);
 for(const sign of [-1,1])b(root,"room window flank",[.72,1.39,.13],[sign*1.24,1.59,-6.96],wall);
 const viewMat=new THREE.MeshBasicMaterial({color:s.lighting==="warm"?"#e7cfaa":"#b4d5e6"});
 b(root,"sunlit window view",[1.73,1.39,.025],[0,1.56,-7.00],viewMat);
 const outsideLeaf=new THREE.MeshBasicMaterial({color:s.lighting==="warm"?"#9c9d70":"#88ac94"});
 for(let i=0;i<5;i++){const x=-.62+i*.21,y=1.05+.16*(i%3);ball(root,"distant botanical silhouette",[x,y,-6.974],[.23,.28,.006],outsideLeaf);}
 for(const x of [-.88,0,.88])b(root,"window mullion",[.055,1.48,.08],[x,1.56,-6.89],cream,.008);
 for(const y of [.84,1.59,2.28])b(root,"window cross rail",[1.83,.058,.08],[0,y,-6.89],cream,.008);
 b(root,"window sill",[1.93,.085,.26],[0,.84,-6.83],trim,.01);
 const shelf=group(root,"window console",[0,0,-6.05]);b(shelf,"console top",[1.42,.085,.44],[0,.69,0],wood,.014);
 for(const x of [-.61,.61])for(const z of [-.15,.15])b(shelf,"console leg",[.075,.64,.075],[x,.34,z],dark,.008);
 if(s.setting==="office"){
  b(shelf,"closed notebook",[.32,.045,.23],[-.27,.755,0],accent,.006);b(shelf,"notebook pages",[.29,.018,.21],[-.27,.755,.015],cream);
  b(shelf,"desk organizer",[.21,.20,.17],[.30,.82,.01],wood,.008);
 }else{
  b(shelf,"book bottom",[.28,.047,.19],[-.26,.76,0],accent,.006);b(shelf,"book upper",[.24,.039,.17],[-.29,.81,-.02],cream,.006);
  const vase=cyl(shelf,"ceramic vase",.06,.095,.21,[.33,.83,.01],accent);vase.castShadow=true;
 }
 const shrub=group(root,"plant",[1.08,0,-5.10]);cyl(shrub,"stoneware planter",.21,.15,.34,[0,.17,0],wood);cyl(shrub,"soil",.18,.18,.025,[0,.34,0],dark);
 for(let i=0;i<7;i++){const a=i*2.399,y=.64+(i%3)*.13,x=Math.cos(a)*.17,z=Math.sin(a)*.17;segment(shrub,"stem",[0,.34,0],[x,y,z],.013,.016,plant);const l=ball(shrub,"leaf",[x,y,z],[.10,.23,.034],i%2?leaf:plant);l.rotation.z=(i%2?1:-1)*.48;l.rotation.y=a;}
 b(root,"room mat",[1.55,.018,1.65],[.15,.037,-4.50],fabr,.006);
 // Actual left hinge; handle child moves with lever and door, as does grip.
 const door=group(root,"hinged door",[-.53,.025,-3.01]);
 const doorLeaf=b(door,"door leaf",[1.06,2.12,.064],[.53,1.06,0],wood,.013);
 panel(door,.53,1.57,.034,.83,.76,doorInset,doorBevel);panel(door,.53,.60,.034,.83,.77,doorInset,doorBevel);
 for(const y of [.30,1.14,1.93])cyl(door,"hinge pin",.025,.025,.15,[.018,y,.042],brass);
 b(door,"lever escutcheon",[.073,.17,.026],[.91,1.02,.046],brass,.010);
 const lever=group(door,"lever press pivot",[.91,1.06,.106]);
 const post=cyl(lever,"lever post",.024,.024,.09,[0,0,-.018],brass);post.rotation.x=Math.PI/2;
 b(lever,"lever grip",[.18,.041,.040],[-.066,0,.021],brass,.012);
 const grip=group(lever,"grip contact",[-.08,0,.039]);
 // Visible first-person arm. Four fingers and thumb form one connected grip;
 // the forearm's end follows the same hand transform rather than a free prop.
 const hand=group(root,"right hand");ball(hand,"palm",[0,-.035,.044],[.064,.063,.027],skin);
 for(let i=0;i<4;i++){
  const x=-.043+i*.027,len=.050+(i===1||i===2?.014:0),base=[x,.001,.046],mid=[x,len*.44,.027],tip=[x,len*.32,-.012];
  segment(hand,"finger base",base,mid,.014,.016,skin);segment(hand,"finger curl",mid,tip,.012,.014,skin);ball(hand,"finger tip",tip,[.012,.013,.012],skin);
 }
 segment(hand,"thumb",[.055,-.045,.048],[.077,-.010,.028],.018,.02,skin);ball(hand,"thumb tip",[.077,-.009,.028],[.017,.018,.014],skin);
 const upper=cyl(root,"upper sleeve",.067,.080,1,[0,0,0],sleeve),arm=cyl(root,"forearm sleeve",.051,.067,1,[0,0,0],sleeve),cuff=cyl(root,"cuff",.058,.058,.033,[0,0,0],dark);
 const wrist=ball(root,"wrist",[0,0,0],[.041,.045,.040],skin);wrist.visible=false;
 // Warm/cool competing light pools. Single inexpensive directional shadow
 // from near camera, plus physical point lamps and room daylight.
 const warm=s.lighting==="warm",amb=new THREE.HemisphereLight(warm?"#fff0d8":"#e4edf8","#524438",1.10);root.add(amb);
 const lampMat=new THREE.MeshStandardMaterial({color:"#fff6de",emissive:warm?"#f0b474":"#f6ebd4",emissiveIntensity:.75,roughness:.55});
 for(const z of [1.8,-.8]){b(root,"ceiling lamp cover",[.43,.055,.26],[0,2.67,z],dark,.01);b(root,"lamp diffuser",[.38,.035,.22],[0,2.63,z],lampMat,.006);const lamp=new THREE.PointLight(warm?"#ffd29a":"#fff0cf",4.7,4.0,1.7);lamp.position.set(0,2.49,z);root.add(lamp);}
 const reveal=new THREE.PointLight(warm?"#ffca8a":"#dceeff",7.5,6,1.5);reveal.position.set(0,2.15,-5.6);root.add(reveal);
 const key=new THREE.SpotLight("#f5e8d1",15,9,Math.PI/3,.74,1.4);key.position.set(-.7,2.48,1.05);key.target.position.set(.05,1.05,-2.9);key.castShadow=true;key.shadow.mapSize.set(512,512);key.shadow.bias=-.00045;key.shadow.normalBias=.015;root.add(key,key.target);
 root.userData.pov={door,doorLeaf,lever,grip,hand,upper,arm,cuff,wrist,boards,light:key};return root;
}
function createSirenaPovCamera(THREE,s,width,height){
 const portrait=height>width,fov=portrait?(s.lens==="wide"?76:68):(s.lens==="wide"?62:54);
 return new THREE.PerspectiveCamera(fov,width/height,.055,35);
}
function updateSirenaPovCorridor(THREE,root,camera,s,t,duration){
 const {door,lever,grip,hand,upper,arm,cuff,wrist}=root.userData.pov,sm=(a,b)=>sirenaPovSmooth(a,b,t),mix=(a,b,q)=>a+(b-a)*q;
 const isOpen=s.action==="openDoor",bob=s.motion==="gentle"?.018:.004,phase=t*duration*1.75*2*Math.PI;
 let x=0,y=1.59,z,tx=0,ty=1.38,tz=-3.2;
 if(isOpen){
  const approach=sm(0,.49),reach=sm(.36,.57),release=sm(.68,.94),opening=sm(.59,.94);
  z=mix(-2.32+Math.min(4.1,duration*.82),-2.32,approach)-.17*release;
  x=.14*reach-.10*release; y-=.045*reach-.035*release;
  y+=bob*Math.sin(phase)*(1-approach);x+=bob*.6*Math.sin(phase*.5)*(1-approach);
  tx=.27*reach*(1-release)-.24*Math.sin(Math.PI*Math.min(1,t/.38))*(1-approach);ty=mix(1.40,1.10,reach*(1-release))+.16*release;tz=mix(-3.25,-5.55,release);
  door.rotation.y=opening*1.43;lever.rotation.z=.34*sm(.49,.60)*(1-sm(.67,.82));
 }else{
  const walk=sm(0,1);z=2.25-walk*Math.min(3.7,duration*.80);x=bob*.8*Math.sin(phase*.5);y+=bob*Math.sin(phase)*Math.sin(Math.PI*t);tx=.08*Math.sin(t*Math.PI*2);door.rotation.y=0;lever.rotation.z=0;
 }
 camera.position.set(x,y,z);camera.lookAt(tx,ty,tz);camera.updateMatrixWorld(true);root.updateMatrixWorld(true);
 const gripWorld=grip.getWorldPosition(new THREE.Vector3()),orientation=grip.getWorldQuaternion(new THREE.Quaternion());
 const rest=camera.localToWorld(new THREE.Vector3(.27,-.45,-.29));
 const enter=sm(.34,.56),exit=sm(.65,.80),f=isOpen?enter*(1-exit):0;
 hand.position.copy(rest).lerp(gripWorld,f);hand.quaternion.copy(camera.quaternion).slerp(orientation,f);hand.visible=upper.visible=arm.visible=cuff.visible=wrist.visible=isOpen&&t>.34&&t<.80;
 const wristWorld=hand.localToWorld(new THREE.Vector3(0,-.083,.045)),shoulder=camera.localToWorld(new THREE.Vector3(.22,-.30,-.24));
 // Analytical 2-bone elbow bend. Both sleeve sections remain connected at
 // a real elbow; the short release occurs before the door outruns arm reach.
 const limb=wristWorld.clone().sub(shoulder),length=limb.length(),dir=limb.clone().normalize(),L1=.34,L2=.33,d=Math.min(length,L1+L2-.001);
 const along=(L1*L1-L2*L2+d*d)/(2*Math.max(.01,d)),rise=Math.sqrt(Math.max(0,L1*L1-along*along));
 const bend=new THREE.Vector3(.30,-1,.12).applyQuaternion(camera.quaternion);bend.addScaledVector(dir,-bend.dot(dir)).normalize();
 const elbow=shoulder.clone().addScaledVector(dir,along).addScaledVector(bend,rise);
 const setSegment=(obj,a,b)=>{const v=b.clone().sub(a);obj.position.copy(a).lerp(b,.5);obj.scale.set(1,v.length(),1);obj.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),v.normalize());};
 setSegment(upper,shoulder,elbow);setSegment(arm,elbow,wristWorld);
 const low=wristWorld.clone().sub(elbow).normalize();cuff.position.copy(wristWorld).addScaledVector(low,-.016);cuff.quaternion.copy(arm.quaternion);wrist.position.copy(wristWorld);
 root.updateMatrixWorld(true);return {gripWorld,wristWorld,length,handPosition:hand.position.clone(),contact:f,visible:hand.visible,armLengths:[elbow.distanceTo(shoulder),elbow.distanceTo(wristWorld)]};
}
function disposeSirenaPovCorridor(root){const maps=new Set();root.traverse(o=>{if(o.isInstancedMesh)o.dispose();if(o.shadow?.map)o.shadow.map.dispose();if(o.material?.map)maps.add(o.material.map);});maps.forEach(map=>map.dispose());disposeSirenaThreeTree(root);}
async function checkSirenaPovFraming(scene,width,height,signal){
 const s=scene.objects?.find(o=>o.type==="povCorridor");if(!s)return [];
 const THREE=await loadSirenaThree(),root=createSirenaPovCorridor(THREE,s),camera=createSirenaPovCamera(THREE,s,width,height),reports=[];
 try{
  for(let i=0;i<=20;i++){
   signal?.throwIfAborted();const t=i/20,state=updateSirenaPovCorridor(THREE,root,camera,s,t,scene.duration),pos=camera.position;
   if(Math.abs(pos.x)>.27||pos.y<1.50||pos.y>1.68||pos.z< -2.55||pos.z>3.0)throw Error("POV-камера пересекает стены или выходит из уровня глаз.");
   const grip=state.gripWorld.clone().project(camera),contact=state.contact>.995;
   if(state.visible&&state.length>.675)throw Error("POV-рука тянется дальше доступной длины.");
   if(contact&&(state.handPosition.distanceTo(state.gripWorld)>.012||Math.abs(grip.x)>.92||Math.abs(grip.y)>.92||grip.z< -1||grip.z>1))throw Error("POV-рука не касается видимой ручки двери.");
   reports.push({t,camera:pos.toArray(),angle:root.userData.pov.door.rotation.y,grip:grip.toArray(),contact,length:state.length,visible:state.visible,armLengths:state.armLengths});
  }
  if(reports[0].camera[2]-reports.at(-1).camera[2]<1.5||s.action==="openDoor"&&(!reports.some(r=>r.contact)||reports.at(-1).angle<1.2))throw Error("POV-действие не завершено.");
  return reports;
 }finally{disposeSirenaPovCorridor(root);}
}
