import { reportNAIFailure } from './nai-diagnostics.js';
import { generationTimeoutSeconds } from '../generation/generation-timeout.js';
import { prepareGeneration, sendPrepared } from '../generation/generation-lifecycle.js';
import { importVibeData, resolveVibes, vibeSummary, vibeModelKeys, stripImage } from '../vibe/vibe.js';
import { bytesToBase64, randomId } from '../platform/browser-crypto.js';
import { hostFetch } from '../platform/host-fetch.js';
import { checkedFetch, stageError, redactErrorText } from '../platform/request-errors.js';
import { varietyBoostSigma } from '../core/core.js';
import { connectionSnapshot, assertConnection } from './nai-connection.js';
import { parseNAIImage, payloadSecrets, requestSummary } from './nai-response.js';
import { characterParameters } from './character-prompts.js';

export const base64Bytes = bytesToBase64;

export function naiPayload(request, references = {}) {
    return {
        action: 'generate',
        input: request.prompt,
        model: request.model,
        parameters: {
            params_version: 3,
            width: request.width,
            height: request.height,
            steps: request.steps,
            scale: request.scale,
            seed: request.seed,
            sampler: request.sampler,
            noise_schedule: request.scheduler,
            n_samples: 1,
            negative_prompt: request.negative_prompt,
            qualityToggle: false,
            ucPreset: 0,
            sm: false,
            sm_dyn: false,
            dynamic_thresholding: false,
            legacy: false,
            legacy_v3_extend: false,
            add_original_image: false,
            controlnet_strength: 1,
            deliberate_euler_ancestral_bug: false,
            prefer_brownian: true,
            cfg_rescale: 0,
            uncond_scale: 1,
            skip_cfg_above_sigma: varietyBoostSigma(request),
            ...references,
            ...characterParameters(request),
        },
    };
}

export function createDirectClient({
    settings,
    save,
    getHeaders,
    getKey,
    unzipPNG,
    fetchImpl = fetch,
    onDiagnostic = () => {},
    runtime,
}) {
    settings.vibeLibrary ??= [];
    let importing = false;

    const filename = id => {
        if (!/^[a-f0-9-]{36}$/i.test(id || '')) {
            throw Error('无效 Vibe ID');
        }
        return `miao-vibe-${id}.json`;
    };
    const filePath = id => '/user/files/' + filename(id);

    const st = (endpoint, body) => checkedFetch(
        'vibe-file',
        '/api/files/' + endpoint,
        { method: 'POST', headers: getHeaders(), body: JSON.stringify(body) },
        { fetchImpl: (url, options) => hostFetch(url, options, { fetchImpl }) },
    );

    const read = async id => {
        if (!settings.vibeLibrary.some(item => item.id === id)) {
            throw Error('Vibe 已从列表删除');
        }
        const response = await checkedFetch(
            'vibe-file',
            filePath(id),
            { cache: 'no-store' },
            { fetchImpl: (url, options) => hostFetch(url, options, { fetchImpl }) },
        );
        const item = await response.json();
        if (item.id !== id) {
            throw Error('Vibe 文件标识不匹配');
        }
        return item;
    };

    const write = async item => {
        const data = bytesToBase64(new TextEncoder().encode(JSON.stringify(item)));
        const result = await (await st('upload', { name: filename(item.id), data })).json();
        if ('/' + String(result.path).replace(/^\//, '') !== filePath(item.id)) {
            throw Error('酒馆返回了意外的 Vibe 文件路径');
        }
        const summary = vibeSummary(item);
        const index = settings.vibeLibrary.findIndex(v => v.id === item.id);
        if (index < 0) settings.vibeLibrary.push(summary);
        else settings.vibeLibrary[index] = summary;
        save();
        return summary;
    };

    const prepareNAI = async (
        endpoint,
        body,
        { expectedKeyHash, connection = connectionSnapshot(settings), summary = '' } = {},
    ) => {
        connection = { ...connection };
        assertConnection(settings, connection);
        const custom = connection.naiConnection === 'custom';
        if (custom && connection.endpointError) {
            throw Error(connection.endpointError);
        }
        if (custom && endpoint === 'encode-vibe' && !connection.encodeEnabled) {
            throw Error(connection.encodeError || '自定义接口已禁用在线 Vibe 编码；仍可导入和使用已有编码的 Vibe 文件');
        }
        const url = custom
            ? (endpoint === 'encode-vibe' ? connection.resolvedEncodeURL : connection.resolvedGenerationURL)
            : 'https://image.novelai.net/ai/' + endpoint;
        if (custom && !url) {
            throw Error(endpoint === 'encode-vibe' ? '自定义接口未配置有效的 Vibe 编码地址' : '请先设置有效的自定义生图 URL');
        }
        const key = await getKey(expectedKeyHash, connection);
        if (!key) {
            throw Error('请先在「生成」页重新填写并保存当前连接的 API Key，用于当前浏览器直连');
        }
        const source = endpoint === 'encode-vibe' ? 'nai-encode' : 'nai-generation';
        const serialized = JSON.stringify(body);
        let cachedSecrets;
        const getSecrets = () => (cachedSecrets ??= [key, ...payloadSecrets(body)]);
        const options = {
            method: 'POST',
            credentials: 'omit',
            referrerPolicy: 'no-referrer',
            headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
            body: serialized,
        };
        let phase = 'prepared';
        let httpStatus;
        const onError = custom
            ? error => {
                error.message = redactErrorText(error.message, getSecrets());
                return reportNAIFailure(error, {
                    phase,
                    source,
                    protocol: new URL(url).protocol,
                    httpStatus,
                    runtime,
                    onDiagnostic,
                });
            }
            : undefined;

        return {
            source,
            get secrets() {
                return getSecrets();
            },
            onError,
            send: async signal => {
                assertConnection(settings, connection);
                phase = 'fetch';
                httpStatus = undefined;
                const response = await checkedFetch(
                    source,
                    url,
                    { ...options, signal, ...(custom ? { redirect: 'error' } : {}) },
                    {
                        fetchImpl,
                        secrets: getSecrets(),
                        custom,
                        summary: summary ? requestSummary(summary, getSecrets()) : '',
                    },
                );
                httpStatus = response.status;
                phase = 'body';
                try {
                    const bytes = await response.arrayBuffer();
                    phase = 'parse';
                    return bytes;
                } catch (error) {
                    const wrapped = stageError(source, error, getSecrets());
                    wrapped.status = response.status;
                    wrapped.message = wrapped.message.replace(
                        '（未取得 HTTP 响应）',
                        `（HTTP ${response.status}，响应正文读取失败）`,
                    );
                    if (custom) {
                        wrapped.responseStatus = response.status;
                        wrapped.responseBodyFailure = true;
                    }
                    throw wrapped;
                }
            },
        };
    };

    const prepareGenerate = async (request, scope = {}) => {
        scope = { ...scope, connection: { ...(scope.connection || connectionSnapshot(settings)) } };
        assertConnection(settings, scope.connection);
        request = structuredClone(request);
        if (!Array.isArray(request.vibes) || request.vibes.length > 4) {
            throw Error('Vibe 列表格式错误，本插件最多启用 4 个');
        }
        const library = [];
        for (const binding of request.vibes) {
            const item = await read(binding.id);
            library.push({ id: item.id, name: item.name, encodings: item.encodings });
        }
        const prepared = await prepareNAI(
            'generate-image',
            naiPayload(request, resolveVibes(request.model, request.vibes, library)),
            { ...scope, summary: request },
        );
        return {
            ...prepared,
            postprocess: bytes => parseNAIImage(bytes, { unzipPNG, secrets: prepared.secrets }),
        };
    };

    const prepareEncode = async ({ id, model, information }, scope = {}) => {
        const connection = scope.connection || connectionSnapshot(settings);
        assertConnection(settings, connection);
        if (connection.naiConnection === 'custom' && !connection.encodeEnabled) {
            throw Error(
                connection.endpointError ||
                connection.encodeError ||
                '自定义接口已禁用在线 Vibe 编码；仍可导入和使用已有编码的 Vibe 文件',
            );
        }
        information = Number(information);
        const modelKey = vibeModelKeys[model];
        if (!modelKey || !Number.isFinite(information) || information < 0 || information > 1) {
            throw Error('请选择 V4/V4.5 模型，信息提取量为 0～1');
        }
        const item = await read(id);
        const key = 'miao-' + information;
        if (item.encodings?.[modelKey]?.[key]) {
            return { cached: true, value: vibeSummary(item) };
        }
        if (!item.image) {
            throw Error('这个 Vibe 没有原图，无法重新编码');
        }
        const prepared = await prepareNAI(
            'encode-vibe',
            { image: item.image, model, information_extracted: information },
            { ...scope, connection },
        );
        return {
            ...prepared,
            postprocess: async bytes => {
                const encoding = bytesToBase64(new Uint8Array(bytes));
                if (!encoding) {
                    throw Error('NAI 未返回 Vibe 编码');
                }
                const latest = await read(id);
                latest.encodings ??= {};
                (latest.encodings[modelKey] ??= {})[key] = {
                    encoding,
                    params: { information_extracted: information },
                };
                return write(latest);
            },
        };
    };

    return {
        async list() {
            return structuredClone(settings.vibeLibrary);
        },
        async export(ids) {
            if (!Array.isArray(ids) || !ids.length || new Set(ids).size !== ids.length) {
                throw Error('请勾选要导出的 Vibe');
            }
            const items = [];
            for (const id of ids) {
                items.push(importVibeData(await read(id))[0]);
            }
            return items;
        },
        async import({ data, name, image }) {
            if (importing) {
                throw Error('已有 Vibe 正在导入，请等待完成后再试');
            }
            const items = image
                ? importVibeData({ name, image: stripImage(image), encodings: {} }, name)
                : importVibeData(data, name);
            if (settings.vibeLibrary.length + items.length > 128) {
                throw Error('最多保存 128 个 Vibe，请先清理列表');
            }
            const saved = [];
            importing = true;
            try {
                for (const item of items) {
                    item.id = randomId();
                    saved.push(await write(item));
                }
            } catch (error) {
                throw Error(`已导入 ${saved.length} / ${items.length} 个 Vibe，后续保存失败：${error.message}`);
            } finally {
                importing = false;
            }
            return saved;
        },
        async rename({ id, name }) {
            const item = await read(id);
            item.name = String(name ?? '').trim().slice(0, 100) || 'Vibe';
            return write(item);
        },
        async delete(id) {
            try {
                await st('delete', { path: filePath(id) });
            } catch (error) {
                if (error?.status !== 404) throw error;
            }
            settings.vibeLibrary = settings.vibeLibrary.filter(item => item.id !== id);
            save();
        },
        prepareGenerate,
        prepareEncode,
        async encode(body, scope = {}) {
            const prepared = await prepareGeneration(() => prepareEncode(body, scope), scope);
            if (prepared.cached) return prepared.value;
            return sendPrepared(prepared, { ...scope, timeoutMs: 180000 });
        },
        async generate(request, scope = {}) {
            const prepared = await prepareGeneration(() => prepareGenerate(request, scope), scope);
            return sendPrepared(prepared, {
                ...scope,
                timeoutMs: scope.timeoutMs ?? generationTimeoutSeconds(settings.generationTimeoutSeconds) * 1000,
            });
        },
    };
}
