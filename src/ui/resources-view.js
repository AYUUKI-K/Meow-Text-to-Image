import {createWorldOptionsView} from './world-options-view.js';
import {createResourceMacrosView} from './resource-macros-view.js';
import {bindButtonPress} from './button-press.js';
import {disclosure} from './dom.js';
import {showPagePopup} from './page-popup.js';
import {buildSecondaryMessages,secondaryEnabled} from '../prompts/secondary-tags.js';
import {secondaryModel} from '../prompts/secondary-api.js';
import {drawingOptions,drawingOrientations} from '../prompts/drawing-options.js';
import {activeSecondaryPreset,addSecondaryPreset,listedSecondaryMacros,readSecondaryLibrary,readSecondaryPreset,replySlot,secondaryPresets,SECONDARY_PRESET_FILE_LIMIT} from '../prompts/secondary-presets.js';

export function createResourcesView({
    root,settings,render,onError,
    node,section,field,switchRow,action,safe,showPreparedFile,
    getResourceStatus,checkResources,installDefaults,installWorld,installRegex,listDrawingWorlds,saveCustomDrawingWorld,
    readWorldOptions,saveWorldOptions,readWorldMacroSettings,saveWorldMacroSettings,
    saveSecondarySettings,secondaryKeyAvailable,listSecondaryModels,saveDrawingRules,
    saveSecondaryPresets,exportSecondaryPreset,lastSecondaryRequest,readRoleBindings,saveRoleBindings,saveCapture,
}){
    let roleDraft,connectionDraft;

    const sameRoleScope=(previous,next)=>previous&&previous.metadata===next.metadata&&
        previous.scope.cardId===next.scope.cardId&&previous.scope.chatId===next.scope.chatId;
    function renderRoleBindings(sectionRoot,snapshot,withPromptLock){
        sectionRoot.replaceChildren(node('h3','当前存档的角色 tag'));
        if(!snapshot.available){
            roleDraft=undefined;
            sectionRoot.append(node('p','打开聊天存档后可绑定角色。','miao-notice'));
            return async()=>{};
        }
        sectionRoot.append(node('p',[snapshot.scope.cardName,snapshot.scope.chatId].filter(Boolean).join(' · '),'miao-role-scope'));
        const serialize=rows=>rows.filter(row=>row.name.trim()||row.tags.trim())
            .map(row=>row.name.trim()+' = '+row.tags.split(/\r?\n/).map(line=>line.trim().replace(/[,，]+$/,'')).filter(Boolean).join(', ')).join('\n');
        if(!sameRoleScope(roleDraft?.snapshot,snapshot)){
            const rows=snapshot.text.split(/\r?\n/).filter(line=>line.trim()).map(line=>{
                const separator=line.indexOf('=');
                return separator<0?{name:line.trim(),tags:''}:{name:line.slice(0,separator).trim(),tags:line.slice(separator+1).trim()};
            });
            roleDraft={snapshot,rows,saved:serialize(rows)};
        }
        const draft=roleDraft;
        const list=node('div',undefined,'miao-role-rows');
        const actions=node('div',undefined,'miao-actions miao-role-actions');
        sectionRoot.append(list,actions);
        function mountRow(row){
            const group=node('div',undefined,'miao-role-row');
            group.setAttribute('role','group');
            group.setAttribute('aria-label','角色绑定');
            list.append(group);
            const name=field(group,'角色名',row.name,value=>{row.name=value;});
            const tags=field(group,'固定 tag',row.tags,value=>{row.tags=value;},{type:'textarea'});
            name.closest('label').classList.add('miao-role-name');
            tags.closest('label').classList.add('miao-role-tags');
            name.placeholder='小爱';
            tags.placeholder='blue eyes,long hair,white hair,';
            tags.rows=2;
            action(group,'移除角色',()=>{
                const rowIndex=draft.rows.indexOf(row);
                draft.rows.splice(rowIndex,1);
                group.remove();
                if(!draft.rows.length)addRow();
                else (list.children[rowIndex]?.querySelector('input')??list.lastElementChild.querySelector('input')).focus();
                list.dispatchEvent(new Event('change',{bubbles:true}));
            });
            return name;
        }
        const addRow=()=>{
            const row={name:'',tags:''};
            draft.rows.push(row);
            mountRow(row).focus();
        };
        const commit=async()=>{
            if(draft.pending)return draft.pending;
            const text=serialize(draft.rows);
            if(text===draft.saved)return;
            for(const [index,row] of draft.rows.entries()){
                const name=row.name.trim(),tags=row.tags.trim();
                if(!name&&!tags)continue;
                if(!name||/[=$￥]/.test(name)){list.children[index].querySelector('input').focus();throw Error('请填写角色名，角色名不能包含等号或角色宏符号');}
                if(!tags){list.children[index].querySelector('textarea').focus();throw Error(`请填写「${name}」的固定 tag`);}
            }
            draft.pending=withPromptLock(()=>saveRoleBindings(draft.snapshot,text)).then(()=>{draft.saved=text;});
            try{await draft.pending;}finally{draft.pending=null;}
        };
        if(!draft.rows.length)draft.rows.push({name:'',tags:''});
        draft.rows.forEach(mountRow);
        action(actions,'添加角色',addRow);
        action(actions,'保存角色 tag',commit,true);
        return commit;
    }

    async function chooseSecondaryModel(models,selected){
        const title='选择副API 模型',picker=node('section',undefined,'miao-model-picker');
        const search=node('input'),list=node('div',undefined,'miao-model-options');
        search.type='search';search.placeholder='搜索模型';search.setAttribute('aria-label','搜索模型');search.autocomplete='off';
        picker.append(node('h3',title),search,list);
        let close,choice;
        const paint=()=>{
            const query=search.value.trim().toLowerCase();
            const matches=models.filter(name=>name.toLowerCase().includes(query));
            list.replaceChildren();
            for(const name of matches){
                const button=node('button',undefined,'miao-button miao-model-option');
                button.type='button';
                button.setAttribute('aria-pressed',String(name===selected));
                button.append(node('span',name));
                bindButtonPress(button,()=>{choice=name;close();});
                list.append(button);
            }
            if(!matches.length){
                const empty=node('p','没有匹配的模型','miao-muted');empty.setAttribute('role','status');list.append(empty);
            }
            list.scrollTop=0;
        };
        paint();search.oninput=paint;
        await showPagePopup(picker,{parent:root.closest('dialog'),closeLabel:'取消',onOpen:popup=>{
            close=popup.completeAffirmative;popup.dlg.classList.add('miao-model-picker-dialog');
        }});
        return choice;
    }
    function renderSecondaryPresets(body,withPromptLock){
        const presets=section(body,'预设');
        const savePresetLibrary=async next=>{
            try{await withPromptLock(()=>saveSecondaryPresets(next));}
            finally{paint();}
        };
        const picker=field(presets,'当前副API 预设','',safe(async()=>{
            await savePresetLibrary({...readSecondaryLibrary(settings),activeId:picker.value});
        }),{options:[]});
        const actions=node('div',undefined,'miao-actions');
        const file=node('input');file.type='file';file.accept='.json,application/json';file.hidden=true;file.dataset.miaoSecondaryPresetImport='';
        const ready=node('div');ready.hidden=true;
        const messages=node('div',undefined,'miao-secondary-preset-messages');
        const macros=node('p',undefined,'miao-notice');macros.hidden=true;
        const sent=node('details'),sentLabel=node('summary','最近发送 · 宏展开后'),sentContent=node('pre',undefined,'miao-capture-sample');
        sent.hidden=true;sent.append(sentLabel,sentContent);
        presets.append(actions,file,ready);
        disclosure(presets,'查看预设条目').append(messages,macros);
        sent.className='miao-disclosure';
        presets.append(sent);
        action(actions,'导入副API 预设',()=>file.click());
        action(actions,'导出当前预设',async()=>showPreparedFile(ready,await exportSecondaryPreset(activeSecondaryPreset(readSecondaryLibrary(settings)))));
        file.onchange=safe(async()=>{
            const selected=file.files[0];file.value='';
            if(!selected)return;
            if(selected.size>SECONDARY_PRESET_FILE_LIMIT)throw Error('副API 预设文件过大');
            const preset=readSecondaryPreset(await selected.text(),{fileName:selected.name});
            await savePresetLibrary(addSecondaryPreset(readSecondaryLibrary(settings),preset));
        });
        function paint(){
            const library=readSecondaryLibrary(settings),preset=activeSecondaryPreset(library);
            picker.replaceChildren(...secondaryPresets(library).map(item=>{
                const name=item.id==='electronic-ghost'?item.name+'（默认）':item.name;
                const option=node('option',name);option.value=item.id;return option;
            }));
            picker.value=preset.id;
            let entries=preset.entries;
            if(!entries){
                const labels=['预设指令','输出要求','正文槽位'];
                entries=buildSecondaryMessages({maxTags:drawingOptions(settings.promptConfig).count.max,preset},replySlot)
                    .map((entry,index)=>({...entry,name:labels[index],enabled:true}));
            }
            messages.replaceChildren(...(entries??[]).map(entry=>{
                const isBody=entry.content.includes(replySlot);
                const details=node('details');
                details.open=isBody&&entry.enabled;
                const label=`${entry.name} · ${entry.role??'占位'}${entry.enabled?'':' · 未启用'}${isBody?' · 正文槽位':''}`;
                details.append(node('summary',label),node('pre',entry.content,'miao-capture-sample'));
                return details;
            }));
            const other=listedSecondaryMacros(preset);macros.hidden=!other.length;
            macros.textContent=other.length?'发送前展开：'+other.join('、'):'';
            const expanded=lastSecondaryRequest(preset);
            sent.hidden=!expanded;
            sentContent.textContent=expanded?.map(({role,content})=>role+'\n'+content).join('\n\n')??'';
            ready.replaceChildren();ready.hidden=true;
        }
        paint();
    }

    function mount(body){
        let refreshRoleScope,commitRoles,commitConnection;
        const resources=section(body,'提示词来源');
        const withPromptLock=async run=>{
            const controls=[...body.querySelectorAll('input,textarea,select,button')].map(control=>[control,control.disabled]);
            for(const [control] of controls)control.disabled=true;
            try{return await run();}finally{for(const [control,disabled] of controls)control.disabled=disabled;}
        };
        let savingRules,worldMacrosView,commitRules=async()=>{};
        const options=drawingOptions(settings.promptConfig),controls={};
        let switching=false;
        const selectedSource=()=>settings.tagSource;
        const source=field(resources,'来源',selectedSource(),async value=>{
            if(switching)return;switching=true;source.disabled=true;
            try{
                await commitPage({switchingSource:true});
                await withPromptLock(()=>saveSecondarySettings(value));
                render();
            }
            catch(error){source.value=selectedSource();onError(error);}finally{switching=false;source.disabled=false;}
        },{options:[['builtin','主API（内嵌提示词）'],['custom','主API（自定义提示词）'],['secondary','副API']]});
        const selected=selectedSource(),secondary=selected==='secondary',builtin=selected==='builtin';
        const sourceHelp=node('p',{
            builtin:'插件自动提供绘图规则，酒馆当前的聊天模型一起写正文和绘图提示词。',
            custom:'选择你自己的绘图世界书，酒馆当前的聊天模型按它的规则写绘图提示词。',
            secondary:'酒馆写完正文后，另一个接口根据正文写绘图提示词。',
        }[selected],'miao-muted');
        sourceHelp.id='miao-prompt-source-help';
        source.setAttribute('aria-describedby',sourceHelp.id);
        resources.append(sourceHelp);
        if(selected==='custom'){
            const world=settings.customDrawingWorld??'',names=listDrawingWorlds();
            const choices=[['','选择世界书'],...names.map(name=>[name,name])];
            if(world&&!names.includes(world))choices.push([world,world+'（已移除）']);
            const picker=field(resources,'绘图世界书',world,async name=>{
                try{await withPromptLock(()=>saveCustomDrawingWorld(name));}
                catch(error){picker.value=settings.customDrawingWorld??'';onError(error);}
            },{options:choices});
        }
        if(!builtin){
            const rules=secondary?section(body,'副 API 出图规则'):node('details',undefined,'miao-section');
            if(!secondary){
                rules.append(node('summary','兼容预设出图规则'));
                rules.append(node('p','这里的设置供使用喵喵绘图规则宏的世界书或预设读取。','miao-muted'));
                body.append(rules);
            }
            const count=field(rules,'正文图张数',options.count.text,()=>{});
            count.placeholder='例如 2 或 2~3';
            const marker=secondary&&field(rules,'彩蛋位置（XML 标签）',options.eggMarker,()=>{});
            if(marker){marker.placeholder='例如 /meow_FM 或 /snow';marker.maxLength=16000;}
            const orientation=field(rules,'发送的性向',options.orientation,()=>{},{options:drawingOrientations});
            const syncRules=()=>{
                const current=drawingOptions(settings.promptConfig);
                count.value=current.count.text;orientation.value=current.orientation;
                if(marker)marker.value=current.eggMarker;
                for(const [key,control] of Object.entries(controls))control.checked=current[key];
            };
            commitRules=()=>{
                if(savingRules)return savingRules;
                const values={count:count.value,orientation:orientation.value};
                const current=drawingOptions(settings.promptConfig);
                if(marker)values.eggMarker=marker.value.trim();
                for(const [key,control] of Object.entries(controls))values[key]=control.checked;
                if(values.count===current.count.text&&values.orientation===current.orientation&&(!marker||values.eggMarker===current.eggMarker)&&Object.keys(controls).every(key=>values[key]===current[key]))return;
                savingRules=withPromptLock(()=>saveDrawingRules(values)).finally(()=>{savingRules=null;syncRules();});
                return savingRules;
            };
            for(const [key,label] of [['title','小标题'],['egg','彩蛋任务'],['eggDescription','彩蛋解析'],['selfCheck','自检'],['nsfw','NSFW 扩展']]){
                controls[key]=switchRow(rules,label,options[key],safe(commitRules),{roleSwitch:true,ariaLabel:'启用'+label}).input;
            }
            count.onchange=safe(commitRules);orientation.onchange=safe(commitRules);
            if(marker)marker.onchange=safe(commitRules);
        }
        if(secondary){
            const api=section(body,'副API 连接'),saved=settings.secondaryTagAPI;
            const draft=connectionDraft?.saved===saved?connectionDraft:undefined;
            const connection=draft?.values??saved??{};
            const url=field(api,'副API 地址',connection.url,()=>{},{wide:true});
            url.placeholder='https://example.com/v1/chat/completions';
            const model=field(api,'副API 模型',secondaryModel(connection.url,connection.model),()=>{});
            const syncModel=()=>{model.value=secondaryModel(url.value,model.value);};
            url.addEventListener('change',syncModel);
            model.addEventListener('change',syncModel);
            const key=field(api,'副API Key',draft?.values.key??'',()=>{},{wide:true});
            key.autocomplete='off';key.autocapitalize='none';key.spellcheck=false;
            const remember=field(api,'副API Key 保存',connection.remember!==false?'device':'page',()=>{},{options:[['page','当前标签页'],['device','此设备']]});
            const status=node('p',undefined,'miao-notice');status.setAttribute('role','status');api.append(status);
            url.addEventListener('input',()=>{key.placeholder='';});
            const refreshKeyStatus=async()=>{
                const saved=settings.secondaryTagAPI;
                let message,available=false;
                try{
                    available=await secondaryKeyAvailable();
                    message=available?'副API 已配置':saved?.url?'当前浏览器缺少副API Key，请重新填写并保存。':'请填写地址、模型和 Key 后保存。';
                }catch{message='无法读取此设备保存的副API Key。';}
                if(settings.secondaryTagAPI===saved){
                    status.textContent=message;
                    if(url.value.trim()===(saved?.url??''))key.placeholder=available?'已保存，留空沿用':'';
                }
            };
            void refreshKeyStatus();
            const actions=node('div',undefined,'miao-actions');api.append(actions);
            const fetchModels=action(actions,'获取模型',async()=>{
                const draft={url:url.value.trim(),key:key.value.trim()};
                const current=()=>api.isConnected&&url.value.trim()===draft.url&&key.value.trim()===draft.key;
                fetchModels.textContent='获取中…';
                try{
                    const models=await listSecondaryModels(draft);
                    if(!current())return;
                    fetchModels.textContent='获取模型';
                    const choice=await chooseSecondaryModel(models,model.value.trim());
                    if(choice&&current())model.value=choice;
                }catch(error){if(current())throw error;}
                finally{fetchModels.textContent='获取模型';}
            });
            fetchModels.setAttribute('aria-haspopup','dialog');
            const readAPI=()=>({url:url.value.trim(),model:model.value.trim(),key:key.value.trim(),remember:remember.value==='device'});
            const saveAPI=async()=>{
                await withPromptLock(async()=>{
                    await saveSecondarySettings('secondary',readAPI());
                    connectionDraft=undefined;
                    url.value=settings.secondaryTagAPI.url;
                    model.value=settings.secondaryTagAPI.model;
                    remember.value=settings.secondaryTagAPI.remember?'device':'page';
                    key.value='';
                    await refreshKeyStatus();
                });
            };
            action(actions,'保存副API',async()=>{await commitRules();await saveAPI();},true);
            const roles=section(body,'当前存档的角色 tag');
            let roleSnapshot;
            refreshRoleScope=(snapshot=readRoleBindings())=>{
                if(sameRoleScope(roleSnapshot,snapshot)&&roleSnapshot.available===snapshot.available)return;
                roleSnapshot=snapshot;
                commitRoles=renderRoleBindings(roles,snapshot,withPromptLock);
            };
            refreshRoleScope();
            renderSecondaryPresets(body,withPromptLock);
            commitConnection=async switchingSource=>{
                const saved=settings.secondaryTagAPI;
                const values=readAPI();
                if(switchingSource)connectionDraft={saved,values};
                else if(values.url!==(saved?.url??'')||values.model!==(saved?.model??'')||
                    values.key||values.remember!==(saved?.remember!==false))await saveAPI();
            };
        }

        const capture=section(body,'捕捉标签');
        const start=field(capture,'起始标签',settings.startTag,()=>{});
        const end=field(capture,'结束标签',settings.endTag,()=>{});
        if(secondary){
            action(capture,'保存捕捉标签',()=>withPromptLock(()=>saveCapture(start.value,end.value)));
        }else{
            start.placeholder='image###';end.placeholder='###';
            const sample=node('pre',undefined,'miao-capture-sample');
            const updateSample=()=>{sample.textContent=start.value+'\nprompt\n'+end.value;};start.addEventListener('input',updateSample);end.addEventListener('input',updateSample);updateSample();capture.append(sample);
        }
        const commitPage=async({switchingSource=false}={})=>{
            const saveArchiveRoles=commitRoles;
            await commitRules();
            if(secondary)await commitConnection(switchingSource);
            else await worldMacrosView?.commit();
            if(start.value!==settings.startTag||end.value!==settings.endTag)await saveCapture(start.value,end.value);
            await saveArchiveRoles?.();
        };

        const pack=section(body,'提示词与正则'),resourceStatus=node('p',undefined,'miao-notice');
        resourceStatus.setAttribute('role','status');pack.append(resourceStatus);
        const cleanupStatus=node('p',undefined,'miao-notice');cleanupStatus.setAttribute('role','status');pack.append(cleanupStatus);
        const paintResources=()=>{
            const state=getResourceStatus();
            resourceStatus.textContent=state.checking?'正在检查资源…':state.error?'资源检查失败，可重试':
                state.available?`${state.latest.worldName} 可更新`:settings.installed?'资源已是最新':'内置资源未载入';
            cleanupStatus.textContent=state.legacyWorldCleanupError??'';
            cleanupStatus.hidden=!cleanupStatus.textContent;
        };
        paintResources();
        const tools=node('div',undefined,'miao-actions');pack.append(tools);
        action(tools,'检查资源更新',()=>checkResources(true));
        action(tools,'更新资源',async()=>{await withPromptLock(installDefaults);render();},true);
        const upload=(label,load)=>{
            const file=node('input');file.type='file';file.accept='.json';file.hidden=true;pack.append(file);
            file.onchange=safe(async()=>{const selected=file.files[0];file.value='';if(selected)await withPromptLock(()=>load(selected));});
            action(tools,label,()=>file.click());
        };
        if(selected==='custom')upload('导入世界书',async file=>{await installWorld(file);render();});
        upload('导入正则',async file=>{
            if(file.size>2*1024*1024)throw Error('正则文件过大');
            return installRegex(JSON.parse((await file.text()).replace(/^\uFEFF/,'')));
        });
        if(builtin){
            worldMacrosView=createResourceMacrosView({read:readWorldMacroSettings,save:saveWorldMacroSettings,onError});
            body.append(worldMacrosView.element);
            body.append(createWorldOptionsView({read:readWorldOptions,save:saveWorldOptions,onError}).element);
        }
        return {commit:commitPage,paintResources,refreshRoleScope};
    }

    function chatScopeChanged(page){
        const snapshot=readRoleBindings();
        if(!sameRoleScope(roleDraft?.snapshot,snapshot))roleDraft=undefined;
        page?.refreshRoleScope?.(snapshot);
    }

    return {mount,chatScopeChanged};
}
