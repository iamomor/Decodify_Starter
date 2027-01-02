import {test,expect,devices,type Page} from '@playwright/test';
import {playShaon,bossState} from './shaon-driver';
const url='/?'+(process.env.DECODIFY_E2E_CANVAS==='1'?'renderer=canvas&':'')+'lang=en';
async function enter(page:Page,{hp=6,lives=3,fish=5,x=1950,stage=7,oldFlags=false}:{hp?:number,lives?:number,fish?:number,x?:number,stage?:number,oldFlags?:boolean}={}){
 await page.addInitScript(({hp,lives,fish,x,stage,oldFlags})=>{if(sessionStorage.getItem('fish-seed'))return;localStorage.setItem('khadok.progress.v1',JSON.stringify({version:1,chapterOneCleared:true,chapterTwoCleared:true,bestFish:fish,story:{helpedLocalCat:true},stairs:{version:1,stage,slalom:7,bells:2,tokens:0,finalPounce:oldFlags,finalEcho:oldFlags,cooldown:0,lives,position:{x,y:467},...(hp<6?{boss:{hp,started:true,learned:false,defeated:false}}:{})}}));sessionStorage.setItem('fish-seed','1')},{hp,lives,fish,x,stage,oldFlags});
 await page.goto(url);await page.getByRole('button',{name:'Continue',exact:true}).click();await expect(page.locator('.khadok-boss-hud')).toBeVisible();
}
test('summit automatically starts without optional flags, fish win unlocks power only after victory',async({page})=>{
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));await enter(page);
 await expect(page.locator('.khadok-lives svg[data-filled="true"]')).toHaveCount(3);await expect(page.locator('.khadok-earned-fish')).toContainText('5');await expect(page.locator('.khadok-money')).toHaveCount(0);
 expect((await bossState(page)).modal).toBe(false);expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('khadok.progress.v1')!).slidePunch??false)).toBe(false);
 await page.keyboard.down('j');await page.waitForFunction(()=>(window.__DECODIFY__!.scene.getScene('KhadokStairs')as any).encounter.model.hp<=3);await page.keyboard.up('j');
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('khadok.progress.v1')!).slidePunch??false)).toBe(false);expect((await bossState(page)).modal).toBe(false);
 await playShaon(page);await expect(page.getByRole('heading',{name:'Shaon defeated!',exact:true})).toBeVisible();
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('khadok.progress.v1')!))).toMatchObject({slidePunch:true,bestFish:5,chapterThreeCleared:true,stairs:{boss:{hp:0,learned:true,defeated:true}}});
 await page.getByRole('button',{name:'Enter the lift \u00b7 Chapter 4',exact:true}).click();await page.waitForFunction(()=>Boolean((window.__DECODIFY__?.scene.getScene('KhadokLift') as any)?.state?.quiz));
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('khadok.progress.v1')!).lift.stage)).toBe(2); // Step 4: ride begins on entry
 await page.reload();await page.getByRole('button',{name:'Continue',exact:true}).click();await page.waitForFunction(()=>Boolean((window.__DECODIFY__?.scene.getScene('KhadokLift') as any)?.state?.quiz));expect(errors).toEqual([]);
});
test('three actual stone hits show retry and survive reload with movement restored',async({page})=>{
 await enter(page);await expect(page.getByRole('button',{name:'Retry the summit fight'})).toBeVisible({timeout:25000});await expect(page.locator('.khadok-lives svg[data-filled="true"]')).toHaveCount(0);
 await page.reload();await page.getByRole('button',{name:'Continue',exact:true}).click();await expect(page.getByRole('button',{name:'Retry the summit fight'})).toBeVisible();await page.getByRole('button',{name:'Retry the summit fight'}).click();await expect(page.locator('.khadok-lives svg[data-filled="true"]')).toHaveCount(3);
 const x=(await bossState(page)).x;await page.keyboard.down('ArrowRight');await page.waitForFunction(x=>(window.__DECODIFY__!.scene.getScene('KhadokStairs')as any).player.x>x+30,x);await page.keyboard.up('ArrowRight');expect((await bossState(page)).hp).toBe(6);
});
test('mobile fish button recharges, pause freezes combat and damaged save restores automatically',async({browser})=>{
 const c=await browser.newContext({...devices['Pixel 7'],reducedMotion:'reduce'}),page=await c.newPage();try{
 await enter(page,{hp:3});await page.getByRole('button',{name:'Fire fish · J / E',exact:true}).tap();await expect(page.getByRole('button',{name:'Fish returning…',exact:true})).toBeDisabled();
 await page.getByRole('button',{name:'Pause',exact:true}).tap();const v=await bossState(page);await page.waitForTimeout(250);expect((await bossState(page)).clock).toBe(v.clock);expect((await bossState(page)).fire).toBe(v.fire);
 await page.reload();await page.getByRole('button',{name:'Continue',exact:true}).tap();await expect(page.locator('.khadok-boss-hud')).toBeVisible();expect((await bossState(page)).hp).toBeLessThanOrEqual(3);expect((await bossState(page)).learned).toBe(false);expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBe(0);
 const cdp=await c.newCDPSession(page);
 const jump=await page.getByRole('button',{name:'Jump',exact:true}).boundingBox();
 await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:jump!.x+jump!.width/2,y:jump!.y+jump!.height/2}]});
 await page.waitForFunction(()=>(window.__DECODIFY__!.scene.getScene('KhadokStairs')as any).player.y<445);
 await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 const fire=await page.getByRole('button',{name:'Fire fish · J / E',exact:true}).boundingBox();
 await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:fire!.x+fire!.width/2,y:fire!.y+fire!.height/2}]});
 await expect(page.getByRole('heading',{name:'Shaon defeated!',exact:true})).toBeVisible();
 await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cdp.detach();
 }finally{await c.close()}
});
test('zero fish old save has reusable shots and can win without spending collection',async({page})=>{await enter(page,{fish:0,hp:2});await playShaon(page);await expect(page.getByRole('heading',{name:'Shaon defeated!',exact:true})).toBeVisible();expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('khadok.progress.v1')!).bestFish)).toBe(0)});
test('earlier chapter HUD keeps hearts and fish while removing money pickups and balance',async({page})=>{
 await page.addInitScript(()=>localStorage.setItem('khadok.progress.v1',JSON.stringify({version:1,chapterOneCleared:true,chapterTwoCleared:true,bestFish:7,moneyIds:['street:0','lobby:0'],story:{helpedLocalCat:true}})));
 await page.goto(url);await page.getByRole('button',{name:'New Game',exact:true}).click();await page.getByRole('button',{name:'Play Chapter 2',exact:true}).click();await page.getByRole('button',{name:'Enter the lobby'}).click();await expect(page.locator('.khadok-lives svg')).toHaveCount(3);await expect(page.locator('.khadok-earned-fish')).toContainText('7');await expect(page.locator('.khadok-money')).toHaveCount(0);await expect(page.locator('.khadok-mode')).toContainText('Normal');
});
test('legacy ribbon can challenge the automatic fight without granting an early power',async({page})=>{
 await page.addInitScript(()=>{if(sessionStorage.getItem('legacy'))return;localStorage.setItem('khadok.progress.v1',JSON.stringify({version:1,chapterOneCleared:true,chapterTwoCleared:true,chapterThreeCleared:true,bestFish:5,story:{helpedLocalCat:true},stairs:{version:1,stage:8,slalom:7,bells:2,tokens:0,finalPounce:true,finalEcho:true,cooldown:0,position:{x:1740,y:467}}}));sessionStorage.setItem('legacy','1')});
 await page.goto(url);await page.getByRole('button',{name:'Continue',exact:true}).click();await page.getByRole('button',{name:'Challenge Shaon at the summit'}).click();await expect(page.locator('.khadok-boss-hud')).toBeVisible();expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('khadok.progress.v1')!).slidePunch??false)).toBe(false);
});
