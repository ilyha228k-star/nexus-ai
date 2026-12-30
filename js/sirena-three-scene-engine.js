"use strict";

/* Structured Three.js scene renderer. Agent output is data-only: no arbitrary JS is executed. */
const SIRENA_THREE_VERSION = "0.180.0";
let sirenaThreeModulePromise = null;

function isSirenaThreeScene(scene) {
  if (!scene || typeof scene !== "object") return false;
  const has3DObjects = Array.isArray(scene.objects) && scene.objects.length > 0;
  const has2DLayers = Array.isArray(scene.layers) && scene.layers.length > 0;
  // 2D scenes may carry descriptive environment/camera metadata from the AI.
  // Do not accidentally route them to Three.js, which would ignore vector layers.
  if (has2DLayers && !has3DObjects) return false;
  return Boolean(has3DObjects || scene.environment || scene.camera || (Array.isArray(scene.lights) && scene.lights.length));
}

function normalizeSirenaThreeScene(scene) {
  if (!scene || typeof scene !== "object") throw new Error("Некорректная 3D-сцена.");
  const safeNumber = (value, fallback, min, max, label) => {
    const number = Number(value ?? fallback);
    if (!Number.isFinite(number)) throw new Error("Некорректное числовое значение " + label + ".");
    return Math.max(min, Math.min(max, number));
  };
  const vector = (value, fallback, label) => {
    if (value === undefined) return fallback === null ? null : fallback.slice();
    if (!Array.isArray(value) || value.length !== 3) throw new Error("Вектор " + label + " должен содержать 3 числа.");
    return value.map((part, index) => {
      const number = Number(part);
      if (!Number.isFinite(number) || Math.abs(number) > 1000) throw new Error("Некорректный компонент " + label + "[" + index + "].");
      return number;
    });
  };
  const objects = Array.isArray(scene.objects) ? scene.objects : [];
  if (objects.length > 48) throw new Error("В одной 3D-сцене максимум 48 объектов.");
  const allowed = new Set(["box","sphere","cylinder","cone","torus","plane","tree","rock","mountain"]);
  const cleanObjects = objects.map((item, index) => {
    const type = String(item && item.type || "");
    if (!allowed.has(type)) throw new Error("Неизвестная 3D-геометрия: " + type);
    return {
      type,
      position: vector(item.position, [0,0,0], "object.position"),
      rotation: vector(item.rotation, item.type === "plane" ? [-Math.PI/2,0,0] : [0,0,0], "object.rotation"),
      scale: vector(item.scale, [1,1,1], "object.scale"),
      color: String(item.color || "#9aa7b8").slice(0,80),
      roughness: safeNumber(item.roughness,.78,0,1,"object.roughness"),
      metalness: safeNumber(item.metalness,.05,0,1,"object.metalness"),
      emissive: String(item.emissive || "#000000").slice(0,80),
      emissiveIntensity: safeNumber(item.emissiveIntensity,0,0,3,"object.emissiveIntensity"),
      fromPosition: vector(item.fromPosition, null, "object.fromPosition"),
      toPosition: vector(item.toPosition, null, "object.toPosition"),
      fromRotation: vector(item.fromRotation, null, "object.fromRotation"),
      toRotation: vector(item.toRotation, null, "object.toRotation")
    };
  });
  const camera = scene.camera && typeof scene.camera === "object" ? {
    fromPosition: vector(scene.camera.fromPosition,[0,4,12],"camera.fromPosition"),
    toPosition: vector(scene.camera.toPosition,vector(scene.camera.fromPosition,[0,4,12],"camera.fromPosition"),"camera.toPosition"),
    fromTarget: vector(scene.camera.fromTarget,[0,1,0],"camera.fromTarget"),
    toTarget: vector(scene.camera.toTarget,vector(scene.camera.fromTarget,[0,1,0],"camera.fromTarget"),"camera.toTarget"),
    fov: safeNumber(scene.camera.fov,42,25,90,"camera.fov")
  } : null;
  const environment = scene.environment && typeof scene.environment === "object" ? {
    skyColor: String(scene.environment.skyColor || scene.background || "#101a2b").slice(0,80),
    horizonColor: String(scene.environment.horizonColor || "#8297a8").slice(0,80),
    fogColor: String(scene.environment.fogColor || scene.environment.skyColor || "#101a2b").slice(0,80),
    fogNear: safeNumber(scene.environment.fogNear,35,1,500,"environment.fogNear"),
    fogFar: Math.max(safeNumber(scene.environment.fogFar,180,5,1000,"environment.fogFar"), safeNumber(scene.environment.fogNear,35,1,500,"environment.fogNear") + 1),
    groundColor: String(scene.environment.groundColor || "#354238").slice(0,80),
    groundSize: safeNumber(scene.environment.groundSize,140,20,500,"environment.groundSize"),
    terrain: scene.environment.terrain !== false,
    weather: ["rain","snow"].includes(scene.environment.weather) ? scene.environment.weather : "none",
    weatherDensity: safeNumber(scene.environment.weatherDensity,450,0,1800,"environment.weatherDensity"),
    weatherColor: String(scene.environment.weatherColor || "#dce8f7").slice(0,80)
  } : null;
  const lights = Array.isArray(scene.lights) ? scene.lights.slice(0,8).map(light => ({
    type: ["ambient","directional","point","spot"].includes(light.type) ? light.type : "directional",
    color: String(light.color || "#ffffff").slice(0,80),
    intensity: safeNumber(light.intensity,1,0,8,"light.intensity"),
    position: vector(light.position,[5,9,6],"light.position"),
    target: vector(light.target,[0,0,0],"light.target")
  })) : [];
  return {
    duration: safeNumber(scene.duration,1,.1,8,"scene.duration"),
    background: String(scene.background || (environment && environment.skyColor) || "#101a2b").slice(0,80),
    objects: cleanObjects,
    layers: (Array.isArray(scene.layers) ? scene.layers : []).slice(0,24).map(layer => {
      const type = String(layer && layer.type || "");
      if (!["text","circle","rect","line"].includes(type)) throw new Error("Неизвестный тип 3D overlay: " + type);
      const clean = { type };
      for (const key of ["x","y","w","h","r","fontSize","fromX","toX","fromY","toY","opacity","rotation","start","end"]) {
        if (layer[key] !== undefined) clean[key] = safeNumber(layer[key],0,-10000,10000,"overlay."+key);
      }
      if (layer.text !== undefined) clean.text = String(layer.text).slice(0,500);
      if (layer.color !== undefined) clean.color = String(layer.color).slice(0,80);
      return clean;
    }),
    camera,
    environment,
    lights
  };
}

async function loadSirenaThree() {
  if (!sirenaThreeModulePromise) {
    sirenaThreeModulePromise = import("https://cdn.jsdelivr.net/npm/three@" + SIRENA_THREE_VERSION + "/build/three.module.js")
      .catch(error => { sirenaThreeModulePromise = null; throw new Error("Не удалось загрузить Three.js: " + String(error && error.message || error)); });
  }
  return sirenaThreeModulePromise;
}

function createSirenaThreeSky(THREE,topColor,horizonColor) {
  const geometry=new THREE.SphereGeometry(420,32,18);
  const material=new THREE.ShaderMaterial({
    uniforms:{
      topColor:{value:new THREE.Color(topColor)},
      horizonColor:{value:new THREE.Color(horizonColor)}
    },
    vertexShader:[
      "varying vec3 vWorldPosition;",
      "void main(){",
      "  vec4 worldPosition=modelMatrix*vec4(position,1.0);",
      "  vWorldPosition=worldPosition.xyz;",
      "  gl_Position=projectionMatrix*viewMatrix*worldPosition;",
      "}"
    ].join("\n"),
    fragmentShader:[
      "uniform vec3 topColor;",
      "uniform vec3 horizonColor;",
      "varying vec3 vWorldPosition;",
      "void main(){",
      "  float height=normalize(vWorldPosition).y;",
      "  float blend=smoothstep(-0.18,0.72,height);",
      "  gl_FragColor=vec4(mix(horizonColor,topColor,blend),1.0);",
      "}"
    ].join("\n"),
    side:THREE.BackSide,
    depthWrite:false
  });
  const sky=new THREE.Mesh(geometry,material);
  sky.frustumCulled=false;
  sky.renderOrder=-1000;
  return sky;
}

function createSirenaThreeTerrain(THREE, size, baseColor) {
  const segments = 72, half = size / 2, positions = [], colors = [], indices = [];
  const base = new THREE.Color(baseColor);
  const low = new THREE.Color("#26352f"), mid = new THREE.Color("#53634a"), high = new THREE.Color("#9a9b91");
  for (let z=0; z<=segments; z++) {
    for (let x=0; x<=segments; x++) {
      const wx = (x/segments-.5)*size, wz = (z/segments-.5)*size;
      const broad = Math.sin(wx*.095)*Math.cos(wz*.082)*2.3;
      const detail = Math.sin(wx*.31+wz*.17)*.42 + Math.cos(wz*.27-wx*.13)*.3;
      const ridge = Math.max(0,Math.sin(wx*.035+wz*.026)) * 1.4;
      const y = broad + detail + ridge;
      positions.push(wx,y,wz);
      const color = y < -.4 ? low.clone().lerp(mid,Math.max(0,Math.min(1,(y+2)/2))) : mid.clone().lerp(high,Math.max(0,Math.min(1,(y-.2)/3)));
      color.lerp(base,.28);
      colors.push(color.r,color.g,color.b);
      if (x<segments && z<segments) {
        const a=z*(segments+1)+x,b=a+1,c=a+segments+1,d=c+1;
        indices.push(a,c,b,b,c,d);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position",new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute("color",new THREE.Float32BufferAttribute(colors,3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const material = new THREE.MeshStandardMaterial({vertexColors:true,roughness:1,metalness:0});
  const mesh = new THREE.Mesh(geometry,material);
  mesh.receiveShadow = true;
  return mesh;
}

function createSirenaThreeObject(THREE, spec) {
  const material = new THREE.MeshStandardMaterial({
    color: spec.color,
    roughness: spec.roughness,
    metalness: spec.metalness,
    emissive: spec.emissive,
    emissiveIntensity: spec.emissiveIntensity
  });
  let object;
  if (spec.type === "tree") {
    object = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(.12,.18,1.5,10),new THREE.MeshStandardMaterial({color:"#60452f",roughness:1}));
    trunk.position.y=.75; trunk.castShadow=true; object.add(trunk);
    for(let i=0;i<3;i++){
      const crown = new THREE.Mesh(new THREE.ConeGeometry(.72-i*.12,1.25,9),material.clone());
      crown.position.y=1.55+i*.52; crown.castShadow=true; object.add(crown);
    }
  } else {
    let geometry;
    switch(spec.type){
      case "box": geometry=new THREE.BoxGeometry(1,1,1); break;
      case "sphere": geometry=new THREE.SphereGeometry(.5,28,20); break;
      case "cylinder": geometry=new THREE.CylinderGeometry(.5,.5,1,24); break;
      case "cone": geometry=new THREE.ConeGeometry(.5,1,24); break;
      case "torus": geometry=new THREE.TorusGeometry(.5,.13,12,32); break;
      case "plane": geometry=new THREE.PlaneGeometry(1,1); break;
      case "rock": geometry=new THREE.DodecahedronGeometry(.58,1); break;
      case "mountain": geometry=new THREE.ConeGeometry(1,2.4,7,3); break;
      default: geometry=new THREE.BoxGeometry(1,1,1);
    }
    object = new THREE.Mesh(geometry,material);
    object.castShadow=true; object.receiveShadow=true;
  }
  object.position.set(...spec.position);
  object.rotation.set(...spec.rotation);
  object.scale.set(...spec.scale);
  return object;
}

function createSirenaThreeWeather(THREE, environment) {
  if (!environment || environment.weather === "none" || !environment.weatherDensity) return null;
  const count = Math.floor(environment.weatherDensity),positions = new Float32Array(count*3),speeds = new Float32Array(count);
  for(let i=0;i<count;i++){
    positions[i*3]=(Math.sin(i*12.9898)*.5)*100;
    positions[i*3+1]=(Math.abs(Math.sin(i*78.233)))*38+2;
    positions[i*3+2]=(Math.cos(i*4.123)*.5)*100;
    speeds[i]=environment.weather==="rain"?(.65+(i%7)*.08):(.12+(i%5)*.035);
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute("position",new THREE.BufferAttribute(positions,3));
  const material=new THREE.PointsMaterial({color:environment.weatherColor,size:environment.weather==="rain"?.045:.11,transparent:true,opacity:.78,sizeAttenuation:true});
  const points=new THREE.Points(geometry,material);
  points.userData.speeds=speeds;
  return points;
}

function drawSirenaThreeOverlay(ctx,layers,progress,width,height) {
  const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
  const lerp=(a,b,t)=>a+(b-a)*t;
  for(const layer of layers||[]){
    const start=Number(layer.start||0),end=layer.end===undefined?1:Number(layer.end);
    if(progress<start||progress>end)continue;
    const span=Math.max(.0001,end-start),local=end>start?clamp((progress-start)/span,0,1):1;
    const nx=layer.fromX!==undefined||layer.toX!==undefined
      ?lerp(Number(layer.fromX??layer.x??.5),Number(layer.toX??layer.x??.5),local)
      :Number(layer.x??.5);
    const ny=layer.fromY!==undefined||layer.toY!==undefined
      ?lerp(Number(layer.fromY??layer.y??.5),Number(layer.toY??layer.y??.5),local)
      :Number(layer.y??.5);
    ctx.save();
    ctx.globalAlpha=clamp(Number(layer.opacity??1),0,1);
    ctx.translate(nx*width,ny*height);
    if(layer.rotation)ctx.rotate(Number(layer.rotation)*Math.PI/180*progress);
    const color=String(layer.color||"#ffffff");
    if(layer.type==="text"){
      const size=clamp(Number(layer.fontSize||54),12,180);
      ctx.fillStyle=color;ctx.textAlign="center";ctx.textBaseline="middle";ctx.font="700 "+size+"px Arial,sans-serif";
      const words=String(layer.text||"").split(/\s+/),lines=[];
      let line="";
      for(const word of words){
        const candidate=line?line+" "+word:word;
        if(ctx.measureText(candidate).width>width*.84&&line){lines.push(line);line=word;}
        else line=candidate;
      }
      if(line)lines.push(line);
      const shown=lines.slice(0,5),lineHeight=size*1.16;
      shown.forEach((text,index)=>ctx.fillText(text,0,(index-(shown.length-1)/2)*lineHeight));
    }else if(layer.type==="circle"){
      ctx.beginPath();ctx.arc(0,0,clamp(Number(layer.r||.08),.002,.45)*Math.min(width,height),0,Math.PI*2);
      ctx.fillStyle=color;ctx.fill();
    }else if(layer.type==="rect"){
      const w=clamp(Number(layer.w||.25),.001,1)*width;
      const h=clamp(Number(layer.h||.12),.001,1)*height;
      ctx.fillStyle=color;ctx.fillRect(-w/2,-h/2,w,h);
    }else if(layer.type==="line"){
      ctx.strokeStyle=color;ctx.lineWidth=clamp(Number(layer.w||.004),.001,.05)*Math.min(width,height);
      ctx.beginPath();ctx.moveTo(-width*.25,0);ctx.lineTo(width*.25,0);ctx.stroke();
    }
    ctx.restore();
  }
}

async function renderSirenaThreeSceneFrames(scenes,width,height,fps,onFrame,onProgress) {
  const THREE=await loadSirenaThree();
  const renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,preserveDrawingBuffer:true,powerPreference:"high-performance"});
  renderer.setPixelRatio(1);
  renderer.setSize(width,height,false);
  const overlayCanvas=document.createElement("canvas");
  overlayCanvas.width=width;overlayCanvas.height=height;
  const overlayContext=overlayCanvas.getContext("2d");
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  renderer.toneMapping=THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.08;
  if (THREE.SRGBColorSpace) renderer.outputColorSpace=THREE.SRGBColorSpace;
  const totalDuration=scenes.reduce((sum,scene)=>sum+scene.duration,0);
  const frameCount=Math.ceil(totalDuration*fps);
  let sceneIndex=0,sceneStart=0,current=null;
  const disposeCurrent=()=>{
    if(!current)return;
    current.scene.traverse(item=>{
      if(item.geometry)item.geometry.dispose();
      if(item.material){const materials=Array.isArray(item.material)?item.material:[item.material];materials.forEach(material=>material.dispose());}
    });
    current=null;
  };
  const buildScene=spec=>{
    const scene=new THREE.Scene();
    scene.background=new THREE.Color(spec.background||"#101a2b");
    const env=spec.environment;
    const skySpec=env||{skyColor:spec.background||"#17243b",horizonColor:"#8297a8"};
    scene.add(createSirenaThreeSky(THREE,skySpec.skyColor,skySpec.horizonColor));
    if(env)scene.fog=new THREE.Fog(env.fogColor,env.fogNear,env.fogFar);
    if(env && env.terrain) scene.add(createSirenaThreeTerrain(THREE,env.groundSize,env.groundColor));
    else {
      const ground=new THREE.Mesh(new THREE.PlaneGeometry(180,180),new THREE.MeshStandardMaterial({color:env?env.groundColor:"#354238",roughness:1}));
      ground.rotation.x=-Math.PI/2;ground.position.y=-.06;ground.receiveShadow=true;scene.add(ground);
    }
    if(!spec.lights.length){
      scene.add(new THREE.HemisphereLight("#dce8ff","#34402f",1.35));
      const sun=new THREE.DirectionalLight("#fff0d8",2.2);sun.position.set(-8,15,9);sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);scene.add(sun);
    }else{
      spec.lights.forEach(lightSpec=>{
        let light;
        if(lightSpec.type==="ambient")light=new THREE.AmbientLight(lightSpec.color,lightSpec.intensity);
        else if(lightSpec.type==="point")light=new THREE.PointLight(lightSpec.color,lightSpec.intensity,100);
        else if(lightSpec.type==="spot")light=new THREE.SpotLight(lightSpec.color,lightSpec.intensity,120,Math.PI/5);
        else light=new THREE.DirectionalLight(lightSpec.color,lightSpec.intensity);
        light.position.set(...lightSpec.position);
        if(light.target && lightSpec.type!=="point")light.target.position.set(...lightSpec.target);
        light.castShadow=lightSpec.type==="directional"||lightSpec.type==="spot";
        scene.add(light);
        if(light.target)scene.add(light.target);
      });
    }
    const entries=spec.objects.map(item=>{
      const object=createSirenaThreeObject(THREE,item);
      scene.add(object);
      return {object,spec:item};
    });
    const weather=createSirenaThreeWeather(THREE,env);
    if(weather)scene.add(weather);
    const cameraSpec=spec.camera||{fromPosition:[0,4,12],toPosition:[0,4,12],fromTarget:[0,1,0],toTarget:[0,1,0],fov:42};
    const camera=new THREE.PerspectiveCamera(cameraSpec.fov,width/height,.1,1000);
    return {scene,camera,cameraSpec,entries,weather};
  };
  try{
    for(let frame=0;frame<frameCount;frame++){
      const time=frame/fps;
      while(sceneIndex<scenes.length-1&&time>=sceneStart+scenes[sceneIndex].duration){
        sceneStart+=scenes[sceneIndex].duration;sceneIndex++;disposeCurrent();
      }
      const spec=scenes[sceneIndex];
      if(!current)current=buildScene(spec);
      const progress=Math.max(0,Math.min(1,(time-sceneStart)/spec.duration));
      const camera=current.camera,cameraSpec=current.cameraSpec;
      const lerp=(a,b,t)=>a+(b-a)*t;
      const mixVector=(a,b,t)=>a.map((v,i)=>lerp(v,b[i],t));
      camera.position.set(...mixVector(cameraSpec.fromPosition,cameraSpec.toPosition,progress));
      const target=mixVector(cameraSpec.fromTarget,cameraSpec.toTarget,progress);
      camera.lookAt(...target);
      current.entries.forEach(({object,spec:objectSpec})=>{
        if(objectSpec.fromPosition&&objectSpec.toPosition)object.position.set(...mixVector(objectSpec.fromPosition,objectSpec.toPosition,progress));
        if(objectSpec.fromRotation&&objectSpec.toRotation)object.rotation.set(...mixVector(objectSpec.fromRotation,objectSpec.toRotation,progress));
      });
      if(current.weather){
        const attribute=current.weather.geometry.getAttribute("position"),speeds=current.weather.userData.speeds;
        for(let i=0;i<speeds.length;i++){
          let y=attribute.getY(i)-speeds[i]*(fps/24);
          if(y<0)y=38;
          attribute.setY(i,y);
          if(spec.environment.weather==="snow")attribute.setX(i,attribute.getX(i)+Math.sin(time+i)*.006);
        }
        attribute.needsUpdate=true;
      }
      renderer.render(current.scene,camera);
      let frameSource=renderer.domElement;
      if(spec.layers && spec.layers.length){
        overlayContext.clearRect(0,0,width,height);
        overlayContext.drawImage(renderer.domElement,0,0,width,height);
        drawSirenaThreeOverlay(overlayContext,spec.layers,progress,width,height);
        frameSource=overlayCanvas;
      }
      const blob=await new Promise((resolve,reject)=>frameSource.toBlob(value=>value?resolve(value):reject(new Error("Не удалось получить 3D-кадр.")),"image/jpeg",.86));
      await onFrame(frame,blob);
      if(onProgress)onProgress((frame+1)/frameCount*.72);
    }
    return {frames:frameCount,duration:totalDuration};
  }finally{
    disposeCurrent();
    renderer.dispose();
    try{renderer.forceContextLoss();}catch(_){}
    renderer.domElement.remove();
  }
}

async function runSirenaThreeVideoRender(args,onProgress,signal) {
  const scenes=(Array.isArray(args.scenes)?args.scenes:[]).map(normalizeSirenaThreeScene);
  const width=Number(args.width||720),height=Number(args.height||1280),fps=Number(args.fps||24);
  const totalDuration=scenes.reduce((sum,scene)=>sum+scene.duration,0);
  const frameCount=Math.ceil(totalDuration*fps);
  if(!scenes.length||totalDuration>8||frameCount<1||frameCount>192)throw new Error("Длительность 3D-рендера ограничена 8 секундами и 192 кадрами.");
  if(!Number.isInteger(width)||!Number.isInteger(height)||width<320||height<320||width>1280||height>1280||width*height>921600)throw new Error("Разрешение 3D-рендера ограничено 921600 пикселями, например 720x1280.");
  if(!Number.isInteger(fps)||fps<12||fps>24)throw new Error("Частота кадров 3D-рендера должна быть от 12 до 24 FPS.");
  const filename=String(args.filename||"sirena_cinematic.mp4");
  if(!/^[a-zA-Z0-9._-]{1,80}\.mp4$/i.test(filename)||filename.startsWith("."))throw new Error("Некорректное имя MP4.");
  const engine=await ensureSirenaFFmpeg(),frameNames=[],ffmpegLogs=[];
  const logHandler=({message})=>{if(message){ffmpegLogs.push(String(message));if(ffmpegLogs.length>80)ffmpegLogs.shift();}};
  engine.on("log",logHandler);
  try{
    const rendered=await renderSirenaThreeSceneFrames(scenes,width,height,fps,async(frame,blob)=>{
      signal?.throwIfAborted();
      const bytes=new Uint8Array(await blob.arrayBuffer());
      const name="sirena_3d_frame_"+String(frame).padStart(5,"0")+".jpg";
      await engine.writeFile(name,bytes);frameNames.push(name);
    },onProgress);
    signal?.throwIfAborted();
    const outputName="sirena_3d_output.mp4";
    let exitCode=await engine.exec(["-y","-framerate",String(fps),"-i","sirena_3d_frame_%05d.jpg","-c:v","libx264","-preset","ultrafast","-crf","22","-pix_fmt","yuv420p","-movflags","+faststart",outputName],110000);
    if(exitCode!==0){
      try{await engine.deleteFile(outputName);}catch(_){}
      ffmpegLogs.length=0;
      exitCode=await engine.exec(["-y","-framerate",String(fps),"-i","sirena_3d_frame_%05d.jpg","-c:v","mpeg4","-q:v","4","-pix_fmt","yuv420p","-movflags","+faststart",outputName],110000);
    }
    if(exitCode!==0)throw new Error("FFmpeg не смог закодировать 3D-видео: "+ffmpegLogs.slice(-10).join(" | ").slice(-1200));
    const output=await engine.readFile(outputName);
    if(!(output instanceof Uint8Array)||!output.length)throw new Error("FFmpeg не создал 3D MP4.");
    if(output.byteLength>100*1024*1024)throw new Error("3D MP4 превышает лимит 100 МБ.");
    if(onProgress)onProgress(.95);
    return {name:filename,blob:new Blob([output.slice().buffer],{type:"video/mp4"}),bytes:output.byteLength,frames:rendered.frames,duration:rendered.duration};
  }finally{
    engine.off("log",logHandler);
    for(const name of frameNames){try{await engine.deleteFile(name);}catch(_){}}
    try{await engine.deleteFile("sirena_3d_output.mp4");}catch(_){}
    sirenaFFmpegProgressHandler=null;
  }
}
