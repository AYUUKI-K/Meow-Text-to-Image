import {validateEndpoint} from '../novelai/nai-connection.js';
import {hostFetch} from '../platform/host-fetch.js';

export const ASTRA_MODEL = 'gpt-6.3-astra';

// The saved URL is also the vault scope. Never rewrite it to migrate a model.
const official = url => url.origin === 'https://api.openai.com';
const chatModel = /^(?:chatgpt-4o-latest|gpt-(?:3\.5-turbo|4(?:o|\.\d+)?|[56](?:\.\d+)?)(?:-(?:mini|nano|turbo|preview|chat|latest|astra|sol|luna|terra|pro|16k|32k|\d{4}(?:-\d{2}-\d{2})?))*)$/i;

const resolveModel = (url, model) => official(url) && (!model || chatModel.test(model)) ? ASTRA_MODEL : model;

export function secondaryModel(address, value) {
    const model = typeof value === 'string' ? value.trim() : '';
    try { return resolveModel(secondaryChatURL(address), model); }
    catch { return model; } // Incomplete form input.
}

function checkedModel(url, value) {
    if (value != null && typeof value !== 'string') throw Error('副API 模型名须为文本');
    const model = resolveModel(url, value?.trim() ?? '');
    if (!model || model.length > 200 || /[\x00-\x1f\x7f]/.test(model)) throw Error('请填写有效的副API 模型名');
    return model;
}

export function secondaryChatURL(value) {
    const address = String(value ?? '').trim();
    validateEndpoint(address, {label: '副API 地址'});
    const url = new URL(address);
    if (url.hash || url.search) throw Error('副API 地址请使用不带查询参数或片段的 API 地址');
    const path = url.pathname.replace(/\/+$/, '');
    url.pathname = !path ? '/v1/chat/completions' : path.endsWith('/v1') ? path + '/chat/completions' : path;
    if (url.hostname.replace(/\.$/,'') === 'api.openai.com' && !official(url)) throw Error('OpenAI 官方地址必须使用 HTTPS 默认端口');
    if (official(url) && !['/v1/chat/completions', '/v1/responses'].includes(url.pathname)) {
        throw Error('OpenAI 副API 请填写 https://api.openai.com/v1');
    }
    return url;
}

export function secondaryConnection(values) {
    const url = secondaryChatURL(values.url);
    const model = checkedModel(url, values.model);
    return {url: url.href, model, remember: values.remember === true};
}

export async function requestSecondaryModels(chatURL, key, {fetchImpl = fetch} = {}) {
    const url = secondaryChatURL(chatURL);
    const suffix = ['/chat/completions', '/responses'].find(path => url.pathname.endsWith(path));
    if (!suffix) throw Error('当前副API 路径无法推导模型列表地址，请手动填写模型名');
    if (!key) throw Error('请先填写副API Key');
    url.pathname = url.pathname.slice(0, -suffix.length) + '/models';
    let result;
    try {
        result = await hostFetch(url.href, {
            method: 'GET', headers: {Authorization: 'Bearer ' + key},
            credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
        }, {
            timeoutMs: 12000,
            fetchImpl: async (address, options) => {
                const response = await fetchImpl(address, options);
                return {status: response.status, ok: response.ok, data: response.ok ? await response.json().catch(() => null) : null};
            },
        });
    } catch { throw Error('副API 模型列表连接失败或超时，请检查地址、网络和跨域设置'); }
    const {status, ok, data} = result;
    if (status === 401 || status === 403) throw Error(`副API 拒绝读取模型列表（HTTP ${status}），请检查 Key 和权限`);
    if (status === 404 || status === 405) throw Error(`副API 未提供模型列表（HTTP ${status}），可以手动填写模型名`);
    if (!ok) throw Error(`获取副API 模型失败（HTTP ${status}）`);
    if (!Array.isArray(data?.data)) throw Error('副API 返回的模型列表格式无法识别，可以手动填写模型名');
    const models = new Set();
    for (const item of data.data) {
        const id = typeof item?.id === 'string' ? item.id.trim() : '';
        if (id && id.length <= 200) models.add(id);
    }
    if (!models.size) throw Error('副API 没有返回可用的模型，请检查账号权限或手动填写模型名');
    if (!official(url)) return [...models];
    const available = [...models].filter(id => resolveModel(url, id) === id);
    if (!available.length) throw Error('当前账号的模型列表未提供 ' + ASTRA_MODEL);
    return available.sort((a,b) => Number(b === ASTRA_MODEL) - Number(a === ASTRA_MODEL));
}

function responseText(result) {
    if (result?.status === 'incomplete') throw Error('副API 输出未完成，请检查模型输出限制');
    if (result?.status !== 'completed' || !Array.isArray(result.output)) throw Error('副API 未返回完整的 Responses 结果');
    const replies = result.output.filter(item => item?.type === 'message' && item.role === 'assistant');
    if (replies.some(item => item.status && item.status !== 'completed')) throw Error('副API 输出未完成');
    const parts = replies.flatMap(item => Array.isArray(item.content) ? item.content : []);
    if (parts.some(item => item?.type === 'refusal')) throw Error('副API 拒绝生成提示词');
    return parts.filter(item => item?.type === 'output_text' && typeof item.text === 'string')
        .map(item => item.text).join('\n');
}

function chatText(result) {
    const choice = result?.choices?.[0];
    if (choice?.message?.role && choice.message.role !== 'assistant') throw Error('副API 返回了错误的消息角色');
    if (choice?.finish_reason === 'length') throw Error('副API 输出被截断，请检查模型输出长度限制');
    if (choice?.message?.refusal || choice?.finish_reason === 'content_filter') throw Error('副API 拒绝生成提示词');
    if (choice?.finish_reason && choice.finish_reason !== 'stop') throw Error('副API 未正常完成文本输出');
    const content = choice?.message?.content;
    return Array.isArray(content) ? content.filter(part => part?.type === 'text' && typeof part.text === 'string').map(part => part.text).join('\n') : content;
}

export async function requestSecondaryText(connection, key, messages, {signal, fetchImpl = fetch, onPrepared} = {}) {
    const url = secondaryChatURL(connection.url);
    const model = checkedModel(url, connection.model);
    if (!key?.trim()) throw Error('请填写副API Key');
    if (!messages.length || messages.some(m => !['system','user','assistant'].includes(m.role) || typeof m.content !== 'string')) {
        throw Error('副API 预设消息格式无效');
    }
    if (messages.reduce((length, message) => length + message.content.length, 0) > 160000) throw Error('副API 展开后的请求内容过长');
    if (official(url) && model === ASTRA_MODEL) url.pathname = '/v1/responses';
    const responses = url.pathname.endsWith('/responses');
    const payload = responses ? {model, input:messages, store:false, stream:false} : {model, messages, stream:false};
    const body = JSON.stringify(payload);
    signal?.throwIfAborted();
    onPrepared?.(messages);
    signal?.throwIfAborted();
    let response, result;
    try {
        response = await fetchImpl(url.href, {
            method: 'POST', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', signal,
            headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + key},
            body,
        });
    } catch {
        if (signal?.aborted) throw signal.reason;
        throw Error('副API 连接失败，请检查网络及服务端跨域设置');
    }
    if (!response.ok) throw Error(`副API 请求失败（HTTP ${response.status}）`);
    try { result = await response.json(); }
    catch {
        if (signal?.aborted) throw signal.reason;
        throw Error('副API 未返回有效的 JSON');
    }
    signal?.throwIfAborted();
    const text = responses ? responseText(result) : chatText(result);
    if (typeof text !== 'string' || !text.trim()) throw Error('副API 未返回可见的绘图提示词');
    if (text.length > 100000) throw Error('副API 返回的绘图提示词过长');
    return text;
}
