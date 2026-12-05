import {randomId} from '../platform/browser-crypto.js';
import {promptIdentity} from './swipe-history.js';

export function matchingBlocks(blocks,target){
    const prompt=promptIdentity(target.prompt);
    return blocks.filter(block=>Boolean(block.secondary)===Boolean(target.secondary)&&promptIdentity(block.prompt)===prompt);
}

// Resolve the original floor and swipe both before sending and before saving.
export function createImageTaskTargets({getMessages,currentChat,blocks,identity}){
    function generationIdentity(message,block,chat=currentChat()){
        message.miao_nai_image_id??=randomId();
        return `${chat}:${message.miao_nai_image_id}:${identity(message,block)}`;
    }

    function captureTarget(message,block,chat,requiresFinalEggTag){
        return {
            message,chat,requiresFinalEggTag,
            swipe:message.swipe_id??0,
            blockStart:block.start,blockRaw:block.raw,
            prompt:promptIdentity(block.prompt),secondary:Boolean(block.secondary),
            occurrence:matchingBlocks(blocks(message),block).findIndex(candidate=>candidate.start===block.start),
            messageIndex:getMessages().indexOf(message),
            name:message.name,send_date:message.send_date,is_user:Boolean(message.is_user),is_system:Boolean(message.is_system),
        };
    }

    function liveMessage(message,fallback){
        const messages=getMessages();
        if(messages.includes(message))return message;
        // A known message ID must never fall back to a new message at the old index.
        if(message.miao_nai_image_id)return messages.find(candidate=>candidate.miao_nai_image_id===message.miao_nai_image_id)??null;
        if(!fallback||fallback.secondary)return null;
        const candidate=messages[fallback.messageIndex];
        if(!candidate||candidate.name!==fallback.name||Boolean(candidate.is_user)!==fallback.is_user||
            Boolean(candidate.is_system)!==fallback.is_system||(fallback.send_date!=null&&candidate.send_date!=null&&candidate.send_date!==fallback.send_date))return null;
        return matchingBlocks(blocks(candidate,fallback.swipe),fallback)[fallback.occurrence]?candidate:null;
    }

    function taskTarget(task,inactive=false){
        if(task.cancelled||currentChat()!==task.chat)return null;
        const message=liveMessage(task.message,task);
        if(!message||(!inactive&&(message.swipe_id??0)!==task.swipe))return null;
        const available=blocks(message,task.swipe).filter(block=>Boolean(block.secondary)===task.secondary);
        const block=matchingBlocks(available,task)[task.occurrence];
        if(!block||block.start!==task.blockStart||block.raw!==task.blockRaw)return null;
        if(task.requiresFinalEggTag&&available.at(-1)?.start!==block.start)return null;
        return {message,block};
    }

    return {generationIdentity,captureTarget,liveMessage,taskTarget};
}
