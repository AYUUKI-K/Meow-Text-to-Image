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

export function protectedImagePaths({ profiles = [], favorites = [], base } = {}) {
    const urls = [
        ...profiles.map(profile => profile?.preview?.url),
        ...favorites.flatMap(item => (Array.isArray(item?.images) ? item.images : [])),
    ];
    const paths = new Set();
    for (const url of urls) {
        if (!url) continue;
        try {
            paths.add(localImagePath(url, base));
        } catch {
            // Preserve protection across origin/host switches (e.g. LAN IP -> localhost).
            const fallback = canonicalLocalImagePath(url, base);
            if (fallback) paths.add(fallback);
        }
    }
    return paths;
}

export function isProtectedHistoryImage(image, { profiles = [], favorites = [], base } = {}) {
    if (isReservedSampleOrFavorite(image)) return true;
    try {
        return protectedImagePaths({ profiles, favorites, base }).has(localImagePath(image.url, base));
    } catch {
        const fallback = canonicalLocalImagePath(image?.url, base);
        if (!fallback) return true;
        return protectedImagePaths({ profiles, favorites, base }).has(fallback);
    }
}

export function planHistoryCleanup(images, { days, now = Date.now(), profiles = [], favorites = [], base } = {}) {
    if (![1, 3, 7].includes(days) || !Number.isFinite(now)) {
        throw Error('请选择 1、3 或 7 天');
    }
    const cutoff = now - days * 86400000;
    const protectedPaths = protectedImagePaths({ profiles, favorites, base });
    const eligible = [];
    const protectedImages = [];
    for (const image of images) {
        const time = imageTimestamp(image.name);
        if (time === null || time >= cutoff) continue;
        let protectedImage = isReservedSampleOrFavorite(image);
        if (!protectedImage) {
            try {
                protectedImage = protectedPaths.has(localImagePath(image.url, base));
            } catch {
                const fallback = canonicalLocalImagePath(image.url, base);
                protectedImage = fallback ? protectedPaths.has(fallback) : true;
            }
        }
        (protectedImage ? protectedImages : eligible).push(image);
    }
    return { days, cutoff, images: eligible, protectedCount: protectedImages.length };
}
