"use strict";

/**
 * Shared guardrails for SIRENA's browser video renderer.
 * Keeps malformed scene payloads from allocating canvases or entering FFmpeg.
 */
function normalizeSirenaVideoRenderArgs(args) {
  if (!args || typeof args !== "object") throw Error("Параметры рендера должны быть объектом.");
  const scenes = Array.isArray(args.scenes) ? args.scenes : [];
  if (!scenes.length || scenes.length > 8) throw Error("Добавь от одной до восьми сцен для рендера.");

  const width = Number(args.width ?? 720);
  const height = Number(args.height ?? 1280);
  const fps = Number(args.fps ?? 24);
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 2 || height < 2) {
    throw Error("Ширина и высота видео должны быть целыми числами не меньше 2.");
  }
  if (width % 2 || height % 2) throw Error("Для совместимого MP4 нужны чётные размеры кадра.");
  if (!Number.isInteger(fps) || fps < 1 || fps > 30) throw Error("FPS должен быть целым числом от 1 до 30.");
  const highQuality=validateSirenaVideoQuality(width,height,fps,args.quality);

  let totalDuration = 0;
  const normalizedScenes = scenes.map((scene, index) => {
    if (!scene || typeof scene !== "object") throw Error("Сцена "+(index + 1)+" должна быть объектом.");
    const duration = Number(scene.duration);
    if (!Number.isFinite(duration) || duration <= 0 || duration > 8) {
      throw Error("Длительность сцены "+(index + 1)+" должна быть больше 0 и не превышать 8 секунд.");
    }
    totalDuration += duration;
    if (scene.layers !== undefined && !Array.isArray(scene.layers)) {
      throw Error("layers сцены "+(index + 1)+" должен быть массивом.");
    }
    if (Array.isArray(scene.layers)) {
      if (scene.layers.length > 80) throw Error("В одной 2D-сцене разрешено не более 80 слоёв.");
      const allowedLayers = new Set(["text","circle","ellipse","rect","line","polygon","path","rig","svg"]);
      let count=0;
      function validateLayer(layer,layerIndex,depth=0) {
        if(++count>160||depth>4)throw Error("Превышен бюджет сложности 2D сцены.");
        if (!layer || typeof layer !== "object" || !allowedLayers.has(layer.type)) {
          throw Error("Неизвестный тип 2D-слоя в сцене "+(index + 1)+", слой "+(layerIndex + 1)+".");
        }
        for (const key of ["x","y","x1","y1","x2","y2","w","h","r","rx","ry","fontSize","strokeWidth","lineWidth","fromX","toX","fromY","toY","fromRotation","toRotation","fromScale","toScale","opacity","rotation","start","end","fromOpacity","toOpacity","radius","shadowBlur","shadowOffsetX","shadowOffsetY"]) {
          if (layer[key] !== undefined && (!Number.isFinite(Number(layer[key])) || Math.abs(Number(layer[key])) > 10000)) {
            throw Error("Некорректное значение " + key + " в сцене " + (index + 1) + ".");
          }
        }
        validateSirenaRigMotion(layer);
        if(layer.type==="svg")validateSirenaSvgTracks(layer);
        if(layer.type==="rig"){
          if(!Array.isArray(layer.layers)||!layer.layers.length||layer.layers.length>48)throw Error("Некорректные части персонажа.");
          layer.layers.forEach((child,i)=>validateLayer(child,i,depth+1));
        }
        if (layer.type === "path" && (typeof layer.path !== "string" || !layer.path.trim() || layer.path.length > 12000)) {
          throw Error("SVG path в сцене "+(index + 1)+" должен быть строкой до 12 000 символов.");
        }
        if(layer.type==="path"){const box=String(layer.viewBox||"0 0 100 100").trim().split(/[ ,]+/).map(Number);if(box.length!==4||box.some(v=>!Number.isFinite(v))||box[2]<=0||box[3]<=0)throw Error("Некорректный viewBox в 2D path.");}
        if (layer.type === "polygon" && (!Array.isArray(layer.points) || layer.points.length < 3 || layer.points.length > 256 ||
          layer.points.some(point=>!Array.isArray(point)||point.length!==2||point.some(value=>!Number.isFinite(Number(value))||Math.abs(Number(value))>10000)))) {
          throw Error("Polygon должен содержать от 3 до 256 точек.");
        }
      }
      scene.layers.forEach((layer,i)=>validateLayer(layer,i));
    }
    if (scene.objects !== undefined && !Array.isArray(scene.objects)) {
      throw Error("objects сцены "+(index + 1)+" должен быть массивом.");
    }
    if (scene.objects?.length > 48) throw Error("В одной 3D-сцене максимум 48 объектов.");
    let captions=[];
    if (scene.captions !== undefined) {
      if (!Array.isArray(scene.captions) || scene.captions.length > 16) throw Error("До 16 подписей на одну сцену.");
      captions=scene.captions.map(caption=>{
        const start=Number(caption?.start??0),end=Number(caption?.end??duration);
        if (!Number.isFinite(start)||!Number.isFinite(end)||start<0||end<=start||end>duration+.001) {
          throw Error("Время субтитров должно попадать в длительность сцены.");
        }
        const text=String(caption?.text||"").trim();
        if (!text||text.length>300) throw Error("Подпись должна содержать 1–300 символов.");
        return {text,start,end:Math.min(duration,end)};
      });
    }
    return { ...scene, duration, captions };
  });

  const frameCount = Math.ceil(totalDuration * fps-1e-7);
  if (!Number.isFinite(totalDuration) || totalDuration > 8.0001 || frameCount < 1 || frameCount > (highQuality?240:192)) {
    throw Error("Общая длительность превышает лимит рендера (8 секунд).");
  }
  const filename = String(args.filename || "sirena_render.mp4");
  if (!/^[a-zA-Z0-9._-]{1,80}\.mp4$/i.test(filename)) throw Error("Некорректное имя MP4.");
  return { ...args, scenes: normalizedScenes, width, height, fps, totalDuration, frameCount, filename, highQuality };
}
