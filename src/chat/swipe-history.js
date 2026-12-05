const ID='miao_nai_image',STORE='miao_nai_image_swipes';
export const promptIdentity=prompt=>String(prompt).replace(/\s+/g,' ').trim();
export const blockSlot=block=>block.secondary?`secondary:${block.secondaryIndex}:${block.prompt}`:`body:${block.bodyIndex}:${block.prompt}`;
export const slotPrompt=slot=>promptIdentity(slot.replace(/^(?:(?:body|secondary):)?\d+:/,''));
const containsImage=(record,url)=>record.url===url||record.versions?.some(v=>v.url===url);
// ST replaces message.extra when switching/regenerating swipes. This ledger
// lives on the message itself; mirrors keep native swipe snapshots compatible.
export function migrateSwipeImages(message){
    let changed=false;
    for(const extra of [message.extra,...(message.swipe_info||[]).map(info=>info?.extra)]){
        for(const [legacyKey,record] of Object.entries(extra?.[ID]||{})){
            const match=/^(\d+):([\s\S]+)$/.exec(legacyKey);if(!match||!record?.url&&!record?.versions?.length)continue;
            const pages=message[STORE]??={},page=pages[match[1]]??={};
            if(Object.entries(page).some(([slot,current])=>slot!==match[2]&&slotPrompt(slot)===slotPrompt(match[2])&&containsImage(current,record.url)))continue;
            if(!page[match[2]]){page[match[2]]=structuredClone(record);changed=true;}
        }
    }
    return changed;
}
export function readSwipeImage(message,swipe,slot,allowPromptFallback=false,legacySlot){
    migrateSwipeImages(message);const page=message[STORE]?.[swipe];if(page?.[slot])return page[slot];
    const candidates=Object.entries(page||{}).filter(([other])=>slotPrompt(other)===slotPrompt(slot));
    const previous=legacySlot&&page?.[legacySlot]?[legacySlot,page[legacySlot]]:allowPromptFallback&&candidates.length===1?candidates[0]:null;
    if(!previous)return undefined;
    if(slot.startsWith('body:')){
        delete page[previous[0]];
        for(const extra of [message.extra,message.swipe_info?.[swipe]?.extra])if(extra?.[ID])delete extra[ID][`${swipe}:${previous[0]}`];
        writeSwipeImage(message,swipe,slot,previous[1]);
    }
    return previous[1];
}
export function writeSwipeImage(message,swipe,slot,record){
    const pages=message[STORE]??={};(pages[swipe]??={})[slot]=record;
    // Reasoning/formatting can change a raw block's numeric index. A unique
    // matching prompt keeps its existing versions instead of becoming a new card.
    const aliases=Object.keys(pages[swipe]).filter(other=>other!==slot&&slotPrompt(other)===slotPrompt(slot));
    if(aliases.length===1&&containsImage(record,pages[swipe][aliases[0]].url)){
        const alias=aliases[0];delete pages[swipe][alias];
        for(const extra of [message.extra,message.swipe_info?.[swipe]?.extra])if(extra?.[ID])delete extra[ID][`${swipe}:${alias}`];
    }
    const legacyKey=`${swipe}:${slot}`;
    if((message.swipe_id??0)===swipe){message.extra??={};(message.extra[ID]??={})[legacyKey]=structuredClone(record);}
    message.swipe_info??=[];message.swipe_info[swipe]??={};message.swipe_info[swipe].extra??={};
    (message.swipe_info[swipe].extra[ID]??={})[legacyKey]=structuredClone(record);
}
function writeImageFold(message,swipe,slot,record,collapsed){
    const next={...record};
    if(collapsed)next.collapsed=true;else delete next.collapsed;
    writeSwipeImage(message,swipe,slot,next);
}

export function createImageFoldSaver({saveChat,isCurrent,onFailure}){
    const pending=new Set();
    let running=false;
    async function flush(){
        try{
            while(pending.size){
                const {chat}=pending.values().next().value;
                const batch=[...pending].filter(entry=>entry.chat===chat).map(entry=>({
                    entry,revision:entry.revision,collapsed:entry.collapsed,
                }));
                let saved=false,rolledBack=false;
                try{if(isCurrent(chat))saved=(await saveChat())!==false;}catch{}
                for(const {entry,revision,collapsed} of batch){
                    if(saved)entry.confirmed=collapsed;
                    // A tap during the request is already on screen and has
                    // its own save to complete. Never undo it for an older request.
                    if(revision!==entry.revision)continue;
                    pending.delete(entry);
                    if(saved)continue;
                    const {message,swipe,slot,confirmed}=entry,latest=readSwipeImage(message,swipe,slot);
                    if(latest&&(latest.collapsed===true)===collapsed&&collapsed!==confirmed){
                        writeImageFold(message,swipe,slot,latest,confirmed);
                        rolledBack=true;
                    }
                }
                if(rolledBack&&isCurrent(chat))onFailure(Error('图片展开状态保存失败，请重试'));
            }
        }finally{running=false;}
    }
    return ({chat,message,swipe,slot,record,collapsed})=>{
        let entry=[...pending].find(entry=>entry.chat===chat&&entry.message===message&&entry.swipe===swipe&&entry.slot===slot);
        if(!entry){
            entry={chat,message,swipe,slot,confirmed:record.collapsed===true,revision:0};
            pending.add(entry);
        }
        entry.collapsed=collapsed;
        entry.revision++;
        writeImageFold(message,swipe,slot,record,collapsed);
        if(!running){
            running=true;
            setTimeout(flush,0);
        }
    };
}
export function moveSwipeImage(message,swipe,from,to,record){
    migrateSwipeImages(message);
    if(from!==to){
        if(message[STORE]?.[swipe])delete message[STORE][swipe][from];
        for(const extra of [message.extra,message.swipe_info?.[swipe]?.extra])if(extra?.[ID])delete extra[ID][`${swipe}:${from}`];
    }
    if(record)writeSwipeImage(message,swipe,to,record);
}
export function swipeImageRecords(message){
    migrateSwipeImages(message);
    return Object.entries(message[STORE]||{}).flatMap(([swipe,records])=>Object.entries(records).map(([slot,record])=>({swipe:Number(swipe),slot,record})));
}
export function removeSwipeImages(message,removed){
    migrateSwipeImages(message);
    const index=Number(removed);
    if(!message[STORE]||!Number.isInteger(index))return;
    const shifted={};for(const [swipe,records] of Object.entries(message[STORE]))if(Number(swipe)!==index)shifted[Number(swipe)>index?Number(swipe)-1:Number(swipe)]=records;
    message[STORE]=shifted;
    if(message.extra)delete message.extra[ID];for(const info of message.swipe_info||[])if(info?.extra)delete info.extra[ID];
    for(const [swipe,records] of Object.entries(shifted))for(const [slot,record] of Object.entries(records))writeSwipeImage(message,Number(swipe),slot,record);
}
