import {bundledWorldTargets,bundledWorldVersion,frameEntryTitle,standaloneWorld,mergeRegexRules,mergeWorldEntries,migrateWorldBindings,validateRegexRules,validateWorldBook} from './resources.js';
import {patchWorldMacros,worldMacros} from './world-macros.js';
import {patchWorldOptions,worldOptions} from './world-options.js';
import {hostFetch} from '../platform/host-fetch.js';
import {checkedFetch} from '../platform/request-errors.js';

export function createTavernResources({settings,worlds,regex,context,updater,save,persist,fetchImpl=hostFetch,
    onWorldChanged=()=>{},onCharacterWorldChanged=()=>{},onPackApplied=()=>{}}){
    let writes=Promise.resolve(),installing;
    // The host only accepts full books. Serialize from the read through the
    // write so two settings panels cannot replace each other's changes.
    function writeSerially(run){
        const job=writes.then(run);
        writes=job.catch(()=>{});
        return job;
    }
    const worldName=()=>[settings.world,...bundledWorldTargets(worlds.world_names,settings.world)]
        .find(name=>name&&!standaloneWorld(name)&&worlds.world_names.includes(name));

    async function readWorldBook(world=worldName()){
        if(!world)return {world:'',book:{entries:{}}};
        worlds.worldInfoCache?.delete(world);
        const book=await worlds.loadWorldInfo(world);
        if(!book)throw Error('无法读取世界书，请重新读取');
        return {world,book};
    }
    function post(source,route,data){
        return checkedFetch(source,route,{method:'POST',headers:context().getRequestHeaders(),body:JSON.stringify(data)},{fetchImpl});
    }
    async function writeWorldBook(name,book){
        await post('world-save','/api/worldinfo/edit',{name,data:book});
        worlds.worldInfoCache?.set(name,book);
        await worlds.updateWorldInfoList();
        if(!worlds.world_names.includes(name))throw Error('世界书列表刷新失败');
        const {eventTypes,eventSource}=context();
        if(eventTypes.WORLDINFO_UPDATED)await eventSource.emit(eventTypes.WORLDINFO_UPDATED,name,book);
        onWorldChanged();
    }
    function activate(name){
        if(!worlds.selected_world_info.includes(name))worlds.onWorldInfoChange({state:'on',silent:'true'},name);
        if(!worlds.selected_world_info.includes(name))throw Error('未能将绘图世界书加入全局');
        worlds.world_info.globalSelect=[...worlds.selected_world_info];
    }
    function managedWorldOptions(book){
        const {toggles,choices}=worldOptions(book);
        return {toggles:toggles.filter(e=>e.title!==frameEntryTitle),choices};
    }
    function amendWorld(snapshot,patch){
        return writeSerially(async()=>{
            const name=snapshot?.world;
            if(!name||name!==worldName())throw Error('当前世界书已变化，请重新读取后再保存');
            const {book}=await readWorldBook(name);
            const next=patch(book);
            await writeWorldBook(name,next);
            return next;
        });
    }
    async function writeRegex(rules){
        const {getScriptsByType,saveScriptsByType,SCRIPT_TYPES}=regex;
        const existing=getScriptsByType(SCRIPT_TYPES.GLOBAL,{allowedOnly:false});
        await saveScriptsByType(mergeRegexRules(existing,rules),SCRIPT_TYPES.GLOBAL);
    }
    async function saveChatBinding(host,name,next){
        const metadata=host.chatMetadata;
        if(!host.saveMetadata)throw Error('酒馆不支持保存聊天世界书绑定');
        metadata.world_info=next;
        try{if(await host.saveMetadata()===false)throw Error('聊天世界书绑定保存失败');}
        catch(error){if(metadata.world_info===next)metadata.world_info=name;throw error;}
    }
    async function migrateBindings(oldNames,name){
        if(!oldNames.length)return;
        for(const character of context().characters||[]){
            if(!oldNames.includes(character.data?.extensions?.world))continue;
            await post('world-bindings','/api/characters/merge-attributes',{avatar:character.avatar,data:{extensions:{world:name}}});
            if(oldNames.includes(character.data?.extensions?.world))character.data.extensions.world=name;
        }
        onCharacterWorldChanged(oldNames,name);
        const host=context(),boundWorld=host.chatMetadata?.world_info;
        if(oldNames.includes(boundWorld))await saveChatBinding(host,boundWorld,name);
        migrateWorldBindings({selected:worlds.selected_world_info,worldInfo:worlds.world_info,powerUser:context().powerUserSettings},oldNames,name);
        await worlds.updateWorldInfoList();
    }
    async function installPack(){
        const {manifest,world,rules}=await updater.load(),current=worldName();
        const custom=current&&!bundledWorldVersion(current);
        const name=custom?current:manifest.worldName;
        const data=JSON.parse(world);
        validateWorldBook(data);
        validateRegexRules(rules);
        const candidates=custom?[name]:bundledWorldTargets(worlds.world_names,settings.world,name);
        const installed=candidates.filter(world=>worlds.world_names.includes(world));
        const preserve={preserveMacros:true,preserveOptions:true};
        let existing={entries:{}};
        for(const world of installed){
            const {book}=await readWorldBook(world);
            existing=mergeWorldEntries(existing,book,preserve);
        }
        await writeWorldBook(name,mergeWorldEntries(existing,data,preserve));
        await writeRegex(rules);
        const oldNames=installed.filter(world=>world!==name);
        await migrateBindings(oldNames,name);
        if(settings.enabled!==false&&settings.tagSource!=='secondary')activate(name);
        const {world:previousWorld,worldAliases,installed:previousInstalled,resourceVersion,resourceRevision}=settings;
        const aliases=Object.fromEntries(Object.entries(worldAliases||{}).map(([from,to])=>[from,oldNames.includes(to)?name:to]));
        Object.assign(settings,{
            world:name,worldAliases:{...aliases,...Object.fromEntries(oldNames.map(world=>[world,name]))},
            installed:true,resourceVersion:manifest.version,resourceRevision:manifest.revision,
        });
        try{await persist();}
        catch(error){
            Object.assign(settings,{world:previousWorld,worldAliases,installed:previousInstalled,resourceVersion,resourceRevision});
            throw error;
        }
        onPackApplied(name);
    }
    return {
        worldName,
        ensureMainWorld({installMissing=true}={}){
            return writeSerially(async()=>{
                if(settings.enabled===false||settings.tagSource==='secondary')return;
                const name=worldName();
                if(!name){if(installMissing)await installPack();return;}
                if(!worlds.selected_world_info.includes(name)){activate(name);await persist();}
            });
        },
        async readWorldMacroSettings(){
            const {world,book}=await readWorldBook();
            return {world,macros:worldMacros(book)};
        },
        async saveWorldMacroSettings(snapshot,values){
            const book=await amendWorld(snapshot,book=>patchWorldMacros(book,snapshot.macros,values));
            return {world:snapshot.world,macros:worldMacros(book)};
        },
        async readWorldOptions(){
            const {world,book}=await readWorldBook();
            return {world,...managedWorldOptions(book)};
        },
        async saveWorldOptions(snapshot,values){
            const book=await amendWorld(snapshot,book=>patchWorldOptions(book,snapshot,values));
            return {world:snapshot.world,...managedWorldOptions(book)};
        },
        installWorld(file){
            return writeSerially(async()=>{
                const data=JSON.parse(await file.text()),name=file.name.replace(/\.json$/i,'');
                if(!name.trim())throw Error('世界书名称不能为空');
                if(standaloneWorld(name))throw Error('世界书版请从酒馆的世界书管理导入');
                const existing=worlds.world_names.includes(name)?(await readWorldBook(name)).book:{entries:{}};
                await writeWorldBook(name,mergeWorldEntries(existing,data));
                activate(name);
                settings.world=name;onWorldChanged();save();
            });
        },
        installRegex:rules=>writeSerially(()=>writeRegex(rules)),
        installDefaults(){
            installing??=writeSerially(installPack).finally(()=>{
                installing=null;
                updater.changed();
            });
            return installing;
        },
        restoreResourceChatBinding(){
            const metadata=context().chatMetadata;
            return writeSerially(async()=>{
                const host=context();
                if(!metadata||host.chatMetadata!==metadata)return;
                const name=metadata.world_info,next=settings.worldAliases?.[name];
                if(next&&next!==name&&worlds.world_names.includes(next))await saveChatBinding(host,name,next);
            });
        },
    };
}
