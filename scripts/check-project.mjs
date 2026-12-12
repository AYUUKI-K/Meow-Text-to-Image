// Read-only checks. Never stage, commit, contact remotes or print the contents of a diff.
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';

const root = fileURLToPath(new URL('../',import.meta.url));
const git = (...args) => execFileSync('git',args,{cwd:root,encoding:'utf8',maxBuffer:16*1024*1024});
const names = output => output.split('\0').filter(Boolean);

export function checkIndex({files, staged, branch, oldManifest, newManifest}) {
    const privatePath = /(?:^|\/)(?:docs\/local|\.wrangler|node_modules|\.codex-attachments|\.env(?:\..*)?|\.DS_Store|tests\/(?:request\.json|response\.bin))(?:\/|$)|\.(?:log|pem|p12|key)$/i;
    if (files.some(path=>privatePath.test(path))) throw Error('版本库包含本地文件、凭证或测试产物，请检查 git ls-files');
    if (!staged.includes('manifest.json') || !oldManifest) return;
    if (oldManifest.version === newManifest.version) return;
    if (branch === 'test') throw Error('test 分支不得更新正式版本号');
    if (staged.length !== 1) throw Error('请将版本号调整与功能改动分别提交');
    const other = ({version,css,...rest}) => rest;
    if (newManifest.css !== 'style.css?v='+newManifest.version ||
        JSON.stringify(other(oldManifest)) !== JSON.stringify(other(newManifest))) {
        throw Error('版本提交仅允许同步插件版本和样式版本');
    }
}

function main() {
    const staged = names(git('diff','--cached','--name-only','-z'));
    const manifest = staged.includes('manifest.json');
    checkIndex({
        files:names(git('ls-files','--cached','-z')), staged,
        branch:git('branch','--show-current').trim(),
        oldManifest:manifest && JSON.parse(git('show','HEAD:manifest.json')),
        newManifest:manifest && JSON.parse(git('show',':manifest.json')),
    });
    for (const scope of [[],['--cached']]) git('diff',...scope,'--check');
    const changed = new Set([
        ...names(git('diff','HEAD','--name-only','--diff-filter=ACMRT','-z')),
        ...names(git('ls-files','--others','--exclude-standard','-z')),
    ]);
    for (const file of changed) {
        if (!/\.[cm]?js$/.test(file)) continue;
        execFileSync(process.execPath,['--check',resolve(root,file)],{cwd:root,stdio:'inherit'});
    }
    const manifestOnDisk=JSON.parse(readFileSync(resolve(root,'manifest.json'),'utf8'));
    console.log('项目预检通过，当前版本 '+manifestOnDisk.version);
}

if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) main();
