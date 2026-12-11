const paths={
    generation:'M19 2.8v6.8m-3.4-3.4h6.8',
    config:'M3.5 8h3m5 0h9m-14 0V5.6l2.5 1.18 2.5-1.18V8a2.5 2.5 0 0 1-5 0Zm-3 8.2h9m5 0h3m-8 0v-2.4l2.5 1.18 2.5-1.18v2.4a2.5 2.5 0 0 1-5 0Z',
    vibes:'m4 19 8.1-8.1 2 2L6 21l-2-2Zm6-6 2 2m2.5-10.3L16 6l2 1-1.3 1.8.25 2.1-2.3-.7-1.85.8.2-2.15-1.6-1.5 2.2-.55ZM19 12v3.8m-1.9-1.9h3.8',
    resources:'M7 4h12v16H7a2.5 2.5 0 0 1-2.5-2.5v-11A2.5 2.5 0 0 1 7 4Zm-2.5 13.5h14.2',
    images:'M5 4.5h14A1.5 1.5 0 0 1 20.5 6v12a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 18V6A1.5 1.5 0 0 1 5 4.5Zm2.11 15c-1-1.48-.74-3.05.27-4.22v-3.2l2.55 1.35a5.8 5.8 0 0 1 2.5 0l2.55-1.35v3.2c1.01 1.17 1.27 2.74.27 4.22M9.55 16.65h.01m3.23 0h.01m4.23-8.9h.01',
    favorites:'M5.8 20V4.2l3.3 2.3h5.8l3.3-2.3V20L12 16.8 5.8 20Zm6.2-6.1-2.35-2.3a1.47 1.47 0 0 1 2.08-2.08l.27.27.27-.27a1.47 1.47 0 0 1 2.08 2.08L12 13.9Z',
    'align-left':'M4 5h16M4 10h12M4 15h16M4 20h10',
    back:'m14.5 5.5-6.5 6.5 6.5 6.5',
    close:'m6 6 12 12M18 6 6 18',
    download:'M12 3v12m-4-4 4 4 4-4M4 16v4h16v-4',
    expand:'M8 4H4v4m12-4h4v4M4 16v4h4m12-4v4h-4',
    compress:'M4 8h4V4m12 4h-4V4M4 16h4v4m12-4h-4v4',
    'trash-can':'M3 6h18M9 6V3h6v3M5 6l1 14h12l1-14M10 10v6m4-6v6',
    'chevron-down':'m6 9 6 6 6-6',
};
const svgNS='http://www.w3.org/2000/svg';
const paw='M5.2 12.8a1.45 1.9-23 1 0-2.7 1.06 1.45 1.9-23 1 0 2.7-1.06Zm3.1-3.62a1.5 2.1-9 1 0-2.96.46 1.5 2.1-9 1 0 2.96-.46Zm4.5.42a1.5 2.1 9 1 0-2.96-.46 1.5 2.1 9 1 0 2.96.46Zm3.52 4.26a1.45 1.9 23 1 0-2.7-1.06 1.45 1.9 23 1 0 2.7 1.06ZM5.1 17c.77-.69 1.52-1.68 2.12-2.42a2.46 2.46 0 0 1 3.92 0c.6.74 1.35 1.73 2.12 2.42a1.83 1.83 0 0 1-1.82 3.05l-1.57-.57a2.07 2.07 0 0 0-1.38 0l-1.57.57A1.83 1.83 0 0 1 5.1 17Z';
const kittenOutline='M5.1 9.4 4.8 5.3q-.1-1.7 1.5-1L9.8 6.2a10.5 10.5 0 0 1 4.4 0l3.5-1.9q1.6-.7 1.5 1l-.3 4.1c1.15 1.2 1.7 2.65 1.7 4.24 0 2.24-1.07 3.84-3.01 4.77-.14 1.26-.72 1.85-1.8 1.85h-.52c-.94 0-1.49-.38-1.64-1.03a12.6 12.6 0 0 1-3.26 0c-.15.65-.7 1.03-1.64 1.03h-.52c-1.08 0-1.66-.59-1.8-1.85-1.94-.93-3.01-2.53-3.01-4.77 0-1.59.55-3.04 1.7-4.24Z';

function addPath(svg,d,attributes={}){
    const path=document.createElementNS(svgNS,'path');
    path.setAttribute('d',d);
    for(const [name,value] of Object.entries(attributes))path.setAttribute(name,value);
    svg.append(path);
}
function drawKitten(svg){
    addPath(svg,kittenOutline);
    addPath(svg,'m6.75 6.7 1.24.68m9.26-.68-1.24.68M3.9 13.7l-2.05-.52m2.12 2.36-1.82.56m17.95-2.4 2.05-.52m-2.12 2.36 1.82.56',
        {'stroke-width':'.95','opacity':'.74'});
    addPath(svg,'M9.35 14.85a1.4.68 0 1 1-2.8 0 1.4.68 0 1 1 2.8 0Zm8.1 0a1.4.68 0 1 1-2.8 0 1.4.68 0 1 1 2.8 0Z',
        {fill:'currentColor',stroke:'none',opacity:'.28'});
    addPath(svg,'M9.55 12.05a1.1 1.35 0 1 1-2.2 0 1.1 1.35 0 1 1 2.2 0Zm7.1 0a1.1 1.35 0 1 1-2.2 0 1.1 1.35 0 1 1 2.2 0Z',
        {fill:'currentColor',stroke:'none'});
    addPath(svg,'M11.55 14.22h.9m-.45.15v.7m-1.58.18q.62.82 1.58-.18.96 1 1.58.18M7.9 18.35v.72m8.2-.72v.72',{'stroke-width':'1'});
}

export function interfaceIcon(name){
    const svg=document.createElementNS(svgNS,'svg');
    svg.setAttribute('class','miao-interface-icon');
    svg.setAttribute('viewBox','0 0 24 24');
    svg.setAttribute('aria-hidden','true');
    svg.setAttribute('focusable','false');
    if(name==='cat')drawKitten(svg);
    else addPath(svg,paths[name]);
    if(name==='generation'||name==='resources')addPath(svg,paw,{
        fill:'currentColor',stroke:'none',transform:name==='resources'?'translate(6.4 2.6) scale(.51)':'translate(.9 .15)',
    });
    return svg;
}
