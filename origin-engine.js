/* SIRENA ORIGIN — Tiny causal-attention language model.
   CPU reference engine. One causal self-attention head + residual MLP block.
   This is a small educational Transformer, not a production LLM. */
(function () {
  "use strict";
  const D = 16, FF = 32, C = 12;
  const rand = s => (Math.random() * 2 - 1) * s;
  const zeros = n => new Float32Array(n);
  const mat = (n, s) => { const a = zeros(n); for (let i=0;i<n;i++) a[i]=rand(s); return a; };
  const dot = (a,b) => { let v=0; for(let i=0;i<a.length;i++) v+=a[i]*b[i]; return v; };
  const addOuter = (w, rows, cols, x, y, scale) => {
    for(let i=0;i<rows;i++) for(let j=0;j<cols;j++) w[i*cols+j]-=scale*x[i]*y[j];
  };
  function create(text,name) {
    const chars=Array.from(new Set(Array.from(text)));
    if(chars.length<5) throw new Error("В обучающем тексте слишком мало разных символов.");
    if(chars.length>180) throw new Error("Слишком большой алфавит: максимум 180 уникальных символов.");
    const alphabet=["\u0000",...chars], V=alphabet.length;
    const m={
      format:"sirena-origin-transformer-v2", architecture:"Tiny Causal Transformer",
      name:name||"SIRENA-Tiny", alphabet, context:C, dModel:D, ffSize:FF, heads:1, layers:1,
      E:mat(V*D,.08), P:mat(C*D,.04),
      Wq:mat(D*D,.07), Wk:mat(D*D,.07), Wv:mat(D*D,.07),
      W1:mat(D*FF,.06), b1:zeros(FF), W2:mat(FF*D,.06), b2:zeros(D),
      Wo:mat(D*V,.07), bo:zeros(V),
      epochs:0,loss:0,accuracy:0,history:[],trainedAt:null
    };
    m.charToId={}; alphabet.forEach((ch,i)=>m.charToId[ch]=i);
    return m;
  }
  function forward(m, ids, target, lr, update) {
    const V=m.alphabet.length, d=m.dModel, f=m.ffSize, n=ids.length, scale=1/Math.sqrt(d);
    const U=[],Q=[],K=[],Val=[];
    for(let i=0;i<n;i++){
      const u=zeros(d); for(let j=0;j<d;j++)u[j]=m.E[ids[i]*d+j]+m.P[i*d+j]; U.push(u);
      const q=zeros(d),k=zeros(d),v=zeros(d);
      for(let j=0;j<d;j++)for(let t=0;t<d;t++){q[j]+=u[t]*m.Wq[t*d+j];k[j]+=u[t]*m.Wk[t*d+j];v[j]+=u[t]*m.Wv[t*d+j];}
      Q.push(q);K.push(k);Val.push(v);
    }
    const q=Q[n-1], scores=zeros(n), att=zeros(n); let mx=-Infinity;
    for(let i=0;i<n;i++){scores[i]=dot(q,K[i])*scale;if(scores[i]>mx)mx=scores[i];}
    let sum=0;for(let i=0;i<n;i++){att[i]=Math.exp(scores[i]-mx);sum+=att[i];}
    for(let i=0;i<n;i++)att[i]/=sum;
    const ctx=zeros(d);for(let i=0;i<n;i++)for(let j=0;j<d;j++)ctx[j]+=att[i]*Val[i][j];
    const h=zeros(d);for(let j=0;j<d;j++)h[j]=U[n-1][j]+ctx[j];
    const pre=zeros(f),act=zeros(f);
    for(let j=0;j<f;j++){let z=m.b1[j];for(let t=0;t<d;t++)z+=h[t]*m.W1[t*f+j];pre[j]=z;act[j]=Math.tanh(z);}
    const h2=zeros(d);for(let j=0;j<d;j++){let z=h[j]+m.b2[j];for(let t=0;t<f;t++)z+=act[t]*m.W2[t*d+j];h2[j]=z;}
    const logits=zeros(V);let max=-Infinity;
    for(let v=0;v<V;v++){let z=m.bo[v];for(let j=0;j<d;j++)z+=h2[j]*m.Wo[j*V+v];logits[v]=z;if(z>max)max=z;}
    let total=0;for(let v=0;v<V;v++){logits[v]=Math.exp(logits[v]-max);total+=logits[v];}
    for(let v=0;v<V;v++)logits[v]/=total;
    const loss=-Math.log(Math.max(1e-9,logits[target]));
    let best=0;for(let v=1;v<V;v++)if(logits[v]>logits[best])best=v;
    if(!update)return {loss,correct:best===target?1:0,probs:logits};
    const oldWo=m.Wo.slice(),oldW2=m.W2.slice(),oldW1=m.W1.slice(),oldWv=m.Wv.slice(),oldWk=m.Wk.slice(),oldWq=m.Wq.slice();
    const gLog=zeros(V);for(let v=0;v<V;v++)gLog[v]=logits[v]-(v===target?1:0);
    const gH2=zeros(d);
    for(let j=0;j<d;j++)for(let v=0;v<V;v++){gH2[j]+=gLog[v]*oldWo[j*V+v];m.Wo[j*V+v]-=lr*h2[j]*gLog[v];}
    for(let v=0;v<V;v++)m.bo[v]-=lr*gLog[v];
    const gH=zeros(d),gAct=zeros(f);
    for(let j=0;j<d;j++){gH[j]+=gH2[j];m.b2[j]-=lr*gH2[j];for(let t=0;t<f;t++){gAct[t]+=gH2[j]*oldW2[t*d+j];m.W2[t*d+j]-=lr*act[t]*gH2[j];}}
    for(let t=0;t<f;t++){const g=gAct[t]*(1-act[t]*act[t]);m.b1[t]-=lr*g;for(let j=0;j<d;j++){gH[j]+=g*oldW1[j*f+t];m.W1[j*f+t]-=lr*h[j]*g;}}
    const gCtx=gH, gQ=zeros(d),gK=Array.from({length:n},()=>zeros(d)),gV=Array.from({length:n},()=>zeros(d)),gAtt=zeros(n);
    for(let i=0;i<n;i++)for(let j=0;j<d;j++){gV[i][j]=att[i]*gCtx[j];gAtt[i]+=gCtx[j]*Val[i][j];}
    let weighted=0;for(let i=0;i<n;i++)weighted+=att[i]*gAtt[i];
    for(let i=0;i<n;i++){const gs=att[i]*(gAtt[i]-weighted);for(let j=0;j<d;j++){gQ[j]+=gs*K[i][j]*scale;gK[i][j]=gs*q[j]*scale;}}
    const gU=Array.from({length:n},(_,i)=>zeros(d));
    for(let i=0;i<n;i++){
      for(let a=0;a<d;a++)for(let b=0;b<d;b++){
        m.Wv[a*d+b]-=lr*U[i][a]*gV[i][b];gU[i][a]+=gV[i][b]*oldWv[a*d+b];
        m.Wk[a*d+b]-=lr*U[i][a]*gK[i][b];gU[i][a]+=gK[i][b]*oldWk[a*d+b];
      }
    }
    for(let a=0;a<d;a++)for(let b=0;b<d;b++){
      m.Wq[a*d+b]-=lr*U[n-1][a]*gQ[b];gU[n-1][a]+=gQ[b]*oldWq[a*d+b];
    }
    for(let i=0;i<n;i++)for(let j=0;j<d;j++){
      if(i===n-1)gU[i][j]+=gH[j];
      m.E[ids[i]*d+j]-=lr*gU[i][j];m.P[i*d+j]-=lr*gU[i][j];
    }
    return {loss,correct:best===target?1:0};
  }
  function trainSample(m, ids, target, lr) { return forward(m,ids,target,lr,true); }
  function evaluate(m, ids, start, limit) {
    const total=Math.max(0,ids.length-m.context-1),max=Math.min(Math.max(0,limit||200),total);
    if(!max)return {loss:0,accuracy:0,samples:0};
    let loss=0,correct=0;
    for(let j=0;j<max;j++){
      const p=start==null?Math.floor(j*total/max):((start+j)%total);
      const out=forward(m,ids.slice(p,p+m.context),ids[p+m.context],0,false);
      loss+=out.loss;correct+=out.correct;
    }
    return {loss:loss/max,accuracy:correct/max,samples:max};
  }
  function predict(m, ids, temperature) {
    const input=ids.slice(-m.context);
    const out=forward(m,input,0,0,false).probs;
    const t=Math.max(.2,Math.min(2,Number(temperature)||.8));
    if(Math.abs(t-1)<.001)return out;
    let max=-Infinity, p=out.map(x=>{const z=Math.log(Math.max(1e-9,x))/t;if(z>max)max=z;return z;});
    let sum=0;p=p.map(x=>{const v=Math.exp(x-max);sum+=v;return v/sum;});return p;
  }
  function generate(m,prompt,count,temp) {
    let ids=Array.from(prompt).map(ch=>m.charToId[ch]).filter(x=>x!==undefined);
    if(!ids.length)ids=[0];
    let output=prompt;
    for(let i=0;i<count;i++){
      const probs=predict(m,ids,temp);let r=Math.random(),id=0;
      for(;id<probs.length-1;id++){r-=probs[id];if(r<=0)break;}
      ids.push(id);output+=m.alphabet[id]||"";
    }
    return output;
  }
  function serialize(m) {
    const out={};for(const k of Object.keys(m)){if(k==="charToId")continue;const v=m[k];out[k]=ArrayBuffer.isView(v)?Array.from(v):v;}
    return out;
  }
  function restore(data) {
    if(!data||data.format!=="sirena-origin-transformer-v2")throw new Error("Формат модели не поддерживается.");
    if(data.context!==C||data.dModel!==D||data.ffSize!==FF)throw new Error("Архитектура модели не совпадает с текущей версией ORIGIN.");
    if(!Array.isArray(data.alphabet)||data.alphabet.length<6||data.alphabet.length>181||data.alphabet[0]!=="\u0000")throw new Error("Некорректный алфавит модели.");
    const v=data.alphabet.length,expected={E:v*D,P:C*D,Wq:D*D,Wk:D*D,Wv:D*D,W1:D*FF,b1:FF,W2:FF*D,b2:D,Wo:D*v,bo:v};
    const m={...data};
    Object.keys(expected).forEach(k=>{if(!Array.isArray(data[k])||data[k].length!==expected[k]||data[k].some(x=>!Number.isFinite(x)))throw new Error("Повреждены веса модели: "+k);m[k]=new Float32Array(data[k]);});
    m.charToId={};m.alphabet.forEach((ch,i)=>m.charToId[ch]=i);
    return m;
  }

  let gpuDevice=null,gpuPipeline=null,gpuPipelineKey="",gpuState="checking",gpuError="",gpuAdapterInfo=null,gpuLimits=null;
  function gpuShader(v,offsets){
    return `
      struct Params { v:u32, count:u32, }
      @group(0) @binding(0) var<storage,read> W:array<f32>;
      @group(0) @binding(1) var<storage,read> X:array<u32>;
      @group(0) @binding(2) var<storage,read_write> O:array<vec2<f32>>;
      @group(0) @binding(3) var<uniform> params:Params;
      const D:u32=16u; const F:u32=32u; const C:u32=12u; const MAXV:u32=181u;
      const OE:u32=${offsets.E}u; const OP:u32=${offsets.P}u;
      const OQ:u32=${offsets.Wq}u; const OK:u32=${offsets.Wk}u; const OV:u32=${offsets.Wv}u;
      const O1:u32=${offsets.W1}u; const OB1:u32=${offsets.b1}u;
      const O2:u32=${offsets.W2}u; const OB2:u32=${offsets.b2}u;
      const OO:u32=${offsets.Wo}u; const OBO:u32=${offsets.bo}u;
      @compute @workgroup_size(64)
      fn main(@builtin(global_invocation_id) gid:vec3<u32>){
        let s=gid.x;if(s>=params.count){return;}
        var U:array<array<f32,16>,12>;
        var Q:array<array<f32,16>,12>;
        var K:array<array<f32,16>,12>;
        var Vals:array<array<f32,16>,12>;
        for(var i:u32=0u;i<C;i=i+1u){
          let token=X[s*(C+1u)+i];
          for(var j:u32=0u;j<D;j=j+1u){
            U[i][j]=W[OE+token*D+j]+W[OP+i*D+j];
          }
        }
        for(var i:u32=0u;i<C;i=i+1u){
          for(var j:u32=0u;j<D;j=j+1u){
            var q:f32=0.0;var k:f32=0.0;var vv:f32=0.0;
            for(var t:u32=0u;t<D;t=t+1u){
              q=q+U[i][t]*W[OQ+t*D+j];
              k=k+U[i][t]*W[OK+t*D+j];
              vv=vv+U[i][t]*W[OV+t*D+j];
            }
            Q[i][j]=q;K[i][j]=k;Vals[i][j]=vv;
          }
        }
        var scores:array<f32,12>;var mx:f32=-3.402823e+38;
        for(var i:u32=0u;i<C;i=i+1u){
          var z:f32=0.0;for(var j:u32=0u;j<D;j=j+1u){z=z+Q[C-1u][j]*K[i][j];}
          z=z*0.25;scores[i]=z;if(z>mx){mx=z;}
        }
        var sum:f32=0.0;
        for(var i:u32=0u;i<C;i=i+1u){scores[i]=exp(scores[i]-mx);sum=sum+scores[i];}
        var H:array<f32,16>;
        for(var j:u32=0u;j<D;j=j+1u){
          var ctx:f32=0.0;
          for(var i:u32=0u;i<C;i=i+1u){ctx=ctx+(scores[i]/sum)*Vals[i][j];}
          H[j]=U[C-1u][j]+ctx;
        }
        var A:array<f32,32>;
        for(var t:u32=0u;t<F;t=t+1u){
          var z=W[OB1+t];for(var j:u32=0u;j<D;j=j+1u){z=z+H[j]*W[O1+j*F+t];}
          A[t]=tanh(z);
        }
        var H2:array<f32,16>;
        for(var j:u32=0u;j<D;j=j+1u){
          var z=H[j]+W[OB2+j];for(var t:u32=0u;t<F;t=t+1u){z=z+A[t]*W[O2+t*D+j];}
          H2[j]=z;
        }
        var L:array<f32,181>;var lm:f32=-3.402823e+38;
        for(var v:u32=0u;v<params.v;v=v+1u){
          var z=W[OBO+v];for(var j:u32=0u;j<D;j=j+1u){z=z+H2[j]*W[OO+j*params.v+v];}
          L[v]=z;if(z>lm){lm=z;}
        }
        var denom:f32=0.0;var best:u32=0u;var bestValue:f32=-1.0;
        for(var v:u32=0u;v<params.v;v=v+1u){
          L[v]=exp(L[v]-lm);denom=denom+L[v];
          if(L[v]>bestValue){bestValue=L[v];best=v;}
        }
        let targetId=X[s*(C+1u)+C];
        let probability=max(1.0e-9,L[targetId]/denom);
        O[s]=vec2<f32>(-log(probability),select(0.0,1.0,best==targetId));
      }`;
  }
  async function initGPU(){
    if(!globalThis.navigator||!navigator.gpu){gpuState="unavailable";gpuError="WebGPU не поддерживается этим браузером или устройством.";return gpuState;}
    try{
      const adapter=await navigator.gpu.requestAdapter({powerPreference:"high-performance"});
      if(!adapter){gpuState="unavailable";gpuError="WebGPU-адаптер не найден.";return gpuState;}
      try{gpuAdapterInfo=adapter.info||((adapter.requestAdapterInfo)?await adapter.requestAdapterInfo():null);}catch(_){gpuAdapterInfo=null;}
      gpuLimits={maxBufferSize:adapter.limits.maxBufferSize,maxStorageBufferBindingSize:adapter.limits.maxStorageBufferBindingSize,maxComputeWorkgroupsPerDimension:adapter.limits.maxComputeWorkgroupsPerDimension};
      gpuDevice=await adapter.requestDevice();
      gpuDevice.lost.then(info=>{gpuDevice=null;gpuPipeline=null;gpuPipelineKey="";gpuState="lost";gpuError=info.message||"GPU device lost";});
      // Compile the real validation WGSL during startup, so "ready" means the browser
      // accepted our shader and created a compute pipeline—not merely that an adapter exists.
      const v=6,offsets={E:0,P:v*D,Wq:v*D+C*D,Wk:v*D+C*D+D*D,Wv:v*D+C*D+2*D*D,W1:v*D+C*D+3*D*D,b1:v*D+C*D+3*D*D+D*FF,W2:v*D+C*D+3*D*D+2*D*FF+FF,b2:v*D+C*D+3*D*D+2*D*FF+FF+FF*D,Wo:v*D+C*D+3*D*D+2*D*FF+FF+FF*D+D,bo:v*D+C*D+3*D*D+2*D*FF+FF+FF*D+D+D*v};
      const module=gpuDevice.createShaderModule({code:gpuShader(v,offsets)});
      const info=await module.getCompilationInfo();
      const errors=info.messages.filter(x=>x.type==="error");
      if(errors.length)throw new Error("WGSL preflight: "+errors.map(x=>x.message).join("; "));
      gpuPipeline=gpuDevice.createComputePipeline({layout:"auto",compute:{module,entryPoint:"main"}});
      gpuPipelineKey=String(v);
      gpuState="ready";gpuError="";return gpuState;
    }catch(err){gpuState="error";gpuError=err.message||String(err);gpuDevice=null;gpuPipeline=null;gpuPipelineKey="";return gpuState;}
  }
  async function evaluateGPU(m,ids,start,limit){
    if(!gpuDevice||gpuState!=="ready")throw new Error(gpuError||"WebGPU не инициализирован.");
    const total=Math.max(0,ids.length-m.context-1),maxSamples=Math.min(Math.max(0,limit||200),total);
    if(!maxSamples)return {loss:0,accuracy:0,samples:0,backend:"webgpu"};
    const names=["E","P","Wq","Wk","Wv","W1","b1","W2","b2","Wo","bo"],offsets={},chunks=[];let offset=0;
    for(const name of names){offsets[name]=offset;chunks.push(m[name]);offset+=m[name].length;}
    const weights=new Float32Array(offset);let cursor=0;for(const chunk of chunks){weights.set(chunk,cursor);cursor+=chunk.length;}
    const input=new Uint32Array(maxSamples*(m.context+1));
    for(let j=0;j<maxSamples;j++){
      const p=start==null?Math.floor(j*total/maxSamples):((start+j)%total);
      for(let k=0;k<m.context;k++)input[j*(m.context+1)+k]=ids[p+k];
      input[j*(m.context+1)+m.context]=ids[p+m.context];
    }
    if(!gpuPipeline||gpuPipelineKey!==String(m.alphabet.length)){
      const module=gpuDevice.createShaderModule({code:gpuShader(m.alphabet.length,offsets)});
      const info=await module.getCompilationInfo();
      const errors=info.messages.filter(x=>x.type==="error");
      if(errors.length)throw new Error("WGSL: "+errors.map(x=>x.message).join("; "));
      gpuPipeline=gpuDevice.createComputePipeline({layout:"auto",compute:{module,entryPoint:"main"}});gpuPipelineKey=String(m.alphabet.length);
    }
    const makeBuffer=(data,usage)=>{const b=gpuDevice.createBuffer({size:Math.max(4,Math.ceil(data.byteLength/4)*4),usage,mappedAtCreation:true});new Uint8Array(b.getMappedRange()).set(new Uint8Array(data.buffer,data.byteOffset,data.byteLength));b.unmap();return b;};
    const wb=makeBuffer(weights,GPUBufferUsage.STORAGE),ib=makeBuffer(input,GPUBufferUsage.STORAGE);
    const ob=gpuDevice.createBuffer({size:maxSamples*8,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC});
    const rb=gpuDevice.createBuffer({size:maxSamples*8,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ});
    const params=new Uint32Array([m.alphabet.length,maxSamples,0,0]);
    const pb=makeBuffer(params,GPUBufferUsage.UNIFORM);
    const bind=gpuDevice.createBindGroup({layout:gpuPipeline.getBindGroupLayout(0),entries:[
      {binding:0,resource:{buffer:wb}},{binding:1,resource:{buffer:ib}},
      {binding:2,resource:{buffer:ob}},{binding:3,resource:{buffer:pb}}
    ]});
    const encoder=gpuDevice.createCommandEncoder(),pass=encoder.beginComputePass();
    pass.setPipeline(gpuPipeline);pass.setBindGroup(0,bind);pass.dispatchWorkgroups(Math.ceil(maxSamples/64));pass.end();
    encoder.copyBufferToBuffer(ob,0,rb,0,maxSamples*8);gpuDevice.queue.submit([encoder.finish()]);
    await rb.mapAsync(GPUMapMode.READ);
    const result=new Float32Array(rb.getMappedRange().slice(0));rb.unmap();
    let loss=0,accuracy=0;for(let i=0;i<maxSamples;i++){loss+=result[i*2];accuracy+=result[i*2+1];}
    [wb,ib,ob,rb,pb].forEach(b=>b.destroy());
    return {loss:loss/maxSamples,accuracy:accuracy/maxSamples,samples:maxSamples,backend:"webgpu"};
  }

  function packedWeights(m){
    const names=["E","P","Wq","Wk","Wv","W1","b1","W2","b2","Wo","bo"];
    const offsets={},chunks=[];let offset=0;
    for(const name of names){offsets[name]=offset;chunks.push(m[name]);offset+=m[name].length;}
    const data=new Float32Array(offset);let p=0;
    for(const chunk of chunks){data.set(chunk,p);p+=chunk.length;}
    return {data,offsets,names};
  }
  function trainingShader(v,o){
    const lines = [
      "struct Params { v:u32, count:u32, lr:f32, pad:f32, }",
      "@group(0) @binding(0) var<storage,read_write> W:array<f32>;",
      "@group(0) @binding(1) var<storage,read> X:array<u32>;",
      "@group(0) @binding(2) var<storage,read_write> O:array<vec2<f32>>;",
      "@group(0) @binding(3) var<uniform> params:Params;",
      "const D:u32=16u; const F:u32=32u; const C:u32=12u;",
      "const OE:u32="+o.E+"u; const OP:u32="+o.P+"u;",
      "const OQ:u32="+o.Wq+"u; const OK:u32="+o.Wk+"u; const OV:u32="+o.Wv+"u;",
      "const O1:u32="+o.W1+"u; const OB1:u32="+o.b1+"u;",
      "const O2:u32="+o.W2+"u; const OB2:u32="+o.b2+"u;",
      "const OO:u32="+o.Wo+"u; const OBO:u32="+o.bo+"u;",
      "@compute @workgroup_size(1)",
      "fn main(@builtin(global_invocation_id) gid:vec3<u32>){",
      "if(gid.x!=0u){return;}",
      "for(var s:u32=0u;s<params.count;s=s+1u){",
      "var U:array<array<f32,16>,12>; var Q:array<array<f32,16>,12>; var K:array<array<f32,16>,12>; var Vals:array<array<f32,16>,12>;",
      "for(var i:u32=0u;i<C;i=i+1u){let token=X[s*(C+1u)+i];for(var j:u32=0u;j<D;j=j+1u){U[i][j]=W[OE+token*D+j]+W[OP+i*D+j];}}",
      "for(var i:u32=0u;i<C;i=i+1u){for(var j:u32=0u;j<D;j=j+1u){var q:f32=0.0;var k:f32=0.0;var vv:f32=0.0;for(var t:u32=0u;t<D;t=t+1u){q=q+U[i][t]*W[OQ+t*D+j];k=k+U[i][t]*W[OK+t*D+j];vv=vv+U[i][t]*W[OV+t*D+j];}Q[i][j]=q;K[i][j]=k;Vals[i][j]=vv;}}",
      "var scores:array<f32,12>;var att:array<f32,12>;var mx:f32=-3.402823e+38;",
      "for(var i:u32=0u;i<C;i=i+1u){var z:f32=0.0;for(var j:u32=0u;j<D;j=j+1u){z=z+Q[C-1u][j]*K[i][j];}z=z*0.25;scores[i]=z;if(z>mx){mx=z;}}",
      "var sum:f32=0.0;for(var i:u32=0u;i<C;i=i+1u){att[i]=exp(scores[i]-mx);sum=sum+att[i];}for(var i:u32=0u;i<C;i=i+1u){att[i]=att[i]/sum;}",
      "var H:array<f32,16>;for(var j:u32=0u;j<D;j=j+1u){var ctx:f32=0.0;for(var i:u32=0u;i<C;i=i+1u){ctx=ctx+att[i]*Vals[i][j];}H[j]=U[C-1u][j]+ctx;}",
      "var pre:array<f32,32>;var act:array<f32,32>;for(var t:u32=0u;t<F;t=t+1u){var z=W[OB1+t];for(var j:u32=0u;j<D;j=j+1u){z=z+H[j]*W[O1+j*F+t];}pre[t]=z;act[t]=tanh(z);}",
      "var H2:array<f32,16>;for(var j:u32=0u;j<D;j=j+1u){var z=H[j]+W[OB2+j];for(var t:u32=0u;t<F;t=t+1u){z=z+act[t]*W[O2+t*D+j];}H2[j]=z;}",
      "var prob:array<f32,181>;var maxLogit:f32=-3.402823e+38;for(var v:u32=0u;v<params.v;v=v+1u){var z=W[OBO+v];for(var j:u32=0u;j<D;j=j+1u){z=z+H2[j]*W[OO+j*params.v+v];}prob[v]=z;if(z>maxLogit){maxLogit=z;}}",
      "var denom:f32=0.0;for(var v:u32=0u;v<params.v;v=v+1u){prob[v]=exp(prob[v]-maxLogit);denom=denom+prob[v];}for(var v:u32=0u;v<params.v;v=v+1u){prob[v]=prob[v]/denom;}",
      "let targetId=X[s*(C+1u)+C];let loss=-log(max(1.0e-9,prob[targetId]));var best:u32=0u;for(var v:u32=1u;v<params.v;v=v+1u){if(prob[v]>prob[best]){best=v;}}",
      "O[s]=vec2<f32>(loss,select(0.0,1.0,best==targetId));",
      "var oldWo:array<f32,2896>;var oldW2:array<f32,512>;var oldW1:array<f32,512>;var oldWv:array<f32,256>;var oldWk:array<f32,256>;var oldWq:array<f32,256>;",
      "for(var i:u32=0u;i<params.v*D;i=i+1u){oldWo[i]=W[OO+i];}for(var i:u32=0u;i<F*D;i=i+1u){oldW2[i]=W[O2+i];}for(var i:u32=0u;i<D*F;i=i+1u){oldW1[i]=W[O1+i];}for(var i:u32=0u;i<D*D;i=i+1u){oldWv[i]=W[OV+i];oldWk[i]=W[OK+i];oldWq[i]=W[OQ+i];}",
      "var gLog:array<f32,181>;for(var v:u32=0u;v<params.v;v=v+1u){gLog[v]=prob[v]-select(0.0,1.0,v==targetId);}",
      "var gH2:array<f32,16>;for(var j:u32=0u;j<D;j=j+1u){gH2[j]=0.0;for(var v:u32=0u;v<params.v;v=v+1u){gH2[j]=gH2[j]+gLog[v]*oldWo[j*params.v+v];W[OO+j*params.v+v]=W[OO+j*params.v+v]-params.lr*H2[j]*gLog[v];}}for(var v:u32=0u;v<params.v;v=v+1u){W[OBO+v]=W[OBO+v]-params.lr*gLog[v];}",
      "var gH:array<f32,16>;var gAct:array<f32,32>;for(var j:u32=0u;j<D;j=j+1u){gH[j]=gH2[j];W[OB2+j]=W[OB2+j]-params.lr*gH2[j];for(var t:u32=0u;t<F;t=t+1u){gAct[t]=0.0;}}",
      "for(var j:u32=0u;j<D;j=j+1u){for(var t:u32=0u;t<F;t=t+1u){gAct[t]=gAct[t]+gH2[j]*oldW2[t*D+j];W[O2+t*D+j]=W[O2+t*D+j]-params.lr*act[t]*gH2[j];}}",
      "for(var t:u32=0u;t<F;t=t+1u){let g=gAct[t]*(1.0-act[t]*act[t]);W[OB1+t]=W[OB1+t]-params.lr*g;for(var j:u32=0u;j<D;j=j+1u){gH[j]=gH[j]+g*oldW1[j*F+t];W[O1+j*F+t]=W[O1+j*F+t]-params.lr*H[j]*g;}}",
      "var gQ:array<f32,16>;var gK:array<array<f32,16>,12>;var gV:array<array<f32,16>,12>;var gAtt:array<f32,12>;var gU:array<array<f32,16>,12>;",
      "for(var j:u32=0u;j<D;j=j+1u){gQ[j]=0.0;}for(var i:u32=0u;i<C;i=i+1u){gAtt[i]=0.0;for(var j:u32=0u;j<D;j=j+1u){gV[i][j]=att[i]*gH[j];gAtt[i]=gAtt[i]+gH[j]*Vals[i][j];gK[i][j]=0.0;gU[i][j]=0.0;}}",
      "var weighted:f32=0.0;for(var i:u32=0u;i<C;i=i+1u){weighted=weighted+att[i]*gAtt[i];}for(var i:u32=0u;i<C;i=i+1u){let gs=att[i]*(gAtt[i]-weighted);for(var j:u32=0u;j<D;j=j+1u){gQ[j]=gQ[j]+gs*K[i][j]*0.25;gK[i][j]=gs*Q[C-1u][j]*0.25;}}",
      "for(var i:u32=0u;i<C;i=i+1u){for(var a:u32=0u;a<D;a=a+1u){for(var b:u32=0u;b<D;b=b+1u){W[OV+a*D+b]=W[OV+a*D+b]-params.lr*U[i][a]*gV[i][b];gU[i][a]=gU[i][a]+gV[i][b]*oldWv[a*D+b];W[OK+a*D+b]=W[OK+a*D+b]-params.lr*U[i][a]*gK[i][b];gU[i][a]=gU[i][a]+gK[i][b]*oldWk[a*D+b];}}}",
      "for(var a:u32=0u;a<D;a=a+1u){for(var b:u32=0u;b<D;b=b+1u){W[OQ+a*D+b]=W[OQ+a*D+b]-params.lr*U[C-1u][a]*gQ[b];gU[C-1u][a]=gU[C-1u][a]+gQ[b]*oldWq[a*D+b];}}",
      "for(var i:u32=0u;i<C;i=i+1u){for(var j:u32=0u;j<D;j=j+1u){if(i==C-1u){gU[i][j]=gU[i][j]+gH[j];}let token=X[s*(C+1u)+i];W[OE+token*D+j]=W[OE+token*D+j]-params.lr*gU[i][j];W[OP+i*D+j]=W[OP+i*D+j]-params.lr*gU[i][j];}}",
      "}",
      "}"
    ];
    return lines.join("\n");
  }
  async function createGPUTrainer(m){
    if(!gpuDevice||gpuState!=="ready")throw new Error(gpuError||"WebGPU не готов.");
    const packed=packedWeights(m),v=m.alphabet.length;
    const module=gpuDevice.createShaderModule({code:trainingShader(v,packed.offsets)});
    const info=await module.getCompilationInfo(),errors=info.messages.filter(x=>x.type==="error");
    if(errors.length)throw new Error("GPU training WGSL: "+errors.map(x=>x.message).join("; "));
    const pipeline=gpuDevice.createComputePipeline({layout:"auto",compute:{module,entryPoint:"main"}});
    const usage=GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST;
    const weights=gpuDevice.createBuffer({size:packed.data.byteLength,usage,mappedAtCreation:true});
    new Float32Array(weights.getMappedRange()).set(packed.data);weights.unmap();
    let closed=false;
    async function trainBatch(batch,lr){
      if(closed)throw new Error("GPU trainer закрыт.");
      const count=batch.length/(m.context+1);
      if(!Number.isInteger(count)||count<1||count>8)throw new Error("GPU batch должен содержать от 1 до 8 примеров.");
      const input=gpuDevice.createBuffer({size:batch.byteLength,usage:GPUBufferUsage.STORAGE,mappedAtCreation:true});
      new Uint32Array(input.getMappedRange()).set(batch);input.unmap();
      const output=gpuDevice.createBuffer({size:count*8,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC});
      const read=gpuDevice.createBuffer({size:count*8,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ});
      const paramData=new ArrayBuffer(16),paramView=new DataView(paramData);
      paramView.setUint32(0,v,true);paramView.setUint32(4,count,true);paramView.setFloat32(8,lr,true);paramView.setFloat32(12,0,true);
      const paramBuffer=gpuDevice.createBuffer({size:16,usage:GPUBufferUsage.UNIFORM,mappedAtCreation:true});
      new Uint8Array(paramBuffer.getMappedRange()).set(new Uint8Array(paramData));paramBuffer.unmap();
      const bind=gpuDevice.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[
        {binding:0,resource:{buffer:weights}},{binding:1,resource:{buffer:input}},
        {binding:2,resource:{buffer:output}},{binding:3,resource:{buffer:paramBuffer}}
      ]});
      const encoder=gpuDevice.createCommandEncoder(),pass=encoder.beginComputePass();
      pass.setPipeline(pipeline);pass.setBindGroup(0,bind);pass.dispatchWorkgroups(1);pass.end();
      encoder.copyBufferToBuffer(output,0,read,0,count*8);gpuDevice.queue.submit([encoder.finish()]);
      await read.mapAsync(GPUMapMode.READ);
      const values=new Float32Array(read.getMappedRange().slice(0));read.unmap();
      input.destroy();output.destroy();read.destroy();paramBuffer.destroy();
      let loss=0,correct=0;for(let i=0;i<count;i++){loss+=values[i*2];correct+=values[i*2+1];}
      return {loss:loss/count,correct:correct/count,samples:count,backend:"webgpu-training"};
    }
    async function syncToModel(){
      if(closed)throw new Error("GPU trainer закрыт.");
      const read=gpuDevice.createBuffer({size:packed.data.byteLength,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ});
      const encoder=gpuDevice.createCommandEncoder();encoder.copyBufferToBuffer(weights,0,read,0,packed.data.byteLength);gpuDevice.queue.submit([encoder.finish()]);
      await read.mapAsync(GPUMapMode.READ);const data=new Float32Array(read.getMappedRange().slice(0));read.unmap();read.destroy();
      let p=0;for(const name of packed.names){const arr=m[name];arr.set(data.subarray(p,p+arr.length));p+=arr.length;}
      return true;
    }
    function destroy(){if(closed)return;closed=true;weights.destroy();}
    return {trainBatch,syncToModel,destroy,batchSize:8};
  }

  function disableGPU(reason){gpuError=reason||"WebGPU backend disabled";gpuState="error";gpuPipeline=null;gpuPipelineKey="";}
  function getGPUStatus(){return {state:gpuState,error:gpuError,adapter:gpuAdapterInfo?{vendor:gpuAdapterInfo.vendor||"",architecture:gpuAdapterInfo.architecture||"",device:gpuAdapterInfo.device||"",description:gpuAdapterInfo.description||""}:null,limits:gpuLimits};}

  window.SirenaOriginEngine={create,trainSample,evaluate,evaluateGPU,initGPU,getGPUStatus,createGPUTrainer,disableGPU,generate,serialize,restore,config:{context:C,dModel:D,ffSize:FF,heads:1,layers:1},version:"2.0.0"};
})();