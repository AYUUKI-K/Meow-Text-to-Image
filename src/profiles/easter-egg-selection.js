import {maskReasoning,parseBodyBlocks} from '../core/core.js';
import {eggBoundary,secondaryTailEggMarker} from '../chat/secondary-placement.js';

export function parseGenerationBody(text,pattern,format={},marker=''){
    text=String(text??'');
    const visible=maskReasoning(text,format),blocks=parseBodyBlocks(text,pattern,format);
    marker=String(marker||'').trim();
    // The image prompt may mention XML literally. Mask its span before looking
    // for a real separator, retaining the original reply's offsets.
    let xmlSource=visible;
    for(const {raw,start} of blocks){
        xmlSource=xmlSource.slice(0,start)+raw.replace(/[^\r\n]/g,' ')+xmlSource.slice(start+raw.length);
    }
    const boundary=eggBoundary(xmlSource,marker);
    const adjacent=(end,source=visible)=>{
        if(end===undefined)return null;
        const next=blocks.find(block=>block.start>=end);
        return next&&!source.slice(end,next.start).replace(/^\s*┈┈[^\r\n]+┈┈\s*$/,'').trim()?next:null;
    };
    // The plugin adds this comment only when the ordinary reply has no MeowFM.
    const tailMarker=text.lastIndexOf(secondaryTailEggMarker);
    const tail=tailMarker<0?null:adjacent(tailMarker+secondaryTailEggMarker.length,text);
    // Old releases placed saved bonuses at MeowFM even with a custom marker.
    const legacy=!boundary&&marker?eggBoundary(xmlSource):undefined;
    const marked=adjacent(boundary?.end)??tail??adjacent(legacy?.end);
    return {blocks,marked,hasMarker:!!boundary||!!legacy};
}
export function generationCandidates(parsed,{streaming=false,eggEnabled=false,implicitEgg=true}={}){
    const last=parsed.blocks.at(-1);
    const {block:bonus,implicit}=selectEggBlock(parsed,{implicitEgg});
    const pending=bonus??last;
    return parsed.blocks.flatMap(block=>{
        if(eggEnabled&&streaming&&block===pending)return [];
        const egg=eggEnabled&&block===bonus;
        return [{block,egg,requiresFinalEggTag:egg&&implicit}];
    });
}

export function selectEggBlock(parsed,{implicitEgg=false}={}){
    if(parsed.marked)return {block:parsed.marked,implicit:false};
    const block=implicitEgg&&!parsed.hasMarker?parsed.blocks.at(-1):undefined;
    return {block,implicit:!!block};
}

// Cache only resource metadata, never message content. Each auto session keeps
// its own resolved value even when a later resource update invalidates the cache.
export function createEggMarkerCache({read,key}){
    let cached,revision=0;
    return {
        invalidate(){revision++;cached=undefined;},
        read(){
            const current=key();
            if(!cached||cached.key!==current||cached.revision!==revision){
                const active=revision;
                cached={key:current,revision:active,promise:Promise.resolve().then(read).then(marker=>String(marker??'').trim()).catch(()=>{if(cached?.revision===active&&cached?.key===current)cached=undefined;return '';})};
            }
            return cached.promise;
        },
    };
}
