import { test, expect, devices, type Page } from '@playwright/test';
import fs from 'node:fs/promises';
import { rhythmTap } from './rhythm-driver';

async function openTrail(page: Page, lang = 'en'): Promise<void> {
  await page.addInitScript(() => {
    if (!localStorage.getItem('khadok.street-checkpoint.v1')) localStorage.setItem('khadok.street-checkpoint.v1', JSON.stringify({tile:{x:78,y:13},fish:[0,1],helpedLocalCat:true,solvedRhythm:false}));
  });
  await page.goto('/?renderer=canvas&lang='+lang);
  await page.locator('.khadok-menu nav button').nth(1).click();
  await page.waitForFunction(()=>Boolean((window.__DECODIFY__?.scene.getScene('Khadok') as any)?.player?.body.blocked.down));
  await page.keyboard.down('ArrowRight');
  await page.waitForFunction(()=>{const s=window.__DECODIFY__!.scene.getScene('Khadok') as any;if(s.player.x<2650)return false;window.dispatchEvent(new KeyboardEvent('keyup',{code:'ArrowRight'}));return true;});
  await page.keyboard.up('ArrowRight');await page.keyboard.press('e');
  await page.locator('.khadok-panel .khadok-actions button').first().click();
  await expect(page.locator('.khadok-sound-trail')).toBeVisible();
}

test('sound trail supports keyboard-only objects and explicit next steps without hidden clocks', async ({page})=>{
  const errors:string[]=[];page.on('pageerror', e=>errors.push(e.message));
  await openTrail(page);
  await page.keyboard.press('Enter'); // focused practice button, one DOM action
  await expect(page.locator('.khadok-kanamachhi')).toHaveAttribute('data-phase','input',{timeout:10000});
  await page.keyboard.press('2',{delay:70});
  await expect(page.locator('.khadok-trail-feedback')).toContainText('wrong stall');
  await page.keyboard.press('1',{delay:70});
  await expect(page.getByRole('button',{name:'Next latch — listen'})).toBeFocused();
  await page.waitForTimeout(700);
  await expect(page.getByRole('button',{name:'Next latch — listen'})).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('.khadok-kanamachhi')).toHaveAttribute('data-phase','input',{timeout:10000});
  for (const key of ['1','2','3']) await page.keyboard.press(key,{delay:70});
  await expect(page.locator('.khadok-trail-feedback')).toContainText('Latch open');
  expect(await page.evaluate(()=>{const s=window.__DECODIFY__!.scene.getScene('Khadok') as any;return [s.rhythm.round,s.rhythm.hits];})).toEqual([1,0]);
  // Revisit the same DOM event to cover a queued-event replay across a UI change.
  await page.evaluate(() => {
    const event = new KeyboardEvent('keydown', {code:'Escape',key:'Escape',keyCode:27,which:27});
    (window as any).__trailExitEvent = event;
    window.dispatchEvent(event);
  });
  await expect(page.locator('.khadok-panel')).toBeHidden();
  await page.evaluate(() => window.dispatchEvent((window as any).__trailExitEvent));
  await page.keyboard.up('Escape');
  await expect(page.locator('.khadok-panel')).toBeHidden();
  expect(errors).toEqual([]);
});

test('Saiful conversations pause and resume their line, then release walking and jumping after the reward', async ({page})=>{
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  await openTrail(page);
  await page.keyboard.press('Escape');
  await page.keyboard.press('e');
  const greeting=page.getByRole('dialog').getByText('Mimo! Want me to open the shutter?',{exact:false});
  await expect(greeting).toBeVisible();
  await page.keyboard.press('p');
  await expect(page.getByRole('heading',{name:'Paused',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Settings',exact:true}).click();
  await page.getByRole('slider').first().focus();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('heading',{name:'Paused',exact:true})).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(greeting).toBeVisible();
  await page.getByRole('button',{name:'Play Kanamachhi with Saiful',exact:true}).click();
  for(let i=0;i<13;i++)await rhythmTap(page);
  await expect(page.getByText('You’re a pro! The shutter’s open.',{exact:false})).toBeVisible();
  await page.keyboard.press('p');
  await expect(page.getByRole('heading',{name:'Paused',exact:true})).toBeVisible();
  await page.keyboard.press('p');
  await page.getByRole('button',{name:'Return to street',exact:true}).click();
  await expect(page.locator('.khadok-panel')).toBeHidden();
  const before=await page.evaluate(()=>(window.__DECODIFY__!.scene.getScene('Khadok') as any).player.x);
  await page.keyboard.down('ArrowRight');
  await page.waitForFunction(x=>(window.__DECODIFY__!.scene.getScene('Khadok') as any).player.x>x+35,before);
  await page.keyboard.up('ArrowRight');
  await page.keyboard.press('Space');
  await page.waitForFunction(()=>(window.__DECODIFY__!.scene.getScene('Khadok') as any).player.body.velocity.y<0);
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('khadok.street-checkpoint.v1')!));
  expect(saved.solvedRhythm).toBe(true);expect(saved.fish).toEqual([0,1]);
  expect(errors).toEqual([]);
});

test('partly solved legacy checkpoint can reopen and finish the replacement without losing collectibles', async ({page})=>{
  await page.addInitScript(()=>{
    if (!localStorage.getItem('khadok.street-checkpoint.v1')) localStorage.setItem('khadok.street-checkpoint.v1',JSON.stringify({tile:{x:78,y:13},fish:[0,1],helpedLocalCat:true,solvedRhythm:false,rhythm:{round:1,hits:2,misses:1,assisted:true}}));
  });
  await openTrail(page);
  await expect(page.getByRole('button',{name:'Tie the gamchha — listen again'})).toBeVisible();
  await page.getByRole('button',{name:'Tie the gamchha — listen again'}).click();
  await expect(page.locator('[aria-current="step"]')).toHaveAttribute('data-sound','bell');
  await page.getByRole('button',{name:'Return to street'}).click();
  await page.reload();await page.locator('.khadok-menu nav button').nth(1).click();
  await page.waitForFunction(()=>Boolean((window.__DECODIFY__?.scene.getScene('Khadok') as any)?.player?.body.blocked.down));
  await page.keyboard.down('ArrowRight');
  await page.waitForFunction(()=>{const s=window.__DECODIFY__!.scene.getScene('Khadok') as any;if(s.player.x<2650)return false;window.dispatchEvent(new KeyboardEvent('keyup',{code:'ArrowRight'}));return true;});
  await page.keyboard.up('ArrowRight');await page.keyboard.press('e');
  await page.getByRole('button',{name:'Play Kanamachhi with Saiful'}).click();
  await page.getByRole('button',{name:'Tie the gamchha — listen again'}).click();
  for(let i=0;i<7;i++)await rhythmTap(page);
  await expect(page.getByText('You’re a pro! The shutter’s open.')).toBeVisible();
  expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('khadok.street-checkpoint.v1')!))).toMatchObject({fish:[0,1],helpedLocalCat:true,solvedRhythm:true});
});

test('mobile Bangla sound trail finishes through touch, scrolls safely and restores walking', async ({browser})=>{
  const context=await browser.newContext({...devices['Pixel 7'],reducedMotion:'reduce'}),page=await context.newPage();
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  await openTrail(page,'bn');
  await page.locator('.khadok-trail-next').tap();
  await page.locator('button[data-sound="bell"]').tap();
  await expect(page.locator('.khadok-trail-feedback')).toContainText('ঠিক ছোঁয়াগুলো রাখা আছে');
  await page.locator('button[data-sound="tin"]').tap();
  await page.locator('.khadok-trail-next').tap();
  await fs.mkdir('docs/khadok/sound-trail-qa',{recursive:true});
  await page.screenshot({path:'docs/khadok/sound-trail-qa/mobile-bangla.png'});
  for(let i=0;i<12;i++){
    if(await page.locator('.khadok-trail-next').isVisible())await page.locator('.khadok-trail-next').tap();
    const sound=await page.locator('[aria-current="step"]').getAttribute('data-sound');
    const button=page.locator(`button[data-sound="${sound}"]`);
    expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await button.tap();
  }
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBe(0);
  await page.locator('.khadok-panel .khadok-actions button').first().tap();
  await expect(page.locator('.khadok-panel')).toBeHidden();
  const before=await page.evaluate(()=>(window.__DECODIFY__!.scene.getScene('Khadok') as any).player.x);
  const right=page.locator('.khadok-touch button').nth(1),box=(await right.boundingBox())!;
  const cdp=await context.newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:box.x+box.width/2,y:box.y+box.height/2}]});
  await page.waitForFunction(x=>(window.__DECODIFY__!.scene.getScene('Khadok') as any).player.x>x+20,before);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  expect(errors).toEqual([]);await context.close();
});
