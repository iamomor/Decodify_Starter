import {test,expect,devices} from '@playwright/test';
import fs from 'node:fs/promises';

async function enter(page:any){
 await page.addInitScript(()=>localStorage.setItem('khadok.progress.v1',JSON.stringify({version:1,chapterOneCleared:true,bestFish:3,story:{helpedLocalCat:true}})));
 await page.goto('/?renderer=canvas&lang=en');await page.getByRole('button',{name:'Continue',exact:true}).click();
 await page.getByRole('button',{name:'Enter the lobby',exact:true}).click();
}
async function right(page:any,x:number){await page.keyboard.down('ArrowRight');await page.waitForFunction((target:number)=>{const s=(window as any).__DECODIFY__.scene.getScene('KhadokLobby');if(s.player.x<target)return false;window.dispatchEvent(new KeyboardEvent('keyup',{code:'ArrowRight'}));return true;},x);await page.keyboard.up('ArrowRight');}

test('arrival is one-way under held movement, jumping and reload; hopscotch opens the bell route',async({page})=>{
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));await enter(page);
 await page.keyboard.down('ArrowLeft');await page.waitForTimeout(2500);
 await page.keyboard.down('Space');await page.waitForTimeout(700);await page.keyboard.up('Space');await page.keyboard.up('ArrowLeft');
 const state=await page.evaluate(()=>{const s=(window as any).__DECODIFY__.scene.getScene('KhadokLobby');return {x:s.player.x,left:s.player.body.left,chapter:s.scene.key,visible:s.cat.visible};});
 expect(state.left).toBeGreaterThanOrEqual(68);expect(state.x).toBeLessThan(125);expect(state.chapter).toBe('KhadokLobby');expect(state.visible).toBe(true);
 await right(page,318);await page.keyboard.press('e');
 await expect(page.getByRole('group',{name:'Mama’s chalk hopscotch'})).toBeVisible();
 await page.getByRole('button',{name:'Square 2',exact:true}).click();await page.getByRole('button',{name:'Try again',exact:true}).click();
 await page.getByRole('button',{name:'Square 4',exact:true}).click();
 await page.keyboard.press('Escape');await page.keyboard.press('r');
 await page.getByRole('button',{name:'Enter the lobby',exact:true}).click();
 await right(page,318);await page.keyboard.press('e');await expect(page.getByRole('button',{name:'Square 1',exact:true})).toHaveAttribute('data-target','true');
 await page.getByRole('button',{name:'Square 1',exact:true}).click();await page.getByRole('button',{name:'Continue',exact:true}).click();
 await right(page,662);await page.keyboard.press('e');
 await expect(page.getByText('The sorting room is open.',{exact:false})).toBeVisible();
 await page.reload();await page.getByRole('button',{name:'Continue',exact:true}).click();await page.getByRole('button',{name:'Enter the lobby',exact:true}).click();
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('khadok.lobby-checkpoint.v1')!))).toMatchObject({paperwork:true,opened:true});
 expect(errors).toEqual([]);
});

test('mobile chalk board has clear targets, touch-sized cells and safe portrait/landscape layouts',async({browser})=>{
 const context=await browser.newContext({...devices['Pixel 7']}),page=await context.newPage();
 try{await enter(page);await right(page,318);await page.keyboard.press('e');
 await fs.mkdir('docs/khadok/homely-qa',{recursive:true});
 for(const [name,viewport]of [['portrait',{width:412,height:839}],['landscape',{width:915,height:412}]]as const){
 await page.evaluate(() => document.exitFullscreen().catch(() => {}));
    await page.setViewportSize(viewport);await page.screenshot({path:`docs/khadok/homely-qa/${name}-hopscotch.png`});
 const buttons=page.locator('.khadok-hopscotch-cells button');await expect(buttons).toHaveCount(6);
 for(const button of await buttons.all())expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBe(0);
 }
 await page.getByRole('button',{name:'Square 4',exact:true}).tap();await page.getByRole('button',{name:'Square 1',exact:true}).tap();
 await page.getByRole('button',{name:'Continue',exact:true}).tap();await expect(page.locator('.khadok-panel')).toBeHidden();
 }finally{await context.close();}
});
