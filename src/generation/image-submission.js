import {assertConnection, usesDirectGeneration} from '../novelai/nai-connection.js';
import {checkedFetch} from '../platform/request-errors.js';
import {waitForGeneration} from './generation-delay.js';
import {prepareGeneration, sendPrepared} from './generation-lifecycle.js';
import {runGenerationTask} from './generation-options.js';
import {generationTimeoutSeconds} from './generation-timeout.js';

// Submit one image request. Callers own file storage and any chat or gallery write-back.
export function createImageSubmission({
    settings, isCurrentUser, isTT, getHeaders, prepareDirect, requestQueue, notices,
}) {
    return async function submitImage(request, scope, {canContinue = () => true, onStatus = () => {}} = {}) {
        const payload = structuredClone(request);
        const timeoutMs = generationTimeoutSeconds(scope.generationTimeoutSeconds) * 1000;
        const directRoute = usesDirectGeneration(scope, isTT(), payload.vibes, payload.characters);
        const valid = () => {
            if (!isCurrentUser()) throw Error('酒馆用户已切换，请刷新页面后重试');
            assertConnection(settings, scope);
            return canContinue();
        };

        onStatus('准备中');
        const prepared = await prepareGeneration(() => {
            if (directRoute) return prepareDirect(payload, {expectedKeyHash: scope.keyHash, connection: scope});
            const headers = getHeaders();
            const body = JSON.stringify(payload);
            return {
                source: 'tavern-generation',
                send: signal => checkedFetch('tavern-generation', '/api/novelai/generate-image', {
                    method: 'POST', headers, body, signal,
                }).then(response => response.text()),
                postprocess: raw => {
                    const data = raw.trim();
                    if (!data || data.startsWith('{') || data.startsWith('<')) throw Error('酒馆生图接口未返回有效图片');
                    return data;
                },
            };
        }, {canContinue: valid});

        const generate = async controls => {
            await waitForGeneration({canContinue: valid, onStatus});
            notices.info('正在生图', '喵喵文生图');
            return sendPrepared(prepared, {...controls, canContinue: valid, timeoutMs});
        };
        let notified = false;
        return runGenerationTask({
            scope, generate, canContinue: valid,
            onStatus: (status, error) => {
                onStatus(status);
                if (error && !notified) {
                    notified = true;
                    notices.info(`生图请求被明确拒绝（HTTP ${error.status}），等待本地自动重试`, '喵喵文生图');
                }
            },
            queueOptions: {
                requestJSON: requestQueue,
                generationTimeoutMs: timeoutMs,
                onReleaseError: () => notices.info('队列连接中断，占用将自动到期释放'),
            },
        });
    };
}
