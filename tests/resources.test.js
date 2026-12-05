import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {mergeWorldEntries,mergeRegexRules,bundledWorldTargets,migrateWorldBindings,filterDrawingWorldEntries,bindWorldFrame,frameEntryTitle,WORLD_NAME} from '../src/resources/resources.js';
import {createHash} from 'node:crypto';

test('drawing lore is scoped by source and known entry markers even when the book was renamed',()=>{
    const legacyHeader={world:'renamed lore',comment:'tag头',content:'<imageTag>{{setvar::张数::3}}{{setvar::彩蛋标签::/fixture}}'};
    const renamedRule={world:'renamed lore',comment:'主体',content:'legacy drawing instruction'};
    const customLore={world:'renamed lore',comment:'剧情设定',content:'keep this user entry'};
    const similar={world:'story',comment:'主体',content:'unrelated story'};
    const official={world:'[喵喵]文生图-标签跟随配置',comment:'彩蛋解析[选开]',content:'drawing instruction'};
    const preferred={world:'my drawing settings',comment:'主体',content:'explicitly selected drawing book'};
    const macro={world:'another world',comment:'renamed rule',content:'{{miao_drawing_policy}}'};
    const lists=[[legacyHeader,similar],[renamedRule,customLore],[official,preferred,macro],[]];
    assert.deepEqual(filterDrawingWorldEntries(lists,'my drawing settings'),[[similar],[customLore],[],[]]);
    assert.equal(lists[2].length,3,'filtering must not mutate worldbook data outside the host request');
});

test('world updates replace matching titles, keep entry IDs, and retain unrelated user entries',()=>{
    const old={name:'user metadata',entries:{7:{uid:7,comment:'主体',content:'old',disable:true},3:{uid:3,comment:'用户追加',content:'keep'},9:{uid:9,comment:'主体',content:'duplicate'}}};
    const incoming={entries:{0:{uid:0,comment:'主体',content:'2.1',disable:false},3:{uid:3,comment:'新增条目',content:'new'}}};
    const result=mergeWorldEntries(old,incoming);
    assert.equal(result.entries[7].content,'2.1');assert.equal(result.entries[7].uid,7);assert.equal(result.entries[7].disable,false);
    assert.equal(result.entries[3].content,'keep');assert.equal(result.entries[9],undefined);
    assert.equal(Object.values(result.entries).filter(entry=>entry.comment==='主体').length,1);
    const added=Object.values(result.entries).find(entry=>entry.comment==='新增条目');assert.notEqual(added.uid,3);assert.equal(result.name,'user metadata');
    assert.deepEqual(mergeWorldEntries(result,incoming),result);
    assert.equal(old.entries[7].content,'old');assert.equal(incoming.entries[0].uid,0);
});
test('invalid world resources fail before merging and bundled world names retain old bindings',()=>{
    for(const entries of [null,[],{0:null}])assert.throws(()=>mergeWorldEntries({entries:{}},{entries}),/entries/);
    assert.deepEqual(bundledWorldTargets([],''),[WORLD_NAME]);
    assert.deepEqual(bundledWorldTargets(['其他书','[喵喵]文生图 2.0'],'其他书'),['[喵喵]文生图 2.0']);
    assert.deepEqual(bundledWorldTargets(['[喵喵]文生图 2.0',WORLD_NAME],WORLD_NAME),[WORLD_NAME,'[喵喵]文生图 2.0']);
    assert.deepEqual(bundledWorldTargets(['自定义 2.0','[喵喵]文生图 2.9'],''),[WORLD_NAME]);
});

test('world upgrade retargets global, character, persona and chat links without duplicate activation',()=>{
    const old='[喵喵]文生图 2.0',selected=[old,'其他书',WORLD_NAME];
    const worldInfo={globalSelect:[...selected],charLore:[{name:'a',extraBooks:[old,'其他书',WORLD_NAME]},{name:'b',extraBooks:['其他书']}]};
    const powerUser={persona_description_lorebook:old,persona_descriptions:{a:{lorebook:old},b:{lorebook:'其他书'}}};
    const chatMetadata={world_info:old,other:'keep'};
    assert.equal(migrateWorldBindings({selected,worldInfo,powerUser,chatMetadata},[old]),true);
    assert.deepEqual(selected,[WORLD_NAME,'其他书']);assert.deepEqual(worldInfo.globalSelect,selected);
    assert.deepEqual(worldInfo.charLore[0].extraBooks,[WORLD_NAME,'其他书']);assert.deepEqual(worldInfo.charLore[1].extraBooks,['其他书']);
    assert.equal(powerUser.persona_description_lorebook,WORLD_NAME);assert.equal(powerUser.persona_descriptions.a.lorebook,WORLD_NAME);assert.equal(powerUser.persona_descriptions.b.lorebook,'其他书');
    assert.deepEqual(chatMetadata,{world_info:WORLD_NAME,other:'keep'});
    assert.equal(migrateWorldBindings({selected,worldInfo,powerUser,chatMetadata},[old]),false);
    const inactive=[];migrateWorldBindings({selected:inactive},[old]);assert.deepEqual(inactive,[]);
});
test('regex overwrites old dated copies even with changed IDs and removes duplicates',()=>{
    const old=[{id:'unrelated',scriptName:'用户规则',findRegex:'x',replaceString:'keep'},{id:'imported-id',scriptName:'喵喵文生图1-去标签-0820',findRegex:'old',replaceString:'old'},{id:'copy-id',scriptName:'喵喵文生图1-去标签-1024',findRegex:'copy',replaceString:'copy'},{id:'other',scriptName:'用户规则-0820',findRegex:'y',replaceString:'keep'}];
    const incoming=[{id:'author-id',scriptName:'喵喵文生图1-去标签-1024',findRegex:'new',replaceString:'',disabled:false}];
    const result=mergeRegexRules(old,incoming);
    assert.equal(result.length,3);assert.equal(result[1].id,'imported-id');assert.equal(result[1].findRegex,'new');assert.equal(result[1].scriptName,incoming[0].scriptName);
    assert.deepEqual(result[0],old[0]);assert.deepEqual(result[2],old[3]);assert.deepEqual(mergeRegexRules(result,incoming),result);
    assert.equal(old[1].findRegex,'old');
});
test('regex also replaces by ID or exact name, without conflating unrelated dated rules',()=>{
    const byId=mergeRegexRules([{id:'same',scriptName:'renamed',findRegex:'old',replaceString:''}],{id:'same',scriptName:'新版',findRegex:'new',replaceString:'ok'});
    assert.equal(byId.length,1);assert.equal(byId[0].findRegex,'new');
    const byName=mergeRegexRules([{id:'keep-id',scriptName:'标题',findRegex:'old',replaceString:''}],{id:'other-id',scriptName:'标题',findRegex:'new',replaceString:''});
    assert.equal(byName.length,1);assert.equal(byName[0].id,'keep-id');
    const dated=mergeRegexRules([{id:'old',scriptName:'其他规则-0820',findRegex:'old',replaceString:''}],{scriptName:'其他规则-1024',findRegex:'new',replaceString:''},()=> 'new-id');
    assert.equal(dated.length,2);assert.equal(dated[1].id,'new-id');
    assert.throws(()=>mergeRegexRules([], [{findRegex:'x',replaceString:''},{findRegex:'y'}]),/正则/);
});
test('patch world upgrades cover old minor and patch versions without overwriting newer books',()=>{
    const current='[喵喵]文生图 2.2.2',old=['[喵喵]文生图 2.0','[喵喵]文生图 2.1','[喵喵]文生图 2.2','[喵喵]文生图 2.2.0','[喵喵]文生图 2.2.1'];
    const names=[...old,current,'[喵喵]文生图 2.2.3','[喵喵]文生图 2.2.10','[喵喵]文生图 2.3','用户书 2.2'];
    assert.deepEqual(bundledWorldTargets(names,old[2],current),[old[2],old[0],old[1],old[3],old[4],current]);
    assert.deepEqual(bundledWorldTargets(names,current,current),[current,...old]);
    const selected=[old[2],current,'其他书'],chatMetadata={world_info:old[2]};
    assert.equal(migrateWorldBindings({selected,chatMetadata},old,current),true);assert.deepEqual(selected,[current,'其他书']);assert.equal(chatMetadata.world_info,current);
});

test('bundled pack contains the 2.3.0 worldbook and matching regex checksums',async()=>{
    const manifest=JSON.parse(await readFile(new URL('../assets/resource-manifest.json',import.meta.url),'utf8'));
    const world=await readFile(new URL('../assets/worldbook.json',import.meta.url),'utf8');
    const regex=await readFile(new URL('../assets/regex.json',import.meta.url),'utf8');
    const hash=text=>createHash('sha256').update(text.replace(/\r\n/g,'\n')).digest('hex');
    assert.equal(manifest.worldName,'[喵喵]文生图 2.3.0[插件版]');
    assert.equal(manifest.worldName,WORLD_NAME);
    assert.equal(hash(world),manifest.worldSHA256);
    assert.equal(hash(regex),manifest.regexSHA256);
    const book=JSON.parse(world),rules=JSON.parse(regex);
    assert.equal(Object.keys(book.entries).length,14);
    assert.match(Object.values(book.entries).find(entry=>entry.comment==='小标题[选开]').content,/┈┈[^┈]+┈┈/);
    assert.match(book.entries[3].content,/彩蛋对白按 Text: 格式另起一行/);
    assert.match(book.entries[4].content,/默认用简短英文，特殊需求时候使用中文和日文/);
    assert.ok(book.entries[10].content.includes('easter_egg'));
    assert.deepEqual(rules.map(rule=>rule.scriptName),['喵喵文生图1-去标签-1024','喵喵文生图2-去imagethink-1024','喵喵文生图3-居中美化-1107','喵喵文生图4-彩蛋介绍美化-1024','喵喵文生图5-隐藏画幅-1201']);
    assert.deepEqual(mergeWorldEntries(mergeWorldEntries({entries:{}},book),book),mergeWorldEntries({entries:{}},book));
    assert.equal(mergeRegexRules(mergeRegexRules([],rules),rules).length,5);
});

test('the attached plugin book follows the current main API canvas switch across lore sources',async()=>{
    const book=JSON.parse(await readFile(new URL('../assets/worldbook.json',import.meta.url),'utf8'));
    const unrelated={world:'用户的场景',comment:frameEntryTitle,content:'unrelated'};
    const standalone={world:'[喵喵]文生图 2.3.0[世界书版]',comment:frameEntryTitle,content:'standalone'};
    const entry=id=>({...book.entries[id],world:WORLD_NAME});
    const entries=[entry(0),entry(3),unrelated,standalone], frame={...entry(13),disable:true};
    const [on,onFrame]=bindWorldFrame([entries,[frame]],WORLD_NAME,true);
    assert.match(on[0].content,/\[\[miao-size:landscape\]\]/);
    assert.match(on[1].content,/是否有一个画幅标记/);
    assert.equal(onFrame[0].disable,false);
    const [off,offFrame]=bindWorldFrame([entries,[frame]],WORLD_NAME,false);
    assert.doesNotMatch(off[0].content+off[1].content,/miao-size|画幅标记|\{\{getvar::画幅/);
    assert.deepEqual(offFrame,[]);
    assert.deepEqual(off.slice(2),[unrelated,standalone]);
    assert.deepEqual(filterDrawingWorldEntries([[frame]],WORLD_NAME),[[]]);
    assert.equal(frame.disable,true);
    assert.match(entries[0].content,/\{\{getvar::画幅要求\}\}/);
    assert.deepEqual(bundledWorldTargets([standalone.world,WORLD_NAME],standalone.world),[WORLD_NAME]);
});

test('bundled easter-egg regexes reject pathological backtracking on unclosed blocks',async()=>{
    const rules=JSON.parse(await readFile(new URL('../assets/regex.json',import.meta.url),'utf8'));
    for(const rule of [rules[0],rules[3]]){
        const match=/^\/([\s\S]*)\/([gimsuy]*)$/.exec(rule.findRegex);
        const re=new RegExp(match[1],match[2]);
        const started=Date.now();
        re.exec('<easter_egg>'+' '.repeat(500)+'unclosed');
        re.exec('```html\n<easter_egg>'+' '.repeat(500)+'unclosed');
        assert.ok(Date.now()-started<50,`regex ${rule.scriptName} backtracked excessively`);
    }
});
