const {test,expect}=require('@playwright/test');
const fs=require('node:fs'),path=require('node:path');
const pinnedThree=process.env.SIRENA_TEST_THREE_DIR;
// GitHub hosted runners may not have a hardware GPU. This test checks real
// WebGL through Chromium software rendering, never a mocked geometry path.
if(process.env.CI)test.use({launchOptions:{args:["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"]}});
test('optional studio preset is normalized safely and does not change unrelated outdoor plans',async({page})=>{
 await page.route('https://**',r=>r.abort());await page.goto('/');
 const r=await page.evaluate(()=>{
  const a=normalizeSirenaThreeScene({objects:[{type:'sphere',color:'#be8d50',metalness:1}],environment:{terrain:false,studio:true,studioPreset:'product'}});
  const b=normalizeSirenaThreeScene({objects:[{type:'tree'}],environment:{terrain:true}});
  const c=normalizeSirenaThreeScene({objects:[{type:'box'}],environment:{terrain:false,studioPreset:'http://bad.invalid'}});
  return [a.environment.studioPreset,b.environment.studioPreset,c.environment.studioPreset];
 });
 expect(r).toEqual(['product',null,null]);
});
test('actual Three.js product preview uses procedural studio lighting and preserves real frame output',async({page})=>{
 test.skip(!pinnedThree,'Exact pinned Three.js build used for offline geometry tests');
 await page.route('https://**',r=>r.abort());
 await page.route('**/__sirena_test_three/*',route=>{const n=route.request().url().split('/').at(-1);if(/^[\w.-]+\.js$/.test(n)&&fs.existsSync(path.join(pinnedThree,n)))return route.fulfill({path:path.join(pinnedThree,n),contentType:'application/javascript'});return route.abort()});
 await page.goto('/');
 const r=await page.evaluate(async()=>{
  sirenaThreeModulePromise=import('/__sirena_test_three/three.module.js');
  const base={duration:.25,background:'#101820',objects:[{type:'sphere',position:[0,.75,0],scale:[1.5,1.5,1.5],color:'#d6a36b',roughness:.22,metalness:1}],environment:{terrain:false,skyColor:'#101820',horizonColor:'#101820',groundColor:'#30363b'},camera:{fromPosition:[3,2,4],toPosition:[3,2,4],fromTarget:[0,.75,0],toTarget:[0,.75,0],fov:38}};
  const frames=[];
  for(const preset of [null,'product']){
    const scene=normalizeSirenaThreeScene({...base,environment:{...base.environment,studioPreset:preset}});
    await renderSirenaThreeSceneFrames([scene],320,320,4,async(_,blob)=>{
      const bitmap=await createImageBitmap(blob),c=document.createElement('canvas');c.width=c.height=320;const ctx=c.getContext('2d');ctx.drawImage(bitmap,0,0);bitmap.close();
      const pixels=ctx.getImageData(95,95,130,130).data;let luminance=0,sq=0;for(let i=0;i<pixels.length;i+=4){const l=.2126*pixels[i]+.7152*pixels[i+1]+.0722*pixels[i+2];luminance+=l;sq+=l*l}
      const count=pixels.length/4,mean=luminance/count;frames.push({mean,variance:sq/count-mean*mean,size:blob.size});c.width=c.height=1;
    });
  }
  return frames;
 });
 expect(r).toHaveLength(2);
 expect(r.every(f=>f.size>1000&&f.variance>1)).toBe(true);
 expect(r[1].mean).toBeGreaterThan(r[0].mean+5);
});
