import {compareImagesNewest,pageItems} from '../core/core.js';
import {browseArchive} from '../images/image-archives.js';
import {FAVORITE_FOLDER,favoritesEnabled} from '../prompts/prompt-favorites.js';
import {showArchivePicker} from './archive-picker.js';
import {bindButtonPress} from './button-press.js';

export function mountGalleryView({
    root,body,settings,save,render,onError,node,section,field,action,safe,
    listImages,deleteImages,cleanOldImages,changeFolder,
    openImage,downloadImages,collectImage,bindImage,
}){
    const cleanup=section(body,'历史图片');
    let selectedFolder=settings.folder,selection=[],allImages=[],folderEpoch=0,resetGalleryHeight=false;
    const selectedDays=new Set(),selectedImages=new Set();
    let images=[],page=0,multiSelect=false,deleting=false;
    const clearSelection=()=>{
        selectedDays.clear();
        selectedImages.clear();
    };
    const folders=node('nav',undefined,'miao-folder-browser');folders.setAttribute('aria-label','图片文件夹');
    const paintFolders=()=>{
        folders.replaceChildren();const view=browseArchive(allImages,selection);images=view.items;
        const enter=path=>{selection=path;page=0;resetGalleryHeight=true;clearSelection();paintFolders();draw();};
        const picker=(label,value,kind,items)=>{
            const trigger=node('button',label+'：'+value+' ▾','miao-button');trigger.type='button';folders.append(trigger);bindButtonPress(trigger,safe(async()=>{
                trigger.setAttribute('aria-expanded','true');
                try{await showArchivePicker({parent:root.closest('dialog'),title:label==='角色'?'选择角色分类':'选择聊天',items,selected:selection,onSelect:path=>{enter(path);root.querySelector('[data-archive-picker='+kind+']')?.focus({preventScroll:true});}});}
                finally{trigger.setAttribute('aria-expanded','false');}
            }));trigger.classList.add('miao-archive-trigger');trigger.dataset.archivePicker=kind;trigger.setAttribute('aria-haspopup','dialog');trigger.setAttribute('aria-expanded','false');
        };
        picker('角色',view.crumbs[0]?.label||'全部图片','cards',[{label:'全部图片',path:[],count:allImages.length},...browseArchive(allImages).children]);
        if(selection.length&& !selection[0].startsWith('@')){
            const card=browseArchive(allImages,selection.slice(0,1));
            picker('聊天',view.crumbs[1]?.label||'全部聊天','chats',[{label:'全部聊天',path:selection.slice(0,1),count:card.items.length},...card.children]);
        }
    };
    field(cleanup,'管理目录',selectedFolder,value=>{
        if(value===selectedFolder)return;
        selectedFolder=value;
        allImages=[];
        selection=[];
        page=0;
        resetGalleryHeight=true;
        clearSelection();
        paintFolders();
        draw();
        void refresh();
    },{options:[...new Set([settings.folder,...settings.folders,FAVORITE_FOLDER])].map(v=>[v,v===FAVORITE_FOLDER?'收藏例图':v])});
    cleanup.append(folders);
    const toolbar=node('div',undefined,'miao-gallery-toolbar');cleanup.append(toolbar);
    const controls=node('div',undefined,'miao-actions');toolbar.append(controls);
    const imageControls=node('div',undefined,'miao-history-selection');cleanup.append(imageControls);
    const storage=node('div',undefined,'miao-gallery-storage');
    storage.id='miao-gallery-storage';storage.hidden=true;cleanup.append(storage);
    const manage=node('button','存储与清理','miao-gallery-manage');manage.type='button';
    manage.setAttribute('aria-controls',storage.id);manage.setAttribute('aria-expanded','false');
    manage.onclick=()=>{storage.hidden=!storage.hidden;manage.setAttribute('aria-expanded',String(!storage.hidden));};
    toolbar.append(manage);
    const folder=field(storage,'存储目录',settings.folder,()=>{});folder.placeholder='miao-nai';
    field(storage,'导出格式',settings.exportFormat==='jpg'?'jpg':'png',value=>{settings.exportFormat=value;save();},{options:[['png','PNG'],['jpg','JPG']]});
    const commit=async()=>{if(folder.value!==settings.folder){await changeFolder(folder.value);render();}};
    const selectionCount=node('span','已选 0 张','miao-muted');imageControls.append(selectionCount);
    const removeSelected=node('button','删除选中图片','miao-button');removeSelected.type='button';removeSelected.disabled=true;imageControls.append(removeSelected);
    bindButtonPress(removeSelected,safe(async()=>{
        if(removeSelected.disabled)return;
        removeSelected.disabled=true;
        try{await deleteFromCurrentFolder([...selectedImages]);}finally{updateSelection();}
    }));
    const downloadSelected=node('button','下载选中图片','miao-button');downloadSelected.type='button';downloadSelected.disabled=true;imageControls.insertBefore(downloadSelected,removeSelected);
    let downloading=false;
    downloadSelected.onclick=safe(async()=>{if(downloading)return;downloading=true;downloadSelected.textContent='正在下载…';updateSelection();try{await downloadImages(images.filter(image=>selectedImages.has(image.url)));}finally{downloading=false;downloadSelected.textContent='下载选中图片';updateSelection();}});
    const updateSelection=()=>{
        imageControls.hidden=!multiSelect||!selectedImages.size;
        multiButton.textContent=multiSelect?'取消选择':'多选';
        selectionCount.textContent=`已选 ${selectedImages.size} 张`;
        removeSelected.disabled=deleting||!selectedImages.size;downloadSelected.disabled=downloading||!selectedImages.size;
    };
    const list=node('div',undefined,'miao-history-list');list.setAttribute('aria-live','polite');cleanup.append(list);

    let drawRevision=0;
    const draw=()=>{
        const top=body.scrollTop,height=resetGalleryHeight?0:list.getBoundingClientRect().height;
        const revision=++drawRevision,fragment=document.createDocumentFragment();
        const minHeight=resetGalleryHeight?0:Math.max(parseFloat(list.style.minHeight)||0,height);
        list.style.minHeight=minHeight+'px';
        resetGalleryHeight=false;
        updateSelection();
        cleanDates.hidden=!multiSelect;
        const counts=new Map();
        for(const image of images)counts.set(image.day,(counts.get(image.day)||0)+1);
        const paged=pageItems(images,page);page=paged.page;
        if(!images.length)fragment.append(node('p','暂无图片','miao-muted'));
        for(const day of [...new Set(paged.items.map(i=>i.day))]){
            const group=node('section',undefined,'miao-date-group');
            const row=node('div',undefined,'miao-date-row'),label=node('label'),check=node('input');
            check.type='checkbox';
            check.hidden=!multiSelect;
            check.checked=selectedDays.has(day);
            check.onchange=()=>check.checked?selectedDays.add(day):selectedDays.delete(day);
            label.append(check,node('span',day),node('small',`共 ${counts.get(day)} 张`));row.append(label);
            if(multiSelect)action(row,'清理',()=>deleteFromCurrentFolder(images.filter(image=>image.day===day).map(image=>image.url)));
            group.append(row);
            const gallery=node('div',undefined,'miao-history-grid');
            for(const image of paged.items.filter(i=>i.day===day)){
                const tile=node('article',undefined,'miao-history-tile');tile.dataset.selected=String(selectedImages.has(image.url));
                const link=node('a');
                link.setAttribute('role','button');
                link.tabIndex=0;
                bindButtonPress(link,safe(async()=>{
                    if(multiSelect){selectImage(!selectedImages.has(image.url));return;}
                    const top=body.scrollTop,folder=selectedFolder;
                    await openImage(image.url,image.name,images);
                    if(folder===selectedFolder&&cleanup.isConnected){
                        await refresh();
                        body.scrollTop=top;
                    }
                }));
                link.addEventListener('keydown',event=>{
                    if(['Enter',' '].includes(event.key)){event.preventDefault();link.click();}
                });
                const thumb=node('img');
                thumb.alt=image.name;
                bindImage(thumb,image.url,{lazy:true});
                thumb.draggable=false;
                link.title=multiSelect?'选择图片':'放大查看';
                link.append(thumb);
                tile.append(link);
                if(favoritesEnabled(settings))action(tile,'收藏提示词',()=>collectImage(image.url));
                const selectImage=value=>{
                    if(value)selectedImages.add(image.url);
                    else selectedImages.delete(image.url);
                    checkbox.checked=value;
                    tile.dataset.selected=String(value);
                    updateSelection();
                };
                const pick=node('label',undefined,'miao-history-pick'),checkbox=node('input');
                pick.hidden=!multiSelect;
                checkbox.type='checkbox';
                checkbox.checked=selectedImages.has(image.url);
                checkbox.setAttribute('aria-label','选择图片 '+image.name);
                checkbox.onchange=()=>selectImage(checkbox.checked);
                pick.append(checkbox);
                tile.append(pick);
                gallery.append(tile);
            }
            group.append(gallery);fragment.append(group);
        }
        const pager=node('nav',undefined,'miao-pager');pager.setAttribute('aria-label','图片分页');
        action(pager,'上一页',()=>{page--;draw();}).disabled=page===0;
        const position=node('span',`${page+1} / ${paged.pages} · ${images.length} 张`);position.setAttribute('aria-live','polite');pager.append(position);
        action(pager,'下一页',()=>{page++;draw();}).disabled=page+1===paged.pages;fragment.append(pager);list.replaceChildren(fragment);body.scrollTop=top;requestAnimationFrame(()=>{if(revision===drawRevision&&list.isConnected){body.scrollTop=top;list.style.minHeight='';}});
    };
    async function refresh(){
        const epoch=++folderEpoch,target=selectedFolder;
        const current=()=>epoch===folderEpoch&&root.contains(cleanup);
        list.setAttribute('aria-busy','true');
        clearSelection();
        updateSelection();
        try{
            const nextImages=await listImages(target);
            if(!current())return false;
            allImages=nextImages.sort(compareImagesNewest);
            while(selection.length&&!browseArchive(allImages,selection).items.length)selection.pop();
            paintFolders();
            draw();
            return true;
        }catch(error){
            if(current())onError(error);
            return false;
        }finally{
            if(current())list.removeAttribute('aria-busy');
        }
    }
    async function deleteFromCurrentFolder(urls){
        if(deleting)return;
        deleting=true;updateSelection();
        const target=selectedFolder;
        try{if(await deleteImages(target,urls)&&target===selectedFolder&&cleanup.isConnected)await refresh();}
        finally{deleting=false;if(cleanup.isConnected)updateSelection();}
    }
    const multiButton=action(controls,'多选',()=>{multiSelect=!multiSelect;clearSelection();draw();});
    action(controls,'刷新列表',refresh);
    const retention=node('div',undefined,'miao-history-retention');
    retention.append(node('span','清理旧图','miao-retention-label'));
    let retentionBusy=false;
    const retentionButtons=[1,3,7].map(days=>action(retention,`清理 ${days} 天外`,async()=>{
        if(retentionBusy)return;retentionBusy=true;retentionButtons.forEach(button=>button.disabled=true);
        const target=selectedFolder;
        try{if(await cleanOldImages(target,days,images)&&target===selectedFolder&&cleanup.isConnected)await refresh();}
        finally{retentionBusy=false;retentionButtons.forEach(button=>button.disabled=false);}
    }));
    retention.append(node('p','按生成时间清理当前分类，保留收藏图片和配置例图。','miao-muted'));storage.append(retention);
    const cleanDates=action(controls,'清理选中日期',()=>{
        if(!selectedDays.size)throw new Error('请先勾选需要清理的日期');
        return deleteFromCurrentFolder(images.filter(image=>selectedDays.has(image.day)).map(image=>image.url));
    });
    refresh();
    return {commit};
}
