import {planHistoryCleanup,isProtectedHistoryImage} from './src/images/image-cleanup.js';
import {createErrorView} from './src/ui/error-view.js';
import {summarizeError} from './src/platform/error-summary.js';
import {defaultPromptSettings,migrateExternalPromptSettings,migratePromptSettings} from './src/prompts/prompt-settings.js';
import {selectGenerationProfile,reconcileProfileSelection,eggDialogueLanguage,needsWorldFrame} from './src/profiles/profile-selection.js';
import {parseGenerationBody,selectEggBlock,generationCandidates,createEggMarkerCache} from './src/profiles/easter-egg-selection.js';
import {prepareGeneration,sendPrepared} from './src/generation/generation-lifecycle.js';
import {createImageSubmission} from './src/generation/image-submission.js';
import {fingerprintKey,runWithQueue,validateQueueURL} from './src/queue/cloud-queue.js';
import {randomId} from './src/platform/browser-crypto.js';
import {createFavorites,validateFavorite,favoritesEnabled,FAVORITE_FOLDER,FAVORITE_IMAGE_LIMIT} from './src/prompts/prompt-favorites.js';
import {generationOptions,migrateGenerationOptions,migrateGenerationMode} from './src/generation/generation-options.js';
import {waitForGeneration} from './src/generation/generation-delay.js';
import {showPagePopup} from './src/ui/page-popup.js';
import {showSettingsWindow} from './src/ui/settings-window.js';
import {showPanelPage} from './src/ui/panel-page.js';
import {showFloatingIconPicker} from './src/ui/icon-picker.js';
import {defaultFontAwesomeIcon,validFontAwesomeIcon} from './src/ui/fontawesome-icons.js';
import {createNotifications} from './src/ui/notifications.js';
import {createQueueTransport} from './src/queue/queue-network.js';
import {hostFetch} from './src/platform/host-fetch.js';
import {bindButtonPress} from './src/ui/button-press.js';
import {interfaceIcon} from './src/ui/interface-icons.js';
import {checkedFetch,inStage,errorTitle,redactErrorText} from './src/platform/request-errors.js';
import {blobBase64,decodeImage,prepareImageExport} from './src/images/image-export.js';
import {createImagePresentation} from './src/images/image-presentation.js';
import {showImageBatchExport} from './src/ui/image-batch-export.js';
import {readGenerationMetadata,generationInfo} from './src/images/image-metadata.js';
import {promptFileData,promptBundleData,promptFilename,PROMPT_FILE_LIMIT,PROMPT_BUNDLE_LIMIT} from './src/prompts/prompt-files.js';
import {editedTag} from './src/prompts/tag-edit.js';
import {secondaryEnabled,manualSecondaryGeneration,secondaryConnection,secondaryChatURL,requestSecondaryModels,secondaryPattern} from './src/prompts/secondary-tags.js';
import {visibleAssistantMessage} from './src/chat/visible-message.js';
import {readSecondaryLibrary,secondaryPresetFile} from './src/prompts/secondary-presets.js';
import {readSecondaryTags,writeSecondaryTags,removeSecondarySwipe,secondaryBlocks} from './src/chat/secondary-tags.js';
import {captureMacroValues,expandRoleTags,roleList} from './src/chat/secondary-placement.js';
import {createSecondaryGeneration} from './src/chat/secondary-generation.js';
import {createChatImageCards} from './src/chat/chat-image-cards.js';
import {createChatImageRenderer} from './src/chat/chat-image-rendering.js';
import {createImageTaskTargets} from './src/chat/image-task-target.js';
import {drawingOptions,withDrawingOptions,worldDrawingPolicy} from './src/prompts/drawing-options.js';
import {exportPreview,previewPNG} from './src/prompts/prompt-preview-transfer.js';
import { getContext, extension_settings } from '../../../extensions.js';
import * as extensionAPI from '../../../extensions.js';
import { saveBase64AsFile } from '../../../utils.js';
import * as hostUtils from '../../../utils.js';
import {createFloatingEntry,bindImageZoom} from './src/ui/interactions.js';
import {persistHostSettings} from './src/platform/settings-save.js';
import {createPromptTranslator} from './src/prompts/translation.js';
import {drawingSource} from './src/resources/legacy-drawing-worlds.js';
import {bundledWorldVersion} from './src/resources/resources.js';
import {createTavernResources} from './src/resources/tavern-resources.js';
import { writeSecret, SECRET_KEYS } from '../../../secrets.js';
import { getCurrentUserHandle } from '../../../user.js';
import { callGenericPopup, POPUP_TYPE } from '../../../popup.js';
import * as wi from '../../../world-info.js';
import * as regexEngine from '../../regex/engine.js';
import { createSettingsPanel } from './src/ui/ui.js';
import {createDirectClient} from './src/novelai/direct-client.js';
import {createKeyVault,saveCurrentKey} from './src/novelai/direct-key.js';
import {migrateConnection,connectionSnapshot,assertConnection,saveCustomConnection} from './src/novelai/nai-connection.js';
import {unzipNAIPNG} from './src/novelai/nai-response.js';
import {appendImageVersion,imageVersions,markImageVersionsDeleted} from './src/images/image-history.js';
import {selectVibes} from './src/vibe/vibe.js';
import {readVibeFiles,createVibePackage} from './src/vibe/vibe-files.js';
import {createExtensionUpdater} from './src/platform/updates.js';
import {createResourceUpdater} from './src/resources/resource-updates.js';
import {archiveContext,validateArchivePath,archiveImageURL,imageArchiveLocation,rememberImage,archiveItems,localImagePath} from './src/images/image-archives.js';
import {createProfilePreviews,ensureProfileIds,sampleSignature,SAMPLE_PROMPT} from './src/profiles/profile-previews.js';
import {downloadImageSelection,downloadLocalPNG,downloadBrowserBlob} from './src/images/downloads.js';
import {blockSlot,promptIdentity,migrateSwipeImages,readSwipeImage,writeSwipeImage,createImageFoldSaver,moveSwipeImage,swipeImageRecords,removeSwipeImages} from './src/chat/swipe-history.js';
import { defaults, parseBodyBlocks, buildRequest, latestImageMessage, canAutoGenerate, validateFolder, imageDay, imageURL, normalizeProfile, delimiterPattern } from './src/core/core.js';

await (window.__TAURITAVERN__?.ready??window.__TAURITAVERN_MAIN_READY__);
const isTT=()=>Boolean(window.__TAURITAVERN__);
const ID='miao_nai_image';
const base=new URL('.',import.meta.url);
const ctx=()=>getContext();
const requestQueue=createQueueTransport({getHeaders:()=>ctx().getRequestHeaders(),allowRelay:()=>!isTT()});
const updater=createExtensionUpdater({moduleURL:import.meta.url,getHeaders:()=>ctx().getRequestHeaders(),getGlobal:name=>extensionAPI.extensionTypes?.[name]==='global'});
const newInstallation=extension_settings[ID]==null;
const settings=extension_settings[ID] ??= {enabled:true,stream:false,pattern:'image###([\\s\\S]*?)###',profiles:[{...defaults}],active:0,installed:false};
const savedDrawingSource=drawingSource(settings);
if(settings.customDrawingWorld===undefined&&settings.world&&!bundledWorldVersion(settings.world))settings.customDrawingWorld=settings.world;
settings.tagSource=savedDrawingSource;
const notices=createNotifications(settings,toastr);
const generationModeMigrated=migrateGenerationMode(settings);
settings.theme = 'auto';
settings.folder ??= 'miao-nai';
settings.folders ??= ['miao-nai'];
settings.imageArchive??={};
delete settings.archiveMode;
delete settings.libraryView;
settings.samplePrompt??=SAMPLE_PROMPT;
settings.profiles=settings.profiles.map(normalizeProfile);
const generationOptionsMigrated=migrateGenerationOptions(settings,{newInstallation});
const connectionMigrated=migrateConnection(settings,{newInstallation});
settings.floatingReroll ??= false;
settings.floatingIconType=settings.floatingIconType==='fontawesome'?'fontawesome':'default';
if(!validFontAwesomeIcon(settings.floatingIcon))settings.floatingIcon={...defaultFontAwesomeIcon};
settings.exportFormat=settings.exportFormat==='jpg'?'jpg':'png';
settings.queueUrl ||= 'https://miao-image-queue.savlu329.workers.dev';
settings.keyHash ??= '';
settings.rememberDirectKey ??= false;
if(settings.startTag===undefined){
    const legacy=(settings.pattern||'').match(/^(.*?)\(\[\\s\\S\]\*\?\)(.*?)$/);
    settings.startTag=legacy?legacy[1].replace(/\\(.)/g,'$1'):'image###';
    settings.endTag=legacy?legacy[2].replace(/\\(.)/g,'$1'):'###';
}
settings.endTag ??= '###';
// The visible delimiters are authoritative, including for legacy saved patterns.
settings.pattern = delimiterPattern(settings.startTag,settings.endTag);
const running=new Map();
let queue=Promise.resolve(), streamActive=false, timer, autoScheduled=false, generationChat=null, settingsHost=null;
let settingsPopup=null,pendingSettingsConfirm=null,autoSession=null,floatingDispose=()=>{};
const save=()=>ctx().saveSettingsDebounced();
if(generationOptionsMigrated||connectionMigrated||generationModeMigrated)ctx().saveSettingsDebounced();
const enqueue=run=>{const job=queue.then(run);queue=job.catch(()=>{});return job;};
const persistSettings=()=>persistHostSettings({saveNow:async()=>{const host=await import('../../../../script.js');return host.saveSettings();},source:ctx().eventSource,event:ctx().eventTypes.SETTINGS_UPDATED});
const saveImageChat=()=>inStage('chat-save',async()=>{
    if(await ctx().saveChat()===false)throw Error('酒馆未确认保存');
});
const saveImageFold=createImageFoldSaver({
    saveChat:()=>ctx().saveChat(),isCurrent:chat=>currentChat()===chat,
    onFailure:error=>{renderAll();void errorPopup(error).catch(generationError);},
});
const favorites=createFavorites({settings,persist:persistSettings});
const imagePresentation=createImagePresentation({fetchImage:hostFetch});
const bindImage=(image,url,options)=>imagePresentation.bind(image,url,options);
function saveGeneratedImage(data,folder,name){
    return inStage('image-save',()=>saveBase64AsFile(data,folder,name,'png'));
}

const resourceUpdater=createResourceUpdater({settings,localBase:base,save,onChange:()=>{eggMarkerCache.invalidate();settingsHost?.dispatchEvent(new Event('miao-resources-changed'));},onAvailable:({latest})=>notices.info(`${latest.worldName} 可更新，点此查看`,'喵喵文生图',{escapeHtml:true,timeOut:10000,onclick:()=>openSettings('resources')})});
let legacyWorldCleanupError='';
ensureProfileIds(settings.profiles);
for(const warning of reconcileProfileSelection(settings))notices.warning(warning,'配置选择');
const configuredEggMarker=()=>settings.promptConfig?.version===2?settings.promptConfig.params?.eggMarker:settings.promptConfig?.fixed?.彩蛋标签;
const eggMarkerCache=createEggMarkerCache({
    read:()=>secondaryEnabled(settings)?configuredEggMarker()||'':drawingEggMarker(),
    key:()=>JSON.stringify([settings.tagSource,settings.customDrawingWorld,configuredEggMarker()]),
});
const {preparePromptGroups,initializeLegacyWorlds,drawingEggMarker,builtinOutput,listDrawingWorlds,saveCustomDrawingWorld,
    readWorldMacroSettings,saveWorldMacroSettings,readWorldOptions,saveWorldOptions,installWorld,installRegex,installDefaults}=createTavernResources({
    settings,worlds:wi,regex:regexEngine,context:ctx,updater:resourceUpdater,persist:persistSettings,
    isCurrentUser:()=>getCurrentUserHandle()===directUser,
    isWorldBeingEdited:name=>{
        const selected=document.getElementById('world_editor_select')?.selectedOptions?.[0];
        return selected?.text===name||selected?.value===name;
    },
    onWorldChanged:()=>eggMarkerCache.invalidate(),
    onPackApplied:()=>{
        renderAll();
        notices.success('内嵌提示词与正则已更新','资源更新');
    },
});
const mainOutputOptions=()=>settings.tagSource==='builtin'
    ?builtinOutput()??drawingOptions(settings.promptConfig)
    :{...drawingOptions(settings.promptConfig),count:{max:Infinity}};
const profilePreviews=createProfilePreviews({profiles:()=>settings.profiles,library:()=>settings.vibeLibrary,prompt:()=>settings.samplePrompt,onQueued:()=>notices.info('例图已加入生图队列','喵喵文生图'),enqueue,generate:(request,{onStatus,...scope},canContinue)=>submitImage(request,scope,{canContinue,onStatus}),saveImage:(data,scope)=>saveGeneratedImage(data,scope.folder,`sample-${Date.now()}-${randomId()}`),persist:persistSettings,onChange:()=>settingsHost?.dispatchEvent(new Event('miao-profile-previews')),onError:error=>generationError(error)});
const directUser=getCurrentUserHandle(),directVault=createKeyVault(directUser);
const customVault=createKeyVault(JSON.stringify([directUser,'custom-novelai']));
const secondaryVaults=new Map();
function secondaryVault(url){
    if(!secondaryVaults.has(url))secondaryVaults.set(url,createKeyVault(JSON.stringify([directUser,'secondary-tags',url]),{tabStorage:()=>sessionStorage}));
    return secondaryVaults.get(url);
}
async function listSecondaryModels({url,key}){
    if(getCurrentUserHandle()!==directUser)throw Error('酒馆用户已切换，请刷新页面后重试');
    const address=secondaryChatURL(url).href;
    const credential=key.trim()||await secondaryVault(address).get();
    if(getCurrentUserHandle()!==directUser)throw Error('酒馆用户已切换，请刷新页面后重试');
    return requestSecondaryModels(address,credential);
}
const activeVault=()=>settings.naiConnection==='custom'?customVault:directVault;
const direct=createDirectClient({settings,save,onDiagnostic:entry=>console.error('[Meow NAI]',JSON.stringify(entry)),getHeaders:()=>ctx().getRequestHeaders(),getKey:async(expectedKeyHash,connection)=>{
    if(getCurrentUserHandle()!==directUser)throw Error('酒馆用户已切换，请刷新页面后重试');
    assertConnection(settings,connection);
    const key=await (connection.naiConnection==='custom'?customVault:directVault).get();
    const actualHash=key?await fingerprintKey(key):'';
    if(expectedKeyHash&&actualHash!==expectedKeyHash)throw Error('NAI Key 已更换，请重新生成');
    if(key&&(!connection.keyHash||actualHash!==connection.keyHash))throw Error('直连 Key 与当前配置不匹配，请在本插件重新保存当前 Key');
    return key;
},unzipPNG:unzipNAIPNG});
function el(tag,text,cls) { const n=document.createElement(tag); if(text!==undefined)n.textContent=text; if(cls)n.className=cls; return n; }
async function showPopup(content,type,input='',options={}){
    if(type===POPUP_TYPE.TEXT&&content?.matches?.('.miao-settings'))return showSettingsWindow(content,{...options,getPosition:()=>settings.windowPosition,savePosition:value=>{settings.windowPosition=value;save();}});
    if(type===POPUP_TYPE.TEXT&&content?.matches?.('.miao-image-viewer')){
        settingsPopup?.focus?.();
        const parent=settingsPopup?.dlg?.isConnected?settingsPopup.dlg:settingsHost?.closest('dialog');
        return parent?showPanelPage(content,{...options,parent}):openSettings(undefined,undefined,{content,options});
    }
    if(isTT()&&type===POPUP_TYPE.TEXT&&content?.matches?.('.miao-settings,.miao-prompt-view,.miao-error-view'))return showPagePopup(content,{...options,parent:content.matches('.miao-settings')?undefined:settingsHost?.closest('dialog')});
    let dispose=()=>{};
    try{return await callGenericPopup(content,type,input,{...options,animation:'none',onOpen:popup=>{
        const dialog=popup.dlg;dialog.classList.add('miao-modal');
        const viewport=window.visualViewport;
        const fit=()=>{dialog.style.setProperty('--miao-vv-width',(viewport?.width||innerWidth)+'px');dialog.style.setProperty('--miao-vv-height',(viewport?.height||innerHeight)+'px');dialog.style.setProperty('--miao-vv-left',(viewport?.offsetLeft||0)+'px');dialog.style.setProperty('--miao-vv-top',(viewport?.offsetTop||0)+'px');};
        fit();viewport?.addEventListener('resize',fit);viewport?.addEventListener('scroll',fit);window.addEventListener('resize',fit);
        dispose=()=>{viewport?.removeEventListener('resize',fit);viewport?.removeEventListener('scroll',fit);window.removeEventListener('resize',fit);};
        options.onOpen?.(popup);
    }});}finally{dispose();}
}

const errorDialogs=new Map();
async function errorPopup(error,{detail=false}={}) {
    const title=errorTitle(error),info=summarizeError(error),summary=info.diagnostic;
    if(isTT()&&!detail){notices.error(info.brief,title,{escapeHtml:true,onclick:()=>{void errorPopup(error,{detail:true});}});return;}
    if(errorDialogs.has(summary))return errorDialogs.get(summary);
    const box=createErrorView(error,{title:'喵喵文生图：'+title,copyText:text=>typeof hostUtils.copyText==='function'?hostUtils.copyText(text):navigator.clipboard.writeText(text)});
    const pending=showPopup(box,POPUP_TYPE.TEXT);errorDialogs.set(summary,pending);
    try{return await pending;}finally{errorDialogs.delete(summary);}
}
const guard=fn=>(...args)=>Promise.resolve().then(()=>fn(...args)).catch(errorPopup);
async function confirmSettings(question,title='确认删除',{parent,confirmLabel='删除'}={}){
    if(pendingSettingsConfirm)return false;
    if(!isTT()){
        const content=el('div');content.append(el('h3',title));
        if(typeof question==='string')content.append(el('p',question));else content.append(question);
        const pending=showPopup(content,POPUP_TYPE.CONFIRM,'',{okButton:confirmLabel,cancelButton:'取消'});
        pendingSettingsConfirm=()=>{};
        try{return (await pending)===1;}finally{pendingSettingsConfirm=null;}
    }
    const settingsDialog=parent||settingsHost?.closest('dialog'),standalone=!settingsDialog;
    const dialog=settingsDialog||el('div',undefined,'miao-confirm-dialog');
    const body=standalone?el('div',undefined,'popup-body'):dialog.querySelector('.popup-body')||dialog;
    const content=standalone?el('div',undefined,'popup-content'):dialog.querySelector('.popup-content');
    const scrollPositions=[...content.querySelectorAll('[data-scroll-key]')].map(element=>[element,element.scrollTop,element.scrollLeft]);
    const restoreScroll=()=>{for(const [element,top,left] of scrollPositions)if(element.isConnected){element.scrollTop=top;element.scrollLeft=left;}};
    if(standalone){
        body.append(content);dialog.append(body);document.body.append(dialog);
    }
    const viewport=window.visualViewport;
    const fitConfirm=()=>{if(!standalone)return;for(const [name,value] of Object.entries({left:viewport?.offsetLeft||0,top:viewport?.offsetTop||0,width:viewport?.width||innerWidth,height:viewport?.height||innerHeight}))dialog.style.setProperty('--miao-confirm-'+name,value+'px');};
    fitConfirm();if(standalone){viewport?.addEventListener('resize',fitConfirm);viewport?.addEventListener('scroll',fitConfirm);window.addEventListener('resize',fitConfirm);}
    const layer=el('div',undefined,'miao-confirmation-layer'),card=el('section',undefined,'popup miao-confirmation-card');
    card.setAttribute('role','alertdialog');card.setAttribute('aria-modal','true');
    const heading=el('h3',title);heading.id='miao-confirmation-title';card.setAttribute('aria-labelledby',heading.id);card.append(heading);
    const message=el('div',undefined,'miao-confirmation-message');message.id='miao-confirmation-message';
    if(typeof question==='string')message.textContent=question;else message.append(question);
    card.setAttribute('aria-describedby',message.id);card.append(message);
    const actions=el('div',undefined,'miao-confirmation-actions'),cancel=el('button','取消','miao-button'),confirm=el('button',confirmLabel,'miao-button miao-danger');
    cancel.type=confirm.type='button';cancel.dataset.action='cancel';confirm.dataset.action='confirm';actions.append(cancel,confirm);card.append(actions);layer.append(card);
    const previousFocus=document.activeElement,wasInert=content.inert;content.inert=true;dialog.dataset.miaoConfirming='true';body.append(layer);
    return new Promise((resolve,reject)=>{
        let done=false;
        const finish=(result,error)=>{
            if(done)return;done=true;pendingSettingsConfirm=null;
            dialog.removeEventListener('keydown',onKey,true);dialog.removeEventListener('cancel',onCancel,true);dialog.removeEventListener('close',onClose);
            layer.remove();content.inert=wasInert;delete dialog.dataset.miaoConfirming;
            if(standalone)dialog.remove();
            viewport?.removeEventListener('resize',fitConfirm);viewport?.removeEventListener('scroll',fitConfirm);window.removeEventListener('resize',fitConfirm);
            const focus=previousFocus?.isConnected&&!previousFocus.disabled?previousFocus:settingsHost?.querySelector('.miao-drawer-close');focus?.focus({preventScroll:true});restoreScroll();if(error)reject(error);else resolve(result);
        };
        const onKey=event=>{
            if(['Escape','Tab','Enter',' '].includes(event.key)){event.preventDefault();event.stopImmediatePropagation();}
            if(event.key==='Escape')finish(false);
            else if(event.key==='Tab')(document.activeElement===cancel?confirm:cancel).focus();
            else if(event.key==='Enter'||event.key===' ')finish(document.activeElement===confirm);
        };
        const onCancel=event=>{event.preventDefault();event.stopImmediatePropagation();finish(false);},onClose=()=>finish(false);
        pendingSettingsConfirm=finish;bindButtonPress(cancel,()=>finish(false));bindButtonPress(confirm,()=>finish(true));
        dialog.addEventListener('keydown',onKey,true);dialog.addEventListener('cancel',onCancel,true);dialog.addEventListener('close',onClose);cancel.focus({preventScroll:true});restoreScroll();
    });
}
const generationError=error=>notices.error(summarizeError(error).brief,errorTitle(error,'生图失败'),{escapeHtml:true,timeOut:9000,onclick:()=>{void errorPopup(error,{detail:true});}});
function reasoningFormat(){const r=ctx().powerUserSettings?.reasoning||{};return {prefix:ctx().substituteParams?.(r.prefix||'')??r.prefix,suffix:ctx().substituteParams?.(r.suffix||'')??r.suffix};}
function blocks(message,swipe=message.swipe_id??0) {
    const text=(message.swipe_id??0)===swipe?message.mes:message.swipes?.[swipe];
    if(typeof text!=='string')return [];
    const main=parseBodyBlocks(text,settings.pattern,reasoningFormat());
    return [...main,...secondaryBlocks(message,swipe,text,main.length)];
}
function identity(message,block) { return `${message.swipe_id??0}:${blockSlot(block)}`; }
function state(message,key,availableBlocks) {
    const at=key.indexOf(':'),swipe=Number(key.slice(0,at)),slot=key.slice(at+1),prompt=promptIdentity(slot.replace(/^(?:body:)?\d+:/,''));
    if(slot.startsWith('secondary:'))return readSwipeImage(message,swipe,slot);
    const all=(availableBlocks??blocks(message,swipe)).filter(b=>!b.secondary),unique=all.filter(b=>promptIdentity(b.prompt)===prompt).length===1;
    const block=all.find(b=>blockSlot(b)===slot);
    return readSwipeImage(message,swipe,slot,unique,block?`${block.index}:${block.prompt}`:undefined);
}
function currentChat() { return String(ctx().getCurrentChatId()); }
const roleKey='miao_nai_image_role_bindings';
const captureSettings=()=>({start:settings.startTag,end:settings.endTag});
function roleBindingSnapshot(){
    const host=ctx(),scope=archiveContext(host);
    return {scope,metadata:host.chatMetadata,text:host.chatMetadata?.[roleKey]??'',available:!!(host.chatMetadata&&scope.chatId&&host.saveMetadata)};
}
async function saveRoleBindings(snapshot,text){
    roleList(text);
    const {metadata,scope,available}=roleBindingSnapshot();
    if(!available||metadata!==snapshot.metadata||scope.cardId!==snapshot.scope.cardId||scope.chatId!==snapshot.scope.chatId){
        throw Error('角色卡或存档已切换，请重新打开设置');
    }
    const previous=metadata[roleKey];
    if(text.trim())metadata[roleKey]=text;
    else delete metadata[roleKey];
    try{if(await ctx().saveMetadata()===false)throw Error('保存失败');}
    catch{
        if(previous===undefined)delete metadata[roleKey];else metadata[roleKey]=previous;
        throw Error('无法保存当前存档的角色 tag');
    }
    notices.success('当前存档的角色 tag 已保存');
}
const {generationIdentity,captureTarget,liveMessage,taskTarget}=createImageTaskTargets({
    getMessages:()=>ctx().chat,currentChat,blocks,identity,
});
function taskFor(message,block){
    return [...running.values()].find(task=>{const target=taskTarget(task);return target?.message===message&&target.block.start===block.start;});
}
function generate(message,block,{automatic=false,egg,requiresFinalEggTag=false}={}) {
    const chat=currentChat(),swipe=message.swipe_id??0;
    const start=()=>{
        const live=liveMessage(message);
        if(chat!==currentChat()||!live||(live.swipe_id??0)!==swipe)throw Error('聊天或分支已切换，请重新生成');
        const current=blocks(live).find(b=>b.start===block.start&&b.raw===block.raw);
        if(!current)throw Error('原 tag 已删除或修改，请重新生成');
        return startGeneration(live,current,{automatic,egg:egg===true,requiresFinalEggTag});
    };
    if(block.secondary&&egg===undefined){
        requiresFinalEggTag=block.egg==null;
        egg=settings.eggProfileEnabled&&(block.egg??(blocks(message).filter(b=>b.secondary).at(-1)?.start===block.start));
    }
    if(egg!==undefined||!settings.eggProfileEnabled){try{return start();}catch(error){generationError(error);return;}}
    return eggMarkerCache.read().then(marker=>{
        const parsed=parseGenerationBody(liveMessage(message)?.mes??'',settings.pattern,reasoningFormat(),marker);
        const selection=selectEggBlock(parsed,{implicitEgg:!secondaryEnabled(settings)&&mainOutputOptions().egg});
        egg=selection.block?.start===block.start;requiresFinalEggTag=egg&&selection.implicit;
        return start();
    }).catch(generationError);
}
function tagEditor(message,block){
    const chat=currentChat(),swipe=message.swipe_id??0;
    return async prompt=>{
        const live=liveMessage(message);
        if(chat!==currentChat()||!live||(live.swipe_id??0)!==swipe)throw Error('聊天或分支已切换，请重新打开提示词');
        if(taskFor(live,block))throw Error('这个 tag 正在生图，请完成后再编辑');
        if(streamActive&&generationChat===chat&&live===latestImageMessage(ctx().chat))throw Error('请等待本次回复输出完成后再编辑');
        const oldTags=readSecondaryTags(live,swipe);
        let next,updatedTags;
        if(block.secondary){
            if(oldTags[block.secondaryIndex]?.prompt!==block.prompt)throw Error('原 tag 已变化，请重新打开提示词');
            const edit=editedTag(block.raw,{...block,start:0},prompt,secondaryPattern,reasoningFormat());
            next={block:{...block,prompt:edit.block.prompt,raw:edit.text}};
            updatedTags=oldTags.map((tag,index)=>index===block.secondaryIndex?{...tag,prompt:edit.block.prompt}:tag);
        }else next=editedTag(live.mes,block,prompt,settings.pattern,reasoningFormat());
        buildRequest(settings.profiles[settings.active],next.block.prompt);
        const record=state(live,identity(live,block)),oldText=live.mes;
        if(block.secondary)writeSecondaryTags(live,swipe,updatedTags);
        else{live.mes=next.text;if(live.swipes)live.swipes[swipe]=next.text;}
        moveSwipeImage(live,swipe,blockSlot(block),blockSlot(next.block),record);
        try{await saveImageChat();}
        catch(error){
            if(block.secondary&&readSecondaryTags(live,swipe)===updatedTags){
                writeSecondaryTags(live,swipe,oldTags);moveSwipeImage(live,swipe,blockSlot(next.block),blockSlot(block),record);
            }else if(!block.secondary&&live.mes===next.text){
                live.mes=oldText;if(live.swipes)live.swipes[swipe]=oldText;moveSwipeImage(live,swipe,blockSlot(next.block),blockSlot(block),record);
            }
            throw error;
        }
        if(chat!==currentChat()||(live.swipe_id??0)!==swipe)return;
        const root=document.querySelector(`#chat .mes[mesid="${ctx().chat.indexOf(live)}"] .mes_text`);
        const old=[...(root?.querySelectorAll('.miao-image-card')||[])].find(card=>card.dataset.miaoKey===`${swipe}:${blockSlot(block)}`);
        if(old){old._cancelGesture?.();old.replaceWith(makeCard(live,next.block));}
        renderAll();
        if(settings.mode!=='manual'||imageVersions(record).some(version=>version.url&&!version.deleted))generate(live,next.block);
    };
}
function startGeneration(message,block,{automatic=false,egg=false,requiresFinalEggTag=false}={}) {
    message=liveMessage(message);if(!message)throw Error('原楼层已切换，请重新点击当前图片');
    const chat=currentChat(),taskId=generationIdentity(message,block,chat);
    const existing=running.get(taskId)||taskFor(message,block);if(existing)return existing.promise;
    const {profile,profileId,profileName,source:profileSource}=selectGenerationProfile(settings,{egg});
    requiresFinalEggTag=profileSource==='egg'&&requiresFinalEggTag;
    const request=buildRequest(profile,expandRoleTags(block.prompt,roleList(roleBindingSnapshot().text)),block.frame);
    request.vibes=selectVibes(profile,settings.vibeLibrary);
    const storage={root:validateFolder(settings.folder),context:archiveContext(ctx())};
    if(autoSession?.chat===chat)autoSession.attempted.add(taskId);
    const task={
        ...generationOptions(settings),
        ...captureTarget(message,block,chat,requiresFinalEggTag),
        status:'排队中',toolsEpoch:chatImageCards.toolsEpoch(),
    };
    const waiting=running.size>0||settings.cloudQueue;running.set(taskId,task);renderAll();
    if(waiting)notices.info('已加入生图队列','喵喵文生图');
    const run=async()=>{
        let target=taskTarget(task);if((automatic&&!settings.enabled)||!target)return;
        if(automatic && !canAutoGenerate(ctx().chat,target.message,settings.mode,streamActive))return;
        const folder=storage.root;
        task.status='正在生图'; renderAll();
        const data=await submitImage(request,task,{
            canContinue:()=>{
                const target=taskTarget(task);
                return !!target&&(!automatic||canAutoGenerate(ctx().chat,target.message,settings.mode,streamActive));
            },
            onStatus:status=>{task.status=status;renderAll();},
        });
        const url=await saveGeneratedImage(data,folder,`miao-${Date.now()}-${randomId()}`);
        if(rememberImage(settings.imageArchive,url,storage.context,location.href))save();
        // Switching swipes does not invalidate an image already being generated.
        target=taskTarget(task,true);if(!target) { notices.info('图片已保存，但原消息已删除或修改：'+url); return; }
        const targetSlot=blockSlot(target.block),record=state(target.message,`${task.swipe}:${targetSlot}`);
        writeSwipeImage(target.message,task.swipe,targetSlot,appendImageVersion(record,{url,request,tagPrompt:block.prompt,profileId,profileName,archive:storage.context,created:Date.now()}));
        // Show the result before waiting for ST's chat-save request.
        if(running.get(taskId)===task)running.delete(taskId);renderAll();
        if(record&&task.toolsEpoch===chatImageCards.toolsEpoch()&&(target.message.swipe_id??0)===task.swipe){
            const root=document.querySelector(`#chat .mes[mesid="${ctx().chat.indexOf(target.message)}"] .mes_text`);
            const card=[...(root?.querySelectorAll('.miao-image-card')||[])].find(n=>n.dataset.miaoKey===identity(target.message,target.block));
            if(card)card.querySelector('.miao-image-tools').hidden=false;
        }
        await saveImageChat();
        notices.success('生图完成','喵喵文生图');
    };
    task.promise=enqueue(()=>run().catch(generationError).finally(()=>{
        if(running.get(taskId)===task)running.delete(taskId);
        renderAll();
    }));
    return task.promise;
}
let promptConfigSaving=false;
async function savePromptConfig(next){
    if(promptConfigSaving)throw Error('提示词配置正在保存，请稍后重试');
    promptConfigSaving=true;
    const previous=settings.promptConfig;
    settings.promptConfig=next;
    try{await persistSettings();eggMarkerCache.invalidate();}
    catch(error){if(settings.promptConfig===next)settings.promptConfig=previous;throw error;}
    finally{promptConfigSaving=false;}
}
let savingSecondarySettings=false;
async function saveSecondarySettings(source,values,library){
    if(savingSecondarySettings)throw Error('副API 设置正在保存');
    savingSecondarySettings=true;
    const previous=settings.tagSource,previousConnection=settings.secondaryTagAPI;
    const previousLibrary=settings.secondaryTagPresets;
    let restoreKey;
    try{
        if(getCurrentUserHandle()!==directUser)throw Error('酒馆用户已切换，请刷新页面后重试');
        if(values){
            const next=secondaryConnection(values),vault=secondaryVault(next.url);
            delete next.maxTags;
            const previousKey=await vault.get(),input=values.key.trim(),key=input||previousKey;
            if(!key)throw Error('请填写此副API 地址的 Key');
            const {persistent}=await vault.status();
            if(!input&&persistent&&previousConnection?.url===next.url&&previousConnection.remember===next.remember)next.remember=true;
            await vault.set(key,next.remember);
            restoreKey=()=>vault.set(previousKey,persistent);
            settings.secondaryTagPresets??=readSecondaryLibrary(settings);
            settings.secondaryTagAPI=next;
        }
        if(library)settings.secondaryTagPresets=library;
        settings.tagSource=source;
        await persistSettings();
        eggMarkerCache.invalidate();
        autoSession=null;secondaryGeneration.sourceChanged();
        if(previous!==source)refreshFloating();
        renderAll();
    }catch(error){
        settings.tagSource=previous;settings.secondaryTagAPI=previousConnection;settings.secondaryTagPresets=previousLibrary;
        await restoreKey?.().catch(()=>{});
        throw error;
    }finally{savingSecondarySettings=false;}
}
async function saveDrawingRules(values){
    await savePromptConfig(withDrawingOptions(settings.promptConfig,values));
    secondaryGeneration.cancel();
}
function resolvedTheme(){return 'host';}
function applyTheme() {
    document.querySelectorAll('.miao-settings,.miao-image-card').forEach(n=>n.dataset.theme=resolvedTheme());
}
async function testImage() {
    try{
    const request=buildRequest(settings.profiles[settings.active],'1girl, adult woman, white dress, flower garden, sunlight');
    request.vibes=selectVibes(settings.profiles[settings.active],settings.vibeLibrary);
    const folder=validateFolder(settings.folder),scope={...generationOptions(settings)};
    const url=await enqueue(async()=>{
        const data=await submitImage(request,scope);
        return saveGeneratedImage(data,folder,`test-${Date.now()}-${randomId()}`);
    });
    await openImage(url);
    }catch(error){generationError(error);}
}
function saveCapture(start,end) {
    const pattern=delimiterPattern(start,end);settings.startTag=start;settings.endTag=end;settings.pattern=pattern;save();renderAll();notices.success('捕捉标签已保存');
}
async function downloadImage(url,name) {
    if(!name){try{name=decodeURIComponent(new URL(url,location.href).pathname.split('/').at(-1))||'miao-image.png';}catch{name='miao-image.png';}}
    const format=settings.exportFormat;
    if(format!=='jpg'&&!isTT()&&downloadLocalPNG({url,name}))return;
    const file=await inStage('image-export',()=>imagePresentation.file({url,name},format));return saveFile(file.blob,file.name);
}
async function saveDownload(blob,name,format=settings.exportFormat){
    ({blob,name}=await inStage('image-export',()=>prepareImageExport(blob,name,format)));
    return saveFile(blob,name);
}
async function saveFile(blob,name){
    if(isTT()&&typeof hostUtils.download==='function')return hostUtils.download(blob,name,blob.type,{throwOnFailure:true});
    return downloadBrowserBlob(blob,name);
}
async function exportPromptFile(profile){
    // Snapshot before reading the image so edits during export cannot mix two configurations.
    const bundle=Array.isArray(profile),snapshots=structuredClone(bundle?profile:[profile]),items=[];
    if(!snapshots.length||snapshots.length>100)throw Error('配置包需包含 1～100 个串');
    for(const snapshot of snapshots){const preview=await exportPreview(snapshot.preview?.url);items.push(promptFileData(snapshot,preview));}
    const data=bundle?promptBundleData(items):items[0],blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'}),name=bundle?`喵喵NAI-配置包-${items.length}串.json`:promptFilename(data.name);
    if(blob.size>(bundle?PROMPT_BUNDLE_LIMIT:PROMPT_FILE_LIMIT))throw Error(bundle?'配置包不能超过 20 MB':'NAI 串文件不能超过 1 MB');
    return prepareFileDownload(blob,name);
}
function prepareFileDownload(blob,name){
    const ios=isTT()&&(window.__TAURITAVERN_HOST__?.platform==='ios'||/iPad|iPhone|iPod/.test(navigator.userAgent)||navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
    if(!ios)return saveFile(blob,name);
    const file=new File([blob],name,{type:blob.type}),result={name,save:()=>saveFile(file,name),copy:async()=>{
        if(typeof hostUtils.copyText==='function')await hostUtils.copyText(name);else await navigator.clipboard.writeText(name);
        notices.success('文件名已复制');
    }};
    // Start Web Share from the prepared file's button to retain the required user gesture.
    try{if(typeof navigator.share==='function'&&navigator.canShare?.({files:[file]}))result.share=async()=>{
        try{await navigator.share({files:[file],title:name});}catch(error){if(error.name!=='AbortError')throw error;}
    };}catch{}
    return result;
}
async function downloadImages(images){
    const format=settings.exportFormat;
    const ios=window.__TAURITAVERN_HOST__?.platform==='ios'||/iPad|iPhone|iPod/.test(navigator.userAgent)||navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1;
    if(ios&&images.length>1)return showImageBatchExport({parent:settingsPopup.dlg,images,prepareFile:image=>imagePresentation.file(image,format),saveFile,makeZip:async files=>{
        if(!globalThis.JSZip)await import('/lib/jszip.min.js');const zip=new JSZip();for(const file of files)zip.file(file.name,file.blob);return zip.generateAsync({type:'blob',compression:'STORE'});
    }});
    await downloadImageSelection(images,{downloadURL:format!=='jpg'&&!isTT()?image=>downloadLocalPNG(image):undefined,saveBlob:(blob,name)=>saveDownload(blob,name,format)});
}
function imageRecord(url){
    const path=value=>{try{return localImagePath(value);}catch{return value;}};
    for(const message of ctx().chat)for(const {record} of swipeImageRecords(message))for(const version of imageVersions(record))if(path(version.url)===path(url))return version;
    for(const profile of settings.profiles)if(profile.preview?.url&&path(profile.preview.url)===path(url))return {profileName:profile.name,...profile.preview};
}
async function showImageParameters(item,image,parent){
    const box=el('section',undefined,'miao-image-parameters'),header=el('header',undefined,'miao-parameter-header'),copy=el('button','复制参数','miao-button');
    copy.type='button';copy.disabled=true;header.append(el('h3','图片参数'),copy);
    const status=el('p','正在读取原图…','miao-muted'),scroll=el('div',undefined,'miao-parameter-scroll');scroll.tabIndex=0;scroll.setAttribute('aria-label','图片参数内容');box.append(header,status,scroll);
    const popup=showPanelPage(box,{parent,kind:'parameters',closeLabel:'返回图片'});
    let complete;
    bindButtonPress(copy,async()=>{try{await navigator.clipboard.writeText(complete);status.textContent='已复制';}catch{status.textContent='复制失败，可长按或选中提示词复制';}});
    try{
        const response=await checkedFetch('image-download',item.url),blob=await response.blob();
        let metadata;try{metadata=await readGenerationMetadata(blob);}catch(error){metadata={error:error.message};}
        if(!box.isConnected)return;
        metadata.width??=image.naturalWidth;metadata.height??=image.naturalHeight;
        const info=generationInfo(metadata,imageRecord(item.url)),p=info.parameters,grid=el('dl',undefined,'miao-parameter-grid');scroll.append(grid);
        const value=(key,label,data)=>{if(data===undefined||data===null)return;const row=el('div'),output=el('dd',typeof data==='boolean'?(data?'开启':'关闭'):String(data));output.dataset.field=key;row.append(el('dt',label),output);grid.append(row);};
        value('profile','配置',info.profileName);value('model','模型',info.model);if(info.width&&info.height)value('size','尺寸',`${info.width} × ${info.height}`);
        for(const [key,label,data] of [['steps','步数',p.steps],['scale','Guidance',p.scale],['seed','种子',p.seed],['sampler','采样器',p.sampler],['schedule','噪声表',p.noise_schedule??p.scheduler],['cfg_rescale','CFG Rescale',p.cfg_rescale],['sm','SMEA',p.sm],['sm_dyn','SMEA Dyn',p.sm_dyn]])value(key,label,data);
        const prompt=(label,text,key)=>{const section=el('section'),pre=el('pre',text??'未记录');pre.dataset.field=key;section.append(el('h4',label),pre);scroll.append(section);};
        prompt('正面提示词',info.prompt,'prompt');prompt('负面提示词',info.negative,'negative');
        info.characters.forEach((character,index)=>{prompt(`角色 ${index+1} · 正面`,character.positive,`character-${index}-positive`);if(character.negative)prompt(`角色 ${index+1} · 负面`,character.negative,`character-${index}-negative`);if(character.centers)prompt(`角色 ${index+1} · 位置`,JSON.stringify(character.centers),`character-${index}-centers`);});
        if(info.source)prompt('模型来源',info.source,'source');
        const extra=el('details',undefined,'miao-parameter-extra');extra.append(el('summary','其他生成参数'));scroll.append(extra);
        extra.addEventListener('toggle',()=>{if(!extra.open||extra.querySelector('pre'))return;const omit=new Set(['prompt','uc','negative_prompt','v4_prompt','v4_negative_prompt','model','width','height','steps','scale','seed','sampler','noise_schedule','scheduler']);extra.append(el('pre',JSON.stringify({parameters:Object.fromEntries(Object.entries(p).filter(([key])=>!omit.has(key))),metadata:info.metadata},null,2)));});
        complete=JSON.stringify({profileId:info.profileId,profileName:info.profileName,model:info.modelId||info.model,source:info.source,width:info.width,height:info.height,prompt:info.prompt,uc:info.negative,...p},null,2);copy.disabled=false;
        status.textContent=metadata.error?'原图元数据读取失败，已显示现有生成记录':!info.prompt&&!info.negative?'图片未包含可识别的提示词信息':'';
    }catch(error){status.textContent='原图读取失败：'+error.message;}
    finally{await popup;}
}
async function openImage(url,name,gallery,options={}) {
    const view=el('div',undefined,'miao-image-viewer'),image=el('img');
    const items=gallery?.length?[...gallery]:[{url,name:name||decodeURIComponent(new URL(url,location.href).pathname.split('/').at(-1))}];
    let index=Math.max(0,items.findIndex(item=>options.selected?item===options.selected:item.url===url)),dispose=()=>{},close=()=>{},dialog,controlsVisible=false,deleting=false,regenerating=false;
    view.append(image);image.dataset.initialFocus='true';view.dataset.gallery=String(!!gallery);
    const setControls=visible=>{controlsVisible=visible;if(dialog)dialog.dataset.controlsVisible=String(visible);};
    const actions=el('nav',undefined,'miao-viewer-actions'),parameters=el('button','图片参数','miao-button'),remove=el('button','删除图片','miao-button miao-danger'),regenerate=el('button','重新生成','miao-button');
    actions.setAttribute('aria-label','图片操作');parameters.type=remove.type='button';actions.append(parameters,remove);view.append(actions);
    if(options.regenerate){regenerate.type='button';actions.prepend(regenerate);}
    const navigation=el('nav',undefined,'miao-gallery-navigation');navigation.setAttribute('aria-label',options.navigationLabel||'图库浏览');
    const previous=el('button','‹','miao-button'),next=el('button','›','miao-button'),position=el('span');
    previous.type=next.type='button';previous.setAttribute('aria-label','上一张');next.setAttribute('aria-label','下一张');position.setAttribute('aria-live','polite');
    navigation.append(previous,position,next);if(gallery?.length>1)view.append(navigation);
    const change=step=>{const target=index+step;if(deleting||regenerating||target<0||target>=items.length)return;index=target;paint();};
    const updateButtons=()=>{
        const busy=deleting||regenerating;
        parameters.disabled=regenerate.disabled=busy;regenerate.textContent=regenerating?'生成中…':'重新生成';
        previous.disabled=busy||index===0;next.disabled=busy||index===items.length-1;
        navigation.hidden=items.length<2;
        try{imageArchiveLocation(items[index].url,location.href);remove.disabled=busy;}catch{remove.disabled=true;}
    };
    const paint=()=>{
        dispose();image.alt=items[index].name||'图片预览';bindImage(image,items[index].url);
        position.textContent=`${index+1} / ${items.length}`;updateButtons();
        dispose=bindImageZoom(view,image,{onTap:()=>setControls(!controlsVisible),onPrevious:()=>change(-1),onNext:()=>change(1)});
    };
    bindButtonPress(previous,()=>change(-1));bindButtonPress(next,()=>change(1));paint();
    bindButtonPress(parameters,guard(()=>{if(!deleting&&!regenerating)return showImageParameters(items[index],image,dialog);}));
    bindButtonPress(regenerate,guard(async()=>{
        if(deleting||regenerating||!options.regenerate)return;
        regenerating=true;updateButtons();
        try{await options.regenerate(items[index]);}
        finally{regenerating=false;if(view.isConnected)paint();}
    }));
    bindButtonPress(remove,guard(async()=>{
        if(deleting||regenerating)return;deleting=true;updateButtons();
        try{
            const item=items[index],file=imageArchiveLocation(item.url,window.location.href);
            if(!await deleteImages(file.folder,[file.name],{parent:dialog}))return;
            if(!view.isConnected)return;
            items.splice(items.indexOf(item),1);if(!items.length){close();return;}index=Math.min(index,items.length-1);paint();
        }finally{
            deleting=false;if(view.isConnected)updateButtons();
        }
    }));
    view.addEventListener('keydown',event=>{if(event.key==='Tab')setControls(true);});
    try{await showPopup(view,POPUP_TYPE.TEXT,'',{wide:true,onOpen:popup=>{
        dialog=popup.dlg;dialog.classList.add('miao-image-viewer-dialog');setControls(false);
        const closeButton=dialog.querySelector('.miao-page-controls button');if(closeButton)closeButton.textContent='×';
        close=()=>{if(popup.completeAffirmative)popup.completeAffirmative();else popup.dlg.close();};
    }});}finally{dispose();}
}
async function queueStatus() {
    const url=validateQueueURL(settings.queueUrl);
    return requestQueue(url+'/ping');
}
const translatePrompt=createPromptTranslator({getHeaders:()=>ctx().getRequestHeaders()});
async function showPrompt(prompt,vibes=[],profileName='',pending=false,vibeEnabled=true,onEdit,selectionNote=''){
    const view=el('section',undefined,'miao-prompt-view'),original=el('pre',prompt);view.append(el('h3','绘图提示词'),original);let popup;
    const metadata=el('div',undefined,'miao-prompt-metadata');if(selectionNote)metadata.append(el('span',selectionNote),el('span','Vibe 随实际选中的配置确定'));else metadata.append(el('span',(pending?'当前配置：':'配置：')+(profileName||'未记录')),el('span',(pending?'Vibe 候选：':'Vibe：')+(pending&&!vibeEnabled?'已关闭':vibes.length?vibes.map(v=>v.name||v.id).join('、'):pending?'未选择':'未使用')));view.append(metadata);
    const actions=el('div',undefined,'miao-translation-actions'),buttons=new Map();
    const providers=[['google','Google 翻译'],['bing','Microsoft 翻译']];
    for(const [provider,label] of providers){const button=el('button',label,'miao-button');button.type='button';button.dataset.translationProvider=provider;button.onclick=()=>runTranslation(provider);buttons.set(provider,button);actions.append(button);}
    const note=el('p','','miao-muted');note.setAttribute('role','status');note.hidden=true;
    const fallback=el('a','在 Google 翻译中打开');fallback.href='https://translate.google.com/?'+new URLSearchParams({sl:'auto',tl:'zh-CN',text:prompt,op:'translate'});fallback.target='_blank';fallback.rel='noopener noreferrer';fallback.hidden=true;
    const translated=el('pre');translated.hidden=true;translated.setAttribute('aria-live','polite');
    const runTranslation=async(provider)=>{const button=buttons.get(provider);if(button.disabled)return;for(const item of buttons.values())item.disabled=true;button.textContent='翻译中…';note.textContent='';note.hidden=fallback.hidden=translated.hidden=true;let failed=false;try{
        const result=await translatePrompt(prompt,(index,total)=>{button.textContent=total>1?`翻译中 ${index}/${total}`:'翻译中…';},{provider});
        translated.textContent=result;translated.hidden=false;
        note.textContent=providers.find(([name])=>name===provider)[1];note.hidden=false;
    }catch(error){failed=true;note.textContent=['TimeoutError','AbortError'].includes(error.name)?'翻译超时，请重试':error instanceof TypeError?'翻译连接失败，请重试':String(error.message||error);note.hidden=false;fallback.hidden=provider!=='google';
    }finally{for(const [name,label] of providers){const item=buttons.get(name);item.disabled=false;item.textContent=failed&&name===provider?'重试 '+label:label;}}};
    if(onEdit){
        const saveLabel=pending&&settings.mode==='manual'?'保存提示词':'保存并生成新图';
        const edit=el('button','编辑提示词','miao-button'),editor=el('div',undefined,'miao-tag-editor'),input=el('textarea'),controls=el('div',undefined,'miao-actions'),commit=el('button',saveLabel,'miao-button'),cancel=el('button','取消编辑','miao-button'),error=el('p','','miao-muted');
        edit.type=commit.type=cancel.type='button';input.value=prompt;input.setAttribute('aria-label','编辑本次 tag 提示词');error.setAttribute('role','alert');editor.hidden=true;controls.append(commit,cancel);editor.append(input,controls,error);view.append(edit,editor);
        edit.onclick=()=>{editor.hidden=false;original.hidden=edit.hidden=actions.hidden=true;input.focus({preventScroll:true});};
        cancel.onclick=()=>{editor.hidden=true;original.hidden=edit.hidden=actions.hidden=false;error.textContent='';};
        commit.onclick=async()=>{if(commit.disabled)return;commit.disabled=cancel.disabled=true;error.textContent='';try{await onEdit(input.value);if(popup?.completeAffirmative)popup.completeAffirmative();else popup?.dlg.close();}catch(cause){error.textContent=String(cause.message||cause);}finally{commit.disabled=cancel.disabled=false;}};
    }
    view.append(actions,note,fallback,translated);await showPopup(view,POPUP_TYPE.TEXT,'',{wide:true,onOpen:value=>{popup=value;popup.dlg.classList.add('miao-content-dialog');}});
}
async function importVibeFiles(files){
    const items=await readVibeFiles(files);
    const result=await direct.import({data:{vibes:items}});
    try{await persistSettings();}catch(error){throw Error(`已写入 ${result.length} 个 Vibe，但列表保存失败，请点击设置「保存」后重试：${error.message}`);}
    notices.success(`已导入 ${result.length} 个 Vibe`);return result;
}
async function exportVibeFiles(ids){
    const {blob,name}=await createVibePackage(await direct.export(ids));
    return prepareFileDownload(blob,name);
}
function changeFolder(value) {
    settings.folder=validateFolder(value);
    if(!settings.folders.includes(settings.folder))settings.folders.push(settings.folder);
    save();
}
function sceneFromImage(url){
    for(const message of ctx().chat)for(const {slot,record} of swipeImageRecords(message))for(const version of imageVersions(record))if(version.url&&localImagePath(version.url)===localImagePath(url))return version.tagPrompt??slot.replace(/^(?:(?:body|secondary):)?\d+:/,'');
    return '';
}
function draftFromImage(url,scenePrompt=sceneFromImage(url),profileName){
    return {name:profileName?`${profileName} · 场景收藏`:'场景收藏',positive:scenePrompt,images:[url]};
}
const favoriteUploads=new WeakMap();
async function saveFavorite(draft,files=[]){
    if(!favoritesEnabled(settings))throw Error('请先在「生成」页开启收藏提示词');
    validateFavorite(draft,location.href);
    if(draft.images.length+files.length>FAVORITE_IMAGE_LIMIT)throw Error(`每条收藏最多 ${FAVORITE_IMAGE_LIMIT} 张例图`);
    for(const file of files){if(!['image/png','image/jpeg','image/webp'].includes(file.type))throw Error('例图仅支持 PNG、JPG、WebP');if(file.size>18*1024*1024)throw Error('每张例图不能超过 18 MB');}
    const images=[...draft.images];
    for(const file of files){
        let url=favoriteUploads.get(file);
        if(!url){
            // Decode before storing so a corrupt upload cannot become a saved example.
            const image=await decodeImage(file);
            image.close?.();
            const extension={'image/png':'png','image/jpeg':'jpg','image/webp':'webp'}[file.type];
            const data=await blobBase64(file);url=await inStage('image-save',()=>saveBase64AsFile(data,FAVORITE_FOLDER,`favorite-${Date.now()}-${randomId()}`,extension));
            favoriteUploads.set(file,url);
        }
        images.push(url);
    }
    const result=await favorites.save({...draft,images});notices.success('收藏已保存','喵喵文生图');return result;
}
async function generateFavorite(item,profileId){
    if(!favoritesEnabled(settings))throw Error('请先在「生成」页开启收藏提示词');
    const favorite=favorites.list().find(value=>value.id===item.id);if(!favorite)throw Error('收藏已删除，请刷新列表');
    if('negative' in favorite||'positiveSuffix' in favorite)throw Error('请先编辑这条收藏，确认只保留模型场景词后保存');
    if(favorite.images.length>=FAVORITE_IMAGE_LIMIT)throw Error(`每条收藏最多 ${FAVORITE_IMAGE_LIMIT} 张例图，请先移除不需要的例图`);
    const profile=settings.profiles.find(profile=>profile.id===profileId);if(!profile)throw Error('配置已删除，请重新选择');
    const request=buildRequest(structuredClone(profile),favorite.positive);request.vibes=selectVibes(profile,settings.vibeLibrary);
    const scope={folder:validateFolder(settings.folder),...generationOptions(settings)},id=favorite.id,scene=favorite.positive;
    const valid=()=>{if(!favoritesEnabled(settings))throw Error('收藏功能已关闭，取消等待中的收藏生图');const current=favorites.list().find(item=>item.id===id);if(!current||current.positive!==scene)throw Error('收藏已删除或场景词已修改，取消本次生图');if(current.images.length>=FAVORITE_IMAGE_LIMIT)throw Error('收藏例图已满，请先移除部分例图');return true;};
    notices.info(`已加入生图队列 · ${profile.name}`,'喵喵文生图');
    return enqueue(async()=>{
        valid();const data=await submitImage(request,scope,{canContinue:valid});
        const url=await saveGeneratedImage(data,scope.folder,`miao-${Date.now()}-${randomId()}`);
        const current=favorites.list().find(item=>item.id===id);
        if(!current||current.positive!==scene){notices.info('收藏已删除或场景词已修改，原图仍保存在图片目录','喵喵文生图');return url;}
        try{if(await favorites.addImage(id,url))notices.success('生成完成，已加入这条收藏的例图','喵喵文生图');else notices.info('收藏已删除，原图仍保存在图片目录','喵喵文生图');}
        catch(error){throw Error('图片已保存，但加入收藏失败，可在图片页重新收藏：'+error.message);}
        return url;
    });
}
async function imageAPI(endpoint,body) {
    const res=await checkedFetch(endpoint==='delete'?'image-delete':'image-list','/api/images/'+endpoint,{method:'POST',headers:ctx().getRequestHeaders(),body:JSON.stringify(body)},{fetchImpl:hostFetch});
    return res;
}
async function listImages(folder) {
    folder=validateArchivePath(folder);
    indexChatImages();
    const names=folder.includes('/')?[]:await (await imageAPI('list',{folder,sortField:'date',sortOrder:'desc'})).json();
    const images=names.filter(name=>typeof name==='string'&&imageDay(name)).map(name=>({folder,name,day:imageDay(name),url:archiveImageURL(folder,name)}));
    for(const item of Object.values(settings.imageArchive))if(item.folder.includes('/')&&(item.folder===folder||item.folder.startsWith(folder+'/'))&&imageDay(item.name))images.push({...item,day:imageDay(item.name),url:archiveImageURL(item.folder,item.name)});
    return archiveItems(images,settings.imageArchive);
}
function indexChatImages(){
    const context=archiveContext(ctx());let changed=false;
    for(const message of ctx().chat)for(const {record} of swipeImageRecords(message))for(const version of imageVersions(record))if(!version.deleted&&version.url)changed=rememberImage(settings.imageArchive,version.url,version.archive||record.archive||context,location.href)||changed;
    if(changed)save();
}
async function cleanOldImages(folder,days,visibleImages){
    const visible=new Set(visibleImages.map(image=>image.url)),current=(await listImages(folder)).filter(image=>visible.has(image.url));
    const plan=planHistoryCleanup(current,{days,profiles:settings.profiles,favorites:favorites.list(),base:location.href});
    if(!plan.images.length){notices.info('没有符合条件的历史图片；收藏和例图会保留','历史清理');return false;}
    return deleteImages(folder,plan.images.map(image=>image.name),{preserveSamples:true,days});
}
async function deleteImages(folder,names,{parent,preserveSamples=false,days}={}) {
    folder=validateArchivePath(folder);
    const listing=await listImages(folder),allowed=new Map();
    for(const item of listing){if(names.includes(item.name)&&allowed.has(item.name)&&allowed.get(item.name).url!==item.url)throw Error('存在不同目录的同名图片，请进入具体目录后清理');allowed.set(item.name,item);}
    if(!names.length)return;
    if(names.some(name=>!allowed.has(name)))throw new Error('清理列表已变化，请刷新后重试');
    names=[...new Set(names)];
    const protectedImage=image=>favorites.protects(image.url)||preserveSamples&&isProtectedHistoryImage(image,{profiles:settings.profiles,favorites:favorites.list(),base:location.href});
    const protectedCount=names.filter(name=>protectedImage(allowed.get(name))).length;
    names=names.filter(name=>!protectedImage(allowed.get(name)));
    if(protectedCount)notices.info(`已保留 ${protectedCount} 张收藏或配置例图`,'喵喵文生图');
    if(!names.length)return false;
    const question=el('div');question.append(el('p',`删除 ${names.length} 张图片？目录：${folder}`),el('p','永久删除后，聊天中引用的原图也将失效。'));
    if(preserveSamples)question.append(el('p',`范围：当前分类中超过 ${days}×24 小时的图片。收藏提示词、收藏图片和配置例图保留。`));
    const previews=el('div',undefined,'miao-history-grid');
    for(const name of names.slice(0,24)){const image=el('img');image.alt=name;bindImage(image,allowed.get(name).url,{lazy:true});previews.append(image);}
    if(names.length>24)question.append(el('p',`共 ${names.length} 张，下方预览前 24 张。`));
    question.append(previews);
    if(!await confirmSettings(question,'删除图片',{parent}))return false;
    const removed=[];let failure;
    for(const name of names) {
        if(protectedImage(allowed.get(name)))continue;
        try {await imageAPI('delete',{path:`user/images/${allowed.get(name).folder}/${name}`});removed.push(name);}
        catch(error){failure=error;break;}
    }
    const paths=removed.map(name=>`user/images/${allowed.get(name).folder}/${name}`);let changed=false;
    for(const name of removed)delete settings.imageArchive[archiveImageURL(allowed.get(name).folder,name)];if(removed.length)save();
    for(const message of ctx().chat)for(const {swipe,slot,record} of swipeImageRecords(message)) {
        if(markImageVersionsDeleted(record,paths)){changed=true;writeSwipeImage(message,swipe,slot,record);}
    }
    for(const p of settings.profiles)if(p.preview?.url){try{const loc=imageArchiveLocation(p.preview.url,location.href);if(paths.includes(`user/images/${loc.folder}/${loc.name}`)){delete p.preview;save();settingsHost?.dispatchEvent(new Event('miao-profile-previews'));}}catch{}}
    if(changed)await ctx().saveChat();renderAll();
    for(const name of removed){
        try{
            const caches=await imagePresentation.legacyCachePaths(allowed.get(name).url);
            await Promise.allSettled(caches.map(path=>imageAPI('delete',{path})));
        }catch{/* Legacy cache cleanup is best effort after the original has been deleted. */}
    }
    if(removed.length)notices.success(`已清理 ${removed.length} 张图片`);
    if(failure)throw failure;
    return true;
}
async function openSettings(initialTab,initialFavorite,initialPage) {
    if(initialTab==='favorites'&&!favoritesEnabled(settings))throw Error('请先在「生成」页开启收藏提示词');
    if(!['resources','favorites'].includes(initialTab))initialTab=undefined;
    if(settingsPopup?.dlg?.isConnected||settingsHost?.isConnected){settingsPopup?.focus?.();if(initialTab)settingsHost.dispatchEvent(new CustomEvent('miao-open-section',{detail:{section:initialTab,favorite:initialFavorite}}));return;}
    const panel=createSettingsPanel({settings,save,persistSettings,initialTab,initialFavorite,favorites,saveFavorite,generateFavorite,sceneFromImage,
        confirmCustomVibeOrigin:({generationOrigin,encodeOrigin})=>confirmSettings(`在线编码将使用同一个 API Key。生图站点：${generationOrigin}\n编码站点：${encodeOrigin}\n只有在你信任该编码站点时才继续保存。`,'确认跨站点 Vibe 编码',{confirmLabel:'确认并保存'}),
        removeFavorite:async id=>{if(!await confirmSettings('删除这条收藏？图片文件会保留。','删除收藏'))return false;await favorites.remove(id);return true;},
        collectImage:url=>openSettings('favorites',draftFromImage(url)),
        getResourceStatus:()=>({...resourceUpdater.snapshot(),legacyWorldCleanupError}),checkResources:resourceUpdater.check,theme:resolvedTheme,onTheme:applyTheme,onError:errorPopup,
        confirmDeleteProfiles:profiles=>{const question=el('div'),list=el('ul',undefined,'miao-delete-profile-list');question.append(el('p',`删除选中的 ${profiles.length} 个串？`));for(const profile of profiles)list.append(el('li',profile.name));question.append(list,el('p','只移除配置，保留已保存的例图文件和聊天图片。'));return confirmSettings(question,`删除 ${profiles.length} 个串`);},
        refreshProfilePreview:(profile,options)=>profilePreviews.refresh(profile,{...options,scope:{folder:validateFolder(settings.folder),...generationOptions(settings)}}),getPreviewState:profile=>profilePreviews.state(profile),
        exportPromptFile,restorePromptPreview:async(preview,profile)=>{
            const data=await previewPNG(preview);ensureProfileIds([profile]);
            const url=await saveGeneratedImage(data,validateFolder(settings.folder),`sample-${Date.now()}-${randomId()}`);
            return {url,signature:sampleSignature(profile,settings.vibeLibrary,settings.samplePrompt),created:Date.now()};
        },
        onChange:async reason=>{
            if(reason===true&&!settings.installed)void guard(installDefaults)();
            if(reason!=='favorites'){
                autoSession=null;
                secondaryGeneration.cancelIfStale();
                refreshFloating();
            }
            renderAll();
        },
        saveKey:async(input,{notify=true}={})=>{await saveCurrentKey({input,vault:directVault,settings,writeServerKey:key=>writeSecret(SECRET_KEYS.NOVEL,key),fingerprint:fingerprintKey,save});if(notify)notices.success(settings.rememberDirectKey?'NAI Key 已保存到酒馆和当前设备，刷新后可继续使用':'NAI Key 已保存，直连 Key 仅在当前页面暂存');},
        saveCustomConnection:async(values,{notify=true}={})=>{if(getCurrentUserHandle()!==directUser)throw Error('酒馆用户已切换，请刷新页面后重试');await saveCustomConnection({settings,vault:customVault,...values,fingerprint:fingerprintKey,save});if(notify)notices.success('自定义连接已保存');},
        saveSecondarySettings,listSecondaryModels,saveDrawingRules,listDrawingWorlds,saveCustomDrawingWorld,readWorldOptions,saveWorldOptions,readWorldMacroSettings,saveWorldMacroSettings,readRoleBindings:roleBindingSnapshot,saveRoleBindings,testImage,installDefaults,installWorld,installRegex,listImages,deleteImages,cleanOldImages,changeFolder,saveCapture,queueStatus,openImage,downloadImages,bindImage,
        secondaryKeyAvailable:()=>settings.secondaryTagAPI?.url?secondaryVault(settings.secondaryTagAPI.url).get().then(Boolean):false,
        saveSecondaryPresets:library=>saveSecondarySettings('secondary',undefined,library),
        exportSecondaryPreset:preset=>{const {blob,name}=secondaryPresetFile(preset);return prepareFileDownload(blob,name);},
        lastSecondaryRequest:secondaryGeneration.lastRequest,
        chooseFloatingIcon:selected=>showFloatingIconPicker({parent:settingsPopup.dlg,selected}),
        checkUpdate:force=>updater.check(force),installUpdate:async()=>{await persistSettings();return updater.install();},refreshPage:()=>location.reload(),
        listVibes:()=>direct.list(),importVibeFiles,exportVibeFiles,
        directKeyStatus:async()=>{const vault=activeVault(),hash=connectionSnapshot(settings).keyHash,status=await vault.status(),key=await vault.get();return {...status,ready:Boolean(key&&hash&&await fingerprintKey(key)===hash),serverSaved:settings.naiConnection!=='custom'&&!!settings.keyHash};},clearDirectKey:async()=>{const custom=settings.naiConnection==='custom';await activeVault().clear();if(custom){settings.customKeyHash='';settings.connectionRevision++;save();}},
        closeSettings:()=>{if(pendingSettingsConfirm){pendingSettingsConfirm(false);return;}return settingsPopup?.completeAffirmative?settingsPopup.completeAffirmative():settingsPopup?.dlg.close();},
        setRememberDirectKey:async value=>{const custom=settings.naiConnection==='custom';await activeVault().remember(value);settings[custom?'rememberCustomKey':'rememberDirectKey']=value;save();},
        encodeVibe:async body=>{
            const connection=connectionSnapshot(settings),keyHash=connection.keyHash,cloudQueue=settings.cloudQueue,url=settings.queueUrl,snapshot=structuredClone(body),valid=()=>{if(getCurrentUserHandle()!==directUser)throw Error('酒馆用户已切换，请刷新页面后重试');assertConnection(settings,connection);return true;};
            return enqueue(async()=>{
                const prepared=await prepareGeneration(()=>direct.prepareEncode(snapshot,{expectedKeyHash:keyHash,connection}),{canContinue:valid});
                if(prepared.cached)return prepared.value;
                const generate=async controls=>{await waitForGeneration({canContinue:valid});return sendPrepared(prepared,{...controls,canContinue:valid,timeoutMs:180000});};
                return cloudQueue?runWithQueue({url,keyHash,requestJSON:requestQueue,generationTimeoutMs:180000,generate,canContinue:valid}):generate();
            });
        },renameVibe:body=>direct.rename(body),
        deleteVibe:async id=>{if(!await confirmSettings('删除这个 Vibe？所有配置中的引用也会移除。','删除 Vibe'))return false;await direct.delete(id);for(const p of settings.profiles)p.vibes=(p.vibes||[]).filter(v=>v.id!==id);save();return true;}});
    settingsHost=panel;
    try{await showPopup(panel,POPUP_TYPE.TEXT,'',{wide:true,okButton:'完成',onClosing:()=>{if(pendingSettingsConfirm){pendingSettingsConfirm(false);return false;}return true;},onOpen:popup=>{
        settingsPopup=popup;popup.dlg.classList.add('miao-settings-dialog');
        if(initialPage)showPanelPage(initialPage.content,{...initialPage.options,parent:popup.dlg}).finally(()=>{if(popup.completeAffirmative)popup.completeAffirmative();else popup.dlg.close();}).catch(errorPopup);
    }});}
    finally{pendingSettingsConfirm?.(false);settingsHost=null;settingsPopup=null;}
}
function mountMenu() {
    document.getElementById('miao-nai-settings')?.remove();
    if(document.getElementById('miao-nai-menu'))return;
    const item=el('div',undefined,'list-group-item flex-container flexGap5');item.id='miao-nai-menu';item.setAttribute('role','button');item.tabIndex=0;
    const icon=el('span',undefined,'extensionsMenuExtensionButton');icon.setAttribute('aria-hidden','true');
    icon.append(interfaceIcon('cat'));
    item.append(icon,el('span','喵喵文生图'));item.addEventListener('click',guard(openSettings));
    item.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();guard(openSettings)();}});
    const menu=document.getElementById('extensionsMenu');if(menu)menu.append(item);
}
function refreshFloating(){
    floatingDispose();floatingDispose=createFloatingEntry({settings,save,open:guard(openSettings),
        extractVisibleTags:manualSecondaryGeneration(settings)?guard(extractVisibleReplyTags):undefined,reroll:guard(()=>{
        if(settings.mode==='manual')return;
        if(streamActive&&generationChat===currentChat()){notices.info('请等待本次回复输出完成');return;}
        const message=latestImageMessage(ctx().chat),tags=message?blocks(message):[];
        if(!tags.length){notices.info('最新楼层没有可生成的 tag');return;}
        for(const block of tags)generate(message,block);
    }),icon:document.querySelector('#miao-nai-menu .extensionsMenuExtensionButton')?.innerHTML||'喵'});
}
async function extractVisibleReplyTags(){
    if(!settings.enabled||!manualSecondaryGeneration(settings))return;
    const host=ctx(),viewport=window.visualViewport;
    const message=visibleAssistantMessage(host.chat,document.getElementById('chat'),viewport?.offsetTop??0,viewport?.height??window.innerHeight);
    if(!message){notices.info('请滚动到要生成绘图提示词的 AI 回复','喵喵文生图');return;}
    const index=host.chat.indexOf(message),processor=host.streamingProcessor;
    const text=message.mes?.trim();
    if(!text||text==='...'||(processor?.messageId===index&&processor.isFinished===false)||
        (message===latestImageMessage(host.chat)&&streamActive&&generationChat===currentChat())){
        notices.info('请等待本楼回复完成','喵喵文生图');return;
    }
    await secondaryGeneration.requestManual(message);
}
async function autoLatest() {
    const session=autoSession;
    if(secondaryEnabled(settings)||!settings.enabled||!session||session.chat!==currentChat())return;
    const message=latestImageMessage(ctx().chat),swipe=message?.swipe_id??0;
    if(!message||!canAutoGenerate(ctx().chat,message,settings.mode,generationChat===currentChat()))return;
    const output=mainOutputOptions();
    const marker=await session.marker;
    if(autoSession!==session||session.chat!==currentChat()||latestImageMessage(ctx().chat)!==message||(message.swipe_id??0)!==swipe)return;
    // Re-read live text after waiting for macros; never enqueue stale candidates.
    const parsed=parseGenerationBody(message.mes,settings.pattern,reasoningFormat(),marker);
    const streaming=generationChat===currentChat();
    const eggEnabled=!!parsed.marked||output.egg&&(!streaming||settings.eggProfileEnabled);
    let ordinaryCount=0;
    for(const {block,egg,requiresFinalEggTag} of generationCandidates(parsed,{streaming,eggEnabled,implicitEgg:output.egg&&settings.eggProfileEnabled})) {
        if(!egg&&ordinaryCount++>=output.count.max)continue;
        const id=generationIdentity(message,block);
        if(!session.existing.has(`${ctx().chat.indexOf(message)}:${identity(message,block)}`)&&!session.attempted.has(id)&&!state(message,identity(message,block)))generate(message,block,{automatic:true,egg:settings.eggProfileEnabled&&egg,requiresFinalEggTag});
    }
}
async function refreshSecondaryMessage(message){
    const host=ctx(),index=host.chat.indexOf(message);
    if(index<0)return;
    if(typeof host.updateMessageBlock==='function'){
        try{await host.updateMessageBlock(index,message);return;}catch{}
    }
    if(ctx().chat[index]!==message)return;
    const root=document.querySelector(`#chat .mes[mesid="${index}"] .mes_text`);
    if(root&&typeof host.messageFormatting==='function')root.innerHTML=host.messageFormatting(message.mes,message.name,false,false,index);
}
function scanStream() {
    if(!settings.enabled||secondaryEnabled(settings)||settings.mode!=='stream'||!streamActive||generationChat!==currentChat())return;
    autoLatest();
}
function scheduleRender(automatic=false) {
    autoScheduled ||= automatic;
    clearTimeout(timer);timer=setTimeout(()=>guard(()=>{const auto=autoScheduled;autoScheduled=false;renderAll();if(auto)autoLatest();})(),80);
}
const submitImage=createImageSubmission({
    settings,isCurrentUser:()=>getCurrentUserHandle()===directUser,
    isTT,getHeaders:()=>ctx().getRequestHeaders(),prepareDirect:direct.prepareGenerate,requestQueue,notices,
});
const chatImageCards=createChatImageCards({
    settings,el,guard,currentChat,saveChat:()=>ctx().saveChat(),
    blocks,identity,taskFor,state,liveMessage,saveImageFold,
    generate,tagEditor,resolvedTheme,bindImage,showPrompt,openSettings,
    draftFromImage,downloadImage,openImage,deleteImages,notices,
});
const {describeCard,makeCard,bindingFor}=chatImageCards;
const {render:renderAll}=createChatImageRenderer({
    ctx,el,blocks,describeCard,makeCard,bindingFor,
    feedbackFor:message=>secondaryGeneration.feedbackFor(message),
    isStreaming:message=>streamActive&&generationChat===currentChat()&&message===latestImageMessage(ctx().chat),
    captureSettings,reasoningFormat,onChatMutation:()=>scheduleRender(false),
});
const secondaryGeneration=createSecondaryGeneration({
    settings,ctx,currentChat,regexEngine,
    isCurrentUser:()=>getCurrentUserHandle()===directUser,
    globalVariables:()=>extension_settings.variables?.global,
    captureSettings,reasoningFormat,roleBindingSnapshot,
    readEggMarker:()=>eggMarkerCache.read(),
    readKey:url=>secondaryVault(url).get(),
    blocks,imageState:state,generate,notices,
    onFeedback:()=>scheduleRender(false),refreshCards:renderAll,refreshSecondaryMessage,onError:errorPopup,
});

async function init() {
    const c=ctx();
    secondaryGeneration.rememberLoadedMessages();
    if(c.eventTypes.WORLDINFO_ENTRIES_LOADED)c.eventSource.on(c.eventTypes.WORLDINFO_ENTRIES_LOADED,async groups=>{
        try{await preparePromptGroups(groups,{capture:captureSettings(),frame:needsWorldFrame(settings),dialogue:eggDialogueLanguage(settings)});}
        catch(error){void errorPopup(error);}
    });
    const sharedMacros={
        ...captureMacroValues({get start(){return settings.startTag;},get end(){return settings.endTag;}}),
        miao_image_count:()=>drawingOptions(settings.promptConfig).count.text,
        miao_drawing_policy:()=>worldDrawingPolicy(settings.promptConfig,eggDialogueLanguage(settings)),
    };
    for(const [name,handler] of Object.entries(sharedMacros)){
        if(c.powerUserSettings?.experimental_macro_engine!==false&&typeof c.macros?.register==='function')c.macros.register(name,{handler});
        else c.registerMacro?.(name,handler);
    }
    if(c.eventTypes.WORLDINFO_UPDATED)c.eventSource.on(c.eventTypes.WORLDINFO_UPDATED,()=>eggMarkerCache.invalidate());
    if(!settings.promptConfig){
        try{
            const name=settings.world;
            const exists=wi.world_names.includes(name),book=exists?await wi.loadWorldInfo(name):null;
            if(exists&&!book)throw Error('无法读取旧世界书');
            settings.promptConfig=book&&!newInstallation?migratePromptSettings(book):defaultPromptSettings();
        }catch{
            settings.promptConfig=defaultPromptSettings();settings.promptConfig.migration={status:'failed'};
            notices.warning('无法读取旧世界书的出图规则，请在资源页检查设置。','提示词');
        }
        try{await persistSettings();}catch{notices.warning('提示词配置未能保存，请在资源页重新保存。','提示词');}
    }else{
        try{
            const previous=settings.promptConfig,next=migrateExternalPromptSettings(previous);
            if(next!==previous){
                // Keep the migrated settings usable even if the host cannot persist them yet.
                settings.promptConfig=next;
                await persistSettings();
            }
        }catch{notices.warning('提示词迁移或保存失败，可在资源页重试保存。','提示词');}
    }
    try{await initializeLegacyWorlds();}
    catch(error){legacyWorldCleanupError=error.message;}
    mountMenu();refreshFloating();save();
    const previousLimit=settings.secondaryTagAPI?.maxTags;
    if (Number.isInteger(previousLimit)&&previousLimit>0) {
        const options=drawingOptions(settings.promptConfig);
        const previousConnection=settings.secondaryTagAPI;
        settings.secondaryTagAPI={...previousConnection};
        delete settings.secondaryTagAPI.maxTags;
        try{
            if(previousLimit!==3&&options.count.text==='2~3'){
                await savePromptConfig(withDrawingOptions(settings.promptConfig,{...options,count:`${Math.min(2,previousLimit)}~${previousLimit}`}));
            }else await persistSettings();
        }catch{settings.secondaryTagAPI=previousConnection;}
    }
    if(c.eventTypes.WORLD_INFO_ACTIVATED)c.eventSource.on(c.eventTypes.WORLD_INFO_ACTIVATED,secondaryGeneration.worldInfoActivated);

    let migrated=false;for(const message of c.chat)migrated=migrateSwipeImages(message)||migrated;if(migrated)await c.saveChat();
    document.addEventListener('click',chatImageCards.dismissTools);
    for(const name of ['CHAT_LOADED','MORE_MESSAGES_LOADED','USER_MESSAGE_RENDERED','MESSAGE_RECEIVED','CHARACTER_MESSAGE_RENDERED','MESSAGE_UPDATED','MESSAGE_SWIPED','MESSAGE_EDITED'])if(c.eventTypes[name])c.eventSource.on(c.eventTypes[name],(messageId,type)=>{
        if(name==='CHAT_LOADED'||name==='MORE_MESSAGES_LOADED')secondaryGeneration.rememberLoadedMessages();
        if(name==='MESSAGE_RECEIVED'||name==='CHARACTER_MESSAGE_RENDERED')secondaryGeneration.receiveReply(name,messageId,type);
        // Final rendering and swipe navigation must release any stale stream lock.
        if(name==='MESSAGE_SWIPED'||name==='CHARACTER_MESSAGE_RENDERED'&&Number(messageId)===ctx().chat.length-1){streamActive=false;generationChat=null;}
        if(name==='CHARACTER_MESSAGE_RENDERED'&&Number(messageId)===ctx().chat.length-1){const session=autoSession;void autoLatest().finally(()=>{if(autoSession===session&&!generationChat)autoSession=null;});}
        secondaryGeneration.cancelIfStale();
        scheduleRender(false);
    });
    if(c.eventTypes.MESSAGE_SWIPE_DELETED)c.eventSource.on(c.eventTypes.MESSAGE_SWIPE_DELETED,async({messageId,swipeId})=>{
        const message=ctx().chat[messageId];if(!message)return;
        for(const task of running.values())if(liveMessage(task.message,task)===message&&task.swipe>=swipeId)task.cancelled=true;
        secondaryGeneration.cancelForSwipeDeletion(message,swipeId);
        removeSecondarySwipe(message,Number(swipeId));
        removeSwipeImages(message,swipeId);await ctx().saveChat();scheduleRender(false);
    });
    c.eventSource.on(c.eventTypes.CHAT_CHANGED,()=>{
        secondaryGeneration.rememberLoadedMessages();
        settingsHost?.dispatchEvent(new Event('miao-role-scope-changed'));
        streamActive=false;generationChat=null;autoSession=null;secondaryGeneration.chatChanged();
        scheduleRender(false);setTimeout(()=>{
            void guard(indexChatImages)();
        },0);
    });
    for(const name of ['CHAT_LOADED','MORE_MESSAGES_LOADED'])if(c.eventTypes[name])c.eventSource.on(c.eventTypes[name],()=>setTimeout(()=>guard(indexChatImages)(),0));
    c.eventSource.on(c.eventTypes.GENERATION_STARTED,(type,options,dryRun)=>{
        // Quiet prompts and prompt previews do not render a chat reply and may
        // never emit GENERATION_ENDED. They must not hide the last floor's cards.
        if(dryRun||type==='quiet'||type==='impersonate')return;
        secondaryGeneration.generationStarted(type,options);
        streamActive=false;generationChat=currentChat();
        const mainAuto=settings.enabled&&settings.mode!=='manual'&&!secondaryEnabled(settings);
        autoSession=mainAuto?{
            chat:generationChat,
            attempted:new Set(),
            marker:eggMarkerCache.read(),
            existing:new Set(ctx().chat.flatMap((message,index)=>blocks(message).map(block=>`${index}:${identity(message,block)}`))),
        }:null;
    });
    c.eventSource.on(c.eventTypes.GENERATION_ENDED,()=>{
        const same=generationChat===currentChat();streamActive=false;generationChat=null;
        secondaryGeneration.generationEnded();
        renderAll();if(same)autoLatest();
    });
    if(c.eventTypes.GENERATION_STOPPED)c.eventSource.on(c.eventTypes.GENERATION_STOPPED,()=>{
        const same=generationChat===currentChat();streamActive=false;generationChat=null;
        secondaryGeneration.generationStopped();
        scheduleRender(false);if(same&&settings.eggProfileEnabled)void autoLatest();
    });
    c.eventSource.on(c.eventTypes.STREAM_TOKEN_RECEIVED,()=>{
        if(generationChat===currentChat())streamActive=true;
        secondaryGeneration.tokenReceived();
        setTimeout(()=>guard(()=>{scanStream();renderAll();})(),0);
    });
    for(const event of ['SECRET_WRITTEN','SECRET_DELETED','SECRET_ROTATED'])if(c.eventTypes[event])c.eventSource.on(c.eventTypes[event],key=>{if(key===SECRET_KEYS.NOVEL){settings.keyHash='';save();settingsHost?.dispatchEvent(new Event('miao-key-changed'));}});
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change',applyTheme);
    if(settings.enabled&&!settings.installed)await installDefaults();
    indexChatImages();renderAll();autoLatest();
    resourceUpdater.check().catch(()=>{});
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)resourceUpdater.check().catch(()=>{});});
    setInterval(()=>{if(!document.hidden)resourceUpdater.check().catch(()=>{});},900000);



}
jQuery(()=>{
    const {eventSource,eventTypes}=ctx(),ready=eventTypes.APP_READY;
    if(!ready)return guard(init)();
    // The host can load extensions before it accepts settings writes.
    const start=()=>{eventSource.removeListener(ready,start);void guard(init)();};
    eventSource.on(ready,start);
});
