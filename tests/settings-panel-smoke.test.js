import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createRequire} from 'node:module';
import {homedir} from 'node:os';
import {BUNDLED_RESOURCES} from '../src/resources/resources.js';
const require=createRequire(import.meta.url);
async function browserRuntime(){
 try{return require('playwright');}catch{}
 const path=process.env.MIAO_PLAYWRIGHT_MODULE||`${homedir()}/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright`;
 try{return require(path);}catch{throw Error('面板冒烟测试需要现有 Playwright；设置 MIAO_PLAYWRIGHT_MODULE 指向其安装目录');}
}
test('actual extension startup, navigation, resource updates, source rollback and saved settings migration', {timeout:90000},async()=>{
 const {chromium}=await browserRuntime();
 const server=spawn(process.execPath,['tests/preview-server.mjs'],{env:{...process.env,MIAO_PREVIEW_PORT:'0'},stdio:['ignore','pipe','pipe']});
 let browser;
 try{
 const url=await new Promise((resolve,reject)=>{let stderr='';const timer=setTimeout(()=>reject(Error('预览启动超时：'+stderr)),10000);server.stderr.on('data',d=>stderr+=String(d));server.stdout.on('data',d=>{const match=String(d).match(/http:\/\/[^\s]+/);if(match){clearTimeout(timer);resolve(match[0]);}});server.on('exit',()=>{clearTimeout(timer);reject(Error('预览启动失败：'+stderr));});});
 browser=await chromium.launch({channel:process.env.MIAO_BROWSER_CHANNEL||'chrome',headless:true});
 const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.name+': '+e.message));
 await page.addInitScript(()=>window.addEventListener('unhandledrejection',e=>{(window.smokeRejections??=[]).push(String(e.reason));}));
 await page.goto(url+'/?settings-smoke');await page.locator('#miao-nai-menu').waitFor();await page.locator('#miao-nai-menu').click();await page.locator('.miao-settings').waitFor();
 const nav=page.locator('.miao-overview:visible, .miao-tabs:visible');
 for(const label of ['生成','配置','Vibe','资源','图库']){await nav.getByRole('button',{name:label,exact:true}).click();assert.ok(await page.locator('.miao-panel-body').isVisible());}
 await page.evaluate(()=>{
  const p=window.preview,profile=p.settings.profiles[p.settings.active];
  profile.preview={url:'/user/images/miao-nai/sample-1792737847709.png',request:{model:'nai-diffusion-5-curated',width:512,height:512,seed:246813579,variety_boost:false,prompt:'saved sample prompt',negative_prompt:'saved negative'}};
 });
 await page.route('**/sample-1792737847709.png',route=>route.fulfill({status:404}));
 await nav.getByRole('button',{name:'配置',exact:true}).click();
 await page.getByRole('button',{name:'例图参数',exact:true}).click();
 const sample=page.locator('.miao-image-parameters');
 await sample.getByRole('button',{name:'复制参数',exact:true}).waitFor();
 await sample.getByText('saved sample prompt',{exact:true}).waitFor();
 assert.equal(await sample.locator('[data-field=seed]').textContent(),'246813579');
 assert.equal(await sample.locator('[data-field=size]').textContent(),'512 × 512');
 assert.equal(await sample.getByRole('button',{name:'复制参数',exact:true}).isEnabled(),true);
 await page.getByRole('button',{name:'返回配置',exact:true}).click();
 await page.getByRole('button',{name:'例图参数',exact:true}).waitFor();
 assert.equal(await page.evaluate(()=>window.preview.calls.length),0);
 await nav.getByRole('button',{name:'生成',exact:true}).click();
 assert.equal(await page.getByRole('button',{name:'测试生图',exact:true}).count(),1);
 const remember=page.getByRole('checkbox',{name:'记住 Key',exact:true});
 await page.getByLabel('API Key',{exact:true}).fill('fixture-local-key');
 await page.getByRole('button',{name:'保存密钥',exact:true}).click();
 await page.getByText('Key 已就绪',{exact:true}).waitFor();
 const persistent=()=>page.evaluate(async()=>{
  const {createKeyVault}=await import('/scripts/extensions/third-party/test/src/novelai/direct-key.js');
  return (await createKeyVault('miao-preview-user').status()).persistent;
 });
 await remember.check();
 await page.waitForFunction(()=>window.preview.settings.rememberDirectKey===true,null,{timeout:2500});
 assert.equal(await persistent(),true);
 await remember.uncheck();
 await page.waitForFunction(()=>window.preview.settings.rememberDirectKey===false,null,{timeout:2500});
 assert.equal(await persistent(),false);
 assert.deepEqual(await page.getByRole('combobox',{name:'生成模式',exact:true}).locator('option').allTextContents(),
  ['手动生图','回复后自动生图','流式生图']);
 await page.addStyleTag({content:'input[type=checkbox]:checked::before{content:"✓"} input[type=checkbox]:checked::after{content:"✓"}'});
 const favoriteSwitch=page.getByRole('checkbox',{name:'启用收藏提示词',exact:true});
 await favoriteSwitch.check();
 assert.deepEqual(await favoriteSwitch.evaluate(input=>['::before','::after'].map(part=>getComputedStyle(input,part).content)),['none','none']);
 await nav.getByRole('button',{name:'收藏',exact:true}).click();
 await nav.getByRole('button',{name:'资源',exact:true}).click();
 const source=page.getByRole('combobox',{name:'来源',exact:true});
 assert.equal(await source.inputValue(),'builtin');
 assert.deepEqual(await source.locator('option').allTextContents(),['主API（内嵌提示词）','主API（自定义提示词）','副API']);
 assert.deepEqual(await page.locator('.miao-panel-body h3').allTextContents(),['提示词来源','捕捉标签','提示词与正则','基础配置','内嵌提示词选开']);
 assert.equal(await page.getByRole('textbox',{name:'正文图张数',exact:true}).count(),0);
 assert.equal(await page.locator('.miao-prompt-tree').count(),0);
 await page.getByRole('button',{name:'检查资源更新',exact:true}).click();
 await page.getByRole('button',{name:'更新资源',exact:true}).click();
 await page.waitForFunction(revision=>window.preview.settings.resourceRevision===revision,BUNDLED_RESOURCES.revision);
 assert.deepEqual(await page.evaluate(()=>window.preview.worldWrites??[]),[]);
 const start=page.getByRole('textbox',{name:'起始标签',exact:true});
 const persona=page.getByRole('textbox',{name:'人格（setvar）',exact:true});
 await persona.fill('{{user}} FIXTURE_PERSONA');
 await start.fill('custom###');
 await page.evaluate(()=>window.preview.failSettingsSave=true);
 await source.selectOption('secondary');
 const errorPopup=page.locator('dialog[open]:not(.miao-settings-dialog)');
 await errorPopup.waitFor();
 assert.equal(await source.inputValue(),'builtin');
 assert.equal(await page.evaluate(()=>window.preview.settings.startTag),'custom###');
 await page.evaluate(()=>window.preview.failSettingsSave=false);
 await errorPopup.locator('.popup-controls button').click();
 await source.selectOption('secondary');
 await page.getByRole('textbox',{name:'副API 地址',exact:true}).waitFor();
 assert.equal(await page.getByRole('heading',{name:'副 API 出图规则',exact:true}).count(),1);
 assert.equal(await page.getByRole('heading',{name:'内嵌提示词选开',exact:true}).count(),0);
 assert.match(await page.locator('#miao-prompt-source-help').textContent(),/酒馆写完正文后，另一个接口/);
 assert.equal(await page.evaluate(()=>window.preview.settings.tagSource),'secondary');
 assert.equal(await start.inputValue(),'custom###');
 assert.equal(await page.getByRole('button',{name:'保存酒馆宏',exact:true}).count(),0);
 const secondaryUrl=page.getByRole('textbox',{name:'副API 地址',exact:true});
 await secondaryUrl.fill('https://example.invalid/v1/chat/completions');
 await source.selectOption('builtin');
 await persona.waitFor();
 assert.equal(await page.evaluate(()=>window.preview.settings.secondaryTagAPI?.url),undefined);
 await source.selectOption('secondary');
 await secondaryUrl.waitFor();
 assert.equal(await secondaryUrl.inputValue(),'https://example.invalid/v1/chat/completions');
 await nav.getByRole('button',{name:'生成',exact:true}).click();
 assert.deepEqual(await page.getByRole('combobox',{name:'生成模式',exact:true}).locator('option').allTextContents(),
  ['手动生图','回复后自动生图']);
 assert.ok(await page.getByText(/三击悬浮球.*再点「生成插图」/).isVisible());
 await nav.getByRole('button',{name:'资源',exact:true}).click();
 const customWorld='自定义绘图书';
 await page.evaluate(async name=>{
  window.preview.worlds[name]={entries:{0:{uid:0,comment:'自定义绘图',content:'CUSTOM_WORLD_FIXTURE',constant:true}}};
  await (await import('/scripts/world-info.js')).updateWorldInfoList();
 },customWorld);
 await source.selectOption('custom');
 await page.getByRole('combobox',{name:'绘图世界书',exact:true}).selectOption(customWorld);
 await page.waitForFunction(name=>window.preview.settings.customDrawingWorld===name,customWorld);
 const inject=()=>page.evaluate(async()=>{
  const globalLore=[{world:'背景书',comment:'背景',content:'KEEP_LORE'}];
  await window.preview.emit('WORLDINFO_ENTRIES_LOADED',{globalLore,characterLore:[],chatLore:[],personaLore:[]});
  return globalLore;
 });
 assert.deepEqual((await inject()).map(entry=>entry.content),['KEEP_LORE','CUSTOM_WORLD_FIXTURE']);
 await source.selectOption('secondary');
 await page.getByRole('textbox',{name:'副API 地址',exact:true}).waitFor();
 assert.deepEqual((await inject()).map(entry=>entry.content),['KEEP_LORE']);
 await source.selectOption('builtin');
 await persona.waitFor();
 const frameStates=[];
 for(const autoSize of [false,true,false]){
  await page.evaluate(value=>{const p=window.preview;p.settings.profiles[p.settings.active].autoSize=value;},autoSize);
  const lore=await inject(),main=lore.find(entry=>entry.comment==='主体').content;
  assert.match(main,/FIXTURE_PERSONA/);
  assert.match(main,/custom###/);
  frameStates.push(main.includes('[[miao-size:landscape]]'));
 }
 assert.deepEqual(frameStates,[false,true,false]);
 assert.deepEqual(await page.evaluate(()=>window.preview.worldInfo.globalSelect),[]);
 assert.equal(await persona.inputValue(),'{{user}} FIXTURE_PERSONA');
 assert.equal(await start.inputValue(),'custom###');
 assert.equal(await page.evaluate(()=>window.preview.injections),undefined);
 assert.deepEqual(await page.evaluate(()=>window.smokeRejections??[]),[]);
 assert.equal(await page.evaluate(()=>window.preview.calls.length),0);
 for(const [host,variant] of [['','prompt-v1=custom'],['','prompt-v1=external'],['&tt','prompt-v2=partial'],['','prompt-v2=save-fail']]){
  const historical=await browser.newPage({viewport:{width:390,height:820}});
  historical.on('pageerror',error=>errors.push(variant+': '+error.message));
  await historical.goto(url+'/?settings-smoke&'+variant+host);
  await historical.locator('#miao-nai-menu').click();
  await historical.locator('.miao-overview:visible, .miao-tabs:visible').getByRole('button',{name:'资源',exact:true}).click();
  assert.equal(await historical.getByRole('combobox',{name:'来源',exact:true}).inputValue(),'builtin');
  assert.equal(await historical.locator('.miao-prompt-tree').count(),0);
  assert.equal(await historical.evaluate(()=>window.preview.injections),undefined);
  const config=await historical.evaluate(()=>window.preview.settings.promptConfig);
  assert.equal(config.mode,'external');
  if(variant.startsWith('prompt-v1')){
   if(variant.endsWith('custom'))assert.equal(config.overrides.main,'V1_CUSTOM_WHOLE_BODY {{user}}');
   else assert.equal(config.legacyBackup.config.fixed.人格,'V1_FIXTURE');
  }else{
   assert.deepEqual(config.params,{persona:'V2_FIXTURE',count:'3',eggMarker:'/fixture_marker',target:'User'});
   assert.equal(config.textOverridesById.composition.body,'V2_KEPT_COMPOSITION');
  }
  if(variant.endsWith('save-fail')){
   assert.ok(await historical.evaluate(()=>window.miaoTestToasts.some(n=>n.message.includes('迁移或保存失败'))));
   await historical.evaluate(()=>window.preview.failSettingsSave=false);
  }
  await historical.getByRole('combobox',{name:'来源',exact:true}).selectOption('custom');
  await historical.getByText('兼容预设出图规则',{exact:true}).click();
  if(variant.startsWith('prompt-v2'))assert.equal(await historical.getByRole('switch',{name:'启用彩蛋任务',exact:true}).isChecked(),false);
  const count=historical.getByRole('textbox',{name:'正文图张数',exact:true});
  await count.fill('4~6');await count.blur();
  await historical.waitForFunction(()=>{const config=JSON.parse(sessionStorage.getItem('miao-preview-prompt-state'));return (config?.params?.count??config?.fixed?.张数)==='4~6';});
  await historical.reload();
  await historical.evaluate(()=>window.preview.failSettingsSave=false);
  await historical.locator('#miao-nai-menu').click();
  await historical.locator('.miao-overview:visible, .miao-tabs:visible').getByRole('button',{name:'资源',exact:true}).click();
  await historical.getByRole('combobox',{name:'来源',exact:true}).selectOption('custom');
  await historical.getByText('兼容预设出图规则',{exact:true}).click();
  assert.equal(await count.inputValue(),'4~6');
  assert.equal(await historical.evaluate(()=>window.preview.injections),undefined);
  assert.equal(await historical.evaluate(()=>window.preview.calls.length),0);
  await historical.close();
 }

 assert.deepEqual(errors,[]);
 }finally{await browser?.close();server.kill();}
});

test('external preset output generates from its chat cards through a custom NovelAI endpoint', {timeout:40000}, async()=>{
 const {chromium}=await browserRuntime();
 const server=spawn(process.execPath,['tests/preview-server.mjs'],{env:{...process.env,MIAO_PREVIEW_PORT:'0'},stdio:['ignore','pipe','pipe']});
 let browser;
 try{
  const url=await new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>reject(Error('预览启动超时')),10000);
   server.stdout.on('data',data=>{const match=String(data).match(/http:\/\/[^\s]+/);if(match){clearTimeout(timer);resolve(match[0]);}});
   server.on('exit',()=>{clearTimeout(timer);reject(Error('预览启动失败'));});
  });
  browser=await chromium.launch({channel:process.env.MIAO_BROWSER_CHANNEL||'chrome',headless:true});
  const endpoint='https://image-fixture.invalid/custom/generate';
  for(const tt of ['', '&tt']){
   const page=await browser.newPage(),sent=[],errors=[];
   page.on('pageerror',error=>errors.push(error.message));
   await page.route(endpoint,async route=>{
    if(route.request().method()==='POST')sent.push(route.request().postDataJSON());
    await route.fulfill({status:200,headers:{'access-control-allow-origin':'*','access-control-allow-methods':'POST, OPTIONS','access-control-allow-headers':'authorization, content-type','content-type':'image/png'},body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aL1sAAAAASUVORK5CYII=','base64')});
   });
   await page.goto(url+'/?settings-smoke'+tt);
   await page.locator('#miao-nai-menu').click();
   await page.locator('.miao-overview:visible, .miao-tabs:visible').getByRole('button',{name:'资源',exact:true}).click();
   assert.equal(await page.getByRole('combobox',{name:'来源',exact:true}).inputValue(),'builtin');
   await page.locator('.miao-overview:visible, .miao-tabs:visible').getByRole('button',{name:'生成',exact:true}).click();
   await page.getByRole('combobox',{name:'连接方式',exact:true}).selectOption('custom');
   await page.getByRole('textbox',{name:'自定义 API 地址',exact:true}).fill(endpoint);
   await page.getByRole('combobox',{name:'生图 URL 处理',exact:true}).selectOption('exact');
   await page.getByRole('combobox',{name:'Vibe 在线编码地址',exact:true}).selectOption('disabled');
   await page.locator('input[type=password]').fill('fixture-key-not-real');
   await page.getByRole('checkbox',{name:'记住 Key',exact:true}).check();
   await page.getByRole('button',{name:'保存自定义连接',exact:true}).click();
   await page.waitForFunction(()=>!!window.preview.settings.customKeyHash);
   assert.equal(await page.evaluate(async()=>{
    const {createKeyVault}=await import('/scripts/extensions/third-party/test/src/novelai/direct-key.js');
    const vault=createKeyVault(JSON.stringify(['miao-preview-user','custom-novelai']));
    return (await vault.status()).persistent;
   }),true);
   await page.getByRole('button',{name:'关闭设置',exact:true}).click();

   await page.evaluate(async()=>{
    const p=window.preview;
    Object.assign(p.settings,{mode:'manual',cloudQueue:false,eggProfileEnabled:false});
    const mes='<thinking>image###planning sample###</thinking><images><image>regex:fixture quote\n<font>Fixture title</font><Tag_think>image###draft sample###</Tag_think>image###Scene Composition: quiet park; Character 1 Prompt: red coat |centers:B4; Character 1 UC: scarf;###</image></images>';
    p.chat.splice(0,p.chat.length,{name:'External preset fixture',mes});
    document.getElementById('chat').innerHTML='<div class="mes" mesid="0"><div class="mes_text">'+mes+'</div></div>';
    await p.emit('CHAT_CHANGED');
   });
   const card=page.locator('#chat .miao-image-card');
   await card.getByRole('button',{name:'生成插图',exact:true}).click();
   await card.locator(':scope>img').waitFor();
   assert.equal(await card.count(),1);
   assert.equal(sent.length,1);
   assert.match(sent[0].input,/quiet park/);
   assert.doesNotMatch(sent[0].input,/regex:|Character|draft sample|red coat/);
   assert.deepEqual(sent[0].parameters.v4_prompt.caption.char_captions,[{char_caption:'red coat',centers:[{x:0.3,y:0.7}]}]);
   assert.deepEqual(sent[0].parameters.v4_negative_prompt.caption.char_captions,[{char_caption:'scarf',centers:[{x:0.3,y:0.7}]}]);

   // An explicitly marked bonus can be followed by an ordinary picture.
   await page.evaluate(async()=>{
    const p=window.preview,main=p.settings.profiles[p.settings.active];
    p.settings.profiles.push({...main,id:'fixture-egg',model:'nai-diffusion-3'});
    Object.assign(p.settings,{eggProfileEnabled:true,eggProfileId:'fixture-egg'});
    const mes='image###opening scene###\n<meowfm>bonus context</meowfm>\nimage###bonus scene###\nimage###final scene###';
    p.chat.splice(0,p.chat.length,{name:'External preset fixture',mes});
    document.getElementById('chat').innerHTML='<div class="mes" mesid="0"><div class="mes_text">'+mes+'</div></div>';
    await p.emit('CHAT_CHANGED');
   });
   for(const index of [1,2]){
    await card.nth(index).getByRole('button',{name:'生成插图',exact:true}).click();
    await card.nth(index).locator(':scope>img').waitFor();
   }
   assert.equal(sent.length,3);
   assert.match(sent[1].input,/bonus scene/);
   assert.equal(sent[1].model,'nai-diffusion-3');
   assert.match(sent[2].input,/final scene/);
   assert.equal(sent[2].model,sent[0].model);
   assert.equal(await page.evaluate(()=>window.preview.calls.length),0,'host NovelAI endpoint must not be called');
   assert.deepEqual(errors,[]);
   await page.close();
  }
 }finally{await browser?.close();server.kill();}
});
