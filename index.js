import {planHistoryCleanup,isProtectedHistoryImage} from './src/images/image-cleanup.js';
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
import {showPanelPage} from './src/ui/panel-page.js';
import {showFloatingIconPicker} from './src/ui/icon-picker.js';
import {defaultFontAwesomeIcon,validFontAwesomeIcon} from './src/ui/fontawesome-icons.js';
import {createNotifications} from './src/ui/notifications.js';
import {createQueueTransport} from './src/queue/queue-network.js';
import {hostFetch} from './src/platform/host-fetch.js';
import {interfaceIcon} from './src/ui/interface-icons.js';
import {checkedFetch,inStage,errorTitle} from './src/platform/request-errors.js';
import {blobBase64,decodeImage,prepareImageExport} from './src/images/image-export.js';
import {createImagePresentation} from './src/images/image-presentation.js';
import {showImageBatchExport} from './src/ui/image-batch-export.js';
import {summarizeError} from './src/platform/error-summary.js';
import {promptFileData,promptBundleData,promptFilename,PROMPT_FILE_LIMIT,PROMPT_BUNDLE_LIMIT} from './src/prompts/prompt-files.js';
import {editedTag} from './src/prompts/tag-edit.js';
import {secondaryEnabled,manualSecondaryGeneration,secondaryPattern} from './src/prompts/secondary-tags.js';
import {secondaryConnection,secondaryChatURL,requestSecondaryModels} from './src/prompts/secondary-api.js';
import {isPendingSwipe,replyProcessor,visibleAssistantMessage} from './src/chat/visible-message.js';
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
import {createFloatingEntry} from './src/ui/interactions.js';
import {el} from './src/ui/dom.js';
import {createModals} from './src/ui/modals.js';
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
import { defaults, parseBodyBlocks, buildRequest, latestImageMessage, canAutoGenerate, validateFolder, imageDay, normalizeProfile, delimiterPattern } from './src/core/core.js';

await (window.__TAURITAVERN__?.ready??window.__TAURITAVERN_MAIN_READY__);
const isTT=()=>Boolean(window.__TAURITAVERN__);
const ID='miao_nai_image';
const base=new URL('.',import.meta.url);
const ctx=()=>getContext();
const requestQueue=createQueueTransport({getHeaders:()=>ctx().getRequestHeaders(),allowRelay:()=>!isTT()});
let updater;
try{
    updater=createExtensionUpdater({moduleURL:import.meta.url,getHeaders:()=>ctx().getRequestHeaders(),getGlobal:name=>extensionAPI.extensionTypes?.[name]==='global'});
}catch(error){
    updater={check:async()=>{throw error;},install:async()=>{throw error;}};
}
const newInstallation=extension_settings[ID]==null;
const settings=extension_settings[ID] ??= {enabled:true,stream:false,pattern:'image###([\\s\\S]*?)###',profiles:[{...defaults}],active:0,installed:false};
const savedDrawingSource=drawingSource(settings);
if(settings.customDrawingWorld===undefined&&settings.world&&!bundledWorldVersion(settings.world))settings.customDrawingWorld=settings.world;
settings.tagSource=savedDrawingSource;
const notices=createNotifications(settings,toastr);
const generationModeMigrated=migrateGenerationMode(settings);
settings.theme='auto';
settings.folder??='miao-nai';
settings.folders??=['miao-nai'];
settings.imageArchive??={};
delete settings.archiveMode;
delete settings.libraryView;
settings.samplePrompt??=SAMPLE_PROMPT;
if(!Array.isArray(settings.profiles)||!settings.profiles.length)settings.profiles=[{...defaults}];
settings.profiles=settings.profiles.map(normalizeProfile);
settings.active=Math.max(0,Math.min(settings.profiles.length-1,Number.isInteger(settings.active)?settings.active:0));
const generationOptionsMigrated=migrateGenerationOptions(settings,{newInstallation});
const connectionMigrated=migrateConnection(settings,{newInstallation});
settings.floatingReroll??=false;
settings.floatingIconType=settings.floatingIconType==='fontawesome'?'fontawesome':'default';
if(!validFontAwesomeIcon(settings.floatingIcon))settings.floatingIcon={...defaultFontAwesomeIcon};
settings.exportFormat=settings.exportFormat==='jpg'?'jpg':'png';
settings.queueUrl||='https://miao-image-queue.savlu329.workers.dev';
settings.keyHash??='';
settings.rememberDirectKey??=false;
if(settings.startTag===undefined){
    const legacy=(settings.pattern||'').match(/^(.*?)\(\[\\s\\S\]\*\?\)(.*?)$/);
    settings.startTag=legacy?legacy[1].replace(/\\(.)/g,'$1'):'image###';
    settings.endTag=legacy?legacy[2].replace(/\\(.)/g,'$1'):'###';
}
settings.startTag=String(settings.startTag||'').trim()||'image###';
settings.endTag=String(settings.endTag||'').trim()||'###';
// The visible delimiters are authoritative, including for legacy saved patterns.
settings.pattern=delimiterPattern(settings.startTag,settings.endTag);
const running=new Map();
let queue=Promise.resolve(),streamActive=false,renderTimer,streamScanTimer=null,generationChat=null,settingsHost=null;
let settingsPopup=null,autoSession=null,floatingDispose=()=>{};
const save=()=>ctx().saveSettingsDebounced();
const enqueue=run=>{const job=queue.then(run);queue=job.catch(()=>{});return job;};
const persistSettings=()=>persistHostSettings({
    saveNow:async()=>{
        const host=await import('../../../../script.js');
        assertCurrentUser();
        return host.saveSettings();
    },
    source:ctx().eventSource,event:ctx().eventTypes.SETTINGS_UPDATED,
});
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
const copyText=text=>typeof hostUtils.copyText==='function'?hostUtils.copyText(text):navigator.clipboard.writeText(text);
async function saveGeneratedImage(data,folder,name){
    assertCurrentUser();
    const url=await inStage('image-save',()=>saveBase64AsFile(data,folder,name,'png'));
    assertCurrentUser();
    return url;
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
async function cleanLegacyWorlds(){
    try{await initializeLegacyWorlds();legacyWorldCleanupError='';}
    catch(error){legacyWorldCleanupError=error.message;}
}
const profilePreviews=createProfilePreviews({profiles:()=>settings.profiles,library:()=>settings.vibeLibrary,prompt:()=>settings.samplePrompt,onQueued:()=>notices.info('例图已加入生图队列','喵喵文生图'),enqueue,generate:(request,{onStatus,...scope},canContinue)=>submitImage(request,scope,{canContinue,onStatus}),saveImage:(data,scope)=>saveGeneratedImage(data,scope.folder,`sample-${Date.now()}-${randomId()}`),persist:persistSettings,onChange:()=>settingsHost?.dispatchEvent(new Event('miao-profile-previews')),onError:error=>generationError(error)});
const directUser=getCurrentUserHandle(),directVault=createKeyVault(directUser);
const assertCurrentUser=()=>{if(getCurrentUserHandle()!==directUser)throw Error('酒馆用户已切换，请刷新页面后重试');};
const customVault=createKeyVault(JSON.stringify([directUser,'custom-novelai']));
const secondaryVaults=new Map();
function secondaryVault(url){
    if(!secondaryVaults.has(url))secondaryVaults.set(url,createKeyVault(JSON.stringify([directUser,'secondary-tags',url]),{tabStorage:()=>sessionStorage}));
    return secondaryVaults.get(url);
}
async function listSecondaryModels({url,key}){
    assertCurrentUser();
    const address=secondaryChatURL(url).href;
    const credential=key.trim()||await secondaryVault(address).get();
    assertCurrentUser();
    return requestSecondaryModels(address,credential);
}
const activeVault=()=>settings.naiConnection==='custom'?customVault:directVault;
const direct=createDirectClient({settings,save,onDiagnostic:entry=>console.error('[Meow NAI]',JSON.stringify(entry)),getHeaders:()=>ctx().getRequestHeaders(),getKey:async(expectedKeyHash,connection)=>{
    assertCurrentUser();
    assertConnection(settings,connection);
    const key=await (connection.naiConnection==='custom'?customVault:directVault).get();
    const actualHash=key?await fingerprintKey(key):'';
    if(expectedKeyHash&&actualHash!==expectedKeyHash)throw Error('NAI Key 已更换，请重新生成');
    if(key&&(!connection.keyHash||actualHash!==connection.keyHash))throw Error('直连 Key 与当前配置不匹配，请在本插件重新保存当前 Key');
    return key;
},unzipPNG:unzipNAIPNG});

const translatePrompt=createPromptTranslator({getHeaders:()=>ctx().getRequestHeaders()});
const {showPopup,errorPopup,guard,confirmSettings,openImage,openPreviewParameters,showPrompt,dismissConfirm,hasPendingConfirm}=createModals({
    settings,isTT,save,copyText,callGenericPopup,POPUP_TYPE,notices,translatePrompt,
    imageRecord,bindImage,deleteImages,
    getSettingsHost:()=>settingsHost,getSettingsPopup:()=>settingsPopup,openSettings,
});
const generationError=error=>notices.error(summarizeError(error).brief,errorTitle(error,'生图失败'),{escapeHtml:true,timeOut:9000,onclick:()=>{void errorPopup(error,{detail:true});}});

function reasoningFormat(){const r=ctx().powerUserSettings?.reasoning||{};return {prefix:ctx().substituteParams?.(r.prefix||'')??r.prefix,suffix:ctx().substituteParams?.(r.suffix||'')??r.suffix};}
function blocks(message,swipe=message.swipe_id??0){
    const current=(message.swipe_id??0)===swipe;
    if(current&&isPendingSwipe(message))return [];
    const text=current?message.mes:message.swipes?.[swipe];
    if(typeof text!=='string')return [];
    const main=parseBodyBlocks(text,settings.pattern,reasoningFormat());
    return [...main,...secondaryBlocks(message,swipe,text,main.length)];
}
function identity(message,block){return `${message.swipe_id??0}:${blockSlot(block)}`;}
function state(message,key,availableBlocks){
    const at=key.indexOf(':'),swipe=Number(key.slice(0,at)),slot=key.slice(at+1),prompt=promptIdentity(slot.replace(/^(?:body:)?\d+:/,''));
    if(slot.startsWith('secondary:'))return readSwipeImage(message,swipe,slot);
    const all=(availableBlocks??blocks(message,swipe)).filter(b=>!b.secondary),unique=all.filter(b=>promptIdentity(b.prompt)===prompt).length===1;
    const block=all.find(b=>blockSlot(b)===slot);
    return readSwipeImage(message,swipe,slot,unique,block?`${block.index}:${block.prompt}`:undefined);
}
function currentChat(){return String(ctx().getCurrentChatId());}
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
function renderTaskLookup(){
    const byMessage=new Map();
    for(const task of running.values()){
        const target=taskTarget(task);
        if(!target)continue;
        const {message,block}=target;
        if(!byMessage.has(message))byMessage.set(message,new Map());
        const slots=byMessage.get(message);
        if(!slots.has(block.start))slots.set(block.start,task);
    }
    return (message,block)=>byMessage.get(message)?.get(block.start);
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
        if(automatic&&!canAutoGenerate(ctx().chat,target.message,settings.mode,streamActive))return;
        const folder=storage.root;
        task.status='正在生图';renderAll();
        const data=await submitImage(request,task,{
            canContinue:()=>{
                const target=taskTarget(task);
                return !!target&&(!automatic||settings.enabled&&canAutoGenerate(ctx().chat,target.message,settings.mode,streamActive));
            },
            onStatus:status=>{task.status=status;renderAll();},
        });
        const url=await saveGeneratedImage(data,folder,`miao-${Date.now()}-${randomId()}`);
        if(rememberImage(settings.imageArchive,url,storage.context,location.href))save();
        target=taskTarget(task,true);if(!target){notices.info('图片已保存，但原消息已删除或修改：'+url);return;}
        const targetSlot=blockSlot(target.block),record=state(target.message,`${task.swipe}:${targetSlot}`);
        writeSwipeImage(target.message,task.swipe,targetSlot,appendImageVersion(record,{url,request,tagPrompt:block.prompt,profileId,profileName,archive:storage.context,created:Date.now()}));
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
    const previous=settings.tagSource,previousConnection=settings.secondaryTagAPI,previousLibrary=settings.secondaryTagPresets;
    let restoreKey;
    try{
        assertCurrentUser();
        if(values){
            const next=secondaryConnection(values),vault=secondaryVault(next.url);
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
async function testImage() {
    try{
        const request=buildRequest(settings.profiles[settings.active],'1girl, adult woman, white dress, flower garden, sunlight');
        request.vibes=selectVibes(settings.profiles[settings.active],settings.vibeLibrary);
        const folder=validateFolder(settings.folder),scope={...generationOptions(settings)};
        const url=await enqueue(async()=>saveGeneratedImage(await submitImage(request,scope),folder,`test-${Date.now()}-${randomId()}`));
        await openImage(url);
    }catch(error){generationError(error);}
}
function saveCapture(start,end){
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
    const bundle=Array.isArray(profile),snapshots=structuredClone(bundle?profile:[profile]),items=[];
    if(!snapshots.length||snapshots.length>100)throw Error('配置包需包含 1～100 个串');
    for(const snapshot of snapshots){const preview=await exportPreview(snapshot.preview?.url);items.push(promptFileData(snapshot,preview));}
    const data=bundle?promptBundleData(items):items[0],blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'}),name=bundle?`喵喵NAI-配置包-${items.length}串.json`:promptFilename(data.name);
    if(blob.size>(bundle?PROMPT_BUNDLE_LIMIT:PROMPT_FILE_LIMIT))throw Error(bundle?'配置包不能超过 20 MB':'NAI 串文件不能超过 1 MB');
    return prepareFileDownload(blob,name);
}
const isIOS=()=>window.__TAURITAVERN_HOST__?.platform==='ios'||/iPad|iPhone|iPod/.test(navigator.userAgent)||navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1;
function prepareFileDownload(blob,name){
    if(!isTT()||!isIOS())return saveFile(blob,name);
    const file=new File([blob],name,{type:blob.type}),result={name,save:()=>saveFile(file,name),copy:async()=>{await copyText(name);notices.success('文件名已复制');}};
    try{if(typeof navigator.share==='function'&&navigator.canShare?.({files:[file]}))result.share=async()=>{try{await navigator.share({files:[file],title:name});}catch(error){if(error.name!=='AbortError')throw error;}};}catch{}
    return result;
}
async function downloadImages(images){
    const format=settings.exportFormat;
    if(isIOS()&&images.length>1)return showImageBatchExport({parent:settingsPopup.dlg,images,prepareFile:image=>imagePresentation.file(image,format),saveFile,makeZip:async files=>{
        if(!globalThis.JSZip)await import('/lib/jszip.min.js');const zip=new JSZip();for(const file of files)zip.file(file.name,file.blob);return zip.generateAsync({type:'blob',compression:'STORE'});
    }});
    await downloadImageSelection(images,{downloadURL:format!=='jpg'&&!isTT()?image=>downloadLocalPNG(image):undefined,saveBlob:(blob,name)=>saveDownload(blob,name,format)});
}
const safeImagePath=value=>{try{return localImagePath(value);}catch{return value;}};
function imageRecord(url){
    for(const message of ctx().chat)for(const {record} of swipeImageRecords(message))for(const version of imageVersions(record))if(safeImagePath(version.url)===safeImagePath(url))return version;
    for(const profile of settings.profiles)if(profile.preview?.url&&safeImagePath(profile.preview.url)===safeImagePath(url))return {profileName:profile.name,...profile.preview};
}
async function queueStatus(){return requestQueue(validateQueueURL(settings.queueUrl)+'/ping');}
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
function changeFolder(value){settings.folder=validateFolder(value);if(!settings.folders.includes(settings.folder))settings.folders.push(settings.folder);save();}
function sceneFromImage(url){
    for(const message of ctx().chat)for(const {slot,record} of swipeImageRecords(message))for(const version of imageVersions(record))if(version.url&&safeImagePath(version.url)===safeImagePath(url))return version.tagPrompt??slot.replace(/^(?:(?:body|secondary):)?\d+:/,'');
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
            const image=await decodeImage(file);image.close?.();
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
async function imageAPI(endpoint,body){
    assertCurrentUser();
    const response=await checkedFetch(endpoint==='delete'?'image-delete':'image-list','/api/images/'+endpoint,{method:'POST',headers:ctx().getRequestHeaders(),body:JSON.stringify(body)},{fetchImpl:hostFetch});
    assertCurrentUser();
    return response;
}
async function listImages(folder){
    assertCurrentUser();
    folder=validateArchivePath(folder);indexChatImages();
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
    return deleteImages(folder,plan.images.map(image=>image.url),{preserveSamples:true,days});
}
async function deleteImages(folder,urls,{parent,preserveSamples=false,days}={}) {
    if(!urls.length)return false;
    folder=validateArchivePath(folder);
    const listing=await listImages(folder),allowed=new Map(listing.map(image=>[image.url,image]));
    const selected=[...new Set(urls)].map(url=>allowed.get(url));
    if(selected.some(image=>!image))throw new Error('清理列表已变化，请刷新后重试');
    const protectedImage=image=>favorites.protects(image.url)||preserveSamples&&isProtectedHistoryImage(image,{profiles:settings.profiles,favorites:favorites.list(),base:location.href});
    const candidates=selected.filter(image=>!protectedImage(image));
    const protectedCount=selected.length-candidates.length;
    if(protectedCount)notices.info(`已保留 ${protectedCount} 张收藏或配置例图`,'喵喵文生图');
    if(!candidates.length)return false;
    const question=el('div');question.append(el('p',`删除 ${candidates.length} 张图片？目录：${folder}`),el('p','永久删除后，聊天中引用的原图也将失效。'));
    if(preserveSamples)question.append(el('p',`范围：当前分类中超过 ${days}×24 小时的图片。收藏提示词、收藏图片和配置例图保留。`));
    const previews=el('div',undefined,'miao-history-grid');
    for(const {name,url} of candidates.slice(0,24)){const image=el('img');image.alt=name;bindImage(image,url,{lazy:true});previews.append(image);}
    if(candidates.length>24)question.append(el('p',`共 ${candidates.length} 张，下方预览前 24 张。`));
    question.append(previews);
    if(!await confirmSettings(question,'删除图片',{parent}))return false;
    assertCurrentUser();
    const removed=[];let failure;
    for(const image of candidates){
        if(protectedImage(image))continue;
        try{await imageAPI('delete',{path:`user/images/${image.folder}/${image.name}`});removed.push(image);}
        catch(error){failure=error;break;}
    }
    assertCurrentUser();
    const paths=removed.map(image=>`user/images/${image.folder}/${image.name}`);let changed=false;
    for(const {url} of removed)delete settings.imageArchive[url];if(removed.length)save();
    for(const message of ctx().chat)for(const {swipe,slot,record} of swipeImageRecords(message)){
        if(markImageVersionsDeleted(record,paths)){changed=true;writeSwipeImage(message,swipe,slot,record);}
    }
    for(const p of settings.profiles)if(p.preview?.url){try{const loc=imageArchiveLocation(p.preview.url,location.href);if(paths.includes(`user/images/${loc.folder}/${loc.name}`)){delete p.preview;save();settingsHost?.dispatchEvent(new Event('miao-profile-previews'));}}catch{}}
    if(changed)await ctx().saveChat();renderAll();
    for(const {url} of removed){
        try{
            const caches=await imagePresentation.legacyCachePaths(url);
            await Promise.allSettled(caches.map(path=>imageAPI('delete',{path})));
        }catch{}
    }
    if(removed.length)notices.success(`已清理 ${removed.length} 张图片`);
    if(failure)throw failure;
    return removed.length>0;
}
async function openSettings(initialTab,initialFavorite,initialPage) {
    if(initialTab==='favorites'&&!favoritesEnabled(settings))throw Error('请先在「生成」页开启收藏提示词');
    if(!['resources','favorites'].includes(initialTab))initialTab=undefined;
    if(settingsPopup?.dlg?.isConnected||settingsHost?.isConnected){settingsPopup?.focus?.();if(initialTab)settingsHost.dispatchEvent(new CustomEvent('miao-open-section',{detail:{section:initialTab,favorite:initialFavorite}}));return;}
    const panel=createSettingsPanel({settings,save,persistSettings,initialTab,initialFavorite,favorites,saveFavorite,generateFavorite,sceneFromImage,
        confirmCustomVibeOrigin:({generationOrigin,encodeOrigin})=>confirmSettings(`在线编码将使用同一个 API Key。生图站点：${generationOrigin}\n编码站点：${encodeOrigin}\n只有在你信任该编码站点时才继续保存。`,'确认跨站点 Vibe 编码',{confirmLabel:'确认并保存'}),
        removeFavorite:async id=>{if(!await confirmSettings('删除这条收藏？图片文件会保留。','删除收藏'))return false;await favorites.remove(id);return true;},
        collectImage:url=>openSettings('favorites',draftFromImage(url)),
        getResourceStatus:()=>({...resourceUpdater.snapshot(),legacyWorldCleanupError}),checkResources:resourceUpdater.check,onError:errorPopup,
        confirmDeleteProfiles:profiles=>{const question=el('div'),list=el('ul',undefined,'miao-delete-profile-list');question.append(el('p',`删除选中的 ${profiles.length} 个串？`));for(const profile of profiles)list.append(el('li',profile.name));question.append(list,el('p','只移除配置，保留已保存的例图文件和聊天图片。'));return confirmSettings(question,`删除 ${profiles.length} 个串`);},
        refreshProfilePreview:(profile,options)=>profilePreviews.refresh(profile,{...options,scope:{folder:validateFolder(settings.folder),...generationOptions(settings)}}),getPreviewState:profile=>profilePreviews.state(profile),openPreviewParameters,
        exportPromptFile,restorePromptPreview:async(preview,profile)=>{
            const data=await previewPNG(preview);ensureProfileIds([profile]);
            const url=await saveGeneratedImage(data,validateFolder(settings.folder),`sample-${Date.now()}-${randomId()}`);
            return {url,signature:sampleSignature(profile,settings.vibeLibrary,settings.samplePrompt),created:Date.now()};
        },
        onChange:async reason=>{
            if(reason===true&&!settings.installed)void guard(installDefaults)();
            if(reason!=='favorites'){autoSession=null;secondaryGeneration.cancelIfStale();refreshFloating();}
            renderAll();
        },
        saveKey:async(input,{notify=true}={})=>{await saveCurrentKey({input,vault:directVault,settings,writeServerKey:key=>writeSecret(SECRET_KEYS.NOVEL,key),fingerprint:fingerprintKey,save});if(notify)notices.success(settings.rememberDirectKey?'NAI Key 已保存到酒馆和当前设备，刷新后可继续使用':'NAI Key 已保存，直连 Key 已暂存于当前页面');},
        saveCustomConnection:async(values,{notify=true}={})=>{assertCurrentUser();await saveCustomConnection({settings,vault:customVault,...values,fingerprint:fingerprintKey,save});if(notify)notices.success('自定义连接已保存');},
        installDefaults:async()=>{await installDefaults();if(legacyWorldCleanupError)await cleanLegacyWorlds();},
        saveSecondarySettings,listSecondaryModels,saveDrawingRules,listDrawingWorlds,saveCustomDrawingWorld,readWorldOptions,saveWorldOptions,readWorldMacroSettings,saveWorldMacroSettings,readRoleBindings:roleBindingSnapshot,saveRoleBindings,testImage,installWorld,installRegex,listImages,deleteImages,cleanOldImages,changeFolder,saveCapture,queueStatus,openImage,downloadImages,bindImage,
        secondaryKeyAvailable:()=>settings.secondaryTagAPI?.url?secondaryVault(settings.secondaryTagAPI.url).get().then(Boolean):false,
        saveSecondaryPresets:library=>saveSecondarySettings('secondary',undefined,library),
        exportSecondaryPreset:preset=>{const {blob,name}=secondaryPresetFile(preset);return prepareFileDownload(blob,name);},
        lastSecondaryRequest:secondaryGeneration.lastRequest,
        chooseFloatingIcon:selected=>showFloatingIconPicker({parent:settingsPopup.dlg,selected}),
        checkUpdate:force=>updater.check(force),installUpdate:async()=>{await persistSettings();return updater.install();},refreshPage:()=>location.reload(),
        listVibes:()=>direct.list(),importVibeFiles,exportVibeFiles,
        directKeyStatus:async()=>{const vault=activeVault(),hash=connectionSnapshot(settings).keyHash,status=await vault.status(),key=await vault.get();return {...status,ready:Boolean(key&&hash&&await fingerprintKey(key)===hash),serverSaved:settings.naiConnection!=='custom'&&!!settings.keyHash};},
        clearDirectKey:async()=>{const custom=settings.naiConnection==='custom';await activeVault().clear();if(custom){settings.customKeyHash='';settings.connectionRevision++;save();}},
        closeSettings:()=>{if(hasPendingConfirm()){dismissConfirm();return;}return settingsPopup?.completeAffirmative?settingsPopup.completeAffirmative():settingsPopup?.dlg.close();},
        setRememberDirectKey:async value=>{const custom=settings.naiConnection==='custom';await activeVault().remember(value);settings[custom?'rememberCustomKey':'rememberDirectKey']=value;save();},
        encodeVibe:async body=>{
            const connection=connectionSnapshot(settings),keyHash=connection.keyHash,cloudQueue=settings.cloudQueue,url=settings.queueUrl,snapshot=structuredClone(body),valid=()=>{assertCurrentUser();assertConnection(settings,connection);return true;};
            return enqueue(async()=>{
                const prepared=await prepareGeneration(()=>direct.prepareEncode(snapshot,{expectedKeyHash:keyHash,connection}),{canContinue:valid});
                if(prepared.cached)return prepared.value;
                const generateFn=async controls=>{await waitForGeneration({canContinue:valid});return sendPrepared(prepared,{...controls,canContinue:valid,timeoutMs:180000});};
                return cloudQueue?runWithQueue({url,keyHash,requestJSON:requestQueue,generationTimeoutMs:180000,generate:generateFn,canContinue:valid}):generateFn();
            });
        },
        renameVibe:body=>direct.rename(body),
        deleteVibe:async id=>{if(!await confirmSettings('删除这个 Vibe？所有配置中的引用也会移除。','删除 Vibe'))return false;await direct.delete(id);for(const p of settings.profiles)p.vibes=(p.vibes||[]).filter(v=>v.id!==id);save();return true;},
    });
    settingsHost=panel;
    try{await showPopup(panel,POPUP_TYPE.TEXT,'',{wide:true,okButton:'完成',onClosing:()=>{if(hasPendingConfirm()){dismissConfirm();return false;}return true;},onOpen:popup=>{
        settingsPopup=popup;popup.dlg.classList.add('miao-settings-dialog');
        if(initialPage)showPanelPage(initialPage.content,{...initialPage.options,parent:popup.dlg}).finally(()=>{if(popup.completeAffirmative)popup.completeAffirmative();else popup.dlg.close();}).catch(errorPopup);
    }});}
    finally{dismissConfirm();settingsHost=null;settingsPopup=null;}
}
function mountMenu() {
    document.getElementById('miao-nai-settings')?.remove();
    if(document.getElementById('miao-nai-menu'))return;
    const item=el('div',undefined,'list-group-item flex-container flexGap5');item.id='miao-nai-menu';item.setAttribute('role','button');item.tabIndex=0;
    const icon=el('span',undefined,'extensionsMenuExtensionButton');icon.setAttribute('aria-hidden','true');
    icon.append(interfaceIcon('cat'));
    item.append(icon,el('span','喵喵文生图'));item.addEventListener('click',guard(openSettings));
    item.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();guard(openSettings)();}});
    document.getElementById('extensionsMenu')?.append(item);
}
function refreshFloating(){
    floatingDispose();floatingDispose=createFloatingEntry({settings,save,open:guard(openSettings),
        extractVisibleTags:manualSecondaryGeneration(settings)?guard(extractVisibleReplyTags):undefined,reroll:guard(()=>{
            if(settings.mode==='manual')return;
            if(streamActive&&generationChat===currentChat()){notices.info('请等待本次回复输出完成');return;}
            const message=latestImageMessage(ctx().chat),tags=message?blocks(message):[];
            if(!tags.length){notices.info('最新楼层没有可生成的 tag');return;}
            for(const block of tags)generate(message,block);
        }),icon:interfaceIcon('cat')});
}
async function extractVisibleReplyTags(){
    if(!settings.enabled||!manualSecondaryGeneration(settings))return;
    const host=ctx(),viewport=window.visualViewport;
    const message=visibleAssistantMessage(host.chat,document.getElementById('chat'),viewport?.offsetTop??0,viewport?.height??window.innerHeight);
    if(!message){notices.info('请滚动到要生成绘图提示词的 AI 回复','喵喵文生图');return;}
    const processor=replyProcessor(host,host.chat.indexOf(message)),text=message.mes?.trim();
    if(!text||text==='...'||isPendingSwipe(message)||processor?.isFinished===false||
        (message===latestImageMessage(host.chat)&&streamActive&&generationChat===currentChat())){
        notices.info('请等待本楼回复完成','喵喵文生图');return;
    }
    await secondaryGeneration.requestManual(message);
}
async function autoLatest({implicitEgg=true}={}){
    const session=autoSession;
    if(secondaryEnabled(settings)||!settings.enabled||!session||session.chat!==currentChat())return;
    const message=latestImageMessage(ctx().chat),swipe=message?.swipe_id??0;
    if(!message||!canAutoGenerate(ctx().chat,message,settings.mode,generationChat===currentChat()))return;
    const marker=await session.marker;
    if(autoSession!==session||session.chat!==currentChat()||latestImageMessage(ctx().chat)!==message||(message.swipe_id??0)!==swipe)return;
    if(isPendingSwipe(message))return;
    const output=mainOutputOptions();
    const parsed=parseGenerationBody(message.mes,settings.pattern,reasoningFormat(),marker);
    const streaming=generationChat===currentChat();
    const eggEnabled=!!parsed.marked||output.egg&&(!streaming||settings.eggProfileEnabled);
    let ordinaryCount=0;
    for(const {block,egg,requiresFinalEggTag} of generationCandidates(parsed,{streaming,eggEnabled,implicitEgg:implicitEgg&&output.egg&&settings.eggProfileEnabled})){
        if(!egg&&ordinaryCount++>=output.count.max)continue;
        const id=generationIdentity(message,block);
        if(!session.existing.has(`${ctx().chat.indexOf(message)}:${identity(message,block)}`)&&!session.attempted.has(id)&&!state(message,identity(message,block)))generate(message,block,{automatic:true,egg:settings.eggProfileEnabled&&egg,requiresFinalEggTag});
    }
}
function finishAutoSession(options){
    const session=autoSession;
    void autoLatest(options).catch(generationError).finally(()=>{if(autoSession===session)autoSession=null;});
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
function scanStream(){
    if(!settings.enabled||secondaryEnabled(settings)||settings.mode!=='stream'||!streamActive||generationChat!==currentChat())return;
    void autoLatest();
}
function clearStreamScan(){clearTimeout(streamScanTimer);streamScanTimer=null;}
function scheduleRender(){
    clearTimeout(renderTimer);
    renderTimer=setTimeout(guard(renderAll),80);
}
const submitImage=createImageSubmission({
    settings,isCurrentUser:()=>getCurrentUserHandle()===directUser,
    isTT,getHeaders:()=>ctx().getRequestHeaders(),prepareDirect:direct.prepareGenerate,requestQueue,notices,
});
const chatImageCards=createChatImageCards({
    settings,el,guard,currentChat,saveChat:()=>ctx().saveChat(),
    blocks,identity,taskFor,state,liveMessage,saveImageFold,
    generate,tagEditor,bindImage,showPrompt,openSettings,
    draftFromImage,downloadImage,openImage,deleteImages,notices,
});
const {describeCard,makeCard,bindingFor}=chatImageCards;
const {render:renderAll}=createChatImageRenderer({
    ctx,el,blocks,describeCard,makeCard,bindingFor,renderTaskLookup,
    feedbackFor:message=>secondaryGeneration.feedbackFor(message),
    eggMarker:()=>secondaryEnabled(settings)?configuredEggMarker():settings.tagSource==='builtin'?builtinOutput()?.eggMarker:'',
    isStreaming:message=>streamActive&&generationChat===currentChat()&&message===latestImageMessage(ctx().chat),
    captureSettings,reasoningFormat,onChatMutation:scheduleRender,
});
const secondaryGeneration=createSecondaryGeneration({
    settings,ctx,currentChat,regexEngine,
    isCurrentUser:()=>getCurrentUserHandle()===directUser,
    globalVariables:()=>extension_settings.variables?.global,
    captureSettings,reasoningFormat,roleBindingSnapshot,
    readEggMarker:()=>eggMarkerCache.read(),
    readKey:url=>secondaryVault(url).get(),
    blocks,generate,notices,
    onFeedback:scheduleRender,refreshCards:renderAll,refreshSecondaryMessage,onError:errorPopup,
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
            if(next!==previous){settings.promptConfig=next;await persistSettings();}
        }catch{notices.warning('提示词迁移或保存失败，可在资源页重试保存。','提示词');}
    }
    await cleanLegacyWorlds();
    mountMenu();refreshFloating();save();
    const previousLimit=settings.secondaryTagAPI?.maxTags;
    if(Number.isInteger(previousLimit)&&previousLimit>0){
        const options=drawingOptions(settings.promptConfig),previousConnection=settings.secondaryTagAPI;
        settings.secondaryTagAPI={...previousConnection};delete settings.secondaryTagAPI.maxTags;
        try{
            if(previousLimit!==3&&options.count.text==='2~3')await savePromptConfig(withDrawingOptions(settings.promptConfig,{...options,count:`${Math.min(2,previousLimit)}~${previousLimit}`}));
            else await persistSettings();
        }catch{settings.secondaryTagAPI=previousConnection;}
    }
    if(c.eventTypes.WORLD_INFO_ACTIVATED)c.eventSource.on(c.eventTypes.WORLD_INFO_ACTIVATED,secondaryGeneration.worldInfoActivated);

    let migrated=false;for(const message of c.chat)migrated=migrateSwipeImages(message)||migrated;if(migrated)await c.saveChat();
    document.addEventListener('click',chatImageCards.dismissTools);
    for(const name of ['CHAT_LOADED','MORE_MESSAGES_LOADED','USER_MESSAGE_RENDERED','MESSAGE_RECEIVED','CHARACTER_MESSAGE_RENDERED','MESSAGE_UPDATED','MESSAGE_SWIPED','MESSAGE_EDITED'])if(c.eventTypes[name])c.eventSource.on(c.eventTypes[name],(messageId,type)=>{
        if(name==='CHAT_LOADED'||name==='MORE_MESSAGES_LOADED')secondaryGeneration.rememberLoadedMessages();
        if(name==='MESSAGE_RECEIVED'||name==='CHARACTER_MESSAGE_RENDERED')secondaryGeneration.receiveReply(name,messageId,type);
        const host=ctx(),{chat}=host,latestIndex=chat.length-1;
        const processor=replyProcessor(host,latestIndex);
        const text=chat[latestIndex]?.mes?.trim();
        // A render without a reply type can be a draft. Let GENERATION_ENDED finish it.
        const finishedReply=name==='CHARACTER_MESSAGE_RENDERED'&&Number(messageId)===latestIndex&&
            text&&text!=='...'&&!isPendingSwipe(chat[latestIndex])&&processor?.isFinished!==false&&
            (type||processor?.isFinished===true||!c.eventTypes.GENERATION_ENDED);
        const latestSwiped=name==='MESSAGE_SWIPED'&&(messageId==null||Number(messageId)===latestIndex);
        if(latestSwiped||finishedReply){
            streamActive=false;generationChat=null;
        }
        if(finishedReply)finishAutoSession();
        secondaryGeneration.cancelIfStale();
        scheduleRender();
    });
    if(c.eventTypes.MESSAGE_SWIPE_DELETED)c.eventSource.on(c.eventTypes.MESSAGE_SWIPE_DELETED,async({messageId,swipeId})=>{
        const message=ctx().chat[messageId],swipeIndex=Number(swipeId);if(!message)return;
        for(const task of running.values())if(liveMessage(task.message,task)===message&&task.swipe>=swipeIndex)task.cancelled=true;
        secondaryGeneration.cancelForSwipeDeletion(message,swipeIndex);
        removeSecondarySwipe(message,swipeIndex);
        removeSwipeImages(message,swipeIndex);await ctx().saveChat();scheduleRender();
    });
    c.eventSource.on(c.eventTypes.CHAT_CHANGED,()=>{
        clearStreamScan();
        secondaryGeneration.rememberLoadedMessages();
        settingsHost?.dispatchEvent(new Event('miao-role-scope-changed'));
        streamActive=false;generationChat=null;autoSession=null;secondaryGeneration.chatChanged();
        scheduleRender();setTimeout(()=>{void guard(indexChatImages)();},0);
    });
    for(const name of ['CHAT_LOADED','MORE_MESSAGES_LOADED'])if(c.eventTypes[name])c.eventSource.on(c.eventTypes[name],()=>setTimeout(()=>guard(indexChatImages)(),0));
    c.eventSource.on(c.eventTypes.GENERATION_STARTED,(type,options,dryRun)=>{
        if(dryRun||type==='quiet'||type==='impersonate')return;
        clearStreamScan();
        secondaryGeneration.generationStarted(type,options);
        streamActive=false;generationChat=currentChat();
        const mainAuto=settings.enabled&&settings.mode!=='manual'&&!secondaryEnabled(settings);
        autoSession=mainAuto?{
            chat:generationChat,attempted:new Set(),marker:eggMarkerCache.read(),
            existing:new Set(ctx().chat.flatMap((message,index)=>blocks(message).map(block=>`${index}:${identity(message,block)}`))),
        }:null;
    });
    c.eventSource.on(c.eventTypes.GENERATION_ENDED,()=>{
        clearStreamScan();
        const same=generationChat===currentChat();streamActive=false;generationChat=null;
        secondaryGeneration.generationEnded();
        renderAll();if(same)finishAutoSession();
    });
    if(c.eventTypes.GENERATION_STOPPED)c.eventSource.on(c.eventTypes.GENERATION_STOPPED,()=>{
        clearStreamScan();
        const same=generationChat===currentChat(),mode=settings.mode;streamActive=false;generationChat=null;
        secondaryGeneration.generationStopped();
        scheduleRender();
        if(same&&mode==='stream'&&settings.eggProfileEnabled)finishAutoSession({implicitEgg:false});
        else autoSession=null;
    });
    c.eventSource.on(c.eventTypes.STREAM_TOKEN_RECEIVED,()=>{
        if(generationChat===currentChat())streamActive=true;
        secondaryGeneration.tokenReceived();
        if(!streamScanTimer)streamScanTimer=setTimeout(()=>{streamScanTimer=null;void guard(scanStream)();},160);
    });
    for(const event of ['SECRET_WRITTEN','SECRET_DELETED','SECRET_ROTATED'])if(c.eventTypes[event])c.eventSource.on(c.eventTypes[event],key=>{if(key===SECRET_KEYS.NOVEL){settings.keyHash='';save();settingsHost?.dispatchEvent(new Event('miao-key-changed'));}});
    if(settings.enabled&&!settings.installed)await installDefaults();
    indexChatImages();renderAll();void autoLatest();
    resourceUpdater.check().catch(()=>{});
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)resourceUpdater.check().catch(()=>{});});
    setInterval(()=>{if(!document.hidden)resourceUpdater.check().catch(()=>{});},900000);
}

(() => {
    const {eventSource,eventTypes}=ctx(),ready=eventTypes?.APP_READY;
    if(!ready){jQuery(()=>{void guard(init)();});return;}
    let booted=false;
    const boot=()=>{
        if(booted)return;booted=true;
        eventSource.removeListener?.(ready,boot);
        jQuery(()=>{void guard(init)();});
    };
    eventSource.on(ready,boot);
    if(ctx().isAppReady===true)boot();
})();
