const {test,expect}=require('@playwright/test');
test('approved quick-start examples select matching technical styles without submitting',async({page})=>{
 await page.route('https://**',route=>route.abort());
 let sends=0;page.on('request',r=>{if(/\/chat(-stream)?$/.test(new URL(r.url()).pathname)&&r.method()==='POST')sends++});
 await page.goto('/');
 await page.locator('[data-view="animationsView"]').click();
 const styles=['3D Explainer','2D Cartoon Animation','Roblox Story Shorts','Kinetic Typography'];
 const cards=page.locator('[data-anim-style]');
 await expect(cards).toHaveCount(styles.length);
 for(let i=0;i<styles.length;i++){
  // A deliberate new example requires an empty composer. A stored draft
  // cannot be silently replaced by another quick-start click.
  if(i){
   const draft=await page.locator('#cfPrompt').inputValue();
   await cards.nth(i).click();
   await expect(page.locator('#cfPrompt')).toHaveValue(draft);
   await expect(page.locator('#cfSelectedText')).toHaveText('Стиль: '+styles[i-1]);
   await page.locator('#cfPrompt').fill('');
  }
  const exact=await cards.nth(i).getAttribute('data-anim-suggest');
  await cards.nth(i).click();
  await expect(page.locator('#cfSelectedText')).toHaveText('Стиль: '+styles[i]);
  await expect(page.locator('#cfPrompt')).toHaveValue(exact);
  await expect(page.locator('#cfPrompt')).toBeFocused();
 }
 expect(sends).toBe(0);
 await expect(page.locator('#cfStyleButtonLabel')).toHaveText('Kinetic Typography');
});
