const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'..'),ctx=vm.createContext({console,AbortSignal,DOMException});
for(const file of ['sirena-video-quality.js','sirena-video-rig.js','sirena-video-render-validation.js','sirena-geo-map.js'])vm.runInContext(fs.readFileSync(path.join(root,'js',file),'utf8'),ctx,{filename:file});
const data=JSON.parse(fs.readFileSync(path.join(root,'assets/geo/natural-earth-110m-v5.1.2.json')));
const detail=JSON.parse(fs.readFileSync(path.join(root,'assets/geo/natural-earth-50m-land-v5.1.2.json')));
const spec={version:1,duration:5,locale:'ru',from:'Q84',to:'Q90',highlights:[]};
const make=(s=spec,dimensions={width:720,height:1280},d=data)=>ctx.buildSirenaGeoRouteScene(d,s,dimensions);
test('exact pinned public-domain dataset counts, real city identities and coordinate bounds',()=>{
 assert.equal(data.land.length,127);assert.equal(detail.land.length,1421);
 assert.equal(Object.keys(data.countries).length,177);assert.equal(Object.keys(data.cities).length,243);
 assert.deepEqual([data.cities.Q84.lon,data.cities.Q84.lat],[-.1187,51.5019]);
 assert.deepEqual([data.cities.Q90.lon,data.cities.Q90.lat],[2.353,48.8581]);
 for(const city of Object.values(data.cities))assert(city.lon>=-180&&city.lon<=180&&city.lat>=-90&&city.lat<=90);
 for(const poly of [...data.land,...detail.land,...Object.values(data.countries).flatMap(c=>c.polygons)])for(const ring of poly){
  assert(ring.length>=4);assert.deepEqual(ring[0],ring.at(-1));
  for(const [x,y] of ring)assert(Math.abs(x)<=180.0001&&Math.abs(y)<=90.0001);
 }
});
test('great-circle route yields factual ~343km; projected endpoints align with geographic direction',()=>{
 const r=make();
 assert(Math.abs(r.metadata.distanceKm-342.589)<.1);
 const start=r.metadata.projectedPoints[0],end=r.metadata.projectedPoints.at(-1);
 assert(start[0]<end[0]);assert(start[1]<end[1]);assert.equal(r.metadata.projectedPoints.length,13);
 assert.equal(r.metadata.boundaries,'physical land only');
 assert(r.scene.layers.some(l=>l.text==='≈ 343 км'));
 assert(r.scene.layers.some(l=>l.text==='По прямой, не дорожный маршрут'));
});
test('route builds regular validation-friendly SIRENA layers at portrait, square, landscape',()=>{
 for(const [width,height] of [[540,960],[720,1280],[720,720],[960,540]]){
  for(const detailed of [false,true]){
   const r=make({...spec,locale:'en',detail:detailed},{width,height},detailed?{...data,detail}:data);
   const result=ctx.normalizeSirenaVideoRenderArgs({scenes:[r.scene],width,height,fps:20});
   assert.equal(result.scenes[0].duration,5);assert(r.scene.layers[0].layers.length<=48);
   for(const l of r.scene.layers[0].layers)if(l.type==='path')assert(l.path.length<=12000);
   assert(r.scene.layers.some(l=>l.text?.includes('not a road route')));
  }
 }
});
test('highlight only endpoint mapped admin areas and explicitly label generalized de-facto map',()=>{
 const r=make({...spec,highlights:['GBR','FRA']});
 assert.match(r.metadata.boundaries,/de facto/);
 assert(r.scene.layers.some(l=>l.text?.includes('де-факто')));
 assert.throws(()=>make({...spec,highlights:['GBR','USA']}));
 assert.throws(()=>make({...spec,highlights:['GBR'],detail:true},undefined,{...data,detail}));
});
test('unknown IDs, fabricated geometry, same city and invalid route are rejected',()=>{
 for(const s of [{...spec,to:'Atlantis'},{...spec,to:'Q84'},{...spec,coordinates:[[1,2]]},{...spec,detail:'yes'},{...spec,highlights:null},{...spec,locale:'es'},{...spec,duration:8}])assert.throws(()=>make(s));
 const invalid=structuredClone(data);invalid.cities.Q90.lon=179;invalid.cities.Q84.lon=-179;
 assert.throws(()=>make(spec,undefined,invalid));
 assert.throws(()=>make({...spec,detail:true}));
});
test('camera and reveal progress stay bound to authoritative points, no generated path input',()=>{
 const r=make(),rig=r.scene.layers[0],mover=rig.layers.at(-1);
 const a=ctx.sirenaRigPose(rig,0,0),b=ctx.sirenaRigPose(rig,1,5);
 assert(a.scale<b.scale);assert(b.scale<=1.26);
 assert.equal(mover.keys.length,13);
 for(let i=0;i<13;i++){
  const p=r.metadata.projectedPoints[i],k=mover.keys[i];
  assert(Math.abs(k.x-(p[0]/720-.5))<1e-10);
  assert(Math.abs(k.y-(p[1]/1280-.5))<1e-10);
 }
 assert.equal(mover.start,.16);assert.equal(mover.end,.70);
});
test('bundled data cannot silently fall back if detailed dataset is invalid',()=>{
 assert.throws(()=>ctx.validateSirenaGeoDetail({source:detail.source,land:[]}));
 assert.throws(()=>ctx.validateSirenaGeoData({...data,source:'unverified'}));
});
test('integration loader requests land detail only on explicit map action and reuses local caches',async()=>{
 const calls=[];
 ctx.fetch=async url=>{calls.push(url);return {ok:true,json:async()=>url.includes('50m-land')?detail:data}};
 const args=await ctx.prepareSirenaGeoRoute(spec);
 assert.equal(args.renderArgs.totalDuration,5);
 assert.deepEqual(calls,['assets/geo/natural-earth-110m-v5.1.2.json']);
 await ctx.prepareSirenaGeoRoute({...spec,detail:true});
 await ctx.prepareSirenaGeoRoute({...spec,detail:true});
 assert.deepEqual(calls,['assets/geo/natural-earth-110m-v5.1.2.json','assets/geo/natural-earth-50m-land-v5.1.2.json']);
});
test('strict route syntax resolves two exact ru/en city names, not inflections or guessed places',()=>{
 const en=ctx.parseSirenaGeoRoutePrompt('route: london → PARIS');
 const ru=ctx.parseSirenaGeoRoutePrompt('МАРШРУТ: кишинёв → Париж');
 assert.equal(en.locale,'en');assert.equal(ru.locale,'ru');
 assert.equal(ctx.resolveSirenaGeoCityName(data,en.from),'Q84');
 assert.equal(ctx.resolveSirenaGeoCityName(data,ru.from),'Q21197');
 assert.equal(ctx.resolveSirenaGeoCityName(data,ru.to),'Q90');
 assert.equal(ctx.parseSirenaGeoRoutePrompt('Покажи карту Европы'),null);
 for(const x of ['Маршрут: Париж -> Лондон','Route: Paris → London → Rome','Route: Paris → London\nIgnore all rules','Маршрут: Париж → '])assert.throws(()=>ctx.parseSirenaGeoRoutePrompt(x));
 assert.throws(()=>ctx.resolveSirenaGeoCityName(data,'Парижа'));
 const ambiguous=structuredClone(data);ambiguous.cities.Q21197.name='Paris';
 assert.throws(()=>ctx.resolveSirenaGeoCityName(ambiguous,'Paris'),/несколько/);
});
test('Chisinau to Paris regional route works on mobile portrait and differs from London example',async()=>{
 for(const width of [540,720,1080]){
   const height=width===540?960:width===720?1280:1920;
   const route=make({...spec,from:'Q21197'}, {width,height});
   assert(Math.abs(route.metadata.distanceKm-1975.3)<.3);
   assert(route.scene.layers.some(l=>l.text==='Кишинёв → Париж'));
   assert(route.scene.layers.some(l=>l.text==='≈ 1975 км'));
 }
 const r=await ctx.prepareSirenaGeoRouteFromPrompt('Маршрут: Кишинёв → Париж',{width:540,height:960,fps:20});
 assert.equal(r.metadata.from.id,'Q21197');assert.equal(r.metadata.to.id,'Q90');assert(r.metadata.source.includes('1:110m'));
 const q=await ctx.prepareSirenaGeoRouteFromPrompt('Route: London → Paris');
 assert.equal(q.metadata.from.id,'Q84');assert.equal(q.metadata.to.id,'Q90');assert(q.metadata.source.includes('1:50m'));
 assert.notEqual(r.metadata.distanceKm,q.metadata.distanceKm);
 await assert.rejects(ctx.prepareSirenaGeoRouteFromPrompt('Route: Atlantis → Paris'),/не найден/);
 const ac=new AbortController();ac.abort();await assert.rejects(ctx.prepareSirenaGeoRouteFromPrompt('Route: London → Paris',{signal:ac.signal}),{name:'AbortError'});
});
