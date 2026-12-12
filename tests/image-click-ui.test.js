import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createRequire} from 'node:module';
import {homedir} from 'node:os';
const require=createRequire(import.meta.url);
const fixturePNG=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aL1sAAAAASUVORK5CYII=','base64');

test('chat images show tools first, enlarge on a later single click, and preserve reroll gestures on ST and TT',{timeout:60000},async()=>{
 const {chromium}=require(process.env.MIAO_PLAYWRIGHT_MODULE||`${homedir()}/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright`);
 const server=spawn(process.execPath,['tests/preview-server.mjs'],{env:{...process.env,MIAO_PREVIEW_PORT:'0'},stdio:['ignore','pipe','pipe']});let browser;
 try{
  const url=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('预览启动超时')),10000);server.stdout.on('data',data=>{const match=String(data).match(/http:\/\/[^\s]+/);if(match){clearTimeout(timer);resolve(match[0]);}});server.on('exit',()=>{clearTimeout(timer);reject(Error('预览启动失败'));});});
  browser=await chromium.launch({channel:process.env.MIAO_BROWSER_CHANNEL||'chrome',headless:true});
  for(const tt of [false,true]){
   const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});page.setDefaultTimeout(6000);const errors=[];page.on('pageerror',error=>errors.push(error.message));
   await page.goto(url+'/?settings-smoke&manual-delete'+(tt?'&tt':''));await page.locator('#miao-nai-menu').waitFor();
   if(tt){
    await page.route('**/fixture-nai.zip',route=>route.fulfill({contentType:'image/png',body:fixturePNG}));
    await page.locator('#miao-nai-menu').tap();await page.locator('.miao-overview').getByRole('button',{name:'生成',exact:true}).tap();
    await page.locator('.miao-settings input[type=password]').fill('fixture-image-gesture-key-not-real');await page.getByRole('button',{name:'保存密钥',exact:true}).tap();
    await page.waitForFunction(()=>!!window.preview.settings.keyHash);await page.getByRole('button',{name:'关闭设置',exact:true}).tap();
   }
   const image=page.locator('.miao-image-card>img'),tools=page.locator('.miao-image-tools'),viewer=page.locator('.miao-image-viewer');
   await image.tap();await tools.waitFor({state:'visible'});assert.equal(await viewer.count(),0,'first tap must only reveal tools');
   await image.tap();await viewer.waitFor();assert.equal(await page.evaluate(()=>window.preview.calls.length),0,'enlarging must not generate');
   await viewer.locator(':scope>img').tap();await page.getByRole('button',{name:'关闭预览',exact:true}).tap();await viewer.waitFor({state:'detached'});
   // Closing the viewer is an outside click: the next tap must show tools again.
   await image.tap();await tools.waitFor({state:'visible'});assert.equal(await viewer.count(),0);
   await image.press('Enter');await viewer.waitFor();await viewer.locator(':scope>img').tap();await page.getByRole('button',{name:'关闭预览',exact:true}).tap();await viewer.waitFor({state:'detached'});
   // An outside click must cancel a pending single-click action as well.
   await image.tap();await page.locator('#report').tap();await page.waitForTimeout(450);assert.equal(await tools.isVisible(),false);assert.equal(await viewer.count(),0);
   await page.evaluate(()=>{
    const p=window.preview,message=p.chat[0];
    message.swipes=[message.mes,'image###other swipe###'];
    message.miao_nai_image_swipes[1]={'body:0:other swipe':{url:'/fixture-image/square.svg'}};
    p.originalSaveChat=p.context.saveChat;
    p.foldSaves=0;
    p.context.saveChat=async()=>{
     p.foldedSnapshot=JSON.stringify(message);
     if(++p.foldSaves===1)await new Promise(resolve=>p.releaseFoldSave=resolve);
    };
   });
   await image.tap();await tools.getByRole('button',{name:'收起图片',exact:true}).click();
   const expand=page.getByRole('button',{name:'展开图片',exact:true});
   await expand.waitFor();
   assert.equal(await expand.getAttribute('aria-expanded'),'false');
   const hitTarget=await expand.boundingBox(),chip=await expand.locator('.miao-image-expand-chip').boundingBox();
   assert.ok(hitTarget.height>=44&&chip.height<hitTarget.height&&hitTarget.width<140,'compact disclosure keeps a full mobile hit target');
   assert.equal(await image.count(),0,'a folded card must not load an image element');
   await page.waitForFunction(()=>typeof window.preview.releaseFoldSave==='function');
   await expand.press('Enter');
   await image.waitFor();
   assert.equal(await page.evaluate(()=>window.preview.foldSaves),1,'expanding must not wait for the previous save');
   assert.equal(await viewer.count(),0);
   await page.evaluate(()=>window.preview.releaseFoldSave());
   await page.waitForFunction(()=>window.preview.foldSaves===2);
   assert.equal(await page.evaluate(()=>JSON.parse(window.preview.foldedSnapshot).miao_nai_image_swipes[0]['body:0:scene'].collapsed),undefined);
   await image.tap();await tools.getByRole('button',{name:'收起图片',exact:true}).click();
   await expand.waitFor();await page.waitForFunction(()=>window.preview.foldSaves===3);
   const swipeTo=async id=>page.evaluate(async id=>{
    const p=window.preview,message=p.chat[0];
    message.swipe_id=id;message.mes=message.swipes[id];
    document.querySelector('#chat .mes_text').textContent=message.mes;
    await p.emit('MESSAGE_SWIPED',0);
   },id);
   assert.equal(await page.evaluate(()=>JSON.parse(window.preview.foldedSnapshot).miao_nai_image_swipes[0]['body:0:scene'].collapsed),true);
   await swipeTo(1);await image.waitFor();assert.equal(await expand.count(),0);
   await swipeTo(0);await expand.waitFor();
   await page.evaluate(()=>{const p=window.preview;p.context.saveChat=async()=>false;});
   await expand.click();
   if(tt)await page.waitForFunction(()=>window.miaoTestToasts.some(toast=>toast.type==='error'&&toast.message==='图片展开状态保存失败，请重试'));
   else{
    const saveError=page.getByText('图片展开状态保存失败，请重试',{exact:true});
    await saveError.waitFor();
    await page.locator('dialog[open]:has(.miao-error-view) .popup-controls button').click();
   }
   assert.equal(await image.count(),0);
   await page.evaluate(()=>{const p=window.preview;p.context.saveChat=p.originalSaveChat;});
   await expand.focus();await expand.press('Enter');
   await image.waitFor();
   assert.equal(await viewer.count(),0);
   for(const clicks of [2,3]){
    await page.evaluate(async clicks=>{Object.assign(window.preview.settings,{rerollClicks:clicks,cloudQueue:false,eggProfileEnabled:false});await window.preview.emit('MESSAGE_UPDATED',0);},clicks);
    await page.waitForFunction(clicks=>document.querySelector('.miao-image-card>img')?.getAttribute('aria-label').includes((clicks===3?'三':'双')+'击'),clicks);
    const before=await page.evaluate(()=>window.preview.calls.length);
    const savedBefore=clicks===3?await page.evaluate(()=>{
     window.preview.context.saveChat=async()=>false;
     return window.miaoTestToasts.filter(toast=>toast.type==='success'&&toast.message==='生图完成').length;
    }):null;
    // Exercise reroll while tools are already shown; it must not open a viewer.
    await image.tap();await tools.waitFor({state:'visible'});await image.click({clickCount:clicks,delay:50});
    await page.waitForFunction(count=>window.preview.calls.length===count,before+1);await page.waitForTimeout(1100);
    assert.equal(await page.evaluate(()=>window.preview.calls.length),before+1);assert.equal(await viewer.count(),0,'rapid multi-clicks must reroll rather than enlarge');
    if(clicks===3){
     await page.waitForFunction(()=>window.miaoTestToasts.some(toast=>toast.type==='error'&&toast.message.includes('聊天记录保存失败')));
     const [successes,versions]=await page.evaluate(()=>{
      const message=window.preview.chat[0],page=message.miao_nai_image_swipes[0],record=Object.values(page).find(value=>value.versions?.length>=3);
      return [window.miaoTestToasts.filter(toast=>toast.type==='success'&&toast.message==='生图完成').length,record?.versions.length];
     });
     assert.equal(successes,savedBefore);
     assert.equal(versions,3,'keep the generated image available when chat persistence fails');
     const savedVersion=()=>page.evaluate(()=>{
      const message=window.preview.chat[0],slot='body:0:scene';
      return [message.miao_nai_image_swipes[0][slot],message.extra.miao_nai_image['0:'+slot],
       message.swipe_info[0].extra.miao_nai_image['0:'+slot]];
     });
     const previous=await savedVersion();
     if(!await tools.isVisible())await image.press('Enter');
     await tools.getByRole('button',{name:'上一张',exact:true}).click();
     await page.waitForFunction(()=>window.miaoTestToasts.some(t=>t.type==='error'&&t.message==='保存聊天失败'));
     assert.deepEqual(await savedVersion(),previous,'failed navigation restores both selection and image metadata in all mirrors');
    }
    await page.locator('#report').tap();
   }
   assert.deepEqual(errors,[]);await page.close();
  }
 }finally{await browser?.close();server.kill();}
});
