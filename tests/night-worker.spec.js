const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');
let workerPromise;
function worker() {
  const source = fs.readFileSync(path.join(__dirname, '..', 'worker.js'), 'utf8');
  return workerPromise ||= import('data:text/javascript;base64,' + Buffer.from(source).toString('base64')).then(m => m.default);
}
const mockEnv = { sirenaapi: 'test-only-fake-nvidia-token-987643', SIRENA_API_LIMITER: { limit: async () => ({ success:true }) } };
function request(msg, thinking = 'medium', endpoint = '/chat') {
  return new Request('https://worker.invalid' + endpoint, {method:'POST', headers:{'Content-Type':'application/json', Origin:'https://sirena-ai.pages.dev'}, body: JSON.stringify({message:msg,provider:'nemotron',thinking_level:thinking})});
}
function output(content) {
  return new Response(JSON.stringify({choices:[{message:{content}}], model:'fake-nvidia'}), {headers:{'Content-Type':'application/json'}});
}
test('NVIDIA alias is redacted from provider errors, including fallback attempts', async () => {
  const w = await worker(), original = global.fetch;
  global.fetch = async () => new Response(JSON.stringify({detail:'fake upstream rejected '+mockEnv.sirenaapi}), {status:401});
  try {
    const res = await w.fetch(request('test'),mockEnv);
    expect(res.status).toBe(502);
    const text = await res.text();
    expect(text).not.toContain(mockEnv.sirenaapi);
    expect(text).toContain('[redacted]');
    expect(res.headers.get('Cache-Control')).toBe('no-store');
  } finally { global.fetch = original; }
});
test('NVIDIA effort controls actually reduce/increase reasoning budgets', async () => {
  const w = await worker(), original = global.fetch; const bodies=[];
  global.fetch = async (url, opts) => { bodies.push(JSON.parse(opts.body)); return output('ok'); };
  try {
    for(const effort of ['low','medium','high']) expect((await w.fetch(request('effort',effort),mockEnv)).ok).toBeTruthy();
    expect(bodies.map(b=>b.chat_template_kwargs.reasoning_budget)).toEqual([512,2048,3072]);
    expect(bodies.map(b=>b.max_tokens)).toEqual([1200,1800,4096]);
  } finally { global.fetch = original; }
});
test('tool journal never records submitted arguments or tool result content', async () => {
  const w = await worker(), original=global.fetch, oldLog=console.log; let calls=0; const logs=[];
  const privateValue='fixture-private-tool-data-99811';
  console.log=(...args)=>logs.push(args.join(' '));
  global.fetch=async()=>output(++calls===1 ? '<sirena_tool>'+JSON.stringify({name:'json',arguments:{value:JSON.stringify({privateValue})}})+'</sirena_tool>' : 'checked');
  try {
    const response=await w.fetch(request('format supplied JSON'),mockEnv); const data=await response.json();
    expect(data.success).toBeTruthy(); expect(data.tool_calls).toHaveLength(1);
    expect(logs.join('\n')).toContain('sirena_tool_journal');
    expect(logs.join('\n')).not.toContain(privateValue);
  } finally {global.fetch=original; console.log=oldLog;}
});
