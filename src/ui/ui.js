import {ensureProfileIds} from '../profiles/profile-previews.js';
import {reconcileProfileSelection} from '../profiles/profile-selection.js';
import {favoritesEnabled} from '../prompts/prompt-favorites.js';
import {imageGenerationMode,manualSecondaryGeneration,secondaryEnabled} from '../prompts/secondary-tags.js';
import {validateQueueURL} from '../queue/cloud-queue.js';
import {mountConfigView} from './config-view.js';
import {createGripSVG,createPanelHelpers} from './dom.js';
import {createFavoritesView} from './favorites-view.js';
import {fontAwesomeElement} from './fontawesome-icons.js';
import {mountGalleryView} from './gallery-view.js';
import {interfaceIcon} from './interface-icons.js';
import {createResourcesView} from './resources-view.js';
import {mountVibesView} from './vibes-view.js';

const models=[['nai-diffusion-5-full','V5 Full'],['nai-diffusion-5-curated','V5 Curated'],['nai-diffusion-4-5-full','V4.5 Full'],['nai-diffusion-4-5-curated','V4.5 Curated'],['nai-diffusion-4-full','V4 Full'],['nai-diffusion-4-curated-preview','V4 Curated'],['nai-diffusion-3','V3 Anime'],['nai-diffusion-furry-3','V3 Furry']];
const panelMemory=new WeakMap();

export function createSettingsPanel({
    settings,save,persistSettings,confirmDeleteProfiles,confirmCustomVibeOrigin,exportPromptFile,
    restorePromptPreview,refreshProfilePreview,getPreviewState,initialTab,initialFavorite,favorites,
    saveFavorite,removeFavorite,generateFavorite,sceneFromImage,collectImage,getResourceStatus,
    checkResources,theme,onChange,onError,saveKey,saveCustomConnection,testImage,installDefaults,
    installWorld,installRegex,listDrawingWorlds,saveCustomDrawingWorld,readWorldOptions,saveWorldOptions,
    readWorldMacroSettings,saveWorldMacroSettings,saveSecondarySettings,secondaryKeyAvailable,
    listSecondaryModels,saveDrawingRules,saveSecondaryPresets,exportSecondaryPreset,lastSecondaryRequest,
    readRoleBindings,saveRoleBindings,listImages,deleteImages,cleanOldImages,changeFolder,saveCapture,
    queueStatus,openImage,downloadImages,bindImage,chooseFloatingIcon,checkUpdate,installUpdate,
    refreshPage,listVibes,importVibeFiles,exportVibeFiles,encodeVibe,deleteVibe,renameVibe,
    directKeyStatus,clearDirectKey,setRememberDirectKey,closeSettings,
}){
    const memory=panelMemory.get(settings)||{galleryTop:0};panelMemory.set(settings,memory);
    const {node,safe,section,action,field,showPreparedFile}=createPanelHelpers(onError);
    const root=node('section',undefined,'miao-settings');root.id='miao-nai-settings';
    const versionLabel=node('span','版本读取中…','miao-version');
    const updateBox=node('div',undefined,'miao-update-status');updateBox.setAttribute('aria-live','polite');
    const state={
        promptTab:'positive',selectedVibeId:null,samplePromptDraft:memory.samplePromptDraft,
        sortingProfiles:false,batchExport:false,exportSelection:new Set(),
        batchVibes:false,vibeTransferBusy:false,vibeSelection:new Set(),
        paintPreviews:()=>{},
    };
    let activeTab=initialTab||'overview',resourcePage,renderEpoch=0,updateData=null,updateBusy=false,updateError='',updated=false;

    function paintUpdate(){
        updateBox.replaceChildren();
        if(updateBusy){updateBox.append(node('span','检查中…'));return;}
        if(updated){updateBox.append(node('span','更新完成…'));return;}
        if(updateError)updateBox.append(node('span',updateError));
        else updateBox.append(node('span',updateData?.isUpToDate===false?'发现新版本':updateData?'已是最新':''));
        action(updateBox,'检查并更新',async()=>{
            updateBusy=true;updateError='';paintUpdate();
            try{
                updateData=await checkUpdate(true);
                if(updateData.needsReload||updateData.isUpToDate===false){
                    if(!updateData.needsReload)await installUpdate();
                    updated=true;paintUpdate();await refreshPage();
                }
            }catch(error){updateError=error.message;updated=false;}
            finally{updateBusy=false;paintUpdate();}
        });
    }
    async function checkLatest(force=false){
        updateBusy=true;paintUpdate();
        try{updateData=await checkUpdate(force);}
        catch(error){updateError=error.message;}
        finally{updateBusy=false;paintUpdate();}
    }
    async function readVersion(){
        try{
            const response=await fetch(new URL('../../manifest.json',import.meta.url),{cache:'no-store'});
            if(!response.ok)throw Error('版本读取失败');
            const {version}=await response.json();
            versionLabel.textContent=typeof version==='string'&&version.trim()?`v${version.trim()}`:'版本未知';
        }catch{versionLabel.textContent='版本未知';}
    }

    const resourcesView=createResourcesView({
        root,settings,render,onError,node,section,field,action,safe,showPreparedFile,
        getResourceStatus,checkResources,installDefaults,installWorld,installRegex,listDrawingWorlds,saveCustomDrawingWorld,
        readWorldOptions,saveWorldOptions,readWorldMacroSettings,saveWorldMacroSettings,
        saveSecondarySettings,secondaryKeyAvailable,listSecondaryModels,saveDrawingRules,
        saveSecondaryPresets,exportSecondaryPreset,lastSecondaryRequest,readRoleBindings,saveRoleBindings,saveCapture,
    });

    function mountOverview(body,p,titles){
        const overview=node('nav',undefined,'miao-overview');overview.setAttribute('aria-label','功能列表');body.append(overview);
        for(const id of ['generation','config','vibes','resources','images','favorites']){
            if(id==='favorites'&&!favoritesEnabled(settings))continue;
            const label=titles[id];
            const row=node('button',undefined,'miao-overview-row');row.type='button';row.setAttribute('aria-label',label);
            const symbol=node('span',undefined,'miao-overview-icon');symbol.append(interfaceIcon(id));
            const copy=node('span',undefined,'miao-overview-copy');copy.append(node('strong',label));
            if(id==='config')copy.append(node('small',p.name));
            if(id==='vibes')copy.append(node('small',String(settings.vibeLibrary?.length||0)));
            const arrow=node('span','›','miao-overview-arrow');arrow.setAttribute('aria-hidden','true');
            row.append(symbol,copy,arrow);
            row.onclick=()=>{activeTab=id;render();root.closest('.popup-content')?.scrollTo({top:0});};
            overview.append(row);
        }
    }

    function mountGenerationView(body,epoch){
        const layout=node('div',undefined,'miao-generation-layout'),preferences=node('div',undefined,'miao-generation-column'),account=node('div',undefined,'miao-generation-column');
        layout.append(preferences,account);body.append(layout);
        const interaction=section(preferences,'操作');
        const manualSecondary=manualSecondaryGeneration(settings);
        if(!manualSecondary)field(interaction,'悬浮入口',settings.floatingEntry?'floating':'menu',v=>{
            settings.floatingEntry=v==='floating';floatingRerollRow.hidden=settings.mode==='manual'||!settings.floatingEntry;
            floatingOptions.hidden=!settings.floatingEntry;save();onChange();
        },{options:[['menu','关闭'],['floating','开启']]});
        const floatingRerollRow=node('label',undefined,'miao-switch-row'),floatingRerollCheck=node('input');
        floatingRerollRow.hidden=settings.mode==='manual'||!settings.floatingEntry;
        floatingRerollCheck.type='checkbox';floatingRerollCheck.checked=!!settings.floatingReroll;
        floatingRerollCheck.onchange=()=>{settings.floatingReroll=floatingRerollCheck.checked;save();onChange();};
        floatingRerollRow.append(node('span','双击悬浮球生成最新一层所有图片'),floatingRerollCheck);interaction.append(floatingRerollRow);
        const floatingOptions=node('div',undefined,'miao-floating-options');floatingOptions.hidden=!manualSecondary&&!settings.floatingEntry;interaction.append(floatingOptions);
        const iconType=field(floatingOptions,'悬浮图标',settings.floatingIconType,v=>{settings.floatingIconType=v;paintIcon();save();onChange();},{options:[['default','默认图标'],['fontawesome','Font Awesome']]});
        const iconChoice=node('div',undefined,'miao-floating-icon-choice'),iconPreview=node('span',undefined,'miao-floating-icon-preview');
        floatingOptions.append(iconChoice);iconChoice.append(iconPreview);
        const paintIcon=()=>{iconType.value=settings.floatingIconType;iconChoice.hidden=settings.floatingIconType!=='fontawesome';iconPreview.replaceChildren(fontAwesomeElement(settings.floatingIcon),node('span',settings.floatingIcon.name.slice(3)));};
        action(iconChoice,'选择图标',async()=>{
            const selected=await chooseFloatingIcon(settings.floatingIcon);if(selected===undefined)return;
            if(selected===null)settings.floatingIconType='default';else{settings.floatingIcon=selected;settings.floatingIconType='fontawesome';}
            paintIcon();save();onChange();
        });
        paintIcon();
        const favoriteToggle=node('label',undefined,'miao-switch-row'),favoriteCheck=node('input');
        favoriteCheck.type='checkbox';favoriteCheck.checked=favoritesEnabled(settings);
        favoriteCheck.onchange=()=>{settings.promptFavoritesEnabled=favoriteCheck.checked;save();onChange('favorites');render();};
        favoriteToggle.append(node('span','启用收藏提示词'),favoriteCheck);interaction.append(favoriteToggle);
        const quiet=node('label',undefined,'miao-switch-row'),quietCheck=node('input');
        quietCheck.type='checkbox';quietCheck.checked=!!settings.hideNonErrorNotifications;
        quietCheck.onchange=()=>{settings.hideNonErrorNotifications=quietCheck.checked;save();};
        quiet.append(node('span','隐藏非报错通知'),quietCheck);interaction.append(quiet);
        field(interaction,'用原提示词重新生图',String(settings.rerollClicks===3?3:2),v=>{settings.rerollClicks=Number(v);save();onChange();},{options:[['2','双击图片'],['3','三击图片']]});

        const main=section(preferences,'生成方式');
        const secondary=secondaryEnabled(settings),mode=imageGenerationMode(settings);
        const modes=[['manual','手动生图'],['auto','回复后自动生图']];
        if(!secondary)modes.push(['stream','流式生图']);
        field(main,'生成模式',mode,v=>{settings.mode=v;settings.enabled=true;save();onChange(true);render();},{options:modes});
        const manualGuide=secondary?'滑到想配图的 AI 回复，三击悬浮球写提示词，再点「生成插图」。已有提示词可直接生图。':'回复里出现绘图提示词后，点楼层里的「生成插图」。';
        const autoGuide=secondary?'正文写完后，副API 会先写提示词，插件再生图。':'回复写完后，插件会用这条回复里的绘图提示词生图。';
        main.append(node('p',mode==='manual'?manualGuide:mode==='stream'?'回复还在输出时，写完整的绘图标签即可开始生图。':autoGuide,'miao-muted'));
        const retry=node('label',undefined,'miao-switch-row'),retryCheck=node('input');
        retryCheck.type='checkbox';retryCheck.checked=!!settings.autoRetryEnabled;retryCheck.onchange=()=>{settings.autoRetryEnabled=retryCheck.checked;save();};
        retry.append(node('span','遇到限流自动重试'),retryCheck);main.append(retry);
        main.append(node('p','仅 HTTP 429 限流允许重试，最多 3 次；其他错误不自动重试。','miao-muted'));

        const queue=section(account,'共享 Key 排队');
        const queueToggle=node('label',undefined,'miao-switch-row'),queueCheck=node('input');
        queueCheck.type='checkbox';queueCheck.checked=settings.cloudQueue;queueCheck.onchange=()=>{settings.cloudQueue=queueCheck.checked;save();};
        queueToggle.append(node('span','启用云端排队'),queueCheck);queue.append(queueToggle);
        queue.append(node('p','仅协调使用同一队列服务地址的 Meow 请求。官网、其他插件或不同队列的请求不受保护，仍可能发生占线。','miao-muted'));
        field(queue,'队列服务地址',settings.queueUrl,v=>{settings.queueUrl=v.trim();save();}).placeholder='https://miao-image-queue.savlu329.workers.dev';
        const queueDocs=node('a','自行部署 Meow 队列服务');queueDocs.href='https://github.com/AYUUKI-K/Meow-Text-to-Image/blob/main/docs/QUEUE.md#cloudflare-workers-部署';queueDocs.target='_blank';queueDocs.rel='noopener noreferrer';queue.append(queueDocs);
        const status=node('p','尚未测试队列连接','miao-muted');queue.append(status);
        action(queue,'测试连接',async()=>{try{validateQueueURL(settings.queueUrl);await queueStatus();status.textContent='队列连接正常';}catch(error){status.textContent='队列连接失败';throw error;}});

        const connection=section(account,'NovelAI 生图');
        const custom=settings.naiConnection==='custom';
        field(connection,'连接方式',custom?'custom':'official',value=>{settings.naiConnection=value;settings.connectionRevision=(settings.connectionRevision||0)+1;save();render();},{options:[['official','官方 NovelAI'],['custom','自定义 NovelAI 兼容接口']]});
        let generationURL,generationURLMode,encodeURL,encodeURLMode;
        if(custom){
            connection.append(node('p','适用于 NovelAI 原生兼容接口。可填写基础地址或完整生图端点。模型、Vibe、额度及调用频率以站点说明为准。使用公益站时，建议关闭自动生图和自动重试，少量提交任务，并按站方要求控制节奏。','miao-muted'));
            generationURL=field(connection,'自定义 API 地址',settings.customGenerationURL,()=>{});generationURL.placeholder='https://example.com/v1 或完整端点';
            generationURLMode=field(connection,'生图 URL 处理',settings.customGenerationURLMode||'auto',()=>{},{options:[['auto','自动补全 NovelAI 路径（推荐）'],['exact','原样使用所填地址（高级）']]});
        }
        const key=field(connection,'API Key','',()=>{},{type:'password'});key.autocomplete='new-password';key.placeholder=custom?'输入完整 Bearer Token（不含 Bearer 前缀）':'输入你的 NovelAI Key';
        if(custom){
            encodeURLMode=field(connection,'Vibe 在线编码地址',settings.customEncodeURLMode||'derived',()=>{},{options:[['derived','跟随生图地址自动推导（推荐）'],['manual','自定义 URL 或追加路径'],['disabled','禁用在线编码']]});
            encodeURL=field(connection,'Vibe 自定义 URL 或追加路径',settings.customEncodeURL,()=>{});encodeURL.placeholder='完整 URL、/站点根路径或相对追加路径';
            const updateEndpointPreview=()=>{encodeURL.closest('.miao-field').hidden=encodeURLMode.value!=='manual';};
            generationURL.addEventListener('input',updateEndpointPreview);generationURLMode.addEventListener('change',updateEndpointPreview);
            encodeURLMode.addEventListener('change',updateEndpointPreview);encodeURL.addEventListener('input',updateEndpointPreview);
            updateEndpointPreview();
        }
        const rememberSetting=custom?'rememberCustomKey':'rememberDirectKey';
        const remember=node('label',undefined,'miao-switch-row'),rememberCheck=node('input');
        rememberCheck.type='checkbox';rememberCheck.checked=!!settings[rememberSetting];
        rememberCheck.onchange=safe(async()=>{try{await setRememberDirectKey(rememberCheck.checked);}finally{rememberCheck.checked=!!settings[rememberSetting];await updateKeyState();}});
        remember.append(node('span','记住 Key'),rememberCheck);connection.append(remember);
        const keyState=node('p','检查中…','miao-muted');keyState.setAttribute('role','status');account.append(keyState);
        const mask='••••••••••••';let directReady=false,keyRevision=0;
        key.addEventListener('focus',()=>{if(key.value===mask)key.value='';});
        key.addEventListener('blur',()=>{if(!key.value&&directReady)key.value=mask;});
        const updateKeyState=async()=>{
            const revision=++keyRevision,statusResult=await directKeyStatus();
            if(epoch!==renderEpoch||revision!==keyRevision)return;
            directReady=statusResult.ready;
            keyState.textContent=directReady?'Key 已就绪':statusResult.serverSaved?'需重新填写直连 Key':'未设置 Key';
            if(document.activeElement!==key&&(!key.value||key.value===mask))key.value=directReady?mask:'';
        };
        safe(updateKeyState)();root.onKeyChanged=safe(updateKeyState);
        const saveConnection=async(notify=true)=>{
            try{
                const input=key.value===mask?'':key.value.trim();
                if(custom)await saveCustomConnection({input,generationURL:generationURL.value,encodeURL:encodeURL.value,generationURLMode:generationURLMode.value,encodeURLMode:encodeURLMode.value,confirmCrossOrigin:confirmCustomVibeOrigin},{notify});
                else await saveKey(input,{notify});
                key.value='';
            }finally{await updateKeyState();}
        };
        const actions=node('div',undefined,'miao-actions');connection.append(actions);
        action(actions,custom?'保存自定义连接':'保存密钥',saveConnection,true);
        action(actions,'测试生图',async()=>{await commitPageGlobal();return testImage();});
        connection.append(node('p','测试可能消耗额度。','miao-muted'));
        action(connection,'清除 Key',async()=>{await clearDirectKey();await updateKeyState();});
        return async()=>{if(custom||key.value.trim()&&key.value!==mask)await saveConnection(false);};
    }

    let commitPageGlobal=async()=>{};

    function render(){
        const profileFocus=root.contains(document.activeElement)?document.activeElement.dataset.profileFocus:undefined;
        const previousGallery=root.querySelector('.miao-sample-gallery');if(previousGallery)memory.galleryTop=previousGallery.scrollTop;
        const galleryTop=memory.galleryTop,epoch=++renderEpoch,keep=root.dataset.section===activeTab;
        const scroller=root.closest('.popup-content'),outerTop=scroller?.scrollTop;
        const positions=new Map([...root.querySelectorAll('[data-scroll-key]')].map(item=>[item.dataset.scrollKey,{top:item.scrollTop,left:item.scrollLeft}]));
        state.paintPreviews=()=>{};resourcePage=null;ensureProfileIds(settings.profiles);reconcileProfileSelection(settings);
        root.replaceChildren();root.dataset.theme=theme();root.dataset.section=activeTab;root.dataset.favoritesEnabled=String(favoritesEnabled(settings));
        let commitPage=async()=>{},afterSave=()=>{};

        const header=node('header',undefined,'miao-header'),titles={overview:'喵喵文生图',generation:'生成',config:'配置',vibes:'Vibe',resources:'资源',images:'图库',favorites:'收藏'};
        const back=node('button','主页','miao-drawer-back miao-home-button');back.type='button';back.hidden=activeTab==='overview';back.setAttribute('aria-label','返回主页');back.title='主页';
        back.onclick=()=>{activeTab='overview';render();root.closest('.popup-content')?.scrollTo({top:0});};
        const handle=node('button',undefined,'miao-window-handle');handle.type='button';handle.setAttribute('aria-label','拖动窗口，方向键移动，Home 键复位');handle.title='移动窗口';handle.append(createGripSVG());
        const title=node('span',titles[activeTab]||'喵喵文生图','miao-window-title');
        header.append(back,handle,title);header.dataset.compact=String(activeTab!=='overview');
        if(activeTab!=='overview'){
            const saveButton=action(header,'保存',async()=>{
                saveButton.textContent='保存中…';
                try{await commitPage();await persistSettings();afterSave();const current=root.querySelector('.miao-save-button');if(current)current.textContent='已保存';}
                catch(error){const current=root.querySelector('.miao-save-button');if(current)current.textContent='保存';throw error;}
            });
            saveButton.classList.add('miao-save-button');
        }
        const close=node('button','×','miao-drawer-close');close.type='button';close.setAttribute('aria-label','关闭设置');close.onclick=safe(closeSettings);
        header.append(close);root.append(header);

        const tabs=node('nav',undefined,'miao-tabs');tabs.setAttribute('aria-label','设置分区');
        for(const [id,label] of [['generation','生成'],['config','配置'],['vibes','Vibe'],['resources','资源'],['images','图库'],['favorites','收藏']].filter(([id])=>id!=='favorites'||favoritesEnabled(settings))){
            const b=node('button',label);b.type='button';b.dataset.active=String(activeTab===id);b.setAttribute('aria-pressed',String(activeTab===id));
            b.onclick=()=>{activeTab=id;render();root.closest('.popup-content')?.scrollTo({top:0});};tabs.append(b);
        }
        root.append(tabs);

        const body=node('div',undefined,'miao-panel-body');body.dataset.scrollKey='panel-'+activeTab;root.append(body);
        const p=settings.profiles[settings.active]??settings.profiles[0];
        if(activeTab==='overview')mountOverview(body,p,titles);
        else if(activeTab==='generation')commitPage=mountGenerationView(body,epoch);
        else if(activeTab==='config')({commit:commitPage,afterSave}=mountConfigView({
            root,body,settings,p,models,memory,helpers:{node,safe,section,action,field,showPreparedFile},state,
            save,persistSettings,confirmDeleteProfiles,exportPromptFile,restorePromptPreview,
            refreshProfilePreview,getPreviewState,listVibes,openImage,bindImage,render,onError,
            isCurrentEpoch:()=>epoch===renderEpoch,
        }));
        else if(activeTab==='favorites'){
            const view=createFavoritesView({favorites,profiles:settings.profiles,activeProfileId:p.id,initialDraft:initialFavorite,saveFavorite,removeFavorite,generateFavorite,sceneFromImage,openImage,bindImage,onError});
            initialFavorite=undefined;body.append(view.element);commitPage=view.commit;
        }else if(activeTab==='vibes')mountVibesView({
            body,settings,p,models,helpers:{node,safe,section,action,field,showPreparedFile},state,
            save,listVibes,importVibeFiles,exportVibeFiles,encodeVibe,deleteVibe,renameVibe,render,
            isCurrentTab:()=>activeTab==='vibes',isCurrentEpoch:()=>epoch===renderEpoch,
        });
        else if(activeTab==='resources'){resourcePage=resourcesView.mount(body);commitPage=resourcePage.commit;}
        else if(activeTab==='images'){
            const gallery=mountGalleryView({root,body,settings,save,render,onError,node,section,field,action,safe,listImages,deleteImages,cleanOldImages,changeFolder,openImage,downloadImages,collectImage,bindImage});
            commitPage=gallery.commit;
        }
        commitPageGlobal=commitPage;

        const footer=node('footer',undefined,'miao-footer');footer.append(node('span','by 喵喵电波-NUE','miao-credit'),versionLabel,updateBox);root.append(footer);
        const restore=()=>{
            if(epoch!==renderEpoch)return;
            if(keep)for(const item of root.querySelectorAll('[data-scroll-key]')){const pos=positions.get(item.dataset.scrollKey);if(pos){item.scrollTop=pos.top;item.scrollLeft=pos.left;}}
            const gallery=root.querySelector('.miao-sample-gallery');if(gallery)gallery.scrollTop=galleryTop;
            if(keep&&scroller&&outerTop!==undefined)scroller.scrollTop=outerTop;
            if(profileFocus)[...root.querySelectorAll('[data-profile-focus]')].find(item=>item.dataset.profileFocus===profileFocus)?.focus({preventScroll:true});
        };
        restore();requestAnimationFrame(restore);
    }

    for(const event of ['input','change'])root.addEventListener(event,()=>{const button=root.querySelector('.miao-save-button');if(button&&!button.disabled)button.textContent='保存';});
    root.addEventListener('miao-key-changed',()=>root.onKeyChanged?.());
    root.addEventListener('miao-role-scope-changed',()=>resourcesView.chatScopeChanged(resourcePage));
    root.addEventListener('miao-resources-changed',()=>resourcePage?.paintResources());
    root.addEventListener('miao-profile-previews',()=>state.paintPreviews());
    root.addEventListener('miao-open-section',event=>{
        const detail=typeof event.detail==='string'?{section:event.detail}:event.detail||{};
        if(detail.section==='resources'||detail.section==='favorites'&&favoritesEnabled(settings)){
            activeTab=detail.section;initialFavorite=detail.favorite;render();root.closest('.popup-content')?.scrollTo({top:0});
        }
    });
    render();void readVersion();void checkLatest(false);return root;
}
