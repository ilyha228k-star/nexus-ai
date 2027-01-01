const {test,expect}=require('@playwright/test');

test('provider and effort pickers close immediately and reopen on rapid toggles',async({page})=>{
 await page.route('https://**',route=>route.abort());
 await page.goto('/');
 for(const kind of ['provider','thinking']){
   const actual=await page.evaluate(kind=>{
     const trigger=document.getElementById(kind+'Trigger'), menu=document.getElementById(kind+'Menu');
     const observed=[];
     for(let i=0;i<4;i++){trigger.click();observed.push(menu.hidden);}
     return observed;
   },kind);
   expect(actual).toEqual([false,true,false,true]);
   const trigger=page.locator('#'+kind+'Trigger');
   await trigger.click();
   await expect(trigger).toHaveAttribute('aria-expanded','true');
   await page.keyboard.press('Escape');
   await expect(page.locator('#'+kind+'Menu')).toBeHidden();
   await expect(trigger).toHaveAttribute('aria-expanded','false');
   await expect(trigger).toBeFocused();
 }
});
