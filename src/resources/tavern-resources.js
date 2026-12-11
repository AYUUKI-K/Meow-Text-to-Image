import {BUNDLED_RESOURCES,bindWorldFrame,filterDrawingWorldEntries,frameEntryTitle,mergeRegexRules,validateRegexRules,validateWorldBook} from './resources.js';
import {builtinBook,builtinDrawingEntries,builtinOutputOptions,builtinPreferences,migrateBuiltinPreferences} from './builtin-drawing.js';
import {drawingSource,isUnmodifiedLegacyBook,legacyBookInUse,legacyDrawingNames} from './legacy-drawing-worlds.js';
import {patchWorldMacros,worldMacros} from './world-macros.js';
import {patchWorldOptions,worldOptions} from './world-options.js';
import {hostFetch} from '../platform/host-fetch.js';
import {checkedFetch} from '../platform/request-errors.js';

export function createTavernResources({settings,worlds,regex,context,updater,persist,fetchImpl=hostFetch,
    isCurrentUser=()=>true,isWorldBeingEdited=()=>false,onWorldChanged=()=>{},onPackApplied=()=>{}}){
    let writes=Promise.resolve(),installing,template,loading,cleanupDone=false;
    const inOrder=run=>{
        const job=writes.then(run);
        writes=job.catch(()=>{});
        return job;
    };
    const assertUser=()=>{if(!isCurrentUser())throw Error('酒馆用户已切换，请刷新页面');};
    async function bundledTemplate(){
        if(template)return template;
        loading??=updater.loadBuiltinWorld().then(book=>{
            validateWorldBook(book);
            return template??=book;
        }).finally(()=>{loading=null;});
        return loading;
    }
    async function readBook(name,{fresh=false}={}){
        if(!name||!worlds.world_names.includes(name))return null;
        if(fresh){
            await worlds.flushWorldInfoSaves?.('miao_legacy_world_migration',new Set([name]));
            worlds.worldInfoCache?.delete(name);
        }
        const book=await worlds.loadWorldInfo(name);
        validateWorldBook(book);
        return book;
    }
    function post(source,route,data){
        assertUser();
        return checkedFetch(source,route,{method:'POST',headers:context().getRequestHeaders(),body:JSON.stringify(data)},{fetchImpl});
    }
    async function savePatch(patch,{notify=true}={}){
        assertUser();
        const previous=Object.fromEntries(Object.keys(patch).map(key=>[key,settings[key]]));
        Object.assign(settings,patch);
        try{await persist();}
        catch(error){Object.assign(settings,previous);throw error;}
        if(notify)onWorldChanged();
    }
    const currentBuiltin=book=>builtinBook(book,settings.builtinDrawing);
    const macroSnapshot=book=>({template,world:'内嵌提示词',macros:worldMacros(book)});
    const optionSnapshot=book=>{
        const {toggles,choices}=worldOptions(book);
        return {template,world:'内嵌提示词',toggles:toggles.filter(item=>item.title!==frameEntryTitle),choices};
    };
    function amendBuiltin(snapshot,amend,snapshotFor){
        return inOrder(async()=>{
            const bundled=await bundledTemplate();
            if(snapshot.template!==bundled)throw Error('内嵌提示词已更新，请重新读取配置');
            const book=amend(currentBuiltin(bundled));
            await savePatch({builtinDrawing:builtinPreferences(bundled,book)});
            return snapshotFor(book);
        });
    }
    const readRegex=()=>regex.getScriptsByType(regex.SCRIPT_TYPES.GLOBAL,{allowedOnly:false});
    async function saveRegex(scripts){
        assertUser();
        if(await regex.saveScriptsByType(scripts,regex.SCRIPT_TYPES.GLOBAL)===false)throw Error('酒馆正则保存失败');
    }
    function cleanupError(action,error){
        return Error(action+(error.status?'（HTTP '+error.status+'）':'')+'。',{cause:error});
    }
    async function missingFromHost(name){
        if(!isCurrentUser())return false;
        try{await worlds.updateWorldInfoList();}
        catch{return false;}
        return isCurrentUser()&&!worlds.world_names.includes(name);
    }
    async function readLegacyBook(name){
        try{return await readBook(name,{fresh:true});}
        catch(error){
            if(await missingFromHost(name))return null;
            throw cleanupError(`无法读取旧世界书「${name}」，已保留`,error);
        }
    }
    async function migrateLegacy(){
        if(cleanupDone)return [];
        assertUser();
        const names=legacyDrawingNames(settings,worlds.world_names);
        if(!names.length){cleanupDone=true;return [];}
        if(!settings.builtinDrawing){
            let old;
            for(const name of names){
                old=await readLegacyBook(name);
                if(old)break;
            }
            try{
                const bundled=await bundledTemplate();
                await savePatch({builtinDrawing:migrateBuiltinPreferences(bundled,old)});
            }catch(error){throw cleanupError('无法迁移旧世界书设置，旧书已保留',error);}
        }
        const canRemove=name=>isCurrentUser()&&settings.customDrawingWorld!==name&&!isWorldBeingEdited(name)&&
            !legacyBookInUse(name,context(),worlds.world_info);
        const deleted=[];
        let failure;
        try{
            for(const name of names){
                if(!canRemove(name))continue;
                try{
                    const book=await readLegacyBook(name);
                    if(book){
                        if(!await isUnmodifiedLegacyBook(book)||!canRemove(name))continue;
                        try{await post('world-delete','/api/worldinfo/delete',{name});}
                        catch(error){
                            if(!await missingFromHost(name))throw cleanupError(`酒馆未能删除旧世界书「${name}」`,error);
                        }
                    }else if(!canRemove(name))continue;
                }catch(error){failure??=error;continue;}
                if(!isCurrentUser())break;
                worlds.worldInfoCache?.delete(name);
                const selected=worlds.selected_world_info;
                if(Array.isArray(selected))for(let i=selected.length-1;i>=0;i--)if(selected[i]===name)selected.splice(i,1);
                if(worlds.world_info&&typeof worlds.world_info==='object')worlds.world_info.globalSelect=Array.isArray(selected)?[...selected]:[];
                deleted.push(name);
            }
        }finally{
            if(deleted.length&&isCurrentUser()){
                settings.removedBundledWorlds=[...new Set([...(settings.removedBundledWorlds??[]),...deleted])];
                try{await worlds.updateWorldInfoList();}
                catch(error){failure??=cleanupError('旧世界书已移除，酒馆列表刷新失败',error);}
                try{await persist();}
                catch(error){failure??=cleanupError('旧世界书已移除，清理记录保存失败',error);}
                onWorldChanged();
            }
        }
        if(failure)throw failure;
        cleanupDone=true;
        return deleted;
    }
    async function applyResources(){
        assertUser();
        const {manifest,world,rules}=await updater.load(),book=JSON.parse(world);
        validateWorldBook(book);validateRegexRules(rules);
        const previous=structuredClone(readRegex()),next=mergeRegexRules(previous,rules);
        const oldState=JSON.stringify(previous),newState=JSON.stringify(next);
        const changed=oldState!==newState;
        try{
            if(changed)await saveRegex(next);
            await savePatch({
                installed:true,resourceVersion:manifest.version,resourceRevision:manifest.revision,
                cachedDrawingResource:manifest.revision>BUNDLED_RESOURCES.revision?{manifest,world}:undefined,
            },{notify:false});
        }catch(error){
            if(changed&&isCurrentUser()){
                try{
                    const current=JSON.stringify(readRegex());
                    if(current===newState)await saveRegex(previous);
                    else if(current!==oldState)throw Error('正则列表已被其他操作修改');
                }catch(rollback){
                    throw Error('资源更新失败，无法恢复原有正则，请重新检查或更新资源',{cause:new AggregateError([error,rollback])});
                }
            }
            throw error;
        }
        template=book;
        onWorldChanged();
        onPackApplied();
    }
    async function preparePromptGroups(groups,options){
        if(!settings.enabled||!Array.isArray(groups?.globalLore))return;
        const lists=[groups.globalLore,groups.characterLore,groups.chatLore,groups.personaLore];
        const source=drawingSource(settings),selected=settings.customDrawingWorld;
        const keepWorld=source==='custom'?selected:undefined;
        let next=filterDrawingWorldEntries(lists,settings.world,{
            keepWorld,hideWorld:source==='custom'?undefined:selected,
        });
        let extra=[];
        if(source==='builtin'){
            extra=builtinDrawingEntries(currentBuiltin(await bundledTemplate()),options);
        }else if(keepWorld&&!next.some(list=>list?.some(entry=>entry.world===keepWorld))){
            const book=await readBook(keepWorld);
            extra=Object.values(book?.entries??{}).map(entry=>({...entry,world:keepWorld}));
        }
        if(!settings.enabled||source!==drawingSource(settings)||selected!==settings.customDrawingWorld||!isCurrentUser())return;
        // The host continues using the original arrays after the event.
        next[0]=next[0].concat(extra);
        if(keepWorld)next=bindWorldFrame(next,keepWorld,options.frame);
        for(const [index,list] of lists.entries()){
            if(!Array.isArray(list))continue;
            list.length=next[index].length;
            for(let i=0;i<list.length;i++)list[i]=next[index][i];
        }
    }
    return {
        preparePromptGroups,
        initializeLegacyWorlds:()=>inOrder(migrateLegacy),
        listDrawingWorlds:()=>[...worlds.world_names],
        saveCustomDrawingWorld:name=>inOrder(async()=>{
            if(name&&!await readBook(name))throw Error('这个世界书已移除，请重新选择');
            await savePatch({customDrawingWorld:name});
        }),
        async drawingEggMarker(){
            if(drawingSource(settings)==='builtin')return builtinOutputOptions(currentBuiltin(await bundledTemplate())).eggMarker;
            const book=await readBook(settings.customDrawingWorld);
            return worldMacros(book).findLast(item=>item.scope==='setvar'&&item.name==='彩蛋标签')?.value??'';
        },
        builtinOutput:()=>template&&builtinOutputOptions(currentBuiltin(template)),
        async readWorldMacroSettings(){return macroSnapshot(currentBuiltin(await bundledTemplate()));},
        saveWorldMacroSettings:(snapshot,values)=>amendBuiltin(snapshot,book=>patchWorldMacros(book,snapshot.macros,values),macroSnapshot),
        async readWorldOptions(){return optionSnapshot(currentBuiltin(await bundledTemplate()));},
        saveWorldOptions:(snapshot,values)=>amendBuiltin(snapshot,book=>patchWorldOptions(book,snapshot,values),optionSnapshot),
        installWorld:file=>inOrder(async()=>{
            if(file.size>4*1024*1024)throw Error('世界书文件过大');
            const data=JSON.parse((await file.text()).replace(/^\uFEFF/,'')),name=file.name.replace(/\.json$/i,'').trim();
            if(!name)throw Error('世界书名称不能为空');
            if(worlds.world_names.includes(name))throw Error('酒馆已有同名世界书，请直接选择或改名后导入');
            validateWorldBook(data);
            await post('world-save','/api/worldinfo/edit',{name,data});
            await worlds.updateWorldInfoList();
            if(!worlds.world_names.includes(name))throw Error('世界书列表刷新失败');
            await savePatch({customDrawingWorld:name});
        }),
        installRegex:rules=>inOrder(()=>saveRegex(mergeRegexRules(readRegex(),rules))),
        installDefaults(){
            installing??=inOrder(applyResources).finally(()=>{installing=null;updater.changed();});
            return installing;
        },
    };
}
