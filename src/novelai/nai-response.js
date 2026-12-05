import { bytesToBase64 } from '../platform/browser-crypto.js';
import { loadJSZip } from '../images/image-export.js';
import { responseDetail, redactErrorText } from '../platform/request-errors.js';

const pngSignature = [137, 80, 78, 71, 13, 10, 26, 10];
const zipSignatures = [[80, 75, 3, 4], [80, 75, 5, 6], [80, 75, 7, 8]];
const MAX_NAI_PNG_BYTES = 50 * 1024 * 1024;
const startsWith = (bytes, signature) => signature.every((value, index) => bytes[index] === value);

function readZipEntryBounded(entry, limit = MAX_NAI_PNG_BYTES) {
    if (typeof entry.internalStream !== 'function') {
        return entry.async('uint8array');
    }
    return new Promise((resolve, reject) => {
        const chunks = [];
        let size = 0;
        let failed = false;
        const stream = entry.internalStream('uint8array');
        stream
            .on('data', chunk => {
                if (failed) return;
                size += chunk.length;
                if (size > limit) {
                    failed = true;
                    stream.pause?.();
                    reject(Error('生图接口返回的图片超过大小限制'));
                    return;
                }
                chunks.push(chunk);
            })
            .on('error', error => {
                if (!failed) {
                    failed = true;
                    reject(error);
                }
            })
            .on('end', () => {
                if (failed) return;
                const merged = new Uint8Array(size);
                let offset = 0;
                for (const chunk of chunks) {
                    merged.set(chunk, offset);
                    offset += chunk.length;
                }
                resolve(merged);
            })
            .resume();
    });
}

export async function unzipNAIPNG(bytes, { loadZip = loadJSZip } = {}) {
    const zip = await loadZip();
    const archive = await zip.loadAsync(bytes);
    const image = Object.values(archive.files).find(file => !file.dir && /\.png$/i.test(file.name));
    if (!image) {
        throw Error('NAI 返回结果中没有 PNG 图片');
    }
    let imageBytes;
    if (typeof image.internalStream === 'function') {
        const raw = await readZipEntryBounded(image, MAX_NAI_PNG_BYTES);
        imageBytes = raw instanceof Uint8Array ? raw : new Uint8Array(raw);
    } else {
        const b64 = await image.async('base64');
        if (typeof b64 !== 'string' || !b64) throw Error('NAI 返回结果中没有 PNG 图片');
        const bin = atob(b64);
        if (bin.length > MAX_NAI_PNG_BYTES) throw Error('生图接口返回的图片超过大小限制（50 MB）');
        imageBytes = Uint8Array.from(bin, ch => ch.charCodeAt(0));
    }
    if (!startsWith(imageBytes, pngSignature)) {
        throw Error('生图接口返回的 ZIP 内不是有效的 PNG 图片');
    }
    return bytesToBase64(imageBytes);
}

export const bytesBase64 = bytesToBase64;

// Called after the response/queue release boundary. Parse errors never retry.
export async function parseNAIImage(bytes, { unzipPNG, secrets = [] } = {}) {
    bytes = new Uint8Array(bytes);
    if (!bytes.length) {
        throw Error('生图接口返回空响应，未获得图片');
    }
    if (startsWith(bytes, pngSignature)) {
        return bytesToBase64(bytes);
    }
    if (zipSignatures.some(signature => startsWith(bytes, signature))) {
        try {
            return await unzipPNG(bytes);
        } catch (error) {
            if (error?.message?.includes('ZIP 组件加载失败') || error?.message?.includes('大小限制')) {
                throw error;
            }
            throw Error('生图接口返回的 ZIP 损坏或没有 PNG 图片');
        }
    }
    const text = new TextDecoder().decode(bytes.subarray(0, 4096)).trim();
    if (/^[\[{]/.test(text)) {
        const full = bytes.length <= 4096 ? text : new TextDecoder().decode(bytes.subarray(0, 65536)).trim();
        const detail = responseDetail(full, secrets);
        throw Error('生图接口返回 JSON，未获得图片' + (detail ? '：' + detail : ''));
    }
    if (/^</.test(text)) {
        throw Error('生图接口返回 HTML，未获得图片，请检查完整端点地址及站点说明');
    }
    throw Error('生图接口返回未知格式，预期为 PNG 或 ZIP');
}

export function payloadSecrets(body) {
    // Redact echoed prompts, source images and Vibe encodings as well as tokens.
    const values = [];
    const collect = value => {
        if (typeof value === 'string' && value.length >= 12) {
            values.push(value);
            const escaped = JSON.stringify(value).slice(1, -1);
            if (escaped !== value) values.push(escaped);
        } else if (Array.isArray(value)) {
            value.forEach(collect);
        } else if (value && typeof value === 'object') {
            Object.values(value).forEach(collect);
        }
    };
    collect(body.input);
    collect(body.image);
    for (const [name, value] of Object.entries(body.parameters || {})) {
        if (/prompt|image|encoding/i.test(name)) {
            collect(value);
        }
    }
    return [...new Set(values)].sort((a, b) => b.length - a.length);
}

export function requestSummary(request, secrets = []) {
    const numeric = value => (Number.isFinite(Number(value)) ? Number(value) : '?');
    const model = String(request.model || '未知').replace(/[\r\n\x00-\x1f]/g, '').slice(0, 80);
    return redactErrorText(
        `模型 ${model}；尺寸 ${numeric(request.width)}×${numeric(request.height)}；步数 ${numeric(request.steps)}；Vibe 数量 ${request.vibes?.length || 0}`,
        secrets,
    );
}
