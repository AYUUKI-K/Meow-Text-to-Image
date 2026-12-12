import {maskReasoning,renderedBlockRange,stripMarkdownText} from '../core/core.js';
import {eggBoundary} from './secondary-placement.js';

// Reconcile cards against the host-rendered text and observe replacements of the chat DOM.
export function createChatImageRenderer({ctx,el,blocks,describeCard,makeCard,bindingFor,renderTaskLookup,feedbackFor,isStreaming,captureSettings,reasoningFormat,eggMarker,onChatMutation}){
    let chatObserver,chatRootObserver,observedChat;

    function collectVisibleText(root) {
        const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);const nodes=[];let text='',n;
        const customTag=reasoningFormat().prefix?.match(/^<([A-Za-z][\w-]*)>$/)?.[1]?.toLowerCase();
        while((n=walker.nextNode())) { if(n.parentElement.closest('.miao-image-card,.mes_reasoning,.mes_reasoning_details,think,thinking,analysis,reasoning,imgthink,imagethink,tag_think')||(customTag&&n.parentElement.closest(customTag)))continue; if(nodes.length)text+='\n';nodes.push({n,start:text.length});text+=n.textContent; }
        return {nodes,text};
    }
    const sourceText=value=>stripMarkdownText(value).replace(/\s/g,'').toLowerCase();
    function insertionOffset(text,message,block) {
        const visible=[],offsets=[];
        for(let i=0;i<text.length;i++)if(!/\s/.test(text[i])){visible.push(text[i].toLowerCase());offsets.push(i);}
        const compact=visible.join('');
        if(!compact.length)return 0;
        const masked=maskReasoning(message.mes,reasoningFormat());
        const prefix=sourceText(masked.slice(0,block.start)),suffix=sourceText(masked.slice(block.start+block.raw.length));
        const seek=(expected,fromEnd,from=0)=>{
            for(let size=Math.min(96,expected.length);size>=1;size-=size>8?Math.min(8,size-8):1){
                const needle=fromEnd?expected.slice(-size):expected.slice(0,size),at=fromEnd?compact.lastIndexOf(needle):compact.indexOf(needle,from);
                if(size<8&&compact.indexOf(needle)!==compact.lastIndexOf(needle))continue;
                if(at>=0)return {at,end:at+needle.length};
            }
            return null;
        };
        const before=seek(prefix,true),after=seek(suffix,false,before?.end||0);
        if(before&&after&&before.end<=after.at)return offsets[before.end-1]+1;
        if(before)return offsets[before.end-1]+1;
        if(after)return offsets[after.at];
        return null;
    }
    function insertAtTextOffset(nodes,offset,node) {
        if(!nodes.length)return false;
        const target=nodes.find(item=>offset<=item.start+item.n.length)||nodes.at(-1);
        const local=Math.max(0,Math.min(target.n.length,offset-target.start));
        const range=document.createRange();range.setStart(target.n,local);range.collapse(true);range.insertNode(node);return true;
    }
    function keepEggAfterFold(root,card,message,block){
        let fold=card.parentElement.closest('details');
        if(!fold||!root.contains(fold))return;
        const visible=maskReasoning(message.mes,reasoningFormat());
        const boundary=eggBoundary(visible,eggMarker());
        if(!boundary||block.start<boundary.end||
            visible.slice(boundary.end,block.start).replace(/^\s*┈┈[^\r\n]+┈┈\s*$/,'').trim())return;
        // A display regex can turn the MeowFM text anchor into a fold.
        // The saved drawing follows the closing XML, so keep the card outside it.
        for(let outer=fold.parentElement.closest('details');outer&&root.contains(outer);outer=outer.parentElement.closest('details'))fold=outer;
        fold.after(card);
    }
    function replaceLiteral(root,literal,node,message,block) {
        const capture=captureSettings();
        const {nodes,text}=collectVisibleText(root);
        const visible=maskReasoning(text,reasoningFormat());
        let found=renderedBlockRange(visible,literal,capture.start,capture.end);
        if(!found){
            const decoded=document.createElement('textarea');decoded.innerHTML=literal;
            found=renderedBlockRange(visible,decoded.value,capture.start,capture.end);
        }
        // Use the host formatter for entities, emphasis and other Markdown changes.
        // Formatting a fragment cannot overwrite the original message text.
        if(!found&&typeof ctx().messageFormatting==='function'){
            const fragment=document.createElement('div');
            fragment.innerHTML=ctx().messageFormatting(literal,message.name,!!message.is_system,!!message.is_user,ctx().chat.indexOf(message));
            const formatted=collectVisibleText(fragment).text;
            if(formatted.trim())found=renderedBlockRange(visible,formatted,capture.start,capture.end);
        }
        if(found){
            const {start,end}=found,a=nodes.find(x=>x.start+x.n.length>start),b=nodes.find(x=>x.start+x.n.length>=end);
            if(a&&b){
                const range=document.createRange();
                range.setStart(a.n,Math.max(0,Math.min(a.n.length,start-a.start)));
                range.setEnd(b.n,Math.max(0,Math.min(b.n.length,end-b.start)));
                range.deleteContents();range.insertNode(node);return true;
            }
        }
        // Regex or Markdown may remove the captured text from the rendered DOM.
        // Anchor the button between the nearest surviving text before and after it.
        const offset=insertionOffset(text,message,block);
        const inserted=offset!==null&&insertAtTextOffset(nodes,offset,node);
        if(!inserted){
            const cards=[...root.querySelectorAll('.miao-image-card')],index=block.bodyIndex;
            const previous=cards.filter(card=>Number(card.dataset.miaoBodyIndex)<index).sort((a,b)=>Number(b.dataset.miaoBodyIndex)-Number(a.dataset.miaoBodyIndex))[0];
            const next=cards.filter(card=>Number(card.dataset.miaoBodyIndex)>index).sort((a,b)=>Number(a.dataset.miaoBodyIndex)-Number(b.dataset.miaoBodyIndex))[0];
            if(previous)previous.after(node);else if(next)next.before(node);
            else root.append(node);
        }
        return true;
    }
    function renderAll() {
        chatObserver?.disconnect();
        try{
        const lookupTask=renderTaskLookup();
        document.querySelectorAll('#chat .mes').forEach(mes=>{
            try{
                const index=mes.getAttribute('mesid');if(index===null||!/^\d+$/.test(index))return;
                const message=ctx().chat[Number(index)],root=mes.querySelector('.mes_text');
                const feedback=feedbackFor(message);
                let status=mes.querySelector('.miao-secondary-feedback');
                if(feedback&&root&&!mes.querySelector('textarea.edit_textarea,#curEditTextarea')){
                    if(!status){status=el('div',undefined,'miao-secondary-feedback');status.setAttribute('role','status');root.after(status);}
                    if(status.firstChild?.nodeValue!==feedback.text)status.replaceChildren(document.createTextNode(feedback.text));
                    let retry=status.querySelector('button');
                    if(feedback.retryEgg){
                        if(!retry){retry=el('button','只补彩蛋','miao-button');retry.type='button';status.append(retry);}
                        retry.onclick=feedback.retryEgg;
                    }else retry?.remove();
                }else status?.remove();
                if(!message||!root)return;
                // The host replaces .mes_text with its editor. Never insert cards into it.
                if(mes.querySelector('textarea.edit_textarea,#curEditTextarea')){
                    mes.querySelectorAll('.miao-image-card').forEach(card=>{card._cancelGesture?.();card.remove();});return;
                }
                // Streaming markdown is continually rebuilt by ST. Generate in the
                // background and insert cards only after its final message render.
                if(isStreaming(message))return;
                const found=blocks(message),existing=[...root.querySelectorAll('.miao-image-card')],used=new Set();
                for(const block of found) {
                    const view=describeCard(message,block,found,lookupTask);
                    const candidates=existing.filter(n=>!used.has(n)&&(n.dataset.miaoSource||'main')===view.source&&
                        (n.dataset.miaoPrompt??n.dataset.miaoKey?.replace(/^\d+:(?:body:)?\d+:/,''))===view.prompt);
                    const old=candidates.find(n=>n.dataset.miaoOccurrence===view.occurrence)||
                        existing.find(n=>!used.has(n)&&n.dataset.miaoKey===view.key)||candidates[0];
                    if(old){
                        used.add(old);
                        const bound=bindingFor(old),controls=[...old.querySelectorAll('img,button')];
                        const boundHere=bound?.message===message&&bound.block.start===block.start&&bound.block.raw===block.raw&&bound.block.egg===block.egg&&bound.block.title===block.title&&
                            bound.controls.length===controls.length&&bound.controls.every(n=>old.contains(n));
                        const sameImage=old.querySelector('img')?.getAttribute('src')===view.imageURL;
                        const sameVersion=old.querySelector('.miao-version-count')?.textContent===view.versionLabel;
                        if(boundHere&&sameImage&&sameVersion&&old.dataset.status===view.status&&old.dataset.miaoKey===view.key&&
                            old.dataset.miaoOccurrence===view.occurrence)continue;
                    }
                    const card=makeCard(message,block,{view});
                    if(old){
                        if(old.querySelector('img')&&!old.querySelector('.miao-image-tools')?.hidden&&view.imageURL)card.querySelector('.miao-image-tools').hidden=false;
                        old._cancelGesture?.();old.replaceWith(card);
                    }else if(block.secondary)root.append(card);
                    else {
                        replaceLiteral(root,block.raw,card,message,block);
                        keepEggAfterFold(root,card,message,block);
                    }
                }
                for(const old of existing)if(!used.has(old)){old._cancelGesture?.();old.remove();}
            }catch(error){console.error('[喵喵文生图] 渲染楼层插图失败',error);}
        });
        }finally{observeChat();}
    }
    function observeChat(){
        if(observedChat?.isConnected){
            chatObserver?.observe(observedChat,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['src','mesid']});
            return;
        }
        chatRootObserver?.disconnect();
        const root=document.getElementById('chat');
        chatRootObserver??=new MutationObserver(()=>{
            const current=document.getElementById('chat');
            if(current===observedChat&&observedChat?.isConnected)return;
            chatObserver?.disconnect();observedChat=null;observeChat();onChatMutation();
        });
        const host=root?.parentElement||document.body;
        chatRootObserver.observe(host,{childList:true,subtree:!root});
        if(!root)return;
        chatObserver??=new MutationObserver(()=>onChatMutation());
        observedChat=root;chatObserver.observe(observedChat,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['src','mesid']});
    }
    return {render:renderAll};
}
