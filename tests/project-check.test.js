import test from 'node:test';
import assert from 'node:assert/strict';
import {checkIndex} from '../scripts/check-project.mjs';

const base={files:['index.js','manifest.json'],branch:'main',staged:['manifest.json'],
    oldManifest:{version:'1.0.0',css:'style.css?v=1.0.0'},newManifest:{version:'1.0.1',css:'style.css?v=1.0.1'}};

test('release checks enforce staging boundaries without performing git operations',()=>{
    assert.doesNotThrow(()=>checkIndex(base));
    assert.throws(()=>checkIndex({...base,branch:'test'}),/test/);
    assert.throws(()=>checkIndex({...base,staged:base.files}),/分别提交/);
    assert.throws(()=>checkIndex({...base,newManifest:{...base.newManifest,css:base.oldManifest.css}}),/样式版本/);
    assert.throws(()=>checkIndex({...base,newManifest:{...base.newManifest,extra:true}}),/版本提交/);
    for(const file of ['docs/local/preview.png','.env','.env.dev','tests/request.json','tmp/debug.log','tmp/private.pem']){
        assert.throws(()=>checkIndex({...base,files:[file]}),/本地文件/);
    }
});
