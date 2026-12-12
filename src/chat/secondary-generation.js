import { drawingCaptionStart, latestImageMessage, maskReasoning, parseBodyBlocks } from '../core/core.js';
import { eggDialogueLanguage } from '../profiles/profile-selection.js';
import { drawingNsfwRules, drawingOptions, drawingSpecialization, limitDrawingCount } from '../prompts/drawing-options.js';
import { activeSecondaryPreset, listedSecondaryMacros, readSecondaryLibrary } from '../prompts/secondary-presets.js';
import { inlineSecondaryPreset, manualSecondaryGeneration, requestSecondaryTags, secondaryBody, secondaryEnabled } from '../prompts/secondary-tags.js';
import { filterDrawingWorldEntries } from '../resources/resources.js';
import { planSecondaryUpdate, saveSecondaryUpdate } from './secondary-application.js';
import { parseGenerationBody } from '../profiles/easter-egg-selection.js';
import { expandRoleTags, numberedReply, roleList } from './secondary-placement.js';
import { prepareSecondaryChat, readSecondaryTags, secondaryProfiles } from './secondary-tags.js';
import { assistantMessage, isPendingSwipe, replyProcessor } from './visible-message.js';

const secondaryTagTimeoutMs=5*60*1000;

/** Owns the pending reply, active request and its feedback for the current chat. */
export function createSecondaryGeneration({
    settings,ctx,currentChat,isCurrentUser,globalVariables,regexEngine,
    captureSettings,reasoningFormat,roleBindingSnapshot,readEggMarker,readKey,
    blocks,generate,notices,onFeedback,refreshCards,refreshSecondaryMessage,onError,
}){
    let secondarySession=null,secondaryJob=null;
    let secondaryRequestPreview=null,secondaryFeedback=null;
    const secondaryWorldInfo=new WeakMap();
    const knownSecondaryFloors=new WeakSet();

    function showSecondaryFeedback(message,text){
        secondaryFeedback={message,chat:currentChat(),swipe:message.swipe_id??0,text};
        onFeedback();
        return secondaryFeedback;
    }

    function feedbackFor(message){
        const item=secondaryFeedback;
        return settings.enabled&&secondaryEnabled(settings)&&message&&item?.message===message&&
            item.chat===currentChat()&&item.swipe===(message.swipe_id??0)?item:null;
    }

    function lastRequest(preset){
        const last=secondaryRequestPreview,message=last?.message;
        return last?.chat===currentChat()&&ctx().chat.includes(message)&&last.text===message.mes&&
            last.swipe===(message.swipe_id??0)&&last.preset===preset.id?last.messages:null;
    }

    async function requestManual(message){
        if(secondaryJob&&!secondaryJob.controller.signal.aborted){
            if(!secondaryJob.manual || (secondaryJob.message===message && secondaryJob.swipe===(message.swipe_id??0))){
                notices.info('副API 正在生成绘图提示词','喵喵文生图');return;
            }
            cancel();
        }
        await runSecondaryTags(message,{manual:true});
    }

    function cancel(){
        secondaryJob?.controller.abort();
    }

    function cancelIfStale(){
        if(secondaryJob&&!secondaryJob.current())cancel();
    }

    function cancelForSwipeDeletion(message,swipeId){
        if(secondaryJob?.message===message&&secondaryJob.swipe>=swipeId)cancel();
    }

    function sourceChanged(){
        secondarySession=null;
        cancel();
        if(!secondaryEnabled(settings))secondaryFeedback=null;
    }

    function rememberLoadedMessages(){
        for(const message of ctx().chat)knownSecondaryFloors.add(message);
    }

    function chatChanged(){
        secondarySession=null;
        secondaryRequestPreview=null;
        secondaryFeedback=null;
        cancel();
    }

    function generationStarted(type,options){
        if(secondaryJob&&!secondaryJob.manual)cancel();
        secondarySession=null;
        if(!secondaryReady())return;
        const message=latestImageMessage(ctx().chat);
        secondarySession={chat:currentChat(),type,message,text:message?.mes,swipe:message?.swipe_id??0,pendingSwipe:isPendingSwipe(message),signal:options?.signal};
    }

    function generationEnded(){
        const host=ctx();
        if(stoppedSecondaryStream(host,host.chat.length-1)){
            generationStopped();
        }else if(secondarySession){
            if(!secondarySession.ended)secondarySession.waitSince=Date.now();
            secondarySession.ended=true;
            scheduleSecondaryFinish(secondarySession);
        }
    }

    function generationStopped(){
        secondarySession=null;
        const message=latestImageMessage(ctx().chat);
        if(message)knownSecondaryFloors.add(message);
    }

    function tokenReceived(){
        if(secondarySession?.chat===currentChat())secondarySession.streaming=true;
    }

    function worldInfoActivated(entries){
        if(secondarySession?.chat!==currentChat()||!Array.isArray(entries))return;
        const [lore]=filterDrawingWorldEntries([entries],settings.world,{hideWorld:settings.customDrawingWorld});
        secondarySession.worldInfo=lore.filter(entry=>typeof entry?.content==='string').map(entry=>entry.content).join('\n\n').slice(0,12000);
    }

    async function secondaryPromptText(host,message,preset){
        const slots=new Set(listedSecondaryMacros(preset).map(raw=>raw.slice(2,-2).trim()));
        const format=reasoningFormat();
        const profiles=secondaryProfiles(host,message,{
            includePersona:slots.has('用户人设'),includeCharacter:slots.has('角色设定'),
            clean:source=>maskReasoning(source,format),
        });
        const result=await prepareSecondaryChat(host.chat,message,{
            includeContext:slots.has('上下文'),
            includeUser:slots.has('用户需求'),
            clean:source=>secondaryBody(source,settings.pattern,format),
            applyRegex:async rows=>{
                const {getRegexedString,getRegexedStringBatchAsync,regex_placement}=regexEngine;
                const requests=rows.map(({item,depth})=>({
                    // Suppress private reasoning even if a user's rule removes its markup.
                    rawString:maskReasoning(item.mes,format),
                    placement:item.is_user?regex_placement.USER_INPUT:regex_placement.AI_OUTPUT,
                    params:{isPrompt:true,depth},
                }));
                try{
                    if(typeof getRegexedStringBatchAsync==='function')return await getRegexedStringBatchAsync(requests);
                    return requests.map(({rawString,placement,params})=>getRegexedString(rawString,placement,params));
                }catch{throw Error('副API 应用酒馆正则失败，请检查启用的规则');}
            },
        });
        return {...result,values:{...result.values,...profiles}};
    }
    function secondaryRawBody(text,pattern,format){
        let visible=maskReasoning(text,format);
        const ignored=parseBodyBlocks(text,pattern,format);
        for(const block of ignored.reverse()){
            const start=drawingCaptionStart(visible,block.start),end=block.start+block.raw.length;
            visible=visible.slice(0,start)+visible.slice(start,end).replace(/[^\r\n]/g,' ')+visible.slice(end);
        }
        return visible;
    }

    async function runSecondaryTags(message,{manual=false,eggOnly=false}={}){
        const connection=settings.secondaryTagAPI,chat=currentChat(),swipe=message.swipe_id??0,text=message.mes;
        const originalIndex=ctx().chat.indexOf(message);
        let expectedText=text;
        const matchesTarget=()=>{
            const messages=ctx().chat;
            // Some hosts replace the message object when saving or re-rendering.
            const live=messages[originalIndex];
            if(live!==message && live && message.send_date!=null && live.send_date===message.send_date &&
                currentChat()===chat && live.name===message.name && (live.swipe_id??0)===swipe &&
                live.mes===expectedText && assistantMessage(live)){
                if(secondaryWorldInfo.has(message))secondaryWorldInfo.set(live,secondaryWorldInfo.get(message));
                if(secondaryFeedback?.message===message)secondaryFeedback.message=live;
                if(secondaryRequestPreview?.message===message)secondaryRequestPreview.message=live;
                knownSecondaryFloors.add(live);
                message=live;
            }
            return manual===manualSecondaryGeneration(settings)&&assistantMessage(message)&&
                (manual?messages.includes(message):message===latestImageMessage(messages));
        };
        if(secondaryJob?.controller.signal.aborted)secondaryJob=null;
        if(!settings.enabled||!secondaryEnabled(settings)||(!manual&&secondarySession)||secondaryJob||!matchesTarget())return;
        const existingNote='这楼已经有绘图词啦，直接画就好喵。';
        const library=settings.secondaryTagPresets,preset=activeSecondaryPreset(readSecondaryLibrary(settings));
        const inline=inlineSecondaryPreset(preset),capture=captureSettings();
        const promptConfig=settings.promptConfig,output=drawingOptions(promptConfig);
        const offerEgg=feedback=>{
            feedback.retryEgg=()=>{
                if(secondaryFeedback!==feedback||chat!==currentChat()||message.mes!==expectedText||(message.swipe_id??0)!==swipe)return;
                void runSecondaryTags(message,{manual,eggOnly:true}).catch(onError);
            };
            onFeedback();
        };
        const existing=blocks(message);
        if(existing.length){
            const canSupplement=inline&&output.egg&&
                !existing.some(block=>block.egg)&&!parseGenerationBody(text,settings.pattern,reasoningFormat(),output.eggMarker).marked;
            if(!eggOnly||!canSupplement){
                const feedback=showSecondaryFeedback(message,existingNote);
                if(manual&&canSupplement)offerEgg(feedback);
                if(manual)notices.info(existingNote,'喵喵文生图');
                return;
            }
        }else if(eggOnly)return;
        if(!connection){
            showSecondaryFeedback(message,'先去资源页配好副 API 喵。');
            throw Error('请在「资源」页配置副API');
        }
        if(!isCurrentUser())throw Error('酒馆用户已切换，请刷新页面后重试');
        const binding=roleBindingSnapshot();
        if(!text?.trim())return;
        const controller=new AbortController();
        const current=()=>{
            if(!settings.enabled||!secondaryEnabled(settings)||settings.secondaryTagAPI!==connection||settings.secondaryTagPresets!==library||!isCurrentUser()||
                settings.promptConfig!==promptConfig||capture.start!==settings.startTag||capture.end!==settings.endTag||chat!==currentChat()||
                !matchesTarget()||(message.swipe_id??0)!==swipe||message.mes!==expectedText)return false;
            const latest=roleBindingSnapshot();
            return latest.scope.cardId===binding.scope.cardId&&latest.scope.chatId===binding.scope.chatId&&latest.text===binding.text;
        };
        const job={controller,get message(){return message;},swipe,current,manual};
        secondaryJob=job;
        const feedback=showSecondaryFeedback(message,'正在给这楼写绘图词喵…');
        refreshCards();
        const timeout=setTimeout(()=>controller.abort(Error('副 API 等待超过 5 分钟，出词超时')),secondaryTagTimeoutMs);
        const cancelled=new Promise((_,reject)=>controller.signal.addEventListener('abort',()=>reject(controller.signal.reason),{once:true}));
        try{
            const roleTags=roleList(binding.text);
            const request=async()=>{
                const host=ctx();
                const marker=inline?await readEggMarker():'';
                if(!current()||controller.signal.aborted)return;
                const {body,values}=await secondaryPromptText(host,message,preset);
                if(!current()||controller.signal.aborted)return;
                if(!body)throw Error('应用酒馆正则后没有可用正文，请检查出站正则');
                const key=await readKey(connection.url);
                if(!current()||controller.signal.aborted)return;
                if(!key)throw Error('请在「资源」页保存副API Key');
                const world=secondaryWorldInfo.get(message);
                values.世界书触发=()=>world?.chat===chat&&world.swipe===swipe&&world.text===text?world.content:'';
                const macros={
                    values,
                    substitute:host.substituteParams?.bind(host),
                    legacy:host.powerUserSettings?.experimental_macro_engine===false,
                    readVariable:name=>{
                        for(const [scope,store] of [
                            [host.variables?.local,host.chatMetadata?.variables],
                            [host.variables?.global,globalVariables()],
                        ]){
                            if(scope?.has?.(name))return scope.get(name);
                            if(Object.hasOwn(store??{},name))return store[name];
                        }
                        if(preset.entries&&['角色启用列表','通用角色启用列表','通用服装启用列表'].includes(name))return '';
                    },
                };
                const rawVisible=inline?secondaryRawBody(text,settings.pattern,reasoningFormat()):'';
                const prepared=inline?numberedReply(body,rawVisible,marker):{text:body};
                const anchors=prepared.anchors;
                if(anchors&&output.egg&&!anchors.egg)anchors.egg={end:text.trimEnd().length,atTail:true};
                if(inline&&!prepared.text)throw Error('没有可定位的正文段落');
                const available=eggOnly?0:inline?anchors.paragraphs.length:output.count.max;
                const count=limitDrawingCount(output.count,available);
                const requestOutput={...output,count,eggMarker:marker,eggOnly,
                    egg:inline&&output.egg,
                    eggAtTail:anchors?.egg?.atTail===true,
                    eggFromBody:!prepared.eggVisible,
                    eggDialogue:eggDialogueLanguage(settings),
                    specialization:drawingSpecialization(promptConfig,output),nsfwRules:drawingNsfwRules(promptConfig,output)};
                if(!current()||controller.signal.aborted)return;
                if(!count.max&&!requestOutput.egg){
                    if(inline&&!anchors.paragraphs.length&&output.count.max>0)throw Error('出站正则处理后的正文无法对应到存档段落');
                    return;
                }
                notices.info('副API 正在生成绘图提示词…','喵喵文生图');
                const tags=await requestSecondaryTags({...connection,maxTags:count.max,preset,capture,output:requestOutput},key,prepared.text,{
                    signal:controller.signal,macros,roleTags,
                    onPrepared:messages=>{
                        if(!current()||controller.signal.aborted)throw new DOMException('Cancelled','AbortError');
                        secondaryRequestPreview={chat,message,text,swipe,preset:preset.id,messages};
                    },
                });
                return {tags,anchors,count};
            };
            const work=request();work.catch(()=>{});
            const returned=await Promise.race([work,cancelled]);
            if(!current()||controller.signal.aborted)return;
            if(!returned){feedback.text='这楼没有要配图的段落喵。';return;}
            if(!eggOnly&&blocks(message).length){feedback.text=existingNote;return;}
            let roleError;
            const tags=returned.tags.filter(({prompt,egg})=>{
                if(eggOnly&&!egg)return false;
                try{expandRoleTags(prompt,roleTags);return true;}
                catch(error){roleError??=error;return false;}
            });
            if(!tags.length&&roleError)throw roleError;
            if(eggOnly&&!tags.length)throw Error('副 API 没有返回可用的彩蛋绘图词');
            if(roleError)notices.warning(`已跳过使用未知角色调用的图。${roleError.message}`,'副API 出词');
            const {anchors,count}=returned;
            const previousTags=readSecondaryTags(message,swipe);
            const plan=planSecondaryUpdate({
                text,drawings:tags,anchors,count,pattern:settings.pattern,format:reasoningFormat(),previousTags,
            });
            if(!plan.inserted.length&&!plan.sidecar.length){
                if(inline)throw Error('副API 未返回可用的绘图提示词');
                feedback.text='这楼没有新绘图词喵。';
                return;
            }
            expectedText=plan.text;
            try{
                await saveSecondaryUpdate(message,swipe,plan,()=>ctx().saveChat());
            }catch(error){expectedText=text;throw error;}
            if(!current())return;
            if(secondaryRequestPreview?.message===message)secondaryRequestPreview.text=plan.text;
            feedback.text=`绘图词写好啦，共 ${plan.inserted.length+plan.sidecar.length} 组喵。`;
            const missingEgg=inline&&output.egg&&!plan.inserted.some(item=>item.egg);
            if(missingEgg){
                feedback.text='正文绘图词写好啦，这次缺了彩蛋喵。';
                offerEgg(feedback);
            }
            if(plan.inserted.length){try{await refreshSecondaryMessage(message);}catch{}}
            if(!current())return;
            if(inline){
                if(missingEgg)notices.warning('已保存正文绘图词，可在本楼点「只补彩蛋」。','副API');
                else if(plan.inserted.length)notices.success(manual?'提示词已写入，点「生成插图」即可生图':`已写入 ${plan.inserted.length} 个绘图提示词`,'喵喵文生图');
                if(plan.sidecar.length)notices.warning(`${plan.sidecar.length} 个提示词未定位到段落，已保留在本楼出图卡片。`,'副API');
                if(plan.skipped)notices.warning(`已跳过 ${plan.skipped} 个提示词：段号无效、重复或超过张数上限。`,'副API');
                else if(plan.ordinary<count.min)notices.warning(`副API 返回了 ${plan.ordinary} 张正文图的提示词，少于要求的 ${count.min} 张。`,'副API');
                if(output.title&&plan.missingTitles)notices.warning(`副API 返回的 ${plan.missingTitles} 个提示词缺少小标题。`,'副API');
            }else notices.success(manual?'提示词已写入，点「生成插图」即可生图':`已生成 ${plan.sidecar.length} 个绘图提示词`,'喵喵文生图');
            if(!manual&&!controller.signal.aborted){
                for(const {block,egg} of plan.inserted)generate(message,block,{automatic:true,egg:settings.eggProfileEnabled&&egg});
                if(plan.sidecar.length){
                    const end=previousTags.length+plan.sidecar.length;
                    for(const block of blocks(message).filter(block=>block.secondary&&block.secondaryIndex>=previousTags.length&&block.secondaryIndex<end)){
                        const legacyEgg=!inline&&block.secondaryIndex===end-1;
                        generate(message,block,{automatic:true,egg:settings.eggProfileEnabled&&legacyEgg,requiresFinalEggTag:legacyEgg});
                    }
                }
            }
        }catch(error){
            if(current() && (!controller.signal.aborted || error?.name!=='AbortError')){
                const detail=error.message||'副 API 未能生成或保存提示词';
                feedback.text='这次没写好喵，看看错误提示吧。';
                if(eggOnly)offerEgg(feedback);
                notices.error(detail,'副API 生成提示词失败',{escapeHtml:true});
            }
        }finally{
            clearTimeout(timeout);
            if(secondaryJob===job){
                if(!current()||controller.signal.reason?.name==='AbortError'){
                    feedback.text='这次出词取消啦。';
                    if(settings.enabled && secondaryEnabled(settings) && chat===currentChat() &&
                        (message.swipe_id??0)===swipe && matchesTarget())notices.warning('正文或出词配置已变化，副 API 任务已取消','副API');
                }
                secondaryJob=null;
            }
            refreshCards();
        }
    }

    function secondaryReady(){
        return settings.enabled&&secondaryEnabled(settings);
    }
    function stoppedSecondaryStream(host,messageId){
        const processor=replyProcessor(host,messageId);
        return processor?.isStopped||processor?.abortController?.signal?.aborted;
    }
    function isNewSecondaryReply(session,message){
        if(message!==session.message)return true;
        if(session.pendingSwipe&&(message.swipe_id??0)===session.swipe&&message.swipes?.[session.swipe]===message.mes)return true;
        const wasPlaceholder=!session.text?.trim() || session.text.trim()==='...';
        return (wasPlaceholder || ['swipe','continue','regenerate','appendFinal'].includes(session.type))&&
            (message.mes!==session.text||(message.swipe_id??0)!==session.swipe);
    }
    function scheduleSecondaryFinish(session,delay=0){
        if(!session||session.scheduled)return;
        session.scheduled=true;
        // Give a stop event from the same host turn a chance to cancel this reply.
        setTimeout(()=>{
            session.scheduled=false;
            if(secondarySession!==session)return;
            const host=ctx(),message=latestImageMessage(host.chat);
            if(session.chat!==currentChat()||session.signal?.aborted||stoppedSecondaryStream(host,host.chat.length-1)){
                secondarySession=null;return;
            }
            const matchingProcessor=replyProcessor(host,host.chat.length-1);
            const text=message?.mes?.trim();
            const awaitingBody=session.ended&&(!message||(message.role!=='tool'&&(!text||text==='...'||isPendingSwipe(message))));
            if(awaitingBody||matchingProcessor?.isFinished===false||session.streaming&&!session.finalReply&&!(session.ended&&matchingProcessor?.isFinished===true)){
                if(session.ended||session.finalReply){
                    session.waitSince??=Date.now();
                    if(Date.now()-session.waitSince<(session.ended?15000:150000))scheduleSecondaryFinish(session,150);
                    else{
                        secondarySession=null;
                        if(message&&!manualSecondaryGeneration(settings)){
                            const detail=awaitingBody?'回复已结束，但楼层正文仍为空，副 API 尚未开始出词':'未收到完整回复的结束确认，副 API 尚未开始出词';
                            showSecondaryFeedback(message,'还没等到完整正文喵。');notices.error(detail,'副API');
                        }
                    }
                }
                return;
            }
            if(!message||message.role==='tool'||!text||text==='...'||isPendingSwipe(message))return;
            if(session.finalReply&&session.finalReply!==message &&
                (session.finalIndex!==host.chat.length-1 || session.finalSwipe!==(message.swipe_id??0) || session.finalReply.mes!==message.mes))return;
            if(!isNewSecondaryReply(session,message))return;
            // ENDED may happen while the host is still publishing the new floor.
            // Keep the session available until a valid reply is present.
            secondarySession=null;
            knownSecondaryFloors.add(message);
            secondaryWorldInfo.set(message,{chat:session.chat,text:message.mes,swipe:message.swipe_id??0,content:session.worldInfo??''});
            if(!manualSecondaryGeneration(settings))void Promise.resolve().then(()=>runSecondaryTags(message)).catch(onError);
        },delay);
    }
    function receiveSecondaryReply(event,messageId,type){
        const host=ctx(),index=Number(messageId);
        const message=host.chat[index];
        if(!message||message!==latestImageMessage(host.chat)||message.role==='tool'||isPendingSwipe(message))return;
        const stopped=stoppedSecondaryStream(host,index);
        if(['first_message','quiet','impersonate'].includes(type)||stopped){
            knownSecondaryFloors.add(message);
            if(stopped)secondarySession=null;
            return;
        }
        if(!secondarySession){
            const finalRender=event==='CHARACTER_MESSAGE_RENDERED'&&['normal','regenerate','reply','swipe','continue','appendFinal'].includes(type);
            if(event!=='MESSAGE_RECEIVED'&&!finalRender)return;
            // Saving can replace the floor and emit a second final render before saveChat resolves.
            if(secondaryJob?.current()&&secondaryJob.message===message)return;
            const known=knownSecondaryFloors.has(message);
            knownSecondaryFloors.add(message);
            if(known||!secondaryReady())return;
            if(secondaryJob&&!secondaryJob.manual)secondaryJob.controller.abort();
            secondarySession={chat:currentChat(),type};
        }
        if(secondarySession.chat!==currentChat()||!isNewSecondaryReply(secondarySession,message))return;
        // Untyped render events also occur during streaming and swipe navigation.
        if(event==='CHARACTER_MESSAGE_RENDERED'&&!type&&!secondarySession.ended&&secondarySession.finalReply!==message)return;
        secondarySession.finalReply=message;
        secondarySession.finalIndex=index;secondarySession.finalSwipe=message.swipe_id??0;
        knownSecondaryFloors.add(message);
        scheduleSecondaryFinish(secondarySession);
    }

    return {
        feedbackFor,lastRequest,requestManual,cancel,cancelIfStale,cancelForSwipeDeletion,sourceChanged,
        rememberLoadedMessages,chatChanged,generationStarted,generationEnded,generationStopped,
        tokenReceived,worldInfoActivated,receiveReply:receiveSecondaryReply,
    };
}
