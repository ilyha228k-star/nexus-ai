const {test,expect}=require('@playwright/test');
test('generated code remains inert until user opens its local HTML preview; stop removes it',async({page})=>{
 await page.route('https://**',route=>route.abort());
 const remote=[];await page.route('**/artifact-test-external*',route=>{remote.push(route.request().url());return route.fulfill({body:'unexpected'});});
 await page.goto('/');
 await page.evaluate(()=>{
   const target=document.createElement('div');target.id='artifactProbe';document.body.append(target);
   const source='<html><head><meta http-equiv="refresh" content="0;url=/artifact-test-external"></head><body><p id="state">Not run</p><a id="outside" href="/artifact-test-external" ping="/artifact-test-external">External</a><img src="/artifact-test-external"><script>document.getElementById("state").textContent="Script ran";</script></body></html>';
   renderSirenaArtifacts(target,'assistant','```html index.html\n'+source+'\n```');
 });
 const target=page.locator('#artifactProbe'),frame=target.locator('iframe');
 await expect(target.getByText('Скачать ZIP')).toBeVisible();
 await expect(frame).toHaveCount(0);
 await expect(target.getByRole('button',{name:'Запустить предпросмотр'})).toBeVisible();
 expect(remote).toEqual([]);
 await target.getByRole('button',{name:'Запустить предпросмотр'}).click();
 await expect(frame).toHaveAttribute('sandbox','allow-scripts');
 await expect(frame).toHaveAttribute('referrerpolicy','no-referrer');
 const inside=target.frameLocator('iframe');
 await expect(inside.locator('#state')).toHaveText('Script ran');
 expect(await inside.locator('#outside').getAttribute('href')).toBeNull();
 expect(remote).toEqual([]);
 await target.getByRole('button',{name:'Остановить предпросмотр'}).click();
 await expect(frame).toHaveCount(0);
 await expect(target.getByRole('button',{name:'Запустить предпросмотр'})).toBeFocused();
});
