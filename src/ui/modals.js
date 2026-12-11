import {archiveImageURL,imageArchiveLocation} from '../images/image-archives.js';
import {readGenerationMetadata,generationInfo} from '../images/image-metadata.js';
import {summarizeError} from '../platform/error-summary.js';
import {checkedFetch,errorTitle} from '../platform/request-errors.js';
import {bindButtonPress} from './button-press.js';
import {el} from './dom.js';
import {createErrorView} from './error-view.js';
import {bindImageZoom} from './interactions.js';
import {showPagePopup} from './page-popup.js';
import {showPanelPage} from './panel-page.js';
import {showSettingsWindow} from './settings-window.js';

export function createModals({
    settings,isTT,save,copyText,callGenericPopup,POPUP_TYPE,notices,translatePrompt,
    imageRecord,bindImage,deleteImages,getSettingsHost,getSettingsPopup,openSettings,
}){
    const errorDialogs=new Map();
    let pendingSettingsConfirm=null;

    async function showPopup(content,type,input='',options={}){
        if(type===POPUP_TYPE.TEXT&&content?.matches?.('.miao-settings'))return showSettingsWindow(content,{...options,getPosition:()=>settings.windowPosition,savePosition:value=>{settings.windowPosition=value;save();}});
        if(type===POPUP_TYPE.TEXT&&content?.matches?.('.miao-image-viewer')){
            getSettingsPopup()?.focus?.();
            const parent=getSettingsPopup()?.dlg?.isConnected?getSettingsPopup().dlg:getSettingsHost()?.closest('dialog');
            return parent?showPanelPage(content,{...options,parent}):openSettings(undefined,undefined,{content,options});
        }
        if(isTT()&&type===POPUP_TYPE.TEXT&&content?.matches?.('.miao-settings,.miao-prompt-view,.miao-error-view'))return showPagePopup(content,{...options,parent:content.matches('.miao-settings')?undefined:getSettingsHost()?.closest('dialog')});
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

    async function errorPopup(error,{detail=false}={}) {
        const title=errorTitle(error),info=summarizeError(error),summary=info.diagnostic;
        if(isTT()&&!detail){notices.error(info.brief,title,{escapeHtml:true,onclick:()=>{void errorPopup(error,{detail:true});}});return;}
        if(errorDialogs.has(summary))return errorDialogs.get(summary);
        const box=createErrorView(error,{title:'喵喵文生图：'+title,copyText});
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
        const settingsDialog=parent||getSettingsHost()?.closest('dialog'),standalone=!settingsDialog;
        const dialog=settingsDialog||el('div',undefined,'miao-confirm-dialog');
        const body=standalone?el('div',undefined,'popup-body'):dialog.querySelector('.popup-body')||dialog;
        const content=standalone?el('div',undefined,'popup-content'):dialog.querySelector('.popup-content');
        const scrollPositions=[...content.querySelectorAll('[data-scroll-key]')].map(element=>[element,element.scrollTop,element.scrollLeft]);
        const restoreScroll=()=>{for(const [element,top,left] of scrollPositions)if(element.isConnected){element.scrollTop=top;element.scrollLeft=left;}};
        if(standalone){body.append(content);dialog.append(body);document.body.append(dialog);}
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
                const focus=previousFocus?.isConnected&&!previousFocus.disabled?previousFocus:getSettingsHost()?.querySelector('.miao-drawer-close');
                focus?.focus({preventScroll:true});restoreScroll();
                if(error)reject(error);else resolve(result);
            };
            const onKey=event=>{
                if(['Escape','Tab','Enter',' '].includes(event.key)){event.preventDefault();event.stopImmediatePropagation();}
                if(event.key==='Escape')finish(false);
                else if(event.key==='Tab')(document.activeElement===cancel?confirm:cancel).focus();
                else if(event.key==='Enter'||event.key===' ')finish(document.activeElement===confirm);
            };
            const onCancel=event=>{event.preventDefault();event.stopImmediatePropagation();finish(false);},onClose=()=>finish(false);
            pendingSettingsConfirm=finish;bindButtonPress(cancel,()=>finish(false));bindButtonPress(confirm,()=>finish(true));
            dialog.addEventListener('keydown',onKey,true);dialog.addEventListener('cancel',onCancel,true);dialog.addEventListener('close',onClose);
            cancel.focus({preventScroll:true});restoreScroll();
        });
    }

    async function showImageParameters(item,{image,parent,closeLabel='返回图片'}){
        const box=el('section',undefined,'miao-image-parameters'),header=el('header',undefined,'miao-parameter-header'),copy=el('button','复制参数','miao-button');
        copy.type='button';copy.disabled=true;header.append(el('h3','图片参数'),copy);
        const status=el('p','正在读取原图…','miao-muted'),scroll=el('div',undefined,'miao-parameter-scroll');scroll.tabIndex=0;scroll.setAttribute('aria-label','图片参数内容');box.append(header,status,scroll);
        const popup=parent?showPanelPage(box,{parent,kind:'parameters',closeLabel}):showPopup(box,POPUP_TYPE.TEXT);
        let complete;
        bindButtonPress(copy,async()=>{try{await copyText(complete);status.textContent='已复制';}catch{status.textContent='复制失败，可长按或选中提示词复制';}});
        try{
            const record=imageRecord(item.url);
            let metadata;
            try{
                const response=await checkedFetch('image-download',item.url);
                metadata=await readGenerationMetadata(await response.blob());
            }catch(error){
                if(!record?.request)throw error;
                metadata={error:error.message};
            }
            if(!box.isConnected)return;
            metadata.width??=image?.naturalWidth||undefined;metadata.height??=image?.naturalHeight||undefined;
            const info=generationInfo(metadata,record),p=info.parameters,grid=el('dl',undefined,'miao-parameter-grid');scroll.append(grid);
            const value=(key,label,data)=>{if(data===undefined||data===null)return;const row=el('div'),output=el('dd',typeof data==='boolean'?(data?'开启':'关闭'):String(data));output.dataset.field=key;row.append(el('dt',label),output);grid.append(row);};
            value('profile','配置',info.profileName);value('model','模型',info.model);if(info.width&&info.height)value('size','尺寸',`${info.width} × ${info.height}`);
            const variety=Object.hasOwn(p,'skip_cfg_above_sigma')?p.skip_cfg_above_sigma>0:p.variety_boost;
            for(const [key,label,data] of [['steps','步数',p.steps],['scale','Guidance',p.scale],['seed','种子',p.seed],['sampler','采样器',p.sampler],['schedule','噪声表',p.noise_schedule??p.scheduler],['variety','多样性',variety],['cfg_rescale','CFG Rescale',p.cfg_rescale],['sm','SMEA',p.sm],['sm_dyn','SMEA Dyn',p.sm_dyn]])value(key,label,data);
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
        bindButtonPress(parameters,guard(()=>{if(!deleting&&!regenerating)return showImageParameters(items[index],{image,parent:dialog});}));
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
                if(!await deleteImages(file.folder,[archiveImageURL(file.folder,file.name)],{parent:dialog}))return;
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

    return {
        showPopup,
        errorPopup,
        guard,
        confirmSettings,
        openImage,
        openPreviewParameters:url=>showImageParameters({url},{parent:getSettingsPopup()?.dlg,closeLabel:'返回配置'}),
        showPrompt,
        dismissConfirm:()=>pendingSettingsConfirm?.(false),
        hasPendingConfirm:()=>Boolean(pendingSettingsConfirm),
    };
}
