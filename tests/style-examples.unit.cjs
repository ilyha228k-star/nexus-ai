const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const files=["content-flow-catalog","sirena-actor-handoff","sirena-pov-light-switch","sirena-cartoon-reaction","sirena-water-pump","sirena-marble-loop","sirena-interface-flow","sirena-video-2d-layers","content-flow-video-job"];
const ctx=vm.createContext({console});
for(const f of files)vm.runInContext(fs.readFileSync("js/"+f+".js","utf8"),ctx);
if(fs.existsSync("js/sirena-stick-progress.js"))vm.runInContext(fs.readFileSync("js/sirena-stick-progress.js","utf8"),ctx);
const run=(expr,vars={})=>{Object.assign(ctx,vars);return vm.runInContext(expr,ctx);};
test("all 12 examples have exact bounded settings, proof labels and no unsupported catalog aliases",()=>{
 const styles=run("SIRENA_CONTENT_FLOW_STYLES.map(s=>s[0])");
 assert.equal(styles.length,12);assert.equal(run("Object.keys(SIRENA_CONTENT_FLOW_EXAMPLES).length"),12);
 for(const style of styles){const e=run("sirenaContentFlowExample(style)",{style});
  assert.ok(e.prompt&&e.note);assert.equal(e.duration,"5 секунд");assert.equal(e.format,"9:16");assert.equal(e.quality,"auto");assert.equal(e.voice,false);assert.equal(e.captions,style==="Geo Explainer");assert.ok(["frames","component","export","local"].includes(e.proof));}
 assert.equal(run('sirenaContentFlowExample("Short Film")'),null);
 assert.equal(run('sirenaContentFlowExample("constructor")'),null);
});
test("exact displayed prompts select the actual tested narrow grammar, not the generic route",()=>{
 const routes={
  "Roblox Story Shorts":"sirenaHandoffIntent(o)?.prop==='book'",
  "POV Story Shorts":"sirenaPovLightIntent(o)?.setting==='office'",
  "2D Cartoon Animation":"sirenaCartoonReactionIntent(o,5)?.reaction==='delight'",
  "Toon Stories":"sirenaToonContract(o)?.event==='hatFall'",
  "3D Explainer":"sirenaWaterPumpIntent(o)?.locale==='ru'",
  "3D Render Animation":"sirenaMarbleLoopIntent(o,5)?.count===5",
  "Geo Explainer":"sirenaLocalGeoRouteRequested(o,5)",
  "Ricks Clips Style":"sirenaHybridContract(o)?.motion==='wave'",
  "Kinetic Typography":"JSON.stringify(sirenaKineticExplicitPhrases(o.idea))===JSON.stringify(['Make room.','Think further.'])",
  "SaaS / Keynote Motion":"planSirenaInterfaceFlow(o,5)?.copy.length===5",
  "App Promos":"planSirenaInterfaceFlow(o,5)?.copy.length===5",
 };
 for(const [style,expr] of Object.entries(routes)){
  const recipe=run("sirenaContentFlowExample(style)",{style});
  assert.ok(run(expr,{o:{style,idea:recipe.prompt,duration:recipe.duration,format:recipe.format,quality:recipe.quality}}),style);
 }
 const stick=run('sirenaContentFlowExample("Motivational Stick Figures")');
 if(run('typeof sirenaStickProgressIntent==="function"')){
  assert.equal(stick.proof,"frames");
  assert.ok(run("sirenaStickProgressIntent(o,5)",{o:{style:"Motivational Stick Figures",idea:stick.prompt,duration:stick.duration}}));
 }else{
  assert.equal(stick.proof,"component");
  assert.match(stick.note,/компонент/);
 }
});
