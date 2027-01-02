const {test,expect}=require('@playwright/test');
const qwen='qwen/qwen3.8-27b',nemotron='nvidia/nemotron-ultra',lightning='nvidia/nemotron-lightning';
async function setup(page){
 await page.addInitScript(()=>{
  const original=window.fetch.bind(window);
  window.fetch=(url,opts)=>String(url).endsWith('/providers')?Promise.resolve(new Response(JSON.stringify({providers:['qwen','kimi-k31','glm53-flash','glm53-free'].map(id=>({id,configured:true})),private_mode:false}),{headers:{'Content-Type':'application/json'}})):original(url,opts);
 });
 await page.route('https://**',r=>r.abort());await page.goto('/');
 await page.waitForFunction(()=>!document.querySelector('#providerSelect [value="qwen"]').disabled);
 await page.evaluate(()=>{
  settings.motion='off';window.socketStarts=[];
  window.WebSocket=class{
   static OPEN=1;readyState=1;constructor(){queueMicrotask(()=>this.onopen());}
   send(raw){window.mockSocket=this;window.socketStarts.push(JSON.parse(raw));}close(){}
  };
 });
}
async function start(page,prompt){
 await page.locator('#sidebarMultiAi').click();await page.locator('#prompt').fill(prompt);await page.locator('#sendBtn').click();
 await page.waitForFunction(()=>window.mockSocket);
}
async function deliver(page,payload,event){
 await page.evaluate(({payload,event})=>{
  if(event)window.mockSocket.onmessage({data:JSON.stringify(event)});
  window.mockSocket.onmessage({data:JSON.stringify({type:'complete',reply:'Итог',provider:'multi-ai',...payload})});
 },{payload,event});
 await expect(page.locator('#sendBtn')).toHaveAttribute('title','Отправить');
}
test('simple Multi-AI reports one actual Qwen ID and live attribution, no imaginary four agents',async({page})=>{
 await setup(page);
 await expect(page.locator('#multiAiOption small')).toHaveText('Этапы по задаче · субагенты при необходимости');
 await start(page,'Привет');
 const a={id:'qwen',role:'Координатор',provider:'qwen',model:qwen,text:'Итог',privatePayload:'DO_NOT_STORE'};
 await deliver(page,{model:qwen,coordinator:'qwen',optimizer:false,subagents_count:0,agents:[a],rounds:[{name:'Прямой ответ',status:'completed'}]},
  {type:'message',role:'Координатор',agent:'qwen',provider:'qwen',model:qwen,text:'Итог'});
 await expect(page.locator('.sirena-team-provenance')).toHaveText('Multi-AI · Моделей с полным ответом: 1 (по ID)');
 await expect(page.locator('.provider-tag')).toContainText(qwen);
 await page.locator('.message.assistant .avatar').click();
 await expect(page.locator('.sirena-process')).toContainText('Координатор: qwen');
 await expect(page.locator('.sirena-process')).toContainText('Оптимизатор: Не использован');
 await expect(page.locator('.sirena-process')).not.toContainText('агентов');
 await page.getByRole('button',{name:'Подробнее',exact:true}).click();
 await expect(page.locator('.multi-live-entry-title')).toContainText('маршрут qwen · модель '+qwen);
 expect(await page.evaluate(()=>window.socketStarts.length)).toBe(1);
 const stored=await page.evaluate(()=>chats.find(c=>c.id===currentChatId).messages.at(-1));
 expect(stored.agents).toHaveLength(1);
 expect(stored.agents[0]).toMatchObject({provider:'qwen',model:qwen});
 expect(JSON.stringify(stored)).not.toContain('DO_NOT_STORE');
});
test('four role records, two complete model IDs, partial review excluded; provenance survives history',async({page})=>{
 await setup(page);await start(page,'Исправь код проекта');
 await deliver(page,{model:qwen,coordinator:'qwen',optimizer:true,subagents_count:99,agents:[
  {id:'qwen',role:'Планировщик',provider:'qwen',model:qwen,text:'План'},
  {id:'nemotron',role:'Разработчик',provider:'nemotron',model:nemotron,text:'Код'},
  {id:'muse',role:'Проверка',provider:'muse',model:lightning,text:'Обрезано',incomplete:true},
  {id:'qwen',role:'Итог',provider:'qwen',model:qwen,text:'Итог',unrelated:'DO_NOT_STORE'}
 ],rounds:[{name:'Планирование',status:'completed'},{name:'Основное решение',status:'completed'},{name:'Независимая проверка',status:'failed'},{name:'Доработка',status:'completed'}]});
 await expect(page.locator('.sirena-team-provenance')).toHaveText('Multi-AI · Моделей с полным ответом: 2 (по ID) · частичных: 1');
 await page.locator('.message.assistant .avatar').click();
 const process=page.locator('.sirena-process');
 await expect(process).toContainText('Независимая проверка — частичный');
 await expect(process).toContainText('Частичный ответ · маршрут muse · модель '+lightning);
 await expect(process).not.toContainText('99 вызвано');
 await expect(process).not.toContainText('этап выполнен');
 const stored=await page.evaluate(()=>chats.find(c=>c.id===currentChatId).messages.at(-1));
 expect(stored.agents[2]).toMatchObject({provider:'muse',model:lightning,incomplete:true});
 expect(stored.rounds[2]).toEqual({name:'Независимая проверка',status:'failed'});
 expect(JSON.stringify(stored)).not.toContain('DO_NOT_STORE');
 await page.evaluate(()=>openChat(currentChatId));
 await expect(page.locator('.sirena-team-provenance')).toHaveText('Multi-AI · Моделей с полным ответом: 2 (по ID) · частичных: 1');
 await page.locator('.message.assistant .avatar').click();
 await expect(page.locator('.sirena-process')).toContainText('Независимая проверка — частичный');
});
test('old, malformed, missing or error metadata stays honest and readable, explicit null coordinator not Qwen',async({page})=>{
 await setup(page);
 await page.evaluate(()=>{
  addMessage('user','old request');
  addMessage('assistant','Старый ответ',true,{provider:'multi-ai',agents:[null,{id:'qwen',text:'old'},{id:'nemotron',error:'timeout'}],rounds:[null,{name:'Старый этап'}]});
  addMessage('assistant','Частичный итог',true,{provider:'multi-ai',coordinator:null,incomplete:true,agents:[{id:'muse',provider:'muse',model:'nvidia/muse',text:'text',incomplete:true}],rounds:[{name:'Итог координатора',status:'failed'}]});
 });
 const rows=page.locator('.message.assistant');
 await expect(rows.nth(0)).toContainText('Старый ответ');
 await rows.nth(0).locator('.avatar').click();
 await expect(rows.nth(0).locator('.sirena-process')).toContainText('Координатор: Не указан');
 await expect(rows.nth(0).locator('.sirena-process')).toContainText('Оптимизатор: Не указан');
 await expect(rows.nth(0).locator('.sirena-process')).toContainText('Старый этап — статус не указан');
 await expect(rows.nth(0).locator('.sirena-team-provenance')).toContainText('ошибок: 1 · без точных данных: 1');
 await expect(rows.nth(0).locator('.provider-tag')).toContainText('модель итога не указана');
 await rows.nth(1).locator('.avatar').click();
 await expect(rows.nth(1).locator('.sirena-process')).toContainText('Координатор: Итог координатора недоступен');
 await expect(rows.nth(1).locator('.provider-tag')).toContainText('ответ не завершён');
 await expect(rows.nth(1).locator('.sirena-team-provenance')).toContainText('частичных: 1');
 expect(await page.evaluate(()=>window.socketStarts.length)).toBe(0);
});
