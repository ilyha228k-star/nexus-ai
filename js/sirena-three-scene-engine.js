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
    duration: safeNumber(scene.duration,1,1/24,8,"scene.duration"),
    captions: Array.isArray(scene.captions)?scene.captions:[],
    background: String(scene.background || (environment && environment.skyColor) || "#101a2b").slice(0,80),
    objects: cleanObjects,
    // Shared 2D overlays now retain the same validated shapes, vectors, paths,
    // fades and easing as a standalone vector scene, e.g. labels on 3D diagrams.
    layers: (Array.isArray(scene.layers) ? scene.layers : []).slice(0,80),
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
  for(const layer of layers||[])drawSirena2DLayer(ctx,layer,progress,width,height);
}

async function renderSirenaThreeSceneFrames(scenes,width,height,fps,onFrame,onProgress,signal) {
  const THREE=await loadSirenaThree();
  signal?.throwIfAborted();
  let renderer;
  try{renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,preserveDrawingBuffer:true,powerPreference:"high-performance"});}
  catch(error){throw Error("3D-рендер требует WebGL 2.0: "+String(error?.message||error));}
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
  const frameCount=Math.ceil(totalDuration*fps-1e-7);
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
      if(!spec.lights.some(light=>light.type==="ambient"))scene.add(new THREE.HemisphereLight("#dbe8ff","#34402f",.65));
      let shadowBudget=1;
      spec.lights.forEach(lightSpec=>{
        let light;
        if(lightSpec.type==="ambient")light=new THREE.AmbientLight(lightSpec.color,lightSpec.intensity);
        else if(lightSpec.type==="point")light=new THREE.PointLight(lightSpec.color,lightSpec.intensity,100);
        else if(lightSpec.type==="spot")light=new THREE.SpotLight(lightSpec.color,lightSpec.intensity,120,Math.PI/5);
        else light=new THREE.DirectionalLight(lightSpec.color,lightSpec.intensity);
        light.position.set(...lightSpec.position);
        if(light.target && lightSpec.type!=="point")light.target.position.set(...lightSpec.target);
        light.castShadow=shadowBudget>0&&(lightSpec.type==="directional"||lightSpec.type==="spot");
        if(light.castShadow){
          shadowBudget--;
          light.shadow?.mapSize?.set(1024,1024);
          if(light.shadow?.camera&&lightSpec.type==="directional"){
            Object.assign(light.shadow.camera,{left:-14,right:14,top:14,bottom:-14,near:.1,far:80});
            light.shadow.camera.updateProjectionMatrix?.();
          }
        }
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
      signal?.throwIfAborted();
      const time=frame/fps;
      while(sceneIndex<scenes.length-1&&time+1e-7>=sceneStart+scenes[sceneIndex].duration){
        sceneStart+=scenes[sceneIndex].duration;sceneIndex++;disposeCurrent();
      }
      const spec=scenes[sceneIndex];
      if(!current)current=buildScene(spec);
      const progress=Math.max(0,Math.min(1,(time-sceneStart)/spec.duration));
      const camera=current.camera,cameraSpec=current.cameraSpec;
      const lerp=(a,b,t)=>a+(b-a)*t;
      const mixVector=(a,b,t)=>a.map((v,i)=>lerp(v,b[i],t));
      const ease=progress*progress*(3-2*progress);
      camera.position.set(...mixVector(cameraSpec.fromPosition,cameraSpec.toPosition,ease));
      const target=mixVector(cameraSpec.fromTarget,cameraSpec.toTarget,ease);
      camera.lookAt(...target);
      current.entries.forEach(({object,spec:objectSpec})=>{
        if(objectSpec.fromPosition&&objectSpec.toPosition)object.position.set(...mixVector(objectSpec.fromPosition,objectSpec.toPosition,progress));
        if(objectSpec.fromRotation&&objectSpec.toRotation)object.rotation.set(...mixVector(objectSpec.fromRotation,objectSpec.toRotation,progress));
      });
      if(current.weather){
        const attribute=current.weather.geometry.getAttribute("position"),speeds=current.weather.userData.speeds;
        for(let i=0;i<speeds.length;i++){
          let y=attribute.getY(i)-speeds[i]*(24/fps);
          if(y<0)y=38;
          attribute.setY(i,y);
          if(spec.environment.weather==="snow")attribute.setX(i,attribute.getX(i)+Math.sin(time+i)*.006);
        }
        attribute.needsUpdate=true;
      }
      renderer.render(current.scene,camera);
      let frameSource=renderer.domElement;
      if(spec.layers?.length||spec.captions?.length){
        overlayContext.clearRect(0,0,width,height);
        overlayContext.drawImage(renderer.domElement,0,0,width,height);
        if(spec.layers?.length)drawSirenaThreeOverlay(overlayContext,spec.layers,progress,width,height);
        drawSirenaSceneCaptions(overlayContext,spec.captions,time-sceneStart,width,height);
        frameSource=overlayCanvas;
      }
      const blob=await new Promise((resolve,reject)=>frameSource.toBlob(value=>value?resolve(value):reject(new Error("Не удалось получить 3D-кадр.")),"image/jpeg",.90));
      signal?.throwIfAborted();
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

// Retained for existing direct callers: both paths now share the exact encoder.
async function runSirenaThreeVideoRender(args,onProgress,signal){
  return runSirenaVideoRender(args,onProgress,signal);
}
