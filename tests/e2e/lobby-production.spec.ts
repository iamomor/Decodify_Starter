import {test,expect,devices,type Page} from '@playwright/test';

async function enter(page:Page,checkpoint?:object){
 await page.addInitScript(cp=>{
  if(!localStorage.getItem('khadok.progress.v1'))localStorage.setItem('khadok.progress.v1',JSON.stringify({version:1,chapterOneCleared:true,bestFish:4,story:{helpedLocalCat:true}}));
  if(cp&&!sessionStorage.getItem('seed-production')){localStorage.setItem('khadok.lobby-checkpoint.v1',JSON.stringify(cp));sessionStorage.setItem('seed-production','1');}
 },checkpoint);
 await page.goto('/?renderer=canvas&lang=en');
 await expect(page.locator('.khadok-menu nav button')).toHaveCount(6);
 await expect(page.getByRole('button',{name:/Development only/})).toHaveCount(0);
 await page.getByRole('button',{name:'Continue',exact:true}).click();await page.getByRole('button',{name:'Enter the lobby'}).click();
}
async function move(page:Page,x:number){
 const at=await page.evaluate(()=>(window.__DECODIFY__!.scene.getScene('KhadokLobby') as any).player.x),code=at<x?'ArrowRight':'ArrowLeft';
 await page.keyboard.down(code);await page.waitForFunction(({x,code})=>{const s=window.__DECODIFY__!.scene.getScene('KhadokLobby') as any;if(code==='ArrowRight'?s.player.x<x:s.player.x>x)return false;window.dispatchEvent(new KeyboardEvent('keyup',{code}));return true;},{x,code});await page.keyboard.up(code);
}
async function press(page:Page,key:string){await page.keyboard.press(key,{delay:80});}
async function movementAndJump(page:Page){
 const before=await page.evaluate(()=>(window.__DECODIFY__!.scene.getScene('KhadokLobby') as any).player.x);
 await move(page,before-25);
 await page.waitForFunction(()=>(window.__DECODIFY__!.scene.getScene('KhadokLobby') as any).player.body.blocked.down);
 await page.keyboard.down('Space');await page.waitForFunction(()=> (window.__DECODIFY__!.scene.getScene('KhadokLobby') as any).player.y<410);await page.keyboard.up('Space');
}

test('Darwan challenge Escape, pause/settings hierarchy and rapid interaction always restore controls',async({page})=>{
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await enter(page);await move(page,318);
 await expect(page.locator('.khadok-caption')).toContainText('Take your time, Mimo.');
 await move(page,130);await expect(page.locator('.khadok-caption')).toBeHidden();
 await move(page,318);
 await page.context().setOffline(true); // Loaded chapter interactions need no service/API.
 await press(page,'e');
 await expect(page.getByRole('heading',{name:'Darwan Mama',exact:true})).toBeVisible();
 await page.keyboard.down('e');await page.evaluate(()=>window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyE',key:'e',repeat:true})));await page.keyboard.up('e');
 await press(page,'p');await expect(page.getByRole('heading',{name:'Paused',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Settings',exact:true}).click();
 await page.getByRole('slider',{name:'Music',exact:true}).focus();
 await page.keyboard.press('ArrowRight');
 await page.getByRole('slider',{name:'Music',exact:true}).focus();
 await press(page,'Escape');await expect(page.getByRole('heading',{name:'Paused',exact:true})).toBeVisible();
 await press(page,'Escape');await expect(page.getByRole('heading',{name:'Darwan Mama',exact:true})).toBeVisible();
 await press(page,'Escape');await expect(page.locator('.khadok-panel')).toBeHidden();
 await movementAndJump(page);
 expect(errors).toEqual([]);
});

test('cancelled parcel handling keeps inventory and permits immediate movement and reopening',async({page})=>{
 await enter(page,{version:1,paperwork:true,opened:true,sorted:[0],carried:1,position:{x:1670,y:432}});
 await press(page,'e');await expect(page.getByRole('button',{name:'Cup upright · lid on top'})).toBeVisible();
 await press(page,'p');await page.getByRole('button',{name:'Resume',exact:true}).click();
 await expect(page.getByRole('button',{name:'Cup upright · lid on top'})).toBeVisible();
 await press(page,'Escape');await expect(page.locator('.khadok-panel')).toBeHidden();
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('khadok.lobby-checkpoint.v1')!).carried)).toBe(1);
 await movementAndJump(page);
});

test('checkpoint reload during a form keeps its chapter and saved step without stacked handlers',async({page})=>{
 await enter(page);await move(page,318);await press(page,'e');
 await page.getByRole('button',{name:'Square 4'}).click();
 await press(page,'r');await page.getByRole('button',{name:'Enter the lobby'}).click();
 expect(await page.evaluate(()=>{const s=window.__DECODIFY__!.scene.getScene('KhadokLobby') as any;return [s.puzzles.formStep,s.input.keyboard.listenerCount('keydown-E')];})).toEqual([1,1]);
 await move(page,318);await press(page,'e');
 await expect(page.getByRole('button',{name:'Square 1'})).toBeVisible();
 await page.getByRole('button',{name:'Leave for now'}).click();await movementAndJump(page);
});

test('lobby rendering has stable architecture, scale and occlusion, and restores Chapter 1 resolution',async({page})=>{
 await page.setViewportSize({width:1666,height:940});await enter(page);await move(page,318);
 const data=await page.evaluate(()=>{const s=window.__DECODIFY__!.scene.getScene('KhadokLobby') as any,planters=s.children.list.filter((x:any)=>x.frame?.name==='front-planter');return {canvas:[s.game.canvas.width,s.game.canvas.height],world:[s.cameras.main.width/s.cameras.main.zoom,s.cameras.main.height/s.cameras.main.zoom],npc:s.npcs[0].displayHeight,cat:s.cat.scaleX,master:[s.chamber.frame.width,s.chamber.frame.height],fixed:s.chamber.scrollFactorX,front:s.children.list.filter((x:any)=>x.frame?.name==='counter-front').map((x:any)=>x.depth),humanDepth:s.npcs[0].depth,catDepth:s.cat.depth,maskedPlanters:planters.every((x:any)=>Boolean(x.mask)),renderedPlanters:planters.filter((x:any)=>x.willRender(s.cameras.main)).length,thresholds:s.children.list.filter((x:any)=>x.frame?.name==='threshold-stone').length};});
 expect(data.canvas).toEqual([1920,1080]);expect(data.world).toEqual([960,540]);
 expect(data.npc).toBe(248);expect(data.cat).toBe(.2);expect(data.master).toEqual([2172,724]);expect(data.fixed).toBe(1);
 expect(data.front.length).toBeGreaterThanOrEqual(2);expect(data.front.every((z:number)=>z>data.humanDepth&&z<data.catDepth)).toBe(true);
 expect(data.maskedPlanters).toBe(true);expect(data.renderedPlanters).toBe(1);expect(data.thresholds).toBeGreaterThanOrEqual(1);
 await move(page,620);expect(await page.evaluate(()=>(window.__DECODIFY__!.scene.getScene('KhadokLobby') as any).chamber.x)).toBe(0);
 await press(page,'p');await page.getByRole('button',{name:'Return to main menu'}).click();
 expect(await page.evaluate(()=>[window.__DECODIFY__!.canvas.width,window.__DECODIFY__!.canvas.height])).toEqual([960,540]);
 await page.getByRole('button',{name:'New Game',exact:true}).click();await page.getByRole('button',{name:/Play Chapter 1|Start over/}).click();await page.getByRole('button',{name:'Skip opening'}).click();
 expect(await page.evaluate(()=>(window.__DECODIFY__!.scene.getScene('Khadok') as any).cameras.main.zoom)).toBe(1);
});

test('touch cancellation, safe HUD bounds and orientation resize retain the same logical world',async({browser})=>{
 const context=await browser.newContext(devices['Pixel 7']),page=await context.newPage();
 await enter(page);await move(page,318);await press(page,'e');
 await page.getByRole('button',{name:'Leave for now'}).tap();
 await expect(page.locator('.khadok-panel')).toBeHidden();
 const before=await page.evaluate(()=>(window.__DECODIFY__!.scene.getScene('KhadokLobby') as any).player.x);
 const box=(await page.getByRole('button',{name:'Move left',exact:true}).boundingBox())!,cdp=await context.newCDPSession(page);
 await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:box.x+box.width/2,y:box.y+box.height/2}]});
 await page.waitForFunction(x=>(window.__DECODIFY__!.scene.getScene('KhadokLobby') as any).player.x<x-20,before);
 await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 for(const viewport of [{width:412,height:915},{width:915,height:412}]){
  await page.evaluate(() => document.exitFullscreen().catch(() => {}));
    await page.setViewportSize(viewport);
  await expect.poll(()=>page.evaluate(()=>{const s=window.__DECODIFY__!.scene.getScene('KhadokLobby') as any;return s.cameras.main.width/s.cameras.main.zoom;})).toBe(960);
  expect(await page.evaluate(()=>[...document.querySelectorAll('.khadok-hud button,.khadok-hud p')].filter(x=>x.checkVisibility()).every(x=>{const b=x.getBoundingClientRect();return b.left>=0&&b.right<=innerWidth&&b.top>=0&&b.bottom<=innerHeight;}))).toBe(true);
 }
 await context.close();
});
