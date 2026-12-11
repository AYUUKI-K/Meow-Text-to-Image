import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createTavernResources} from '../src/resources/tavern-resources.js';
import {BUNDLED_RESOURCES,WORLD_NAME,builtinDrawingWorld} from '../src/resources/resources.js';
import {drawingSource,isUnmodifiedLegacyBook} from '../src/resources/legacy-drawing-worlds.js';

const bundled=JSON.parse(await readFile(new URL('../assets/worldbook.json',import.meta.url),'utf8'));
const editedName='[喵喵]文生图 2.3.0';
const linkedName='[喵喵]文生图 2.2.3';
const untrackedName='[喵喵]文生图 2.2.2';
const userWorld='我的绘图书';
const prompt={capture:{start:'绘图开始',end:'绘图结束'},frame:true,dialogue:'english'};
const entry=(uid,comment,content)=>({uid,comment,content,constant:true,disable:false});
const groups=(globalLore=[])=>({globalLore,characterLore:[],chatLore:[],personaLore:[]});

function fixture({legacy=true,onDelete,rules=[]}={}){
    const modified=structuredClone(bundled);
    modified.entries[1].content=modified.entries[1].content.replace('::ELLA}}','::{{user}} test-persona}}');
    modified.entries[4].disable=true;
    const books=new Map([[userWorld,{entries:{0:entry(0,'自定义','自定义绘图规则')}}]]);
    const settings={enabled:true,tagSource:'builtin',installed:legacy};
    if(legacy){
        settings.world=editedName;
        settings.worldAliases={[WORLD_NAME]:editedName,[linkedName]:editedName};
        for(const name of [WORLD_NAME,linkedName,untrackedName])books.set(name,structuredClone(bundled));
        books.set(editedName,modified);
    }
    const selected=legacy?[editedName,WORLD_NAME]:[];
    const worlds={
        world_names:[...books.keys()],selected_world_info:selected,world_info:{globalSelect:[...selected]},
        worldInfoCache:new Map(),
        async loadWorldInfo(name){return structuredClone(books.get(name));},
        async updateWorldInfoList(){worlds.world_names=[...books.keys()];},
    };
    const host={getRequestHeaders:()=>({}),eventTypes:{},powerUserSettings:{},characters:[{data:{extensions:{world:linkedName}}}]};
    const calls=[];
    let failSave=false,scripts=[{id:'user-rule',scriptName:'User fixture',findRegex:'fixture',replaceString:''}];
    const manager=createTavernResources({settings,worlds,context:()=>host,
        updater:{
            async loadBuiltinWorld(){return structuredClone(bundled);},
            async load(){return {manifest:BUNDLED_RESOURCES,world:JSON.stringify(bundled),rules};},
            changed(){},
        },
        regex:{SCRIPT_TYPES:{GLOBAL:0},getScriptsByType:()=>scripts,saveScriptsByType:async next=>{scripts=next;}},
        async persist(){if(failSave)throw Error('fixture save failed');},
        async fetchImpl(route,{body}){
            const {name,data}=JSON.parse(body);
            calls.push([route,name]);
            if(route==='/api/worldinfo/delete'){
                if(onDelete)return onDelete(name,books);
                books.delete(name);
            }
            else if(route==='/api/worldinfo/edit')books.set(name,data);
            else assert.fail('unexpected route '+route);
            return new Response(null,{status:204});
        },
    });
    return {books,calls,manager,host,settings,worlds,readScripts:()=>scripts,failSave:(value=true)=>{failSave=value;}};
}

test('resource update rolls back host regex if settings fail and can be retried',async()=>{
    const rule={id:'bundled-rule',scriptName:'Bundled fixture',findRegex:'bundled',replaceString:''};
    const {manager,settings,readScripts,failSave}=fixture({legacy:false,rules:[rule]});
    const before=structuredClone(readScripts());
    failSave();
    await assert.rejects(manager.installDefaults(),/fixture save failed/);
    assert.deepEqual(readScripts(),before);
    assert.equal(settings.installed,false);
    assert.equal(settings.resourceRevision,undefined);
    failSave(false);
    await manager.installDefaults();
    assert.deepEqual(readScripts(),[...before,rule]);
    assert.equal(settings.resourceRevision,BUNDLED_RESOURCES.revision);
});

test('legacy source migration recognizes custom books and keeps secondary selections',()=>{
    assert.equal(drawingSource({tagSource:'main',world:WORLD_NAME}),'builtin');
    assert.equal(drawingSource({tagSource:'main',world:userWorld}),'custom');
    assert.equal(drawingSource({tagSource:'secondary',world:userWorld}),'secondary');
    assert.equal(drawingSource({tagSource:'builtin',world:userWorld}),'builtin');
});

test('cleanup removes only tracked and exact released files and migrates settings without rewriting edited books',async()=>{
    const {manager,settings,books,calls,worlds}=fixture();
    const previous=structuredClone(books.get(editedName));
    assert.deepEqual(await manager.initializeLegacyWorlds(),[WORLD_NAME]);
    assert.deepEqual(calls,[['/api/worldinfo/delete',WORLD_NAME]]);
    assert.deepEqual(books.get(editedName),previous);
    assert.ok(books.has(linkedName)&&books.has(untrackedName)&&books.has(userWorld));
    assert.deepEqual(worlds.world_info.globalSelect,[editedName]);
    assert.deepEqual(await manager.initializeLegacyWorlds(),[]);
    assert.deepEqual(settings.removedBundledWorlds,[WORLD_NAME]);
    const saved=await manager.readWorldMacroSettings();
    assert.equal(saved.macros.find(item=>item.name==='人格').value,'{{user}} test-persona');
    assert.equal((await manager.readWorldOptions()).toggles.find(item=>item.title==='彩蛋[选开]').enabled,false);
    assert.equal(settings.builtinDrawing.options['彩蛋[选开]'],false);
});

test('deletion is skipped if migration settings cannot be saved',async()=>{
    const {manager,books,calls,failSave}=fixture();
    failSave();
    await assert.rejects(manager.initializeLegacyWorlds(),error=>/无法迁移旧世界书设置/.test(error.message)&&error.cause.message==='fixture save failed');
    assert.deepEqual(calls,[]);
    assert.ok(books.has(WORLD_NAME));
});

test('cleanup treats a concurrent removal as completed even when the book was never selected globally',async()=>{
    const {manager,settings,worlds}=fixture({onDelete:(name,books)=>{
        books.delete(name);
        return new Response('World file missing',{status:404});
    }});
    worlds.selected_world_info.length=0;
    assert.deepEqual(await manager.initializeLegacyWorlds(),[WORLD_NAME]);
    assert.deepEqual(settings.removedBundledWorlds,[WORLD_NAME]);
    assert.deepEqual(worlds.world_info.globalSelect,[]);
});

test('when the book still exists cleanup reports the real delete status and retains the file',async()=>{
    const {manager,settings,books}=fixture({onDelete:()=>new Response('Forbidden',{status:403})});
    await assert.rejects(manager.initializeLegacyWorlds(),/酒馆未能删除旧世界书.*HTTP 403/);
    assert.equal(settings.removedBundledWorlds,undefined);
    assert.ok(books.has(WORLD_NAME));
});

test('full-book signatures reject additions, deleted entries, content edits and option changes',async()=>{
    assert.equal(await isUnmodifiedLegacyBook(bundled),true);
    for(const mutate of [
        book=>book.entries[99]=entry(99,'我的条目','自定义'),
        book=>delete book.entries[10],
        book=>book.entries[0].content+=' edited',
        book=>book.entries[5].disable=!book.entries[5].disable,
        book=>book.metadata={author:'me'},
    ]){
        const changed=structuredClone(bundled);mutate(changed);
        assert.equal(await isUnmodifiedLegacyBook(changed),false);
    }
});

test('built-in rules, selected custom world and secondary are exclusive without changing global bindings',async()=>{
    const {manager,settings,worlds,books}=fixture({legacy:false});
    settings.world=editedName;
    await manager.saveCustomDrawingWorld(userWorld);
    const previous={...bundled.entries[0],world:editedName};
    const other={...entry(42,'背景','无关世界书'),world:'背景世界书'};
    const custom={...books.get(userWorld).entries[0],world:userWorld};
    let lore=groups([previous,other,custom]);
    await manager.preparePromptGroups(lore,prompt);
    const sent=lore.globalLore.find(item=>item.world===builtinDrawingWorld&&item.constant).content;
    assert.match(sent,/<imageTag>[\s\S]*<\/imageTag>/);
    assert.match(sent,/绘图开始\n\[本图选中的完整画幅标记\]\n绘画tag\n绘图结束/);
    assert.match(sent,/\[\[miao-size:landscape\]\]/);
    assert.match(sent,/┈┈.+┈┈/);
    assert.match(sent,/2~3\(\+1\)张/);
    assert.doesNotMatch(sent,/\{\{(?:get|set)(?:global)?var::/);
    assert.deepEqual(lore.globalLore.filter(item=>item.world!==builtinDrawingWorld),[other]);
    settings.tagSource='custom';
    lore=groups([previous,other]);
    await manager.preparePromptGroups(lore,prompt);
    assert.deepEqual(lore.globalLore,[other,custom],'selected custom book does not have to be enabled globally');
    lore=groups([previous,other,custom]);
    await manager.preparePromptGroups(lore,prompt);
    assert.deepEqual(lore.globalLore,[other,custom],'existing custom lore must not be duplicated');
    settings.tagSource='secondary';
    await manager.preparePromptGroups(lore,prompt);
    assert.deepEqual(lore.globalLore,[other]);
    assert.deepEqual(worlds.selected_world_info,[]);
});

test('overlapping macro and option saves preserve both changes across resource refresh',async()=>{
    const {manager,calls}=fixture({legacy:false});
    const macros=await manager.readWorldMacroSettings(),options=await manager.readWorldOptions();
    const persona=macros.macros.find(item=>item.name==='人格');
    const egg=options.toggles.find(item=>item.title==='彩蛋[选开]');
    await Promise.all([
        manager.saveWorldMacroSettings(macros,{[persona.id]:'CUSTOM_PERSONA'}),
        manager.saveWorldOptions(options,{[egg.key]:false}),
    ]);
    assert.equal(manager.installDefaults(),manager.installDefaults());
    await manager.installDefaults();
    const lore=groups();
    await manager.preparePromptGroups(lore,{...prompt,frame:false});
    const sent=lore.globalLore.find(item=>item.constant).content;
    assert.match(sent,/CUSTOM_PERSONA/);
    assert.doesNotMatch(sent,/\(\+1\)|miao-size:/);
    assert.deepEqual(calls,[],'updating resources never writes a Tavern world file');
});
