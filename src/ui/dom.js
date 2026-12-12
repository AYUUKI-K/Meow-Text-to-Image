import {bindButtonPress} from './button-press.js';

export function el(tag, text, cls) {
    const n = document.createElement(tag);
    if (text !== undefined) n.textContent = text;
    if (cls) n.className = cls;
    return n;
}

export function disclosure(parent, title) {
    const details = el('details', undefined, 'miao-disclosure');
    const content = el('div', undefined, 'miao-disclosure-body');
    details.append(el('summary', title), content);
    parent.append(details);
    return content;
}

export function createGripSVG(doc = document) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = doc.createElementNS(ns, 'svg');
    svg.setAttribute('class', 'miao-window-grip');
    svg.setAttribute('width', '18');
    svg.setAttribute('height', '20');
    svg.setAttribute('viewBox', '0 0 18 20');
    svg.setAttribute('fill', 'currentColor');
    svg.setAttribute('aria-hidden', 'true');
    for (const cx of [6, 12]) {
        for (const cy of [4, 10, 16]) {
            const c = doc.createElementNS(ns, 'circle');
            c.setAttribute('cx', String(cx));
            c.setAttribute('cy', String(cy));
            c.setAttribute('r', '1.5');
            svg.append(c);
        }
    }
    return svg;
}

export function createPanelHelpers(onError) {
    let fieldId = 0;
    const safe = fn => async (...args) => { try { await fn(...args); } catch (e) { onError(e); } };
    const section = (parent, title) => {
        const box = el('section', undefined, 'miao-section');
        box.append(el('h3', title));
        parent.append(box);
        return box;
    };
    const action = (parent, label, fn, primary = false) => {
        const b = el('button', label, `miao-button${primary ? ' miao-primary' : ''}`);
        b.type = 'button';
        const invoke = safe(async () => {
            if (b.disabled) return;
            b.disabled = true;
            try { await fn(); } finally { b.disabled = false; }
        });
        if (/^(删除|清理)/.test(label)) bindButtonPress(b, invoke);
        else b.onclick = invoke;
        parent.append(b);
        return b;
    };
    const field = (parent, label, value, change, {type = 'text', options, wide = false} = {}) => {
        const wrap = el('label', undefined, `miao-field${wide ? ' miao-wide' : ''}`);
        wrap.append(el('span', label));
        const control = el(options ? 'select' : type === 'textarea' ? 'textarea' : 'input');
        if (!options && type !== 'textarea') control.type = type;
        if (options) {
            for (const [optVal, text] of options) {
                const o = el('option', text);
                o.value = optVal;
                control.append(o);
            }
        }
        control.id = `miao-field-${++fieldId}`;
        wrap.htmlFor = control.id;
        control.value = value ?? '';
        if (type === 'number') { control.step = 'any'; control.inputMode = 'decimal'; }
        control.addEventListener(options ? 'change' : 'input', () => {
            try { change(type === 'number' ? Number(control.value) : control.value); } catch (e) { onError(e); }
        });
        wrap.append(control);
        parent.append(wrap);
        return control;
    };
    const switchRow = (parent, label, checked, onChange, {disabled = false, hidden = false, roleSwitch = false, ariaLabel} = {}) => {
        const row = el('label', undefined, 'miao-switch-row');
        row.hidden = hidden;
        const input = el('input');
        input.type = 'checkbox';
        if (roleSwitch) input.setAttribute('role', 'switch');
        if (ariaLabel) input.setAttribute('aria-label', ariaLabel);
        input.disabled = disabled;
        input.checked = Boolean(checked);
        input.onchange = () => onChange(input.checked, input);
        row.append(el('span', label), input);
        parent.append(row);
        return {row, input};
    };
    const showPreparedFile = (parent, result) => {
        parent.replaceChildren();
        parent.hidden = !result?.name;
        if (parent.hidden) return;
        const filename = field(parent, '文件名', result.name, () => {});
        filename.readOnly = true;
        filename.onclick = () => filename.select();
        const actions = el('div', undefined, 'miao-actions');
        parent.append(actions);
        if (result.share) action(actions, '分享文件', result.share, true);
        action(actions, '保存文件', result.save);
        action(actions, '复制文件名', result.copy);
        parent.scrollIntoView({block: 'nearest'});
    };
    return {node: el, safe, section, action, field, switchRow, showPreparedFile};
}
