import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createRequire} from 'node:module';
import {homedir} from 'node:os';
import {mkdir,readFile} from 'node:fs/promises';
import {RESOURCE_VERSION,WORLD_NAME} from '../src/resources/resources.js';
const require=createRequire(import.meta.url);

test('resource upgrade preserves persona/options; TT retention protects examples and errors remain horizontal',{timeout:90000},async()=>{
 const {chromium}=require(process.env.MIAO_PLAYWRIGHT_MODULE||`${homedir()}/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright`);
 const server=spawn(process.execPath,['tests/preview-server.mjs'],{env:{...process.env,MIAO_PREVIEW_PORT:'0'},stdio:['ignore','pipe','pipe']});let browser;
 try{
  const url=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('隔离预览启动超时')),10000);server.stdout.on('data',data=>{const match=String(data).match(/http:\/\/[^\s]+/);if(match){clearTimeout(timer);resolve(match[0]);}});server.on('exit',()=>{clearTimeout(timer);reject(Error('隔离预览启动失败'));});});
  browser=await chromium.launch({channel:process.env.MIAO_BROWSER_CHANNEL||'chrome',headless:true});
  const page=await browser.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));
  const unchanged=JSON.parse(await readFile(new URL('../assets/worldbook.json',import.meta.url),'utf8'));
  const editedName='[喵喵]文生图 2.0';
  const openName='[喵喵]文生图 2.2.3';
  const deniedName='[喵喵]文生图 2.2.1';
  const edited=structuredClone(unchanged);
  edited.entries[1].content=edited.entries[1].content.replace('::ELLA}}','::KEPT_PERSONA}}').replace('::User}}','::{{user}}}}').replace('::star_cot}}','::custom_cot}}').replace('::2~3}}','::4}}');
  edited.entries[5].disable=true;
  edited.entries[6].disable=true;
  edited.entries[7].disable=false;
  edited.entries[55]={uid:55,comment:'用户添加',content:'用户自己的条目'};
  await page.addInitScript(({editedName,edited,name,openName,deniedName,unchanged})=>{
   window.miaoFixtureDelayAppReady=true;
   window.miaoFixtureDeniedWorld=deniedName;
   window.miaoFixtureDrawingSettings={world:editedName,worldAliases:{[name]:editedName,[openName]:editedName,[deniedName]:editedName},tagSource:'main'};
   window.miaoFixtureWorlds={[editedName]:edited,[name]:unchanged,[openName]:unchanged,[deniedName]:unchanged};
   window.miaoFixtureWorldSelection=[editedName,name];
   const picker=document.createElement('select');
   picker.append(new Option(openName,'2'));
   const byId=Document.prototype.getElementById;
   Document.prototype.getElementById=function(id){return id==='world_editor_select'?picker:byId.call(this,id);};
  },{editedName,edited,name:WORLD_NAME,openName,deniedName,unchanged});
  await page.goto(url+'/?settings-smoke');
  await page.getByText('模块加载完成',{exact:true}).waitFor();
  assert.deepEqual(await page.evaluate(()=>[window.preview.earlySettingsSaves??0,window.preview.worldDeletes??[]]),[0,[]]);
  await page.evaluate(async()=>{window.preview.settingsReady=true;await window.preview.emit('APP_READY');});
  await page.locator('#miao-nai-menu').waitFor();
  const status=await page.evaluate(({editedName,openName})=>({preserved:window.preview.worlds[editedName],open:window.preview.worlds[openName],deleted:window.preview.worldDeletes,selected:window.preview.selectedWorlds}),{editedName,openName});
  assert.deepEqual(status.preserved,edited);
  assert.deepEqual(status.open,unchanged);
  assert.deepEqual(status.deleted,[WORLD_NAME]);
  assert.deepEqual(status.selected,[editedName]);
  await page.locator('#miao-nai-menu').click();
  await page.locator('.miao-overview').getByRole('button',{name:'资源',exact:true}).click();
  const cleanupFailure=page.getByText(`酒馆未能删除旧世界书「${deniedName}」（HTTP 403）。`,{exact:true});
  assert.equal(await cleanupFailure.isVisible(),true);
  assert.ok(await page.evaluate(name=>Boolean(window.preview.worlds[name]),deniedName));
  assert.deepEqual(await page.evaluate(()=>window.miaoTestToasts.filter(toast=>toast.type==='warning')),[]);
  const persona=page.getByRole('textbox',{name:'人格（setvar）',exact:true});
  await persona.waitFor();
  assert.equal(await persona.inputValue(),'KEPT_PERSONA');
  assert.equal(await page.getByRole('textbox',{name:'对象（setvar）',exact:true}).inputValue(),'{{user}}');
  assert.equal(await page.getByRole('textbox',{name:'cot_xml（setvar）',exact:true}).inputValue(),'custom_cot');
  assert.equal(await page.getByRole('textbox',{name:'张数（setvar）',exact:true}).inputValue(),'4');
  const title=page.getByRole('checkbox',{name:'小标题',exact:true});
  assert.equal(await title.isChecked(),false);
  const orientation=page.getByRole('combobox',{name:'世界书性向选项',exact:true});
  assert.equal(await orientation.locator('option:checked').textContent(),'bl');
  await title.check();
  await page.waitForFunction(()=>!Object.hasOwn(window.preview.settings.builtinDrawing.options,'小标题[选开]'));
  await persona.fill('NEW_PERSONA');
  await page.getByRole('button',{name:'保存酒馆宏',exact:true}).click();
  await page.waitForFunction(()=>Object.values(window.preview.settings.builtinDrawing.macros).includes('NEW_PERSONA'));
  await page.evaluate(()=>window.miaoFixtureDeniedWorld='');
  await page.getByRole('button',{name:'更新资源',exact:true}).click();
  await page.waitForFunction(version=>window.preview.settings.resourceVersion===version,RESOURCE_VERSION);
  await page.waitForFunction(name=>!window.preview.worlds[name],deniedName);
  await cleanupFailure.waitFor({state:'hidden'});
  await persona.waitFor();
  assert.equal(await persona.inputValue(),'NEW_PERSONA');
  assert.equal(await title.isChecked(),true);
  assert.deepEqual(await page.evaluate(editedName=>window.preview.worlds[editedName],editedName),edited);
  assert.deepEqual(await page.evaluate(()=>window.preview.worldWrites??[]),[]);
  assert.equal(await page.evaluate(()=>window.preview.calls.length),0);await page.close();

  const mobile=await browser.newPage();mobile.on('pageerror',error=>errors.push(error.message));
  await mobile.addInitScript(()=>{Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{window.copiedError=text;}}});});
  await mobile.goto(url+'/?tt&settings-smoke&manual-delete');await mobile.locator('#miao-nai-menu').waitFor();
  const original=await mobile.evaluate(()=>{
   const p=window.preview,now=Date.now(),name=(prefix,age,suffix)=>`${prefix}-${now-age*86400000}-${suffix}.png`,path=name=>'/user/images/miao-nai/'+name;
   const names={recent:name('miao',0,'aa'),two:name('miao',2,'ab'),four:name('miao',4,'ac'),eight:name('miao',8,'ad'),sample:name('sample',9,'ae'),favorite:name('favorite',9,'af'),profile:name('miao',10,'ba'),saved:name('miao',11,'bb')};
   p.files=Object.values(names);p.settings.profiles[0].preview={url:path(names.profile)};p.settings.promptFavorites=[{id:'saved-fixture',name:'Saved',positive:'fixture',images:[path(names.saved)]}];
   p.settings.folders.push('delayed-gallery');
   const fetchFixture=window.fetch;
   window.fetch=async (url,options)=>{
    if(url==='/api/images/list'&&JSON.parse(options.body).folder==='delayed-gallery'){
     await new Promise(resolve=>p.releaseGallery=resolve);
     delete p.releaseGallery;
     return Response.json([name('miao',0,'cc')]);
    }
    return fetchFixture(url,options);
   };
   return names;
  });
  await mobile.locator('#miao-nai-menu').click();await mobile.locator('.miao-overview').getByRole('button',{name:'图库',exact:true}).click();await mobile.locator('.miao-history-tile').first().waitFor();await mobile.setViewportSize({width:375,height:780});
  const directory=mobile.getByRole('combobox',{name:'管理目录',exact:true});
  await mobile.getByRole('button',{name:'多选',exact:true}).click();
  assert.equal(await mobile.getByRole('button',{name:'下载选中图片',exact:true}).isVisible(),false);
  await mobile.locator('.miao-history-pick input').first().check();
  assert.equal(await mobile.getByRole('button',{name:'删除选中图片',exact:true}).isEnabled(),true);
  await directory.selectOption('delayed-gallery');
  await mobile.waitForFunction(()=>typeof window.preview.releaseGallery==='function');
  assert.equal(await mobile.locator('.miao-history-tile').count(),0);
  assert.equal(await mobile.getByRole('button',{name:'删除选中图片',exact:true}).isVisible(),false);
  await directory.selectOption('miao-nai');
  await mobile.locator('.miao-history-tile').first().waitFor();
  await mobile.evaluate(async()=>{window.preview.releaseGallery();await new Promise(resolve=>requestAnimationFrame(resolve));});
  assert.equal(await mobile.locator('.miao-history-tile').count(),8);
  assert.ok((await mobile.locator('.miao-history-tile img').evaluateAll(images=>images.map(image=>image.alt))).includes(original.recent));
  await mobile.getByRole('button',{name:'取消选择',exact:true}).click();
  const refresh=mobile.getByRole('button',{name:'刷新列表',exact:true});
  await refresh.click();
  await mobile.waitForFunction(()=>[...document.querySelectorAll('button')].some(b=>b.textContent==='刷新列表'&&!b.disabled));
  assert.equal(await mobile.evaluate(()=>window.preview.imageWrites?.length??0),0,'refreshing must not write preview files');
  const manage=mobile.getByText('存储与清理',{exact:true});
  assert.equal(await mobile.getByRole('button',{name:'清理 3 天外',exact:true}).count(),0);
  await manage.click();
  const folderDraft=mobile.getByRole('textbox',{name:'存储目录',exact:true});
  const originalFolder=await folderDraft.inputValue();
  await folderDraft.fill('gallery-draft');await manage.click();await manage.click();
  assert.equal(await folderDraft.inputValue(),'gallery-draft');await folderDraft.fill(originalFolder);
  const clean=mobile.getByRole('button',{name:'清理 3 天外',exact:true});await clean.click();await mobile.locator('.miao-confirmation-layer').waitFor();assert.ok((await mobile.locator('.miao-confirmation-message').textContent()).includes('删除 2 张图片'));
  await mobile.locator('[data-action=cancel]').click();await mobile.locator('.miao-confirmation-layer').waitFor({state:'detached'});assert.equal(await mobile.evaluate(()=>window.preview.files.length),8);
  await clean.click();await mobile.locator('.miao-confirmation-layer').waitFor();
  await mobile.evaluate(()=>{window.preview.userHandle='another-fixture-user';});
  await mobile.locator('[data-action=confirm]').click();
  await mobile.waitForFunction(()=>window.miaoTestToasts.some(t=>t.type==='error'&&t.message.includes('酒馆用户已切换')));
  assert.equal(await mobile.evaluate(()=>window.preview.files.length),8,'do not delete after switching accounts');
  await mobile.evaluate(()=>{delete window.preview.userHandle;});
  await clean.click();await mobile.locator('.miao-confirmation-layer').waitFor();
  // A new favorite added while confirmation is open must also be protected.
  await mobile.evaluate(name=>window.preview.settings.promptFavorites[0].images.push('/user/images/miao-nai/'+name),original.eight);
  await mobile.locator('[data-action=confirm]').click();await mobile.waitForFunction(name=>!window.preview.files.includes(name),original.four);
  const remaining=await mobile.evaluate(()=>window.preview.files);assert.equal(remaining.length,7);for(const key of ['recent','two','eight','sample','favorite','profile','saved'])assert.ok(remaining.includes(original[key]));
  const legacyPath='/user/images/miao-nai/legacy/'+original.recent;
  await mobile.evaluate(({name,path})=>{
   const p=window.preview,fetchFixture=window.fetch;
   p.settings.imageArchive[path]={name,folder:'miao-nai/legacy',cardId:'card:legacy-fixture',cardName:'Legacy fixture'};
   window.fetch=(url,options)=>{
    if(url==='/api/images/delete'&&JSON.parse(options.body).path===path.slice(1)){
     p.deletedLegacyPath=path;
     return Promise.resolve(new Response('OK'));
    }
    return fetchFixture(url,options);
   };
  },{name:original.recent,path:legacyPath});
  await refresh.click();
  const legacyTile=mobile.locator('.miao-history-tile').filter({has:mobile.locator(`img[data-miao-original-url="${legacyPath}"]`)});
  await legacyTile.waitFor();
  await mobile.getByRole('button',{name:'多选',exact:true}).click();
  await legacyTile.locator('input').check();
  assert.equal(await mobile.locator('.miao-history-pick input:checked').count(),1);
  await mobile.getByRole('button',{name:'删除选中图片',exact:true}).click();
  await mobile.locator('[data-action=confirm]').click();
  await legacyTile.waitFor({state:'detached'});
  assert.deepEqual(await mobile.evaluate(({name,path})=>[window.preview.deletedLegacyPath,window.preview.files.includes(name),path in window.preview.settings.imageArchive],{name:original.recent,path:legacyPath}),[legacyPath,true,false]);
  await mobile.getByRole('button',{name:'取消选择',exact:true}).click();
  await mobile.evaluate(()=>window.preview.failImageDelete=true);await mobile.getByRole('button',{name:'清理 1 天外',exact:true}).click();await mobile.locator('.miao-confirmation-layer').waitFor();await mobile.locator('[data-action=confirm]').click();await mobile.waitForFunction(()=>window.miaoTestToasts.some(item=>item.type==='error'));
  const short=await mobile.evaluate(()=>window.miaoTestToasts.filter(item=>item.type==='error').at(-1).message);assert.ok(short.length<160);assert.equal(short.includes('\n'),false);
  await mobile.evaluate(()=>window.miaoTestToasts.filter(item=>item.type==='error').at(-1).options.onclick());await mobile.locator('.miao-error-copy').waitFor();assert.equal(await mobile.locator('.miao-error-details').getAttribute('open'),null);
  for(const size of [{width:320,height:700},{width:375,height:780},{width:768,height:700}]){
   await mobile.setViewportSize(size);const metrics=await mobile.locator('.miao-error-copy').evaluate(button=>{const style=getComputedStyle(button),box=button.getBoundingClientRect();return {width:box.width,height:box.height,mode:style.writingMode,space:style.whiteSpace,scroll:button.scrollWidth,client:button.clientWidth};});
   assert.equal(metrics.mode,'horizontal-tb');assert.equal(metrics.space,'nowrap');assert.ok(metrics.width>=120&&metrics.height<=60,JSON.stringify(metrics));assert.ok(metrics.scroll<=metrics.client+1);
  }
  await mobile.getByRole('button',{name:'复制错误码',exact:true}).click();await mobile.getByText('已复制',{exact:true}).waitFor();assert.ok((await mobile.evaluate(()=>window.copiedError)).includes('HTTP：500'));
  await mkdir('docs/local',{recursive:true});await mobile.setViewportSize({width:375,height:780});await mobile.screenshot({path:'docs/local/error-copy-mobile.png'});
  assert.equal(await mobile.evaluate(()=>window.preview.calls.length),0);assert.deepEqual(errors,[]);await mobile.close();
 }finally{await browser?.close();server.kill();}
});
