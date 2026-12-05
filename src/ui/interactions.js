import {validFontAwesomeIcon,fontAwesomeElement} from './fontawesome-icons.js';
// One click stream for mouse, pen and touch. Do not also handle touchend/dblclick.
export function bindImageGesture(image,{getClicks,onSingle,onReroll,now=Date.now,delay=380,distance=24}){
    let count=0,last=0,point=null,down=null,blocked=false,timer;
    const reset=()=>{count=0;clearTimeout(timer);};
    image.addEventListener('pointerdown',e=>{
        if(e.isPrimary===false){blocked=true;reset();return;}
        blocked=false;down={x:e.clientX,y:e.clientY,time:now()};
    });
    image.addEventListener('pointermove',e=>{
        if(down&&Math.hypot(e.clientX-down.x,e.clientY-down.y)>12){blocked=true;reset();}
    });
    image.addEventListener('pointercancel',()=>{blocked=true;down=null;reset();});
    image.addEventListener('pointerup',()=>{if(down&&now()-down.time>500){blocked=true;reset();}down=null;});
    image.addEventListener('click',e=>{
        if(e.button>0||blocked)return;
        const time=now(),near=!point||Math.hypot(e.clientX-point.x,e.clientY-point.y)<=distance;
        count=time-last<=delay&&near?count+1:1;last=time;point={x:e.clientX,y:e.clientY};clearTimeout(timer);
        if(count===(getClicks()===3?3:2)){reset();e.preventDefault();onReroll();return;}
        const clicks=count;timer=setTimeout(()=>{if(clicks===1)onSingle(e);count=0;},delay);
    });
    image.addEventListener('dblclick',e=>e.preventDefault());
    return reset;
}

export function createFloatingEntry({settings,save,open,reroll=()=>{},extractVisibleTags,icon,documentImpl=document,windowImpl=window}){
    if(!settings.floatingEntry&&!extractVisibleTags)return ()=>{};
    const doubleReroll=settings.mode!=='manual'&&settings.floatingReroll;
    const clicks=extractVisibleTags?3:doubleReroll?2:0;
    const shortcut=extractVisibleTags?'三击为当前 AI 回复生成绘图提示词':doubleReroll?'双击生成最新楼层所有图片':'';
    const button=documentImpl.createElement('button');button.id='miao-nai-floating';button.type='button';
    button.className='miao-floating-entry';
    if(typeof Node!=='undefined'&&icon instanceof Node&&button.append)button.append(icon.cloneNode(true));
    else button.textContent=typeof icon==='string'&&!icon.includes('<')&&icon.trim()?icon:'喵';
    button.setAttribute('aria-label',['喵喵文生图：单击打开设置',shortcut].filter(Boolean).join('，'));button.title=['单击设置',shortcut,'拖动调整位置'].filter(Boolean).join(' · ');
    if(settings.floatingIconType==='fontawesome'&&validFontAwesomeIcon(settings.floatingIcon))button.replaceChildren(fontAwesomeElement(settings.floatingIcon,documentImpl));
    documentImpl.body.append(button);let down,moved=false,collapseTimer,docked=null,expanded=false,revealClick;
    button.dataset??={};
    const mobile=()=>!!windowImpl.matchMedia?.('(pointer:coarse), (max-width:680px)').matches;
    const collapse=()=>{expanded=false;button.dataset.collapsed=String(!!docked&&mobile());};
    const later=()=>{clearTimeout(collapseTimer);collapseTimer=setTimeout(collapse,3000);};
    const bounds=()=>{
        const vv=windowImpl.visualViewport,ox=vv?.offsetLeft||0,oy=vv?.offsetTop||0;
        const w=Math.max(0,(vv?.width||windowImpl.innerWidth)-56),h=Math.max(0,(vv?.height||windowImpl.innerHeight)-56);
        return {ox,oy,w,h,x:ox+w,y:oy+h,minX:ox+Math.min(8,w),minY:oy+Math.min(8,h)};
    };
    const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
    const dock=(left,top,b)=>({edgeX:left-b.minX<=28?'left':b.x-left<=28?'right':null,edgeY:top-b.minY<=28?'top':b.y-top<=28?'bottom':null});
    const fit=()=>{
        const b=bounds(),p=settings.floatingPosition;
        let left=clamp(p?b.ox+Math.max(0,Math.min(1,p.x))*b.w:b.x-12,b.minX,b.x),top=clamp(p?b.oy+Math.max(0,Math.min(1,p.y))*b.h:b.y-100,b.minY,b.y);
        const edges=p&&'edgeX' in p?p:dock(left,top,b);
        if(edges.edgeX)left=edges.edgeX==='left'?b.minX:b.x;if(edges.edgeY)top=edges.edgeY==='top'?b.minY:b.y;
        docked=edges.edgeX||edges.edgeY;button.dataset.dock=docked||'';collapse();
        button.style.left=left+'px';button.style.top=top+'px';
        if(p&&!('edgeX' in p)&&(edges.edgeX||edges.edgeY)){settings.floatingPosition={...p,...edges};save();}
    };
    fit();windowImpl.addEventListener('resize',fit);windowImpl.visualViewport?.addEventListener('resize',fit);windowImpl.visualViewport?.addEventListener('scroll',fit);
    button.addEventListener('pointerdown',e=>{if(e.button>0||e.isPrimary===false)return;clearTimeout(collapseTimer);moved=false;down={id:e.pointerId,x:e.clientX,y:e.clientY,left:button.offsetLeft,top:button.offsetTop};try{button.setPointerCapture?.(e.pointerId);}catch{}});
    button.addEventListener('pointermove',e=>{if(!down||e.pointerId!==down.id)return;const dx=e.clientX-down.x,dy=e.clientY-down.y;if(Math.hypot(dx,dy)>8)moved=true;if(!moved)return;button.dataset.collapsed='false';cancelGesture();const b=bounds();button.style.left=clamp(down.left+dx,b.minX,b.x)+'px';button.style.top=clamp(down.top+dy,b.minY,b.y)+'px';});
    button.addEventListener('pointerup',e=>{if(!down||e.pointerId!==down.id)return;if(moved){const b=bounds();settings.floatingPosition={x:b.w?(button.offsetLeft-b.ox)/b.w:0,y:b.h?(button.offsetTop-b.oy)/b.h:0,...dock(button.offsetLeft,button.offsetTop,b)};fit();save();}down=null;});
    button.addEventListener('pointercancel',()=>{down=null;moved=true;fit();});
    button.addEventListener('click',e=>{
        if(moved&&e.detail!==0){e.preventDefault();e.stopImmediatePropagation();moved=false;cancelGesture();return;}
        if(button.dataset.collapsed==='true'){
            e.preventDefault();cancelGesture();expanded=true;button.dataset.collapsed='false';later();
            if(!extractVisibleTags||e.detail===0){e.stopImmediatePropagation();return;}
            revealClick=e;
        }
        if(expanded)later();
        if(e.detail===0||!clicks){e.stopImmediatePropagation();cancelGesture();open();}
    });
    const cancelGesture=bindImageGesture(button,{getClicks:()=>clicks,onSingle:e=>{if(e!==revealClick)open();},
        onReroll:extractVisibleTags??reroll,distance:extractVisibleTags?48:24});
    return ()=>{clearTimeout(collapseTimer);cancelGesture();button.remove();windowImpl.removeEventListener('resize',fit);windowImpl.visualViewport?.removeEventListener('resize',fit);windowImpl.visualViewport?.removeEventListener('scroll',fit);};
}
export function clampImageView(view,{width,height,imageWidth,imageHeight}){
    const scale=Math.max(1,Math.min(8,Number(view.scale)||1));
    const fit=Math.min(width/(imageWidth||width||1),height/(imageHeight||height||1));
    const limitX=Math.max(0,((imageWidth||width)*fit*scale-width)/2),limitY=Math.max(0,((imageHeight||height)*fit*scale-height)/2);
    return {scale,x:Math.max(-limitX,Math.min(limitX,Number(view.x)||0)),y:Math.max(-limitY,Math.min(limitY,Number(view.y)||0))};
}
export function bindImageZoom(viewer,image,{onTap,onPrevious,onNext}={}){
    let view={scale:1,x:0,y:0},gesture=null,tap=null,suppressClickUntil=0;
    const pointers=new Map(),reset=document.createElement('button');reset.type='button';reset.className='miao-button miao-zoom-reset';reset.setAttribute('aria-label','复原图片大小');reset.hidden=true;viewer.append(reset);
    image.draggable=false;image.tabIndex=0;image.setAttribute('aria-label',onTap?'图片预览：轻点显示或隐藏操作，左右滑动或方向键切图，双指或滚轮缩放，0 复原':'图片预览：双指或滚轮缩放，双击放大或复原，方向键移动，0 复原');
    const dimensions=()=>{const r=viewer.getBoundingClientRect();return {width:r.width,height:r.height,imageWidth:image.naturalWidth,imageHeight:image.naturalHeight};};
    const paint=next=>{
        view=clampImageView(next,dimensions());image.style.transform=`translate(${view.x}px,${view.y}px) scale(${view.scale})`;
        viewer.dataset.zoomScale=String(view.scale);viewer.dataset.zoomed=String(view.scale>1);reset.hidden=view.scale===1;reset.textContent=`${Math.round(view.scale*100)}% · 复原`;
    };
    const center=()=>{const r=viewer.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};};
    const pair=()=>{const [a,b]=[...pointers.values()];return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,distance:Math.hypot(a.x-b.x,a.y-b.y)};};
    const begin=()=>{
        const c=center();
        if(pointers.size===2){const p=pair();gesture={...p,scale:view.scale,anchorX:(p.x-c.x-view.x)/view.scale,anchorY:(p.y-c.y-view.y)/view.scale};}
        else if(pointers.size===1)gesture={...pointers.values().next().value,view:{...view}};
        else gesture=null;
        viewer.dataset.dragging=String(pointers.size>0&&view.scale>1);
    };
    const zoomAt=(scale,x,y)=>{const c=center(),next=Math.max(1,Math.min(8,scale));paint({scale:next,x:x-c.x-(x-c.x-view.x)*next/view.scale,y:y-c.y-(y-c.y-view.y)*next/view.scale});};
    const down=event=>{
        if(event.target.closest('button')||event.button>0||pointers.size>=2)return;
        if(pointers.size){tap=null;suppressClickUntil=Date.now()+800;}else tap={id:event.pointerId,x:event.clientX,y:event.clientY,time:Date.now(),scale:view.scale,moved:false,image:event.target===image||event.target===viewer};
        pointers.set(event.pointerId,{x:event.clientX,y:event.clientY});if(event.pointerType!=='mouse'||view.scale>1)try{viewer.setPointerCapture(event.pointerId);}catch{}begin();
    };
    const move=event=>{
        if(!pointers.has(event.pointerId))return;if(tap&&Math.hypot(event.clientX-tap.x,event.clientY-tap.y)>12)tap.moved=true;event.preventDefault();pointers.set(event.pointerId,{x:event.clientX,y:event.clientY});
        if(pointers.size===2){const p=pair(),c=center(),scale=Math.max(1,Math.min(8,gesture.scale*p.distance/Math.max(1,gesture.distance)));paint({scale,x:p.x-c.x-gesture.anchorX*scale,y:p.y-c.y-gesture.anchorY*scale});}
        else if(gesture?.view)paint({...gesture.view,x:gesture.view.x+event.clientX-gesture.x,y:gesture.view.y+event.clientY-gesture.y});
        viewer.dataset.dragging=String(view.scale>1);
    };
    const up=event=>{
        const start=tap;tap=null;pointers.delete(event.pointerId);begin();
        if(!start||start.id!==event.pointerId||event.type!=='pointerup')return;
        suppressClickUntil=Date.now()+800;
        const dx=event.clientX-start.x,dy=event.clientY-start.y;
        if(start.scale===1&&Math.abs(dx)>=60&&Math.abs(dx)>Math.abs(dy)*1.3){event.preventDefault();(dx<0?onNext:onPrevious)?.();}
        else if(onTap&&start.image&&!start.moved&&Math.hypot(dx,dy)<=12&&Date.now()-start.time<500){event.preventDefault();onTap();}
    };
    const cancel=()=>{suppressClickUntil=Date.now()+800;tap=null;pointers.clear();begin();};
    const lost=event=>{if(pointers.has(event.pointerId)){tap=null;pointers.delete(event.pointerId);begin();}};
    const click=event=>{if(!onTap||event.button>0||event.target!==image&&event.target!==viewer)return;event.preventDefault();event.stopPropagation();if(Date.now()>=suppressClickUntil)onTap();};
    const double=event=>{if(onTap||event.target.closest('button'))return;event.preventDefault();event.stopPropagation();zoomAt(view.scale>1?1:2,event.clientX,event.clientY);};
    const wheel=event=>{event.preventDefault();event.stopPropagation();const delta=event.deltaY*(event.deltaMode===1?16:event.deltaMode===2?dimensions().height:1);zoomAt(view.scale*Math.exp(-delta*.0015),event.clientX,event.clientY);};
    const key=event=>{
        const c=center();
        if(onTap&&['Enter',' '].includes(event.key)&&event.target===image){event.preventDefault();event.stopPropagation();onTap();}
        else if(view.scale===1&&['ArrowLeft','ArrowRight'].includes(event.key)&&(onPrevious||onNext)){event.preventDefault();event.stopPropagation();(event.key==='ArrowLeft'?onPrevious:onNext)?.();}
        else if(['+','=','-','0'].includes(event.key)){event.preventDefault();event.stopPropagation();zoomAt(event.key==='0'?1:view.scale*(event.key==='-'?.8:1.25),c.x,c.y);}
        else if(view.scale>1&&['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)){event.preventDefault();event.stopPropagation();paint({...view,x:view.x+(event.key==='ArrowLeft'?40:event.key==='ArrowRight'?-40:0),y:view.y+(event.key==='ArrowUp'?40:event.key==='ArrowDown'?-40:0)});}
    };
    reset.onclick=()=>paint({scale:1,x:0,y:0});
    const resize=()=>{if(viewer.isConnected)paint(view);},observer=new ResizeObserver(resize);observer.observe(viewer);image.addEventListener('load',resize);
    const handlers={pointerdown:down,pointermove:move,pointerup:up,pointercancel:cancel,lostpointercapture:lost,click,dblclick:double,wheel,keydown:key};
    for(const [name,handler] of Object.entries(handlers))viewer.addEventListener(name,handler,{passive:false});
    paint(view);
    return ()=>{observer.disconnect();image.removeEventListener('load',resize);for(const [name,handler] of Object.entries(handlers))viewer.removeEventListener(name,handler);pointers.clear();reset.remove();};
}
