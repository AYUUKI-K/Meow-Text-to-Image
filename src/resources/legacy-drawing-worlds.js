import {sha256} from '../platform/browser-crypto.js';
import {bundledWorldVersion} from './resources.js';

// Canonical JSON digests of the bundled books previously written by main.
// Older installers could write an updated bundle under an older book's name.
const releasedBooks=new Set([
    'adb76ef8726e878d394a375585816c0ac623a1107b79b892de1cc935746b22d5',
    '9cfa300962e79552b7018d339ca05b7df5f449e0953163623746ae164dc3173b',
    '87404d51f0dc251bc5d44355167b24c2206d23354321f4c757af24aaff1e49ac',
    '56e0b88e1bbe10c00aaec18e3de01534d1becb541dfb0976d98b631f7252975a',
    '8d6ade848d42e4cea25ded7b866e335971a5fb01ca8dcd732c00e6a5b3e02646',
    'dd2fe3b9560c2995b952fe29001a84cbff834a4ae6a684c0674aead816f5f8cd',
    '814616eaac185932eae1c5ab024c1ecd16aa62ff152d761ba7b794bf93f896bb',
    '7062ec4cf19d26720fd38f0a7d7b9f3bcbdf529f64470340a73d7abdf3b1526d',
    '9924129b53f938983e6ce94bb8a0071e097e6d4338ca4fc291af0c1b7d24fc11',
    '8da8fa8d9ddac9420a02669fa51c676fec2e7fbcfb591a44a4265a6c0b99a5bc',
    'a17925282995f6337954eb3894fb25ae301da5d1c4746d857c399ff20f812fdf',
    '4d9ad7c1782ba3f56e515e8529d62c39e3727c6750713e6e84ddf033c8247aba',
    '9d1562b47136e125c2fe97740c3cbe07352dff0df67afcf9cd7fecd3d1e636f4',
]);

const ordered=value=>Array.isArray(value)?value.map(ordered):value&&typeof value==='object'
    ?Object.fromEntries(Object.keys(value).sort().map(key=>[key,ordered(value[key])])):value;

export async function isUnmodifiedLegacyBook(book){
    return !!book?.entries&&releasedBooks.has(await sha256(JSON.stringify(ordered(book))));
}

export function legacyDrawingNames(settings,names){
    if(settings.installed!==true)return [];
    const aliases=Object.entries(settings.worldAliases??{}).flat();
    const removed=settings.removedBundledWorlds??[];
    return [...new Set([settings.world,...aliases])].filter(name=>bundledWorldVersion(name)&&names.includes(name)&&!removed.includes(name));
}

export function drawingSource(settings){
    if(['builtin','custom','secondary'].includes(settings.tagSource))return settings.tagSource;
    return settings.world&&!bundledWorldVersion(settings.world)?'custom':'builtin';
}

export function legacyBookInUse(name,host,worldInfo){
    if(host.chatMetadata?.world_info===name||host.characters?.some(character=>character?.data?.extensions?.world===name))return true;
    const power=host.powerUserSettings;
    return worldInfo?.charLore?.some(lore=>lore.extraBooks?.includes(name))||
        power?.persona_description_lorebook===name||
        Object.values(power?.persona_descriptions??{}).some(persona=>persona?.lorebook===name);
}
