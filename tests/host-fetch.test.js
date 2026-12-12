import test from 'node:test';
import assert from 'node:assert/strict';
import {hostFetch} from '../src/platform/host-fetch.js';
test('external cancellation releases a stuck native request with the original reason',async()=>{
    const caller=new AbortController(),reason=Error('fixture cancelled');
    let sent;
    const request=hostFetch('/fixture',{signal:caller.signal},{timeoutMs:500,fetchImpl:(_,options)=>{
        sent=options.signal;
        return new Promise(()=>{});
    }});
    await Promise.resolve();
    caller.abort(reason);
    await assert.rejects(request,error=>error===reason);
    assert.equal(sent.aborted,true);
});
test('cancellation before dispatch never calls the bridge',async()=>{
    const caller=new AbortController();
    let calls=0;
    const request=hostFetch('/fixture',{signal:caller.signal},{fetchImpl:()=>calls++});
    caller.abort();
    await assert.rejects(request,{name:'AbortError'});
    assert.equal(calls,0);
});
test('native bridge ignoring abort still releases the caller after timeout',async()=>{
    let signal;await assert.rejects(hostFetch('/fixture',{}, {timeoutMs:10,fetchImpl:async(url,options)=>{signal=options.signal;return new Promise(()=>{});}}),/超时/);assert.equal(signal.aborted,true);
    const result=await hostFetch('/fixture',{}, {timeoutMs:100,fetchImpl:async()=>new Response('ok')});assert.equal(await result.text(),'ok');
});
