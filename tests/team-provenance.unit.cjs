const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const context=vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(__dirname,'../js/chat-response-details.js'),'utf8'),context);
const evalMeta=meta=>JSON.parse(JSON.stringify(context.sirenaTeamProvenance(meta)));
test('deduplicate exact model identifiers even across roles/routes, exclude partial and failed output',()=>{
 const p=evalMeta({agents:[
  {id:'planner',provider:'qwen',model:'qwen/model',text:'plan'},
  {id:'dev',provider:'nemotron',model:'nvidia/model',text:'draft'},
  {id:'review',provider:'muse',model:'other/model',text:'partial',incomplete:true},
  {id:'final',provider:'another-route',model:'qwen/model',text:'answer'},
  {id:'error',provider:'muse',model:'unused/model',text:'some text',error:'timeout'}
 ],rounds:['P','D','R','Final','Error'].map(name=>({name,status:'completed'}))});
 assert.deepEqual(p.modelIds,['qwen/model','nvidia/model']);
 assert.deepEqual(p.states,['text','text','partial','text','error']);
 assert.match(p.stages[2],/частичный/);assert.match(p.stages[4],/ошибка/);
});
test('old/malformed records never promote role names to models or missing status to completed',()=>{
 const p=evalMeta({agents:[null,4,{id:'qwen',role:'Planner',text:'old'},{provider:'qwen',model:{name:'invalid'},text:'old'},{id:'muse',error:'timeout'},{}],rounds:[null,{name:'old'},{name:'skipped',status:'skipped'}]});
 assert.deepEqual(p.modelIds,[]);
 assert.deepEqual(p.states,['unknown','unknown','error','missing']);
 assert.deepEqual(p.stages,['old — статус не указан','skipped — пропущен']);
 assert.match(context.sirenaTeamSummary(p),/без точных данных: 2/);
});
