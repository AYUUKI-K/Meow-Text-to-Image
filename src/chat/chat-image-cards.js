import {archiveImageURL,imageArchiveLocation} from '../images/image-archives.js';
import {imageVersions,selectImageVersion} from '../images/image-history.js';
import {favoritesEnabled} from '../prompts/prompt-favorites.js';
import {profileVibeEnabled} from '../vibe/vibe.js';
import {blockSlot,promptIdentity,readSwipeImage,writeSwipeImage} from './swipe-history.js';
import {bindButtonPress} from '../ui/button-press.js';
import {interfaceIcon} from '../ui/interface-icons.js';
import {bindImageGesture} from '../ui/interactions.js';
import {matchingBlocks} from './image-task-target.js';

export function createChatImageCards({
    settings,el,guard,currentChat,saveChat,blocks,identity,taskFor,
    state,liveMessage,saveImageFold,generate,tagEditor,bindImage,
    showPrompt,openSettings,draftFromImage,downloadImage,openImage,deleteImages,notices,
}){
    const cardBindings=new WeakMap();
    let imageToolsEpoch=0,lastGestureReroll=0;

    function selectedVersionIndex(record,versions){
        const wanted=Math.min(record?.selected??versions.length-1,versions.length-1);
        return versions[wanted]?.deleted?versions.findLastIndex(version=>!version.deleted):wanted;
    }

    function selectedChatImage(message,block){
        const record=state(message,identity(message,block)),versions=imageVersions(record);
        return versions[selectedVersionIndex(record,versions)];
    }
    async function openChatImage(message,block,url){
        const chat=currentChat(),swipe=message.swipe_id??0,all=blocks(message);
        const resolve=item=>{
            const live=liveMessage(message);
            if(currentChat()!==chat||!live||(live.swipe_id??0)!==swipe)throw Error('聊天或分支已切换，请重新打开当前图片');
            const target=matchingBlocks(blocks(live),item)[item.occurrence];
            if(!target)throw Error('原提示词已删除或修改，请重新打开当前图片');
            return {message:live,block:target};
        };
        const gallery=all.flatMap((b,index)=>{
            const image=selectedChatImage(message,b);if(!image?.url||image.deleted)return [];
            return [{url:image.url,name:`本楼层插图 ${index+1}`,prompt:promptIdentity(b.prompt),secondary:!!b.secondary,occurrence:matchingBlocks(all,b).findIndex(other=>other.start===b.start),start:b.start}];
        });
        const selected=gallery.find(item=>item.start===block.start);if(!selected)return;
        await openImage(url,undefined,gallery,{selected,navigationLabel:'本楼层图片',regenerate:async item=>{
            const target=resolve(item);await generate(target.message,target.block);
            // A completed request may belong to an inactive swipe. Never retarget it.
            try{const latest=resolve(item),image=selectedChatImage(latest.message,latest.block);if(image?.url&&!image.deleted)item.url=image.url;}catch{}
        }});
    }
    function describeCard(message,block,availableBlocks=blocks(message),lookupTask=taskFor){
        const key=identity(message,block);
        const prompt=promptIdentity(block.prompt);
        const source=block.secondary?'secondary':'main';
        const occurrence=String(matchingBlocks(availableBlocks,block).findIndex(other=>other.start===block.start));
        const record=state(message,key,availableBlocks);
        const task=lookupTask(message,block);
        const versions=imageVersions(record);
        const selected=selectedVersionIndex(record,versions),current=versions[selected];
        const collapsed=Boolean(current?.url&&!current.deleted&&record?.collapsed===true);
        const imageURL=collapsed||current?.deleted?undefined:current?.url;
        const available=versions.flatMap((version,index)=>version.url&&!version.deleted?[index]:[]);
        const versionLabel=imageURL&&available.length>1?`${available.indexOf(selected)+1} / ${available.length}`:undefined;
        const favorites=favoritesEnabled(settings),rerollClicks=settings.rerollClicks===3?3:2;
        const status=String(selected)+':'+versions.map(version=>version.url+':'+!!version.deleted).join('|')+
            ':'+(task?.status||'')+':'+rerollClicks+':favorites='+favorites+':collapsed='+collapsed;
        return {key,prompt,source,occurrence,task,current,collapsed,imageURL,versionLabel,favorites,status};
    }

    function makeCard(message,block,{eager=false,view=describeCard(message,block)}={}) {
        const {key,prompt,source,occurrence,task,current,collapsed,versionLabel,favorites,status}=view;
        const card=el('div',undefined,'miao-image-card');
        const cardChat=currentChat(),cardSwipe=message.swipe_id??0;
        card.dataset.miaoKey=key;
        card.dataset.miaoPrompt=prompt;
        card.dataset.miaoSource=source;
        card.dataset.miaoBodyIndex=String(block.bodyIndex);
        card.dataset.miaoOccurrence=occurrence;
        if(block.title)card.append(el('div',block.title,'miao-image-caption'));
        card.dataset.collapsed=String(collapsed);
        const actions=el('div',undefined,'miao-image-tools');actions.hidden=true;
        const button=(label,fn,parent=actions)=>{const b=el('button',label,'miao-button');b.type='button';if(label==='删除')bindButtonPress(b,()=>guard(fn)());else b.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();guard(fn)();});parent.append(b);return b;};
        const icon=(b,name)=>{b.prepend(interfaceIcon(name));return b;};
        const setCollapsed=value=>{
            const live=liveMessage(message),slot=blockSlot(block);
            if(!card.isConnected||currentChat()!==cardChat||!live||(live.swipe_id??0)!==cardSwipe)return;
            const active=blocks(live).find(b=>blockSlot(b)===slot&&b.start===block.start&&b.raw===block.raw);
            const previous=active&&state(live,key);
            if(!previous||!imageVersions(previous).some(version=>version.url&&!version.deleted))return;
            const control=card.querySelector('[data-fold-image]'),focused=document.activeElement===control;
            saveImageFold({chat:cardChat,message:live,swipe:cardSwipe,slot,record:previous,collapsed:value});
            const replacement=makeCard(live,active,{eager:!value});
            card._cancelGesture?.();
            card.replaceWith(replacement);
            if(focused)(replacement.querySelector('[data-fold-image="expand"]')||replacement.querySelector('img'))?.focus({preventScroll:true});
        };
        function foldButton(value,parent){
            const control=button(value?'收起':'展开图片',()=>setCollapsed(value),parent);
            control.dataset.foldImage=value?'collapse':'expand';
            control.classList.add(value?'miao-image-secondary-action':'miao-image-expand');
            control.setAttribute('aria-expanded',String(value));
            if(value)control.setAttribute('aria-label','收起图片');
            if(value)icon(control,'compress');
            else{
                const chip=el('span','展开图片','miao-image-expand-chip');
                chip.append(interfaceIcon('chevron-down'));control.replaceChildren(chip);
            }
            return control;
        }
        if(collapsed){
            foldButton(false,card);
        }else if(current?.url&&!current.deleted){
            const image=el('img');image.alt='生成的剧情插图';bindImage(image,current.url,{lazy:!eager});image.draggable=false;image.tabIndex=0;image.setAttribute('role','button');
            const setRatio=(width,height)=>{if(width>0&&height>0&&Number.isFinite(width/height))card.style.setProperty('--miao-image-ratio',String(width/height));};
            setRatio(current.request?.width,current.request?.height);
            image.addEventListener('load',()=>setRatio(image.naturalWidth,image.naturalHeight));
            if(image.complete)setRatio(image.naturalWidth,image.naturalHeight);
            image.setAttribute('aria-label',`单击图片显示选项，再单击放大，${settings.rerollClicks===3?'三':'双'}击重新生成`);
            const activateImage=()=>{if(actions.hidden)actions.hidden=false;else guard(()=>openChatImage(message,block,current.url))();};
            const cancelGesture=bindImageGesture(image,{getClicks:()=>settings.rerollClicks===3?3:2,
                onSingle:()=>{if(image.isConnected&&image.dataset.toolsEpoch===String(imageToolsEpoch))activateImage();},
                onReroll:()=>{const now=Date.now();if(!image.isConnected||task||now-lastGestureReroll<900)return;lastGestureReroll=now;actions.hidden=true;guard(()=>generate(message,block))();}});
            image.addEventListener('pointerdown',()=>{image.dataset.toolsEpoch=String(imageToolsEpoch);});
            image.addEventListener('click',()=>{image.dataset.toolsEpoch??=String(imageToolsEpoch);});
            card._cancelGesture=cancelGesture;
            image.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();if(!event.repeat){cancelGesture();activateImage();}}});
            card.append(image);
        if(versionLabel){
                const navigation=el('nav',undefined,'miao-version-nav');navigation.setAttribute('aria-label','图片版本');actions.append(navigation);
                const switchTo=async offset=>{
                    const currentMessage=liveMessage(message);
                    if(!card.isConnected||currentChat()!==cardChat||!currentMessage||(currentMessage.swipe_id??0)!==cardSwipe)return;
                    const occurrence=Number(card.dataset.miaoOccurrence);
                    const available=blocks(currentMessage);
                    const currentBlock=available.find(b=>b.start===block.start&&b.raw===block.raw)??matchingBlocks(available,block)[occurrence];
                    if(!currentBlock)return;
                    const currentKey=identity(currentMessage,currentBlock),live=state(currentMessage,currentKey);
                    if(!live)return;
                    const nextRecord={...live};
                    if(!selectImageVersion(nextRecord,offset))return;
                    const slot=blockSlot(currentBlock);
                    writeSwipeImage(currentMessage,cardSwipe,slot,nextRecord);
                    const replacement=makeCard(currentMessage,currentBlock,{eager:true});replacement.querySelector('.miao-image-tools').hidden=false;
                    const navigationButtons=replacement.querySelectorAll('.miao-version-nav button');
                    for(const control of navigationButtons)control.disabled=true;
                    card._cancelGesture?.();card.replaceWith(replacement);
                    try{
                        if(await saveChat()===false)throw Error('保存聊天失败');
                    }catch(error){
                        // A reroll or edit may have committed a newer record while the save was pending.
                        if(readSwipeImage(currentMessage,cardSwipe,slot)===nextRecord){
                            writeSwipeImage(currentMessage,cardSwipe,slot,live);
                            if(replacement.isConnected&&currentChat()===cardChat&&(currentMessage.swipe_id??0)===cardSwipe){
                                const restored=makeCard(currentMessage,currentBlock,{eager:true});
                                restored.querySelector('.miao-image-tools').hidden=false;
                                replacement._cancelGesture?.();
                                replacement.replaceWith(restored);
                            }
                        }
                        notices.error(String(error?.message||error),'切换图片版本失败',{escapeHtml:true});
                    }finally{
                        for(const control of navigationButtons)control.disabled=false;
                    }
                };
                const prev=button('‹',()=>switchTo(-1),navigation);prev.setAttribute('aria-label','上一张');prev.title='上一张';
            const count=el('span',versionLabel,'miao-version-count');count.setAttribute('aria-live','polite');navigation.append(count);
                const next=button('›',()=>switchTo(1),navigation);next.setAttribute('aria-label','下一张');next.title='下一张';
            }
            const operations=el('div',undefined,'miao-image-operations');actions.append(operations);
        operations.dataset.favorites=String(favorites);
            icon(button('提示词',()=>showPrompt(current.tagPrompt??block.prompt,current.request?.vibes,current.profileName,false,true,tagEditor(message,block)),operations),'align-left').setAttribute('aria-label','查看提示词');
        if(favorites)icon(button('收藏',()=>openSettings('favorites',draftFromImage(current.url,current.tagPrompt??block.prompt,current.profileName)),operations),'bookmark').setAttribute('aria-label','收藏提示词与例图');
            icon(button('下载',()=>downloadImage(current.url),operations),'download').setAttribute('aria-label','下载图片');
            icon(button('放大',()=>openChatImage(message,block,current.url),operations),'expand').setAttribute('aria-label','放大查看');
            foldButton(true,operations);
            const remove=button('删除',async()=>{
                if(remove.disabled)return;remove.disabled=true;
                try{
                    const {folder,name}=imageArchiveLocation(current.url,location.href);await deleteImages(folder,[archiveImageURL(folder,name)]);
                }catch(error){notices.error(String(error.message||error),'删除失败',{escapeHtml:true});}
                finally{remove.disabled=false;}
            },operations);icon(remove,'trash-can');remove.classList.add('miao-image-secondary-action','miao-image-delete');remove.setAttribute('aria-label','删除当前图');remove.title='删除当前图';
        }else if(!task){
            if(favorites)actions.classList.add('miao-empty-tools');
            actions.hidden=false;button(task?.status||'生成插图',()=>generate(message,block)).disabled=!!task;
            if(favorites)button('收藏提示词',()=>openSettings('favorites',{name:'提示词收藏',positive:block.prompt,images:[]}));
            button('查看提示词',()=>{
                const profile=settings.profiles[settings.active]??settings.profiles[0],enabled=profileVibeEnabled(profile);
                const policy=settings.profileSelectionMode==='random'||settings.eggProfileEnabled?`普通图：${settings.profileSelectionMode==='random'?'生成时从随机池选取 1 个配置':profile.name}${settings.eggProfileEnabled?'；最后一张：'+(settings.profiles.find(p=>p.id===settings.eggProfileId)?.name||'需重新选择'):''}`:'';
                return showPrompt(block.prompt,enabled?(profile.vibes||[]).map(v=>({...v,name:settings.vibeLibrary?.find(item=>item.id===v.id)?.name||v.name||v.id})):[],profile.name,true,enabled,tagEditor(message,block),policy);
            });
        }
        if(task){const progress=el('span',task.status,'miao-image-progress');progress.setAttribute('role','status');card.append(progress);}
        card.dataset.status=status;
        card.append(actions);
        cardBindings.set(card,{message,block,controls:[...card.querySelectorAll('img,button')]});
        return card;
    }

    function dismissTools(event){
        if(event.target.closest?.('.miao-image-card>img,.miao-image-tools'))return;
        imageToolsEpoch++;
        document.querySelectorAll('.miao-image-tools').forEach(tools=>{if(tools.closest('.miao-image-card')?.querySelector('img'))tools.hidden=true;});
        document.querySelectorAll('.miao-image-card').forEach(card=>card._cancelGesture?.());
    }

    return {describeCard,makeCard,dismissTools,bindingFor:card=>cardBindings.get(card),toolsEpoch:()=>imageToolsEpoch};
}
