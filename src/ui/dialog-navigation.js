const backHandlers=new WeakMap();

// Dialogs can unmount in a different order than they opened.
export function registerDialogBack(win,handler){
    let stack=backHandlers.get(win);
    if(!stack){
        const hostBack=win.__TAURITAVERN_HANDLE_BACK__;
        const handlers=new Set();
        const dispatch=()=>{
            for(const entry of [...handlers].reverse()){
                if(handlers.has(entry)&&entry.handler())return true;
            }
            return hostBack?.call(win);
        };
        stack={handlers,dispatch,hostBack};
        backHandlers.set(win,stack);
        win.__TAURITAVERN_HANDLE_BACK__=dispatch;
    }
    const entry={handler};
    stack.handlers.add(entry);
    return ()=>{
        if(!stack.handlers.delete(entry)||stack.handlers.size)return;
        backHandlers.delete(win);
        if(win.__TAURITAVERN_HANDLE_BACK__===stack.dispatch)win.__TAURITAVERN_HANDLE_BACK__=stack.hostBack;
    };
}

const focusable='button,a[href],input,select,textarea,details > summary:first-of-type,[tabindex]';
const focusOrder=element=>element.tabIndex>0?element.tabIndex:Number.MAX_SAFE_INTEGER;

export function keepDialogTabFocus(event,container,{modal=false}={}){
    if(event.key!=='Tab'||event.defaultPrevented)return;
    const doc=container.ownerDocument,active=doc.activeElement;
    if(!modal&&!container.contains(active))return;
    const items=[...container.querySelectorAll(focusable)].filter(element=>
        (element.tabIndex>=0||element.matches('summary:not([tabindex])'))
        &&!element.matches(':disabled,input[type="hidden"]')
        &&!element.closest('[hidden],[inert]')
        &&element.getClientRects().length
        &&doc.defaultView.getComputedStyle(element).visibility==='visible'
    ).sort((a,b)=>focusOrder(a)-focusOrder(b));
    const first=items[0],last=items.at(-1);
    if(!first||!container.contains(active)||event.shiftKey&&(active===first||active===container)||!event.shiftKey&&active===last){
        event.preventDefault();
        (event.shiftKey?last:first)?.focus();
    }
}
