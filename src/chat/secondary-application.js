import {parseBodyBlocks} from '../core/core.js';
import {insertDrawingTags} from './secondary-placement.js';
import {readSecondaryTags,writeSecondaryTags} from './secondary-tags.js';
import {promptIdentity} from './swipe-history.js';

function newSidecarTags(candidates,known,limit,egg) {
    const added=[];
    for(const {prompt,title,frame} of candidates){
        if(added.length>=limit)break;
        const identity=promptIdentity(prompt);
        if(known.has(identity))continue;
        known.add(identity);
        added.push({prompt,...(frame?{frame}:{}),...(egg===undefined?{}:{egg}),...(title?{title}:{})});
    }
    return added;
}

export function planSecondaryUpdate({text,drawings,anchors,count,pattern,format,previousTags}) {
    if(!anchors){
        const known=new Set(previousTags.map(({prompt})=>promptIdentity(prompt)));
        const sidecar=newSidecarTags(drawings,known,count.max);
        return {text,previousTags,sidecar,inserted:[]};
    }
    const result=insertDrawingTags(text,anchors.paragraphs,drawings,anchors.egg,count.max);
    const nextBlocks=parseBodyBlocks(result.text,pattern,format);
    const inserted=nextBlocks.filter(block=>result.starts.has(block.start)).map(block=>({block,egg:result.eggStarts.has(block.start)}));
    const ordinary=inserted.filter(({egg})=>!egg).length;
    const known=new Set([...nextBlocks,...previousTags].map(({prompt})=>promptIdentity(prompt)));
    const sidecar=newSidecarTags(result.unplacedDrawings,known,count.max-ordinary,false);
    return {
        text:result.text,previousTags,sidecar,inserted,
        ordinary:ordinary+sidecar.length,
        skipped:Math.max(0,drawings.length-inserted.length-sidecar.length),
        missingTitles:result.missingTitles+sidecar.filter(tag=>!tag.title).length,
    };
}

export async function saveSecondaryUpdate(message,swipe,plan,saveChat) {
    const original=message.mes,swipes=message.swipes,oldSwipe=swipes?.[swipe];
    const changed=plan.text!==original;
    const nextTags=plan.sidecar.length?[...plan.previousTags,...plan.sidecar]:null;
    if(changed){
        message.mes=plan.text;
        if(typeof oldSwipe==='string')swipes[swipe]=plan.text;
    }
    if(nextTags)writeSecondaryTags(message,swipe,nextTags);
    try{
        if(await saveChat()===false)throw Error('保存失败');
    }catch{
        // The user can edit or change swipes while the host is saving.
        const ownsBody=changed&&(message.swipe_id??0)===swipe&&message.mes===plan.text;
        const ownsSwipe=changed&&message.swipes===swipes&&swipes?.[swipe]===plan.text;
        if(ownsBody)message.mes=original;
        if(ownsSwipe)swipes[swipe]=oldSwipe;
        if(nextTags&&readSecondaryTags(message,swipe)===nextTags)writeSecondaryTags(message,swipe,plan.previousTags);
        throw Error('副API 已返回提示词，但保存聊天失败');
    }
}
