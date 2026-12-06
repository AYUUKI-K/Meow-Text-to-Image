import { imageTimestamp } from '../core/core.js';
import { canonicalLocalImagePath, localImagePath } from './image-archives.js';

function isReservedSampleOrFavorite(image) {
    if (/^(?:sample|favorite)-/i.test(image?.name || '')) return true;
    return Boolean(
        image?.folder
            ?.split('/')
            .some(segment => segment.toLowerCase() === 'miao-nai-favorites'),
    );
}

function historyImagePath(url, base) {
    if (!url) return null;
    try {
        return localImagePath(url, base);
    } catch {
        // Preserve protection when the same installation is opened on another host.
        return canonicalLocalImagePath(url, base);
    }
}

function cleanupCandidatePath(image, base) {
    return isReservedSampleOrFavorite(image) ? null : historyImagePath(image?.url, base);
}

export function protectedImagePaths({ profiles = [], favorites = [], base } = {}) {
    const urls = [
        ...profiles.map(profile => profile?.preview?.url),
        ...favorites.flatMap(item => (Array.isArray(item?.images) ? item.images : [])),
    ];
    const paths = new Set();
    for (const url of urls) {
        const path = historyImagePath(url, base);
        if (path) paths.add(path);
    }
    return paths;
}

export function isProtectedHistoryImage(image, options = {}) {
    const path = cleanupCandidatePath(image, options.base);
    return !path || protectedImagePaths(options).has(path);
}

export function planHistoryCleanup(images, { days, now = Date.now(), profiles = [], favorites = [], base } = {}) {
    if (![1, 3, 7].includes(days) || !Number.isFinite(now)) {
        throw Error('请选择 1、3 或 7 天');
    }
    const cutoff = now - days * 86400000;
    const protectedPaths = protectedImagePaths({ profiles, favorites, base });
    const eligible = [];
    let protectedCount = 0;
    for (const image of images) {
        const time = imageTimestamp(image.name);
        if (time === null || time >= cutoff) continue;
        const path = cleanupCandidatePath(image, base);
        if (!path || protectedPaths.has(path)) protectedCount++;
        else eligible.push(image);
    }
    return { days, cutoff, images: eligible, protectedCount };
}
