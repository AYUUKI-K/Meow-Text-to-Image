import test from 'node:test';
import assert from 'node:assert/strict';
import {planSecondaryUpdate,saveSecondaryUpdate} from '../src/chat/secondary-application.js';
import {writeSecondaryTags} from '../src/chat/secondary-tags.js';
import {delimiterPattern} from '../src/core/core.js';

const text='First.\n<meow_FM>Notes</meow_FM>';
const drawing={anchor:'P01',prompt:'tea',tag:'image###tea###'};
const options={text,anchors:{paragraphs:[{id:'P01',end:6}],egg:{end:text.length}},
    count:{max:1},previousTags:[],drawings:[drawing]};
const plan=()=>planSecondaryUpdate(options);

test('preflight rejects extra tags, partial matches and a capture rule mismatch',()=>{
    for(const bad of [
        {...drawing,egg:true,eggDescription:'image###extra###'},
        {...drawing,title:'image###extra###'},
        {...drawing,tag:'image###first###second###'},
        {...drawing,tag:'wrong delimiter'},
    ]){
        assert.throws(()=>planSecondaryUpdate({...options,drawings:[bad]}),/捕捉规则冲突/);
    }
    assert.throws(()=>planSecondaryUpdate({...options,count:{max:NaN}}),/张数/);
});

test('only supplement the egg while preserving custom inline tags and trailing notes',async()=>{
    const body='Morning.\nBEGIN[old]END\n<meow_FM>Notes</meow_FM>\nAfter.';
    const result=planSecondaryUpdate({...options,text:body,pattern:delimiterPattern('BEGIN[',']END'),
        anchors:{paragraphs:[],egg:{end:body.indexOf('\nAfter.')}},count:{max:0},
        drawings:[drawing,{tag:'BEGIN[bonus]END',prompt:'bonus',egg:true}]});
    assert.equal(result.inserted.length,1);
    assert.equal(result.inserted[0].egg,true);
    assert.equal(result.ordinary,0);
    assert.equal(result.text,body.replace('\nAfter.','\n\nBEGIN[bonus]END\nAfter.'));
    const message={mes:body,swipe_id:1,swipes:['other',body]};
    await saveSecondaryUpdate(message,1,result,async()=>true);
    assert.equal(message.mes,result.text);
    assert.deepEqual(message.swipes,['other',result.text]);
});

test('a stale write cannot overwrite a swipe, changed text, user input or new sidecar',async()=>{
    const concurrent={mes:text};
    writeSecondaryTags(concurrent,0,[{prompt:'later'}]);
    for(const message of [{mes:text,swipe_id:1},{mes:'edited'},{mes:text,role:'user'},concurrent]){
        const before=structuredClone(message);
        let saves=0;
        await assert.rejects(saveSecondaryUpdate(message,0,plan(),()=>saves++),/已变化/);
        assert.equal(saves,0);
        assert.deepEqual(message,before);
    }
});

test('chat save failure cannot discard a later edit',async()=>{
    const message={mes:text,swipes:[text]};
    await assert.rejects(saveSecondaryUpdate(message,0,plan(),async()=>{
        message.mes=message.swipes[0]='edited';
        return false;
    }),/保存聊天失败/);
    assert.equal(message.mes,'edited');
    assert.equal(message.swipes[0],'edited');
});
