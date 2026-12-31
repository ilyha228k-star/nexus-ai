const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
function load(name,context){
 vm.runInContext(fs.readFileSync(path.join(__dirname,'..','js',name),'utf8'),context);
}
test('dirty editor protects against draft loss, including new empty files',()=>{
 const fields={workspaceFilePath:{value:''},workspaceFileContent:{value:'',readOnly:false}};
 const context=vm.createContext({$:id=>fields[id],confirm:()=>false});
 load('workspace-files-markdown.js',context);
 assert.equal(vm.runInContext('sirenaWorkspaceEditorHasChanges()',context),false);
 fields.workspaceFilePath.value='new.txt';
 assert.equal(vm.runInContext('sirenaWorkspaceEditorHasChanges()',context),true);
 assert.equal(vm.runInContext('sirenaWorkspaceCanLeaveEditor()',context),false);
 fields.workspaceFilePath.value='';
 fields.workspaceFileContent.value='new text';
 assert.equal(vm.runInContext('sirenaWorkspaceEditorHasChanges()',context),true);
 fields.workspaceFileContent.value='';
 assert.equal(vm.runInContext('sirenaWorkspaceEditorHasChanges()',context),false);
});
test('MCP closed empty schema rejects unexpected fields, open schema still permits them',()=>{
 const context=vm.createContext({$:()=>null});
 load('mcp-hub-actions.js',context);
 vm.runInContext('mcpValidateArguments({}, {type:"object",additionalProperties:false})',context);
 assert.throws(()=>vm.runInContext('mcpValidateArguments({x:1},{additionalProperties:false})',context),/Неизвестное поле/);
 vm.runInContext('mcpValidateArguments({x:1},{additionalProperties:true})',context);
});
test('old local-file list rejects a same-scope account re-entry',async()=>{
 let epoch=0, finish;
 const db={transaction:()=>({objectStore:()=>({getAll:()=>{
  const request={result:[{id:'old',name:'private'}]};finish=()=>request.onsuccess();return request;
 }})})};
 const context=vm.createContext({sirenaWorkspaceStorageKey:()=> 'uid', sirenaWorkspaceSessionToken:()=>epoch,SIRENA_LARGE_DB:'db', SIRENA_LARGE_MAX_FILE:100, sirenaLargeDb:async()=>db});
 load('workspace-large-file-storage.js',context);
 const pending=vm.runInContext('sirenaLargeFileOperation({operation:"list"})',context);
 await new Promise(resolve=>setImmediate(resolve));
 epoch+=2;finish();
 await assert.rejects(pending,/Сессия была изменена/);
});
