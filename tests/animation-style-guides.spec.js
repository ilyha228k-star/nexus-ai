const {test,expect}=require('@playwright/test');
test.beforeEach(async({page})=>{await page.route('https://**',route=>route.abort());await page.goto('/');});
test('every catalog style has an original distinct compact art guide without changing Auto',async({page})=>{
 const r=await page.evaluate(()=>{const names=SIRENA_CONTENT_FLOW_STYLES.map(x=>x[0]),guides=names.map(sirenaContentStyleGuide);return {count:names.length,guideCount:guides.filter(Boolean).length,distinct:new Set(guides).size,compact:guides.every(g=>g.length<450),auto:sirenaContentStyleGuide('Auto'),unknown:sirenaContentStyleGuide('__proto__'),prompt:buildSirenaContentFlowPrompt({idea:'Идея автора',style:'2D Cartoon Animation',format:'9:16',duration:'15 секунд',voice:false,captions:false})};});
 expect(r).toMatchObject({count:35,guideCount:35,distinct:35,compact:true,auto:'',unknown:''});expect(r.prompt).toContain('Идея автора');expect(r.prompt).toContain('ВИЗУАЛЬНАЯ ИНСТРУКЦИЯ SIRENA');expect(r.prompt).toContain('SVG-контуры');
});
test('inert SVG comments are removed but declarations, active markup and image URLs remain forbidden',async({page})=>{
 const r=await page.evaluate(()=>{const content="<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><!-- body --><circle cx='50' cy='50' r='20' fill='#fff'/></svg>";const sanitized=sanitizeSirenaVectorArt(content);const rejected=['<!DOCTYPE svg [<!ENTITY a SYSTEM "https://example.com">]>'+content,content.replace('<!-- body -->','<script>alert(1)</script>'),content.replace('<!-- body -->',"<image href='https://example.com/test.png'/>")].every(x=>{try{sanitizeSirenaVectorArt(x);return false;}catch(_){return true;}});return {comment:!sanitized.includes('<!--'),rejected};});expect(r).toEqual({comment:true,rejected:true});
});
