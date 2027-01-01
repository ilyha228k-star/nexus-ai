const fs=require('fs'),path=require('path');
const {chromium}=require('playwright');
(async()=>{
 const folder=path.resolve(__dirname,'../..'),out=path.resolve(process.env.SIRENA_GEO_OUTPUT||path.join(__dirname,'output'));
 fs.mkdirSync(out,{recursive:true});
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,headless:true,args:['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:720,height:1280}});
  await page.route('**/*',r=>r.abort());await page.setContent('<canvas id="frame" width="720" height="1280"></canvas>');
  for(const file of ['sirena-video-rig.js','sirena-video-quality.js','sirena-video-render-validation.js','sirena-video-2d-layers.js','sirena-geo-map.js'])await page.addScriptTag({path:path.join(folder,'js',file)});
  const data=JSON.parse(fs.readFileSync(path.join(folder,'assets/geo/natural-earth-110m-v5.1.2.json')));data.detail=JSON.parse(fs.readFileSync(path.join(folder,'assets/geo/natural-earth-50m-land-v5.1.2.json')));
  const result=await page.evaluate(data=>{
   const r=buildSirenaGeoRouteScene(data,{version:1,duration:5,locale:'ru',from:'Q84',to:'Q90',highlights:[],detail:true},{width:720,height:1280});
   normalizeSirenaVideoRenderArgs({scenes:[r.scene],width:720,height:1280,fps:24});
   window.drawGeoFrame=(progress)=>{const canvas=document.getElementById('frame'),ctx=canvas.getContext('2d');drawSirenaSceneBackground(ctx,r.scene,720,1280);for(const layer of r.scene.layers)drawSirena2DLayer(ctx,layer,progress,720,1280,progress*5);return canvas.toDataURL('image/png').split(',')[1];};
   return r;
  },data);
  fs.writeFileSync(path.join(out,'scene.json'),JSON.stringify(result,null,2));
  for(let i=0;i<120;i++){
   const image=await page.evaluate(i=>drawGeoFrame(i/119),i);
   fs.writeFileSync(path.join(out,'frame'+String(i).padStart(3,'0')+'.png'),Buffer.from(image,'base64'));
  }
  console.log('frames generated',result.metadata.distanceKm,result.metadata.cameraBounds);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
