import { checkedFetch, stageError, httpRequestError } from '../platform/request-errors.js';
import { queueConnectionError } from './queue-diagnostics.js';
import { sha256 } from '../platform/browser-crypto.js';
import { QUEUE_OPERATIONS, RELAY_ALLOWED_FIELDS } from '../../shared/queue-protocol.js';

const responseStatuses = new WeakMap();
const ALL_OPERATIONS = ['ping', ...QUEUE_OPERATIONS];
const TOKEN_OPERATIONS = ['complete', 'leave-queue', 'begin-generation', 'retry-generation', 'finish'];
const RELAY_PASSTHROUGH_FIELDS = RELAY_ALLOWED_FIELDS.filter(
    field => !['key_hash', 'user_id', 'task_id', 'release_proof'].includes(field),
);

const invalidResponse = (message, response) =>
    Object.assign(stageError('queue', Error(message)), {
        code: 'invalid-queue-response',
        status: responseStatuses.get(response),
    });

async function readJSON(url, options, { fetchImpl = fetch, timeoutMs = 15000 } = {}) {
    const controller = new AbortController();
    let timer;
    let receivedStatus;
    const pending = (async () => {
        const response = await checkedFetch('queue', url, { ...options, signal: controller.signal }, { fetchImpl });
        receivedStatus = response.status;
        let data;
        try {
            data = await response.json();
        } catch (error) {
            const type = ['SyntaxError', 'TypeError', 'TimeoutError', 'AbortError'].includes(error?.name)
                ? error.name
                : 'Error';
            throw Object.assign(
                invalidResponse('队列返回内容无效，请检查队列地址或代理（' + type + '）'),
                { status: response.status },
            );
        }
        if (!data || typeof data !== 'object' || Array.isArray(data)) {
            throw Object.assign(invalidResponse('队列返回内容无效，请检查队列地址或代理'), { status: response.status });
        }
        responseStatuses.set(data, response.status);
        return data;
    })();
    pending.catch(() => {});
    try {
        return await Promise.race([
            pending,
            new Promise((_, reject) => {
                timer = setTimeout(() => {
                    const error = stageError('queue', Object.assign(Error('timeout'), { name: 'TimeoutError' }));
                    if (receivedStatus) {
                        error.status = receivedStatus;
                        error.message = error.message.replace(
                            '未取得 HTTP 响应',
                            `HTTP ${receivedStatus}，响应正文读取超时`,
                        );
                    }
                    reject(error);
                    controller.abort();
                }, timeoutMs);
            }),
        ]);
    } finally {
        clearTimeout(timer);
    }
}

export function queueJSON(url, { method = 'GET', body } = {}, options = {}) {
    const request = { method, credentials: 'omit', referrerPolicy: 'no-referrer' };
    // JSON bytes with a CORS-safelisted media type avoid fragile OPTIONS requests.
    if (body !== undefined) {
        request.headers = { 'Content-Type': 'text/plain;charset=UTF-8' };
        request.body = JSON.stringify(body);
    }
    return readJSON(url, request, options);
}

// Ordinary ST already has /api/search/visit. It fetches a remote HTTPS resource
// using server-side network settings, without forwarding the user's credentials.
export function createQueueTransport({
    getHeaders = () => ({ 'Content-Type': 'application/json' }),
    allowRelay = () => true,
    fetchImpl = (...args) => fetch(...args),
    timeoutMs = 15000,
    now = Date.now,
} = {}) {
    const routes = new Map();

    const visit = async (url, timeout = timeoutMs) => {
        try {
            return await readJSON(
                '/api/search/visit',
                {
                    method: 'POST',
                    credentials: 'same-origin',
                    headers: { ...getHeaders(), 'Content-Type': 'application/json' },
                    body: JSON.stringify({ url, html: false }),
                },
                { fetchImpl, timeoutMs: timeout },
            );
        } catch (error) {
            error.relayUnavailable = true;
            throw error;
        }
    };

    const throughServer = async (root, op, body, timeout) => {
        if (op === 'ping') {
            const result = await visit(root + '/ping', timeout);
            if (result.ready !== true || result.relay !== 1) {
                throw invalidResponse('SillyTavern 服务端转接不可用，请联系管理员更新队列服务', result);
            }
            return result;
        }
        const input = { key_hash: body.key_hash, user_id: body.user_id, task_id: body.task_id };
        for (const field of RELAY_PASSTHROUGH_FIELDS) {
            if (body[field] !== undefined) input[field] = body[field];
        }
        // The raw lock token never enters a URL or the host's visited-URL log.
        if (
            body.lock_token &&
            (TOKEN_OPERATIONS.includes(op) || (op === 'my-turn' && body.generation_timeout_ms !== undefined))
        ) {
            input.release_proof = await sha256(body.lock_token + '\0release');
        }
        const relay = new URL(root + '/relay');
        relay.searchParams.set('op', op);
        relay.searchParams.set('data', JSON.stringify(input));
        const result = await visit(relay.href, timeout);
        if (
            !Number.isInteger(result.relay_status) ||
            result.relay_status < 200 ||
            result.relay_status > 599 ||
            !result.body ||
            typeof result.body !== 'object' ||
            Array.isArray(result.body)
        ) {
            throw invalidResponse('SillyTavern 服务端转接返回无效队列内容，请联系管理员更新队列服务', result);
        }
        if (result.relay_status >= 400) {
            throw httpRequestError({
                source: 'queue',
                status: result.relay_status,
                body: JSON.stringify(result.body),
            });
        }
        return result.body;
    };

    return async (url, options = {}, requestOptions = {}) => {
        const budget = Math.min(timeoutMs, requestOptions.timeoutMs ?? timeoutMs);
        const deadline = now() + budget;
        const remaining = () => Math.max(1, deadline - now());
        const target = new URL(url);
        const op = target.pathname.split('/').at(-1);
        const root = url.slice(0, url.lastIndexOf('/'));
        const validLocalHttp = target.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(target.hostname);
        if (
            !ALL_OPERATIONS.includes(op) ||
            target.username ||
            target.password ||
            target.search ||
            target.hash ||
            (target.protocol !== 'https:' && !validLocalHttp)
        ) {
            throw stageError('queue', Error('队列地址无效'));
        }
        const route = routes.get(root);
        if (allowRelay() && route?.relay) {
            try {
                return await throughServer(root, op, options.body, Math.max(1, (budget * 2) / 3));
            } catch (error) {
                if (!error.relayUnavailable && error.code !== 'invalid-queue-response') {
                    throw error;
                }
                let result;
                try {
                    result = await queueJSON(url, options, { fetchImpl, timeoutMs: remaining() });
                } catch (direct) {
                    direct.message = queueConnectionError(op, direct, error).message;
                    throw direct;
                }
                if (op === 'ping' && result.ready !== true) {
                    throw invalidResponse('队列未返回就绪状态，请检查地址', result);
                }
                routes.delete(root);
                return result;
            }
        }
        const directTimeout = allowRelay()
            ? Math.min(budget, 5000, Math.max(3000, Math.floor(budget / 2)))
            : budget;
        try {
            const result = await queueJSON(url, options, { fetchImpl, timeoutMs: directTimeout });
            if (op === 'ping' && result.ready !== true) {
                throw invalidResponse('队列未返回就绪状态，请检查地址', result);
            }
            return result;
        } catch (error) {
            const networkLike = ['TypeError', 'TimeoutError', 'AbortError'].includes(error.name);
            if (!allowRelay() || (!networkLike && error.code !== 'invalid-queue-response')) {
                throw error;
            }
            if (op !== 'ping' && route?.incompatibleUntil > now()) {
                throw queueConnectionError(op, error, route.incompatibility);
            }
            let ping;
            try {
                ping = await visit(root + '/ping', Math.min(5000, Math.max(1, remaining() / 2)));
            } catch (relay) {
                throw queueConnectionError(op, error, relay);
            }
            if (ping.ready !== true || ping.relay !== 1) {
                const incompatibility = invalidResponse('当前云端尚未支持转接，请联系管理员更新队列服务。', ping);
                routes.set(root, { incompatibleUntil: now() + 60000, incompatibility });
                throw queueConnectionError(op, error, incompatibility);
            }
            routes.set(root, { relay: true });
            if (op === 'ping') return ping;
            try {
                return await throughServer(root, op, options.body, remaining());
            } catch (relay) {
                const summary = queueConnectionError(op, error, relay);
                relay.message = summary.message;
                throw relay;
            }
        }
    };
}
