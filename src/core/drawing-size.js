export const sizePresets = [
    {id:'square', name:'方图', width:1024, height:1024},
    {id:'portrait', name:'竖图', width:832, height:1216},
    {id:'landscape', name:'横图', width:1216, height:832},
];

export const framingGuide = '按每张图的构图选画幅：横向场景或并排互动选 landscape，站姿全身或纵向动作选 portrait，居中头像或紧凑特写选 square。先确定镜头里的主体和取景范围：居中对称的单主体特写优先 square；只有多人确实需要同时入镜或风景本身是主体时才选 landscape。旁白者、画外对话和远处背景不决定画幅。';
export const frameHeader = /^\s*\[\[miao-size:[ \t]*([^\]\r\n]{0,40})\]\][ \t]*(?:\r?\n)?/i;
export const frameId = value => sizePresets.find(preset => preset.id === value?.trim().toLowerCase())?.id;

export function wrappedDrawing(capture, prompt, frame) {
    const header = frame ? '[[miao-size:' + frame + ']]\n' : '';
    return capture.start + header + prompt + capture.end;
}
