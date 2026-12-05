export function imageVersions(record) {
    if (!record) return [];
    if (record.versions?.length) return record.versions;
    if (!record.url) return [];
    return [{
        url: record.url,
        request: record.request,
        tagPrompt: record.tagPrompt,
        profileName: record.profileName,
        profileId: record.profileId,
        archive: record.archive,
        created: record.created,
        deleted: record.deleted || false,
    }];
}

export function appendImageVersion(record, image) {
    const versions = [...imageVersions(record), image];
    return {
        ...image,
        versions,
        selected: versions.length - 1,
        ...(record?.collapsed === true ? { collapsed: true } : {}),
    };
}

function clampSelected(value, length) {
    const numeric = Number(value);
    const index = Number.isInteger(numeric) ? numeric : length - 1;
    return Math.max(0, Math.min(index, length - 1));
}

export function selectImageVersion(record, offset) {
    const versions = imageVersions(record);
    if (!versions.some(v => v.url && !v.deleted)) return null;
    let selected = clampSelected(record.selected, versions.length);
    const step = offset < 0 ? -1 : 1;
    for (let i = 0; i < versions.length; i++) {
        selected = (selected + step + versions.length) % versions.length;
        if (versions[selected].url && !versions[selected].deleted) break;
    }
    const item = versions[selected];
    Object.assign(record, {
        versions,
        selected,
        url: item.url,
        request: item.request,
        tagPrompt: item.tagPrompt,
        profileName: item.profileName,
        profileId: item.profileId,
        archive: item.archive,
        created: item.created,
        deleted: false,
    });
    return item;
}

const imagePath = url => {
    try {
        return decodeURIComponent(new URL(url, 'https://miao.local').pathname).replace(/^\//, '');
    } catch {
        return String(url).replace(/^\//, '');
    }
};

export function markImageVersionsDeleted(record, urls) {
    const paths = new Set((urls || []).filter(Boolean).map(imagePath));
    const versions = imageVersions(record);
    let changed = false;
    for (const version of versions) {
        if (!version.deleted && version.url && paths.has(imagePath(version.url))) {
            version.deleted = true;
            changed = true;
        }
    }
    if (!changed) return false;
    record.versions = versions;
    const selected = clampSelected(record.selected, versions.length);
    record.selected = selected;
    if (versions[selected]?.deleted && !selectImageVersion(record, -1)) {
        record.deleted = true;
    }
    return true;
}
