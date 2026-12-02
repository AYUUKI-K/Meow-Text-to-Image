import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {defaults, buildRequest, parseBodyBlocks, delimiterPattern, renderedBlockRange} from '../src/core/core.js';
import {editedTag} from '../src/prompts/tag-edit.js';
import {promptFileData,importPromptData} from '../src/prompts/prompt-files.js';

test('per-picture frames survive editing and hidden markup and only override enabled profiles',async()=>{
    const rules=JSON.parse(await readFile(new URL('../assets/regex.json',import.meta.url)));
    const rule=rules.find(r=>r.scriptName.includes('隐藏画幅'));
    const end=rule.findRegex.lastIndexOf('/'),regex=new RegExp(rule.findRegex.slice(1,end),rule.findRegex.slice(end+1));
    const pattern=delimiterPattern('DRAW[',']END');
    for(const [frame,width,height] of [['portrait',832,1216],['square',1024,1024],['landscape',1216,832],['diagonal',512,512]]){
        const raw='DRAW[\r\n[[miao-size:'+frame+']]\r\ncat]END';
        const [block]=parseBodyBlocks(raw,pattern);
        assert.equal(block.prompt,'cat');
        const request=buildRequest({...defaults,autoSize:true},block.prompt,block.frame);
        assert.deepEqual([request.width,request.height],[width,height]);
        assert.ok(!request.prompt.includes('miao-size'));
        assert.equal(buildRequest(defaults,block.prompt,block.frame).width,defaults.width);
        const edit=editedTag(raw,block,'portrait of a cat',pattern);
        assert.deepEqual([edit.block.frame,edit.block.prompt],[block.frame,'portrait of a cat']);
        assert.ok(edit.text.includes('[[miao-size:'+frame+']]'));
        const rendered=raw.replace(regex,rule.replaceString);
        assert.equal(rendered,'DRAW[\r\ncat]END');
        assert.deepEqual(renderedBlockRange(rendered,raw,'DRAW[',']END'),{start:0,end:rendered.length});
    }
    assert.equal(parseBodyBlocks('image###[[miao-size:portrait]]\ncat').length,0);
    assert.equal(buildRequest({...defaults,autoSize:true,width:640},'older picture').width,640);
    assert.equal(importPromptData(promptFileData({...defaults,autoSize:true})).autoSize,true);
});

test('a hidden frame following a title still replaces the tag at its rendered position',()=>{
    const raw='image###\n<miao-title>雨夜</miao-title>\n[[miao-size:portrait]]\nwet street\n###';
    const visible='前文雨夜之外 image###雨夜wet street 后文';
    const start=visible.indexOf('image###');
    assert.deepEqual(renderedBlockRange(visible,raw,'image###','###'),{start,end:visible.indexOf(' 后文')});
});
