const {test,expect}=require('@playwright/test');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {pcmWave}=require('./helpers/pcm-wave.cjs');
const source=fs.readFileSync(path.join(__dirname,'../js/sirena-narration-duration.js'),'utf8');
function helper(extra={}){
 const ctx=vm.createContext({Blob,TextEncoder,TextDecoder,AbortController,URL,DOMException,setTimeout,clearTimeout,...extra});
 vm.runInContext(source+';globalThis.measure=sirenaReadNarrationDuration;globalThis.fits=sirenaNarrationFitsDuration;',ctx);return ctx;
}
test('bounded real PCM WAV header durations, exact fit, malformed/canceled fail closed',async()=>{
 const h=helper();
 for(const n of [2,5,5.001,11.5]){
  const duration=await h.measure(new Blob([pcmWave(n)],{type:'audio/wav'}));
  expect(duration).toBeCloseTo(n,6);expect(h.fits(duration,5)).toBe(n<=5);
 }
 const invalid=pcmWave(2);invalid.writeUInt32LE(1,28);
 for(const bad of [invalid,pcmWave(2).subarray(0,80),Buffer.from('fake')]){
  let error;try{await h.measure(new Blob([bad],{type:'audio/wav'}))}catch(e){error=e.message;}
  expect(error).toBeTruthy();
 }
 const c=new AbortController();c.abort();let stopped;
 try{await h.measure(new Blob([pcmWave(2)],{type:'audio/wav'}),c.signal)}catch(e){stopped=e.name;}
 expect(stopped).toBe('AbortError');
});
test('PCM parser skips unknown padded chunks without reading sound bytes',async()=>{
 const h=helper(),base=pcmWave(2),extra=Buffer.alloc(10);extra.write('JUNK',0);extra.writeUInt32LE(1,4);
 const wave=Buffer.concat([base.subarray(0,12),extra,base.subarray(12)]);wave.writeUInt32LE(wave.length-8,4);
 const blob=new Blob([wave],{type:'audio/wav'});
 const read=[];const old=blob.slice.bind(blob);blob.slice=(a,b)=>{read.push([a,b]);return old(a,b);};
 expect(await h.measure(blob)).toBe(2);expect(read.every(([a,b])=>b-a<=16)).toBe(true);
 expect(read.reduce((n,[a,b])=>n+b-a,0)).toBeLessThan(100);
});
test('audio metadata path requires stable finite duration and end seek, cancels and revokes URL',async()=>{
 const audio=new Blob([new Uint8Array(32)],{type:'audio/mpeg'});
 async function mock(mode){
  let revoked=0,loaded=0,media,position=0;
  const context=helper({URL:{createObjectURL:()=>'blob:fixture',revokeObjectURL:()=>revoked++},document:{createElement(){
   media={duration:mode==='infinite'?Infinity:4,readyState:2,
    set currentTime(v){position=v;if(mode==='changed')this.duration=7;queueMicrotask(()=>this.onseeked?.());},
    get currentTime(){return position;},set src(_){if(mode!=='pending')queueMicrotask(()=>this.onloadedmetadata?.());},
    removeAttribute(){},load(){loaded++;}
   };return media;
  }}});
  const ac=new AbortController();const result=context.measure(audio,ac.signal).catch(e=>e.name==='AbortError'?'Stop':e.message);
  if(mode==='pending'){while(!media)await new Promise(resolve=>setTimeout(resolve,0));ac.abort();}
  return {value:await result,revoked,loaded};
 }
 expect(await mock('valid')).toEqual({value:4,revoked:1,loaded:1});
 for(const mode of ['infinite','changed']){const r=await mock(mode);expect(r.value).toContain('длительность');expect(r.revoked).toBe(1);expect(r.loaded).toBe(1);}
 expect(await mock('pending')).toEqual({value:'Stop',revoked:1,loaded:1});
});
