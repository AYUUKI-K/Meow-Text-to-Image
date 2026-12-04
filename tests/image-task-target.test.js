import test from 'node:test';
import assert from 'node:assert/strict';
import {createImageTaskTargets} from '../src/chat/image-task-target.js';
import {parseBodyBlocks} from '../src/core/core.js';

test('a completed image can only go back to the original occurrence in its original swipe',()=>{
    const original='FIRST image###same### SECOND image###same###';
    const message={name:'Fixture',mes:original,swipe_id:0,swipes:[original,'New branch']};
    const messages=[message];
    let chat='original';
    const blocks=(item,swipe=item.swipe_id??0)=>parseBodyBlocks(swipe===item.swipe_id?item.mes:item.swipes[swipe]);
    const targets=createImageTaskTargets({
        getMessages:()=>messages,currentChat:()=>chat,blocks,identity:(_,block)=>String(block.bodyIndex),
    });
    const second=blocks(message)[1];
    targets.generationIdentity(message,second);
    const task=targets.captureTarget(message,second,chat,false);
    assert.equal(targets.taskTarget(task).block.start,second.start);

    const reloaded=structuredClone(message);
    messages[0]=reloaded;
    reloaded.swipe_id=1;
    reloaded.mes=reloaded.swipes[1];
    assert.equal(targets.taskTarget(task),null);
    assert.equal(targets.taskTarget(task,true).message,reloaded);
    assert.equal(targets.taskTarget(task,true).block.start,second.start);

    chat='different';
    assert.equal(targets.taskTarget(task,true),null);
    chat='original';
    reloaded.swipes[0]='Moved '+original;
    assert.equal(targets.taskTarget(task,true),null);
    messages[0]={name:message.name,mes:original,swipe_id:0,swipes:message.swipes};
    assert.equal(targets.taskTarget(task,true),null);
});
