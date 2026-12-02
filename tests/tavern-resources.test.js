import test from 'node:test';
import assert from 'node:assert/strict';
import {createTavernResources} from '../src/resources/tavern-resources.js';

const old='[喵喵]文生图 2.2.3',latest='[喵喵]文生图 2.3.0';
const sample=()=>({entries:{
    1:{uid:1,comment:'tag头',content:'{{setvar::人格::old persona}}'},
    2:{uid:2,comment:'小标题[选开]',content:'title',disable:true,constant:true},
}});
function fixture(){
    const settings={world:old,installed:true},books=new Map([[old,sample()]]),reads=[],pending=[];
    const worlds={
        world_names:[old],selected_world_info:[old],world_info:{globalSelect:[old]},
        async loadWorldInfo(name){reads.push(name);return structuredClone(books.get(name));},
        async updateWorldInfoList(){worlds.world_names=[...books.keys()];},
        onWorldInfoChange(_,name){worlds.selected_world_info.push(name);},
    };
    const host={getRequestHeaders:()=>({}),eventTypes:{},powerUserSettings:{}};
    let loads=0,publishes=0;
    const updater={
        async load(){loads++;return {manifest:{worldName:latest,version:'fixture',revision:2},world:JSON.stringify(sample()),rules:[]};},
        changed(){publishes++;},
    };
    const manager=createTavernResources({settings,worlds,context:()=>host,updater,
        regex:{SCRIPT_TYPES:{GLOBAL:0},getScriptsByType:()=>[],saveScriptsByType:async()=>{}},save(){},persist:async()=>{},
        fetchImpl:async(route,{body})=>{
            assert.equal(route,'/api/worldinfo/edit');
            const {name,data}=JSON.parse(body),wait=pending.shift();
            if(wait){wait.enter();if(!await wait.finish)return new Response('fixture failure',{status:500});}
            books.set(name,data);
            return new Response(null,{status:204});
        },
    });
    function holdWrite(){
        let enter,release;
        const entered=new Promise(resolve=>enter=resolve),finish=new Promise(resolve=>release=resolve);
        pending.push({enter,finish});
        return {entered,release};
    }
    return {manager,books,reads,host,settings,worlds,holdWrite,packCounts:()=>[loads,publishes]};
}

test('overlapping macro and option edits reread the book in order and preserve both changes',async()=>{
    const {manager,books,reads,holdWrite}=fixture();
    const macros=await manager.readWorldMacroSettings(),options=await manager.readWorldOptions();
    const gate=holdWrite();
    const updateMacro=manager.saveWorldMacroSettings(macros,{[macros.macros[0].id]:'new persona'});
    await gate.entered;
    const updateOption=manager.saveWorldOptions(options,{2:true});
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(reads.length,3,'option update must wait until the macro write finishes before reading');
    gate.release(true);
    await Promise.all([updateMacro,updateOption]);
    assert.equal(books.get(old).entries[1].content,'{{setvar::人格::new persona}}');
    assert.equal(books.get(old).entries[2].disable,false);
});

test('a failed write does not block later edits or restore the world binding of a departed chat',async()=>{
    const {manager,host,settings,worlds,books,holdWrite}=fixture();
    const macros=await manager.readWorldMacroSettings(),options=await manager.readWorldOptions();
    settings.worldAliases={[old]:'existing alias'};
    books.set('existing alias',sample());
    await worlds.updateWorldInfoList();
    const metadata=host.chatMetadata={world_info:old};
    let saved=0;
    host.saveMetadata=async()=>{saved++;};
    const gate=holdWrite();
    const failure=assert.rejects(manager.saveWorldMacroSettings(macros,{[macros.macros[0].id]:'failed persona'}),/HTTP 500/);
    await gate.entered;
    const restore=manager.restoreResourceChatBinding();
    const updateOption=manager.saveWorldOptions(options,{2:true});
    host.chatMetadata={world_info:'different chat'};
    gate.release(false);
    await Promise.all([failure,restore,updateOption]);
    assert.equal(metadata.world_info,old);
    assert.equal(host.chatMetadata.world_info,'different chat');
    assert.equal(saved,0);
    assert.equal(books.get(old).entries[1].content,'{{setvar::人格::old persona}}');
    assert.equal(books.get(old).entries[2].disable,false);
});

test('concurrent resource upgrades share one install and reject drafts from the replaced book',async()=>{
    const {manager,books,worlds,settings,holdWrite,packCounts}=fixture();
    const options=await manager.readWorldOptions(),gate=holdWrite();
    const update=manager.installDefaults();
    assert.equal(manager.installDefaults(),update);
    await gate.entered;
    const stale=assert.rejects(manager.saveWorldOptions(options,{2:true}),/当前世界书已变化/);
    gate.release(true);
    await Promise.all([update,stale]);
    assert.deepEqual(packCounts(),[1,1]);
    assert.deepEqual(worlds.selected_world_info,[latest]);
    assert.equal(settings.world,latest);
    assert.equal(settings.worldAliases[old],latest);
    assert.equal(books.get(old).entries[2].disable,true);
    assert.equal(books.get(latest).entries[2].disable,true);
});

test('main API activates an existing book globally even when installed but unselected',async()=>{
    const {manager,books,worlds,settings,packCounts}=fixture();
    worlds.selected_world_info.splice(0);
    settings.tagSource='secondary';
    await manager.ensureMainWorld();
    assert.deepEqual(worlds.selected_world_info,[]);
    settings.tagSource='main';
    await manager.ensureMainWorld();
    await manager.ensureMainWorld();
    assert.deepEqual(worlds.selected_world_info,[old]);
    assert.deepEqual(worlds.world_info.globalSelect,[old]);
    assert.deepEqual(packCounts(),[0,0]);
    assert.ok(books.has(old));
});

test('main API installs and globally selects the bundled book if it was removed',async()=>{
    const {manager,books,worlds,settings,packCounts}=fixture();
    books.delete(old);
    await worlds.updateWorldInfoList();
    settings.tagSource='main';
    await manager.ensureMainWorld();
    assert.deepEqual(worlds.selected_world_info.filter(name=>books.has(name)),[latest]);
    assert.equal(settings.world,latest);
    assert.equal(packCounts()[0],1);
});
