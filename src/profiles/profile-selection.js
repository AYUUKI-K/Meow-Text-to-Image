import {textRenderingLanguage} from '../novelai/novelai-presets.js';

// Global generation policy; profile IDs remain independent of the editor index.
export function reconcileProfileSelection(settings){
    const ids=new Set(settings.profiles.map(p=>p.id)),warnings=[];
    settings.randomProfileIds=[...new Set(Array.isArray(settings.randomProfileIds)?settings.randomProfileIds:[])].filter(id=>ids.has(id));
    settings.profileSelectionMode=settings.profileSelectionMode==='random'?'random':'single';
    if(settings.profileSelectionMode==='random'&&settings.randomProfileIds.length<2)warnings.push('随机池不足 2 项，请至少选择 2 个配置；普通图片暂不能生成');
    settings.eggProfileEnabled=settings.eggProfileEnabled===true;
    settings.eggProfileId=ids.has(settings.eggProfileId)?settings.eggProfileId:null;
    if(settings.eggProfileEnabled&&!settings.eggProfileId){settings.eggProfileEnabled=false;warnings.push('彩蛋配置已不存在，已关闭尾图覆盖，请重新选择');}
    return warnings;
}
export function selectGenerationProfile(settings,{egg=false,random=Math.random}={}){
    let profile,source='single';
    if(egg&&settings.eggProfileEnabled){
        profile=settings.profiles.find(p=>p.id===settings.eggProfileId);source='egg';
        if(!profile)throw Error('彩蛋配置已不存在，请重新选择');
    }else if(settings.profileSelectionMode==='random'){
        const pool=[...new Set(settings.randomProfileIds)].map(id=>settings.profiles.find(p=>p.id===id)).filter(Boolean);
        if(pool.length<2)throw Error('随机配置至少需要选择 2 项，请调整配置使用方式');
        profile=pool[Math.floor(random()*pool.length)];source='random';
    }else profile=settings.profiles[settings.active];
    if(!profile)throw Error('请先选择有效配置');
    return {profile:structuredClone(profile),profileId:profile.id,profileName:profile.name,source};
}

// A reply is written before individual images draw from the random pool.
export function needsWorldFrame(settings){
    const profiles=settings.profiles??[];
    if(settings.eggProfileEnabled&&profiles.some(p=>p.id===settings.eggProfileId&&p.autoSize===true))return true;
    if(settings.profileSelectionMode==='random')return profiles.some(p=>settings.randomProfileIds?.includes(p.id)&&p.autoSize===true);
    return profiles[settings.active??0]?.autoSize===true;
}

export function eggDialogueLanguage(settings){
    const profiles=settings.profiles??[];
    let candidates;
    if(settings.eggProfileEnabled) candidates=profiles.filter(p=>p.id===settings.eggProfileId);
    else if(settings.profileSelectionMode==='random') candidates=profiles.filter(p=>settings.randomProfileIds?.includes(p.id));
    else candidates=profiles.slice(settings.active??0,(settings.active??0)+1);
    const languages=candidates.map(p=>textRenderingLanguage(p.model));
    if(!languages.length||languages.includes('none'))return 'none';
    return languages.includes('english')?'english':'original';
}
