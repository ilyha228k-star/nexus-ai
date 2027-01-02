const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const context=vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(__dirname,'../js/workspace-local-diff.js'),'utf8'),context);
const d=(a,b)=>JSON.parse(JSON.stringify(context.sirenaWorkspaceComputeDiff(a,b)));
test('exact line-numbered additions/removals with repeated lines, CRLF and final newline',()=>{
 assert.equal(d('a\r\nb\r','a\nb\n').equal,true);
 const diff=d('head\nsame\nold\nsame\ntail\n','head\nsame\nnew\nsame\nextra\ntail\n');
 assert.equal(diff.coarse,false);assert.equal(diff.added,2);assert.equal(diff.removed,1);
 assert.deepEqual(diff.rows,[{side:'before',line:3,text:'old',truncated:false},{side:'after',line:3,text:'new',truncated:false},{side:'after',line:5,text:'extra',truncated:false}]);
 const newline=d('abc','abc\n');assert.equal(newline.equal,false);assert.equal(newline.newlineChanged,true);
 assert.equal(newline.added,1);assert.equal(newline.removed,1);
 assert.equal(d('','\n').added,1);assert.equal(d('x\n','').removed,1);
});
test('large middle is coarse but exact edge ranges; unknown adds/removes and bounded preview',()=>{
 const a='same\n'+Array.from({length:1000},(_,i)=>'before '+i).join('\n')+'\nend';
 const b='same\n'+Array.from({length:1000},(_,i)=>'after '+i).join('\n')+'\nend';
 const diff=d(a,b);assert.equal(diff.coarse,true);assert.equal(diff.added,null);assert.equal(diff.removed,null);
 assert.deepEqual(diff.beforeBlock,{first:2,last:1001});assert.deepEqual(diff.afterBlock,{first:2,last:1001});
 assert.equal(diff.rows.length,250);assert.equal(diff.omitted,1750);
 assert.ok(diff.rows.every(row=>row.line>=2&&row.line<=1001));
 const long=d('',Array.from({length:150},()=>('x'.repeat(2047)+'🚲\n')).join('').slice(0,300000));
 assert.ok(long.rows.reduce((n,r)=>n+r.text.length,0)<=65536);
 assert.ok(long.truncated>0);assert.ok(long.rows.every(r=>!/^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/.test(r.text)));
});
test('bound file size and line count before LCS; very many simple additions still exact',()=>{
 assert.throws(()=>d('x'.repeat(300001),''),/300 000/);
 assert.throws(()=>d('\n'.repeat(10001),''),/10 000/);
 const diff=d('','x\n'.repeat(10000));assert.equal(diff.coarse,false);assert.equal(diff.added,10000);assert.equal(diff.rows.length,125);assert.equal(diff.omitted,9875);
});
