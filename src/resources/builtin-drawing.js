import {resolveCapture,captureTemplate} from '../chat/secondary-placement.js';
import {drawingCount} from '../prompts/drawing-options.js';
import {builtinDrawingWorld,frameEntryTitle} from './resources.js';
import {parseHeaderMacros,patchWorldMacros,worldMacros} from './world-macros.js';
import {patchWorldOptions,worldOptions} from './world-options.js';

const title=entry=>String(entry.comment??'').trim();
const optionList=book=>{const {toggles,choices}=worldOptions(book);return [...toggles,...choices];};

export function builtinBook(template,preferences={}){
    const {macros={},options={}}=preferences;
    const book=patchWorldMacros(template,worldMacros(template),macros);
    const baseline=worldOptions(book);
    const values=Object.fromEntries(baseline.toggles.filter(item=>Object.hasOwn(options,item.title)).map(item=>[item.key,options[item.title]]));
    const chosen=baseline.choices.find(item=>options[item.title]===true);
    if(chosen||baseline.choices.some(item=>Object.hasOwn(options,item.title))){
        for(const item of baseline.choices)values[item.key]=item.key===chosen?.key;
    }
    return patchWorldOptions(book,baseline,values);
}

export function builtinPreferences(template,book){
    const values=new Map(worldMacros(template).map(macro=>[macro.id,macro.value]));
    const options=new Map(optionList(template).map(item=>[item.title,item.enabled]));
    return {
        macros:Object.fromEntries(worldMacros(book).filter(item=>values.has(item.id)&&values.get(item.id)!==item.value).map(item=>[item.id,item.value])),
        options:Object.fromEntries(optionList(book).filter(item=>options.has(item.title)&&options.get(item.title)!==item.enabled).map(item=>[item.title,item.enabled])),
    };
}

export function migrateBuiltinPreferences(template,legacy){
    if(!legacy)return {};
    const prefs=builtinPreferences(template,legacy);
    // Old books may have ambiguous choice states. Retain their file, and use
    // the packaged choices while migrating the independent settings.
    const choices=worldOptions(template).choices;
    if(choices.filter(item=>prefs.options[item.title]??item.enabled).length>1){
        for(const item of choices)delete prefs.options[item.title];
    }
    return prefs;
}

export function builtinOutputOptions(book){
    const values=worldMacros(book),get=name=>values.findLast(item=>item.scope==='setvar'&&item.name===name)?.value;
    let count;
    try{count=drawingCount(get('张数'));}catch{count=drawingCount('2~3');}
    return {count,eggMarker:get('彩蛋标签')?.trim()??'',egg:optionList(book).some(item=>item.enabled&&item.title==='彩蛋[选开]')};
}

// Resolve the book's local variables within this request. Host macros such as
// {{user}} still use Tavern's own context and macro engine.
export function builtinDrawingEntries(book,{capture,frame,dialogue}){
    const entries=Object.values(book.entries).sort((a,b)=>a.order-b.order);
    const active=entries.filter(entry=>title(entry)===frameEntryTitle?frame:!entry.disable&&entry.constant);
    const main=active.find(entry=>title(entry)==='主体');
    if(!main)return [];
    const variables=new Map();
    const assignments=entry=>parseHeaderMacros(entry.content);
    for(const entry of active){
        for(const {scope,name,value} of assignments(entry))variables.set(scope+'::'+name,value);
    }
    if(frame)variables.set('setvar::画幅','[本图选中的完整画幅标记]');
    else for(const name of ['画幅要求','画幅','画幅自检'])variables.set('setvar::'+name,'');
    const expand=(text,path=[])=>text.replace(/\{\{(getvar|getglobalvar)::([^{}]+)\}\}/g,(raw,scope,name)=>{
        const key=scope.replace('get','set')+'::'+name;
        if(!variables.has(key))return raw;
        if(path.includes(key)||path.length>=24)return '';
        return expand(variables.get(key),[...path,key]);
    });
    const render=text=>resolveCapture(captureTemplate(text),capture);
    const stripAssignments=entry=>{
        let text=entry.content;
        for(const {start,end} of assignments(entry).reverse())text=text.slice(0,start)+text.slice(end);
        return text.replace(/\{\{trim\}\}/g,'').trim();
    };
    const renderMain=text=>{
        if(dialogue==='original')return text;
        const heading='- 分镜与对白：';
        if(dialogue==='none')return text.replace(/- 分镜与对白：[^]*?(?=\n[^\n]*彩蛋tag输出完成后|\n完成彩蛋任务。)/,'- 漫画彩蛋可以使用纯视觉分镜，画面省略对白文字。');
        return text.includes(heading)?text.replace('默认用简短英文，特殊需求时候使用中文和日文。','对白使用简短英文。'):text;
    };
    const content=active.map(entry=>expand(stripAssignments(entry))).filter(Boolean).join('\n\n');
    const keywordEntry=entries.find(entry=>title(entry)==='NSFW提示词'&&!entry.disable&&!entry.constant);
    const extra=keywordEntry?assignments(keywordEntry).map(item=>expand(item.value)).filter(Boolean).join('\n'):'';
    const decorate=(entry,text)=>({...entry,world:builtinDrawingWorld,content:render(text),ignoreBudget:true,preventRecursion:true});
    return [decorate(main,renderMain(content)),...(extra?[decorate(keywordEntry,extra)]:[])];
}
