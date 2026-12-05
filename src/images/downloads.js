import { checkedFetch } from '../platform/request-errors.js';
import { localImagePath } from './image-archives.js';

function downloadContext(windowImpl) {
    if (!windowImpl) return null;
    try {
        const top = windowImpl.top;
        if (top?.document?.body && top.URL?.createObjectURL) {
            return top;
        }
    } catch {
        // Cross-origin parents are outside this plugin's download scope.
    }
    return windowImpl;
}

export function downloadBrowserBlob(blob, name, { windowImpl = globalThis.window } = {}) {
    const context = downloadContext(windowImpl);
    const documentImpl = context.document;
    const urlAPI = context.URL;
    const url = urlAPI.createObjectURL(blob);
    const link = documentImpl.createElement('a');
    link.href = url;
    link.download = name;
    link.hidden = true;
    try {
        documentImpl.body.append(link);
        link.click();
    } finally {
        link.remove();
        context.setTimeout(() => urlAPI.revokeObjectURL(url), 60000);
    }
}

// Ordinary browsers can hand an existing PNG straight to their download manager.
// Keep this synchronous so the actual user click is not lost behind a fetch.
export function downloadLocalPNG(
    image,
    { base = globalThis.location?.href, documentImpl, windowImpl = globalThis.window } = {},
) {
    let url;
    try {
        const current = new URL(base);
        url = new URL(image.url, current);
        if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
            return false;
        }
        const path = localImagePath(url.href, current.href);
        if (!path.toLowerCase().endsWith('.png')) {
            return false;
        }
    } catch {
        return false;
    }
    documentImpl ??= downloadContext(windowImpl)?.document || globalThis.document;
    if (!documentImpl?.body) return false;
    const link = documentImpl.createElement('a');
    link.href = url.href;
    link.download = image.name || 'miao-image.png';
    link.hidden = true;
    documentImpl.body.append(link);
    try {
        link.click();
    } finally {
        link.remove();
    }
    return true;
}

export async function downloadImageSelection(images, { saveBlob, downloadURL, fetchImpl = fetch }) {
    if (!images.length) {
        throw Error('请先勾选图片');
    }
    for (const image of images) {
        if (downloadURL?.(image) === true) continue;
        let blob;
        try {
            const response = await checkedFetch('image-download', image.url, {}, { fetchImpl });
            blob = await response.blob();
        } catch (error) {
            error.message = image.name + ' · ' + error.message;
            throw error;
        }
        const result = await saveBlob(blob, image.name);
        if (result?.delivered === false) break;
    }
}
