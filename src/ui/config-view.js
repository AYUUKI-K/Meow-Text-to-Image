import {defaults,sizePresets,supportsVarietyBoost} from '../core/core.js';
import {novelAIPresets,resolvePresetId} from '../novelai/novelai-presets.js';
import {ensureProfileIds,moveProfile,planProfileRemoval} from '../profiles/profile-previews.js';
import {reconcileProfileSelection} from '../profiles/profile-selection.js';
import {readPromptFiles} from '../prompts/prompt-files.js';
import {vibeModelKeys} from '../vibe/vibe.js';
import {bindButtonPress} from './button-press.js';

export function mountConfigView({
    root,body,settings,p,models,memory,helpers,state,save,persistSettings,
    confirmDeleteProfiles,exportPromptFile,restorePromptPreview,refreshProfilePreview,
    getPreviewState,listVibes,openImage,bindImage,render,onError,isCurrentEpoch,
}){
    const {node,safe,section,action,field,showPreparedFile}=helpers;
    let vibeRevision=0;
    async function profileVibes(parent,profile){
        const revision=++vibeRevision;
        parent.replaceChildren(node('p','读取中…','miao-muted'));
        try{
            const items=await listVibes();
            if(revision!==vibeRevision||!isCurrentEpoch()||!parent.isConnected)return;
            parent.replaceChildren();
            if(!items.length){parent.append(node('p','暂无 Vibe','miao-muted'));return;}
            for(const item of items){
                const row=node('div',undefined,'miao-vibe-choice'),label=node('label',undefined,'miao-switch-row'),check=node('input');
                check.type='checkbox';
                const variants=item.variants.filter(v=>v.model===vibeModelKeys[profile.model]);
                const binding=(profile.vibes||[]).find(v=>v.id===item.id);
                check.checked=!!binding;
                check.disabled=(!variants.length&&!binding)||(!binding&&profile.vibeMode!=='random'&&(profile.vibes||[]).length>=4);
                check.onchange=()=>{
                    profile.vibes??=[];
                    if(check.checked&&profile.vibeMode!=='random'&&profile.vibes.length>=4){
                        check.checked=false;onError(Error('最多同时启用 4 个 Vibe'));return;
                    }
                    if(check.checked)profile.vibes.push({id:item.id,key:variants[0].key,strength:0.6});
                    else profile.vibes=profile.vibes.filter(v=>v.id!==item.id);
                    save();void profileVibes(parent,profile);
                };
                label.append(node('span',item.name),check);row.append(label);
                if(binding){
                    const grid=node('div',undefined,'miao-grid');row.append(grid);
                    const options=variants.map(v=>[v.key,`信息提取 ${v.information}`]);
                    if(!variants.some(v=>v.key===binding.key))options.unshift([binding.key,'编码不匹配，请重新选择']);
                    field(grid,'编码',binding.key,v=>{binding.key=v;save();},{options});
                    const strength=field(grid,'参考强度',binding.strength,v=>{binding.strength=v;save();},{type:'number'});
                    strength.min='0';strength.max='1';strength.step='0.05';
                }
                if(!variants.length)row.append(node('p','缺少当前模型编码','miao-muted'));
                parent.append(row);
            }
        }catch(error){
            if(revision===vibeRevision&&isCurrentEpoch()&&parent.isConnected){
                parent.replaceChildren(node('p',error.message,'miao-muted'));
            }
        }
    }
    async function deleteProfiles(ids){
        const initial=planProfileRemoval(settings,ids);
        if(!await confirmDeleteProfiles(initial.removed))return;
        const plan=planProfileRemoval(settings,ids),previous=settings.profiles,active=settings.active;
        const policy={profileSelectionMode:settings.profileSelectionMode,randomProfileIds:[...settings.randomProfileIds],eggProfileEnabled:settings.eggProfileEnabled,eggProfileId:settings.eggProfileId};
        const panelBody=root.querySelector('.miao-panel-body'),wasInert=panelBody.inert;
        const locked=[...root.querySelectorAll('.miao-save-button,.miao-drawer-back,.miao-tabs>button')].map(b=>[b,b.disabled]);
        panelBody.inert=true;for(const [b] of locked)b.disabled=true;root.setAttribute('aria-busy','true');
        settings.profiles=plan.profiles;settings.active=plan.active;
        const warnings=reconcileProfileSelection(settings);
        try{
            await persistSettings();
            for(const id of ids)state.exportSelection.delete(id);
            render();for(const warning of warnings)onError(Error(warning));
        }catch(error){
            settings.profiles=previous;settings.active=active;Object.assign(settings,policy);save();throw error;
        }finally{
            panelBody.inert=wasInert;for(const [b,disabled] of locked)b.disabled=disabled;root.removeAttribute('aria-busy');
        }
    }

    const profiles=section(body,'编辑配置');profiles.classList.add('miao-profile-section');
    const strategy=section(body,'配置选择');strategy.classList.add('miao-profile-selection');body.insertBefore(strategy,profiles);
    const selectionMode=field(strategy,'选择方式',settings.profileSelectionMode,value=>{settings.profileSelectionMode=value;save();render();},{options:[['single','单个配置'],['random','随机配置']]});
    selectionMode.dataset.profileFocus='selection-mode';
    const multiple=settings.profileSelectionMode==='random';
    if(multiple){
        strategy.append(node('p','每张图片从已选配置中随机使用一个。','miao-muted'));
        if(settings.randomProfileIds.length<2){
            const warning=node('p','请至少选择 2 个配置；选择完成前，普通图片暂不能生成。','miao-profile-warning');
            warning.setAttribute('role','status');strategy.append(warning);
        }
    }
    const eggToggle=node('label',undefined,'miao-switch-row'),eggCheck=node('input');
    eggCheck.type='checkbox';eggCheck.dataset.profileFocus='egg-toggle';eggCheck.checked=settings.eggProfileEnabled;
    eggCheck.onchange=()=>{settings.eggProfileEnabled=eggCheck.checked;if(eggCheck.checked&&!settings.eggProfileId)settings.eggProfileId=p.id;save();render();};
    eggToggle.append(node('span','为最后一张图（彩蛋）单独指定配置'),eggCheck);strategy.append(eggToggle);
    if(settings.eggProfileEnabled){
        field(strategy,'彩蛋使用配置',settings.eggProfileId,value=>{settings.eggProfileId=value;save();},{options:settings.profiles.map(profile=>[profile.id,profile.name])}).dataset.profileFocus='egg-profile';
    }
    const editing=node('p','当前编辑：'+p.name,'miao-profile-editing');profiles.append(editing);
    const actions=node('div',undefined,'miao-actions miao-profile-actions');profiles.append(actions);
    action(actions,'新增配置',()=>{let number=1;while(settings.profiles.some(profile=>profile.name===`新配置 ${number}`))number++;settings.profiles.push({...structuredClone(defaults),name:`新配置 ${number}`,vibes:[]});settings.active=settings.profiles.length-1;save();render();},true);
    action(actions,'复制配置',()=>{const copy={...structuredClone(p),name:p.name+' · 副本'};delete copy.id;delete copy.preview;settings.profiles.push(copy);settings.active=settings.profiles.length-1;save();render();});
    action(actions,'删除配置',()=>deleteProfiles([p.id])).disabled=settings.profiles.length===1;
    action(actions,state.batchExport?'完成多选':'多选管理',()=>{state.batchExport=!state.batchExport;render();});
    if(state.batchExport){
        const batch=node('div',undefined,'miao-profile-export'),toolbar=node('div',undefined,'miao-actions'),choices=node('div',undefined,'miao-profile-export-choices');
        choices.dataset.scrollKey='profile-export';batch.append(toolbar,choices);profiles.append(batch);
        const count=node('span',undefined,'miao-selection-count'),checks=[];count.setAttribute('role','status');
        const update=()=>{
            const total=settings.profiles.filter(profile=>state.exportSelection.has(profile.id)).length;
            count.textContent=`已选 ${total} / ${settings.profiles.length} 个串${total===settings.profiles.length?' · 至少保留一个':''}`;
            download.disabled=total===0;remove.disabled=total===0||total===settings.profiles.length;
            for(const check of checks)check.closest('label').dataset.selected=String(check.checked);
        };
        action(toolbar,'全选',()=>{for(const profile of settings.profiles)state.exportSelection.add(profile.id);for(const check of checks)check.checked=true;update();});
        action(toolbar,'取消全选',()=>{state.exportSelection.clear();for(const check of checks)check.checked=false;update();});
        const download=action(toolbar,'导出选中串',()=>runExport(settings.profiles.filter(profile=>state.exportSelection.has(profile.id))),true);
        const remove=action(toolbar,'删除选中串',()=>deleteProfiles(settings.profiles.filter(profile=>state.exportSelection.has(profile.id)).map(profile=>profile.id)));
        remove.classList.add('miao-danger');batch.prepend(count);
        for(const profile of settings.profiles){
            const label=node('label',undefined,'miao-switch-row'),check=node('input');
            check.type='checkbox';check.checked=state.exportSelection.has(profile.id);label.dataset.selected=String(check.checked);
            check.setAttribute('aria-label','勾选配置 '+profile.name);
            check.onchange=()=>{if(check.checked)state.exportSelection.add(profile.id);else state.exportSelection.delete(profile.id);label.dataset.selected=String(check.checked);update();};
            label.append(check,node('span',profile.name));choices.append(label);checks.push(check);
        }
        update();
    }
    const orderButton=action(actions,state.sortingProfiles?'完成排序':'排序',()=>{state.sortingProfiles=!state.sortingProfiles;render();});
    orderButton.setAttribute('aria-expanded',String(state.sortingProfiles));orderButton.setAttribute('aria-controls','miao-profile-order');
    if(state.sortingProfiles){
        const order=node('div',undefined,'miao-profile-order');order.dataset.scrollKey='profile-order';order.id='miao-profile-order';
        order.setAttribute('role','list');order.setAttribute('aria-label','配置排序');profiles.append(order);
        settings.profiles.forEach((profile,index)=>{
            const row=node('div',undefined,'miao-order-row');row.dataset.profileId=profile.id;row.dataset.active=String(profile===p);
            row.setAttribute('role','listitem');row.append(node('span',profile.name));order.append(row);
            for(const [offset,label,symbol] of [[-1,'上移','↑'],[1,'下移','↓']]){
                const control=action(row,symbol,()=>{
                    if(!moveProfile(settings,profile.id,offset))return;
                    save();render();
                    const next=[...root.querySelectorAll('.miao-order-row')].find(item=>item.dataset.profileId===profile.id);
                    (next?.querySelector(`[data-direction="${offset}"]:not(:disabled)`)||next?.querySelector('button:not(:disabled)'))?.focus();
                });
                control.dataset.direction=String(offset);control.setAttribute('aria-label',label+'配置 '+profile.name);
                control.title=label;control.disabled=offset<0?index===0:index===settings.profiles.length-1;
            }
        });
    }
    const samples=node('section',undefined,'miao-profile-samples'),sampleHeading=node('div',undefined,'miao-section-toolbar');
    sampleHeading.append(node('h3','当前配置例图'));
    const refreshSample=node('button','刷新例图','miao-button');refreshSample.type='button';sampleHeading.append(refreshSample);samples.append(sampleHeading);
    const enlargeSample=node('button','放大例图','miao-button');enlargeSample.type='button';enlargeSample.disabled=!p.preview?.url;sampleHeading.append(enlargeSample);
    enlargeSample.onclick=safe(async()=>{if(!p.preview?.url)return;enlargeSample.disabled=true;try{await openImage(p.preview.url);}finally{state.paintPreviews();}});
    const gallery=node('div',undefined,'miao-sample-gallery'),views=[];
    gallery.dataset.scrollKey='profile-gallery';gallery.setAttribute('role','group');gallery.setAttribute('aria-label','配置例图选择');
    samples.append(gallery);strategy.insertBefore(samples,eggToggle);
    gallery.addEventListener('scroll',()=>{memory.galleryTop=gallery.scrollTop;},{passive:true});
    const paintNames=()=>{
        editing.textContent='当前编辑：'+p.name;
        for(const view of views){
            const selected=multiple?settings.randomProfileIds.includes(view.profile.id):view.profile===p;
            view.name.textContent=(selected?'♡ ':'')+view.profile.name;view.image.alt=view.profile.name+' 例图';
            view.tile.setAttribute('aria-label',(multiple?'选择生图配置 ':'选择配置 ')+view.profile.name);
            view.tile.setAttribute('aria-pressed',String(selected));view.edit?.setAttribute('aria-label','编辑配置 '+view.profile.name);
        }
    };
    for(const profile of settings.profiles){
        const card=node('article',undefined,'miao-sample-card'),tile=node('button',undefined,'miao-sample-tile');
        tile.type='button';tile.dataset.profileFocus='select:'+profile.id;card.dataset.editing=String(profile===p);card.dataset.multiple=String(multiple);
        const visual=node('div',undefined,'miao-sample-visual'),image=node('img'),empty=node('span','暂无例图','miao-muted'),status=node('small','','miao-sample-status');
        image.loading='lazy';visual.append(image,empty,status);const name=node('span',undefined,'miao-sample-name');tile.append(visual,name);card.append(tile);gallery.append(card);
        bindButtonPress(tile,()=>{
            tile.focus({preventScroll:true});
            if(multiple)settings.randomProfileIds=settings.randomProfileIds.includes(profile.id)?settings.randomProfileIds.filter(id=>id!==profile.id):[...settings.randomProfileIds,profile.id];
            else settings.active=settings.profiles.indexOf(profile);
            save();render();
        });
        let edit;
        if(multiple){
            edit=node('button',undefined,'miao-sample-edit');edit.type='button';edit.title=profile===p?'当前编辑':'编辑此配置';
            edit.dataset.profileFocus='edit:'+profile.id;if(profile===p)edit.setAttribute('aria-current','true');
            const icon=node('i',undefined,'fa-solid fa-pencil');icon.setAttribute('aria-hidden','true');edit.append(icon);card.append(edit);
            bindButtonPress(edit,()=>{edit.focus({preventScroll:true});settings.active=settings.profiles.indexOf(profile);save();render();});
        }
        const view={profile,tile,name,image,empty,status,edit};
        image.onerror=()=>{view.failedURL=profile.preview?.url;image.hidden=true;empty.hidden=false;empty.textContent='图片不存在';};
        views.push(view);
    }
    paintNames();
    const promptDetails=node('details',undefined,'miao-sample-prompt');promptDetails.append(node('summary','例图提示词'));samples.append(promptDetails);
    const samplePrompt=field(promptDetails,'通用提示词',state.samplePromptDraft??settings.samplePrompt,value=>{state.samplePromptDraft=value;memory.samplePromptDraft=value;},{type:'textarea'});
    samplePrompt.setAttribute('aria-label','例图提示词');
    const commit=async()=>{if(!samplePrompt.value.trim())throw Error('请填写例图提示词');settings.samplePrompt=samplePrompt.value.trim();state.samplePromptDraft=undefined;delete memory.samplePromptDraft;save();};
    const afterSave=()=>{void refreshProfilePreview(p,{ifChanged:true});};
    refreshSample.onclick=safe(async()=>{if(getPreviewState(p).busy)return;await commit();await persistSettings();void refreshProfilePreview(p);});
    state.paintPreviews=()=>{
        for(const view of views){
            const s=getPreviewState(view.profile),failed=!!s.url&&view.failedURL===s.url;
            view.image.hidden=!s.url||failed;view.empty.hidden=!!s.url&&!failed;view.empty.textContent=failed?'图片不存在':'暂无例图';
            if(s.url&&!failed)bindImage(view.image,s.url,{lazy:true});
            view.status.textContent=s.status;view.status.hidden=!s.status;
        }
        const current=getPreviewState(p);enlargeSample.disabled=!current.url;refreshSample.disabled=current.busy;refreshSample.textContent=current.busy?current.status:'刷新例图';
    };
    state.paintPreviews();
    field(profiles,'配置名称',p.name,v=>{p.name=v;paintNames();save();});
    const modelOptions=models.some(([id])=>id===p.model)?models:[[p.model,p.model],...models];
    field(profiles,'NAI 模型',p.model,v=>{p.model=v;p.qualityPreset=resolvePresetId(v,'quality',p.qualityPreset);p.ucPreset=resolvePresetId(v,'uc',p.ucPreset);save();render();},{options:modelOptions});
    const workspace=node('div',undefined,'miao-config-workspace');body.append(workspace);
    const prompts=section(workspace,'提示词');
    const presetBox=node('div',undefined,'miao-prompt-presets');prompts.append(presetBox);
    const presetNames={standard:'Standard',light:'Light',heavy:'Heavy',furryFocus:'Furry Focus',humanFocus:'Human Focus',none:'None'};
    for(const [kind,key,label] of [['quality','qualityPreset','质量 Tags'],['uc','ucPreset','UC 负面预设']]){
        const id=resolvePresetId(p.model,kind,p[key]??defaults[key]);
        field(presetBox,label,id,value=>{p[key]=value;save();render();},{options:novelAIPresets(p.model,kind).map(item=>[item.id,presetNames[item.id]??item.name])});
    }
    const promptToolbar=node('div',undefined,'miao-section-toolbar'),transfer=node('div',undefined,'miao-actions');
    promptToolbar.append(prompts.querySelector('h3'),transfer);prompts.prepend(promptToolbar);
    const promptUpload=node('input');promptUpload.type='file';promptUpload.accept='.json,application/json';promptUpload.hidden=true;promptUpload.dataset.miaoPromptImport='true';prompts.append(promptUpload);
    const importPrompts=action(transfer,'导入 NAI 串',()=>promptUpload.click());
    const exportReady=node('div',undefined,'miao-prompt-export-ready');exportReady.hidden=true;prompts.append(exportReady);
    const runExport=async targetProfiles=>{exportReady.replaceChildren();exportReady.hidden=true;showPreparedFile(exportReady,await exportPromptFile(targetProfiles));};
    action(transfer,'导出 NAI 串',()=>runExport(p));
    promptUpload.onchange=safe(async()=>{
        const file=promptUpload.files?.[0];if(!file)return;
        importPrompts.disabled=true;
        try{
            const imported=await readPromptFiles(file,settings.profiles,{restorePreview:restorePromptPreview}),previous=settings.profiles[settings.active];
            ensureProfileIds(imported);const first=settings.profiles.length;settings.profiles.push(...imported);settings.active=first;
            try{await persistSettings();}
            catch(error){settings.profiles=settings.profiles.filter(profile=>!imported.includes(profile));settings.active=Math.max(0,settings.profiles.indexOf(previous));save();throw error;}
            render();
        }finally{promptUpload.value='';importPrompts.disabled=false;}
    });
    const promptTabs=node('div',undefined,'miao-prompt-tabs');promptTabs.setAttribute('role','tablist');promptTabs.setAttribute('aria-label','提示词类型');prompts.append(promptTabs);
    const fields=new Map(),tabs=new Map();
    const sync=()=>{for(const [key,control] of fields){control.parentElement.hidden=key!==state.promptTab;tabs.get(key).setAttribute('aria-selected',String(key===state.promptTab));}};
    for(const [key,label] of [['positive','前置正面'],['positiveSuffix','后置正面'],['negative','负面']]){
        const tab=node('button',label);tab.type='button';tab.setAttribute('role','tab');tab.onclick=()=>{state.promptTab=key;sync();};
        promptTabs.append(tab);tabs.set(key,tab);
        const control=field(prompts,label+'提示词',p[key],v=>{p[key]=v;save();},{type:'textarea'});
        control.placeholder=key==='positive'?'风格、质量、画师':key==='positiveSuffix'?'可留空':'负面标签';fields.set(key,control);
    }
    sync();
    const params=section(workspace,'生成参数');
    const varietyToggle=node('label',undefined,'miao-switch-row'),varietyCheck=node('input');
    varietyCheck.type='checkbox';varietyCheck.disabled=!supportsVarietyBoost(p.model);varietyCheck.checked=!varietyCheck.disabled&&p.varietyBoost===true;
    varietyCheck.onchange=()=>{p.varietyBoost=varietyCheck.checked;save();};varietyToggle.append(node('span','多样性'),varietyCheck);params.append(varietyToggle);
    if(varietyCheck.disabled)params.append(node('p','当前模型不支持多样性','miao-muted'));
    const sizeToggle=node('label',undefined,'miao-switch-row'),sizeCheck=node('input');
    sizeCheck.type='checkbox';sizeCheck.checked=p.autoSize===true;sizeCheck.onchange=()=>{p.autoSize=sizeCheck.checked;save();};
    sizeToggle.append(node('span','尺寸自动匹配'),sizeCheck);params.append(sizeToggle);
    const sizes=node('div',undefined,'miao-size-options');params.append(sizes);
    for(const preset of sizePresets){
        const b=action(sizes,preset.name,()=>{p.width=preset.width;p.height=preset.height;save();render();});
        b.append(node('small',`${preset.width}×${preset.height}`));b.classList.add('miao-size-preset');
        b.dataset.selected=String(p.width===preset.width&&p.height===preset.height);b.setAttribute('aria-pressed',b.dataset.selected);
    }
    const grid=node('div',undefined,'miao-grid');params.append(grid);
    for(const [key,label,type] of [['width','宽度','number'],['height','高度','number'],['steps','步数','number'],['scale','Guidance','number'],['seed','种子','number'],['sampler','采样器','text'],['scheduler','噪声表','text']]){
        const choices=key==='sampler'?[['k_euler_ancestral','Euler Ancestral'],['k_euler','Euler'],['k_dpmpp_2m','DPM++ 2M'],['k_dpmpp_2s_ancestral','DPM++ 2S Ancestral'],['k_dpmpp_sde','DPM++ SDE']]:key==='scheduler'?[['karras','Karras'],['native','Native'],['exponential','Exponential'],['polyexponential','Polyexponential']]:null;
        const options=choices&&!choices.some(([id])=>id===p[key])?[[p[key],p[key]],...choices]:choices;
        field(grid,label,p[key],v=>{p[key]=v;save();},{type,options,wide:key==='seed'});
    }
    const vibeToggle=node('label',undefined,'miao-switch-row'),vibeCheck=node('input');
    vibeCheck.type='checkbox';vibeCheck.disabled=!vibeModelKeys[p.model];vibeCheck.checked=!vibeCheck.disabled&&p.vibeEnabled!==false;
    vibeCheck.onchange=()=>{p.vibeEnabled=vibeCheck.checked;save();render();};vibeToggle.append(node('span','启用 Vibe'),vibeCheck);body.append(vibeToggle);
    if(vibeCheck.disabled)body.append(node('p','当前模型不支持 Vibe','miao-muted'));
    if(!vibeCheck.disabled&&p.vibeEnabled!==false){
        const vibes=section(body,'Vibe');
        field(vibes,'使用方式',p.vibeMode??'multiple',value=>{
            if(value==='multiple'&&(p.vibes||[]).length>4){render();throw Error('当前候选超过 4 个，请先减少勾选，再切换「多个」');}
            p.vibeMode=value;save();render();
        },{options:[['random','随机 1 个'],['multiple','多个（最多 4 个）']]});
        const choices=node('div',undefined,'miao-vibe-choices');vibes.append(choices);void profileVibes(choices,p);
    }
    return {commit,afterSave};
}
