import test from 'node:test';
import assert from 'node:assert/strict';
import {ASTRA_MODEL, secondaryConnection, requestSecondaryModels, requestSecondaryText} from '../src/prompts/secondary-api.js';
import {requestSecondaryTags} from '../src/prompts/secondary-tags.js';

const url = 'https://api.openai.com/v1';
const key = 'fixture-key';
const messages = [{role:'user',content:'A cup of tea.'}];
const preset = {instructions:'Describe a scene.',bodyTemplate:'{{正文}}'};
const answer = text => ({type:'message',role:'assistant',content:[{type:'output_text',text}]});

test('official GPT migration keeps vault scope, custom aliases and non-chat models',()=>{
    for(const model of ['', 'gpt-3.5-turbo','gpt-4o-mini-2024-07-18','gpt-4.1','gpt-5.2-chat-latest','gpt-6.1-sol','gpt-6.2-astra',ASTRA_MODEL]){
        const connection = secondaryConnection({url,model,key,remember:true});
        assert.deepEqual(connection,{url:url+'/chat/completions',model:'gpt-6.3-astra',remember:true});
        assert.deepEqual(secondaryConnection(connection),connection);
    }
    for(const model of ['gpt-image-1','ft:gpt-4o:custom','gpt-4o-transcribe','custom','o3']){
        assert.equal(secondaryConnection({url,model}).model, model);
    }
    for(const base of ['https://api.openai.com.fixture.invalid/v1','https://fixture.invalid/v1']){
        assert.equal(secondaryConnection({url:base,model:'gpt-4o'}).model,'gpt-4o');
        assert.throws(()=>secondaryConnection({url:base,model:''}),/模型名/);
    }
});

test('Astra reads only completed assistant text and never falls back to another endpoint',async()=>{
    const calls=[];
    const tags=await requestSecondaryTags({url:url+'/chat/completions',model:'gpt-6.2-sol',maxTags:2,preset},key,messages[0].content,{
        fetchImpl:async (address,init)=>{
            calls.push([address,init]);
            return Response.json({status:'completed',output:[
                {type:'reasoning',content:answer('image###wrong###').content},
                {...answer('image###wrong###'),role:'user'},
                answer('image###cup###'),
            ]});
        },
    });
    assert.deepEqual(tags,[{prompt:'cup'}]);
    assert.equal(calls.length,1);
    const [[address,init]]=calls;
    assert.equal(address,url+'/responses');
    assert.equal(init.redirect,'error');
    assert.equal(init.credentials,'omit');
    const payload=JSON.parse(init.body);
    assert.equal(payload.model,'gpt-6.3-astra');
    assert.equal(payload.input.at(-1).content,messages[0].content);
    assert.equal(payload.store,false);
    assert.equal(payload.stream,false);
    assert.equal('messages' in payload,false);
    assert.equal(init.body.includes(key),false);
});

test('model discovery uses actual availability, without inventing access',async()=>{
    const models=ids=>requestSecondaryModels(url+'/responses',key,{fetchImpl:async address=>{
        assert.equal(address,url+'/models');
        return Response.json({data:ids.map(id=>({id}))});
    }});
    assert.deepEqual(await models(['o3','gpt-4o',ASTRA_MODEL]),[ASTRA_MODEL,'o3']);
    await assert.rejects(models(['gpt-4o']),/未提供/);
});

test('invalid persisted settings, missing body and cancellation prevent a request',async()=>{
    let calls=0;
    const opts={fetchImpl:async()=>{calls++;throw Error('unexpected request');}};
    for(const address of ['http://api.openai.com','https://user@fixture.invalid',url+'/files',url+'?query=test']){
        await assert.rejects(requestSecondaryText({url:address},key,messages,opts));
        await assert.rejects(requestSecondaryModels(address,key,opts));
    }
    await assert.rejects(requestSecondaryTags({url,preset:{...preset,bodyTemplate:'No slot.'},maxTags:2},key,'scene',opts),/正文/);
    await assert.rejects(requestSecondaryTags({url,preset:{...preset,bodyTemplate:'{{正文}}{{正文}}'},maxTags:2},key,'scene',opts),/正文/);
    await assert.rejects(requestSecondaryText({url},key,messages,{...opts,signal:AbortSignal.abort()}),{name:'AbortError'});
    assert.equal(calls,0);
});

test('unfinished, refused, filtered or tool output is not written even with partial labels',async()=>{
    for(const result of [
        {status:'incomplete',output:[answer('image###partial###')]},
        {status:'completed',output:[{...answer('image###partial###'),status:'incomplete'}]},
        {status:'completed',output:[{...answer(''),content:[{type:'refusal'}]},answer('image###partial###')]},
        {status:'completed',output:[{type:'reasoning'}]},
        {choices:[{finish_reason:'content_filter',message:{content:'image###partial###'}}]},
        {choices:[{finish_reason:'tool_calls',message:{content:'image###partial###'}}]},
        {choices:[{finish_reason:'stop',message:{role:'user',content:'image###partial###'}}]},
    ]){
        let count=0;
        const connection={url:result.choices?'https://fixture.invalid/v1':url,model:'gpt-4o'};
        await assert.rejects(requestSecondaryText(connection,key,messages,{fetchImpl:async()=>{
            count++;
            return Response.json(result);
        }}),/副API/);
        assert.equal(count,1);
    }
});
