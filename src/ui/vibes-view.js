import {onlineEncodingAvailable} from '../novelai/nai-connection.js';
import {vibeModelKeys} from '../vibe/vibe.js';

export function mountVibesView({
    body,settings,p,models,helpers,state,listVibes,importVibeFiles,exportVibeFiles,
    encodeVibe,deleteVibe,renameVibe,render,isCurrentTab,isCurrentEpoch,
}){
    const {node,safe,section,action,field,showPreparedFile}=helpers;
    const manage=section(body,'Vibe');
    const guide=node('a','Vibe 文档');guide.href='https://github.com/AYUUKI-K/Meow-Text-to-Image/blob/main/docs/VIBE.md';guide.target='_blank';guide.rel='noopener';manage.append(guide);
    const upload=node('input');upload.type='file';upload.accept='.zip,.naiv4vibe,.naiv4vibeBundle,.json,image/png,image/jpeg,image/webp';upload.multiple=true;upload.hidden=true;upload.dataset.miaoVibeImport='true';manage.append(upload);
    const actions=node('div',undefined,'miao-actions');manage.append(actions);
    manage.append(node('p','支持多选文件或导入 ZIP；可勾选多个 Vibe 打包导出。','miao-muted'));
    const status=node('p','','miao-muted');status.setAttribute('role','status');manage.append(status);
    const exportReady=node('div',undefined,'miao-prompt-export-ready');exportReady.hidden=true;manage.append(exportReady);
    const list=node('div',undefined,'miao-vibe-list');manage.append(list);
    let revision=0;
    const refresh=async()=>{
        const current=++revision,scrollTop=list.querySelector('[data-scroll-key]')?.scrollTop||0;
        list.replaceChildren(node('p','读取中…','miao-muted'));
        try{
            const items=await listVibes();
            if(current!==revision||!isCurrentEpoch()||!list.isConnected)return;
            list.replaceChildren();
            for(const id of state.vibeSelection)if(!items.some(item=>item.id===id))state.vibeSelection.delete(id);
            if(!items.length)list.append(node('p','暂无 Vibe','miao-muted'));
            if(state.batchVibes){
                const batch=node('div',undefined,'miao-profile-export miao-vibe-export'),toolbar=node('div',undefined,'miao-actions'),choices=node('div',undefined,'miao-profile-export-choices');
                choices.dataset.scrollKey='vibe-export';const count=node('span',undefined,'miao-selection-count'),checks=[];
                count.setAttribute('role','status');batch.append(count,toolbar,choices);list.append(batch);
                const update=()=>{
                    count.textContent=`已选 ${state.vibeSelection.size} / ${items.length} 个 Vibe`;
                    download.disabled=!state.vibeSelection.size||state.vibeTransferBusy;
                    for(const check of checks)check.closest('label').dataset.selected=String(check.checked);
                };
                action(toolbar,'全选',()=>{for(const item of items)state.vibeSelection.add(item.id);for(const check of checks)check.checked=true;update();});
                action(toolbar,'取消全选',()=>{state.vibeSelection.clear();for(const check of checks)check.checked=false;update();});
                const download=action(toolbar,'导出选中 Vibe',async()=>{
                    if(state.vibeTransferBusy)return;
                    const ids=items.filter(item=>state.vibeSelection.has(item.id)).map(item=>item.id);
                    state.vibeTransferBusy=true;status.textContent='正在打包 Vibe…';exportReady.hidden=true;importButton.disabled=true;
                    try{showPreparedFile(exportReady,await exportVibeFiles(ids));status.textContent=`已打包 ${ids.length} 个 Vibe`;}
                    catch(error){status.textContent=error.message;throw error;}
                    finally{
                        state.vibeTransferBusy=false;importButton.disabled=false;
                        if(isCurrentTab()){if(!isCurrentEpoch())render();else await refresh();}
                    }
                },true);
                for(const item of items){
                    const label=node('label',undefined,'miao-switch-row'),check=node('input');
                    check.type='checkbox';check.checked=state.vibeSelection.has(item.id);check.setAttribute('aria-label','勾选 Vibe '+item.name);
                    check.onchange=()=>{if(check.checked)state.vibeSelection.add(item.id);else state.vibeSelection.delete(item.id);update();};
                    label.append(check,node('span',item.name));choices.append(label);checks.push(check);
                }
                update();choices.scrollTop=scrollTop;
            }
            if(items.length){
                if(!items.some(item=>item.id===state.selectedVibeId))state.selectedVibeId=items[0].id;
                field(list,'当前 Vibe',state.selectedVibeId,value=>{state.selectedVibeId=value;void refresh();},{options:items.map(item=>[item.id,item.name])});
            }
            for(const item of items.filter(item=>item.id===state.selectedVibeId)){
                const card=node('section',undefined,'miao-vibe-item');
                if(item.thumbnail){const image=node('img');image.src=item.thumbnail;image.alt=item.name;image.loading='lazy';card.append(image);}
                field(card,'名称',item.name,()=>{}).addEventListener('change',safe(async()=>{await renameVibe({id:item.id,name:card.querySelector('input').value});await refresh();}));
                const summary=node('p',item.variants.length?item.variants.map(v=>`${v.model} · ${v.information}`).join(' / '):'尚未编码','miao-muted');
                card.append(summary);
                if(item.hasImage){
                    const grid=node('div',undefined,'miao-grid');card.append(grid);
                    let model=vibeModelKeys[p.model]?p.model:'nai-diffusion-4-5-full',information=1;
                    field(grid,'编码模型',model,v=>model=v,{options:models.filter(([id])=>vibeModelKeys[id])});
                    const amount=field(grid,'信息提取量',information,v=>information=v,{type:'number'});amount.min='0';amount.max='1';amount.step='0.05';
                    const custom=settings.naiConnection==='custom';
                    const encode=action(card,'编码并保存',async()=>{await encodeVibe({id:item.id,model,information});await refresh();});
                    encode.disabled=!onlineEncodingAvailable(settings);
                    if(!encode.disabled)summary.textContent+=custom?' · 编码可能消耗额度':' · 编码 2 Anlas';
                }
                action(card,'删除 Vibe',async()=>{if(await deleteVibe(item.id))await refresh();});
                list.append(card);
            }
        }catch(error){
            if(current===revision&&isCurrentEpoch()&&list.isConnected)list.replaceChildren(node('p',error.message,'miao-muted'));
        }
    };
    upload.onchange=safe(async()=>{
        const files=Array.from(upload.files||[]);upload.value='';if(!files.length||state.vibeTransferBusy)return;
        state.vibeTransferBusy=true;importButton.disabled=true;status.textContent='正在导入 Vibe…';
        try{
            const imported=await importVibeFiles(files);
            if(imported?.length)state.selectedVibeId=imported.at(-1).id;
            status.textContent=`已导入 ${imported.length} 个 Vibe`;
        }catch(error){status.textContent=error.message;throw error;}
        finally{
            state.vibeTransferBusy=false;importButton.disabled=false;
            if(isCurrentTab()){if(!isCurrentEpoch())render();else await refresh();}
        }
    });
    const importButton=action(actions,'导入 Vibe / 图片',()=>upload.click(),true);importButton.disabled=state.vibeTransferBusy;
    const batchButton=action(actions,state.batchVibes?'完成多选':'批量导出 Vibe',async()=>{
        state.batchVibes=!state.batchVibes;batchButton.textContent=state.batchVibes?'完成多选':'批量导出 Vibe';await refresh();
    });
    action(actions,'刷新列表',refresh);
    void refresh();
}
