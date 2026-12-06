// Key material never enters extension settings or uploaded Vibe files.
export function createKeyVault(scope, { indexedDBImpl = globalThis.indexedDB, tabStorage } = {}) {
    let sessionKey = '';
    const tabKey = 'miao-nai:tab-key:' + scope;

    const readTab = () => {
        try {
            return tabStorage?.().getItem(tabKey) || '';
        } catch {
            return '';
        }
    };

    function writeTab(value, confirmRemoval = false) {
        if (!tabStorage) return;
        try {
            const storage = tabStorage();
            if (value) storage.setItem(tabKey, value);
            else storage.removeItem(tabKey);
        } catch {
            if (value) {
                throw Error('无法把 Key 保存到当前标签页，请改为「此设备」');
            }
            if (confirmRemoval) throw Error('无法确认已清除当前标签页保存的 Key，请检查浏览器存储权限');
        }
    }

    const openDB = () => new Promise((resolve, reject) => {
        if (!indexedDBImpl) {
            reject(Error('此浏览器不支持记住 Key，请取消勾选「在此设备记住」'));
            return;
        }
        try {
            const request = indexedDBImpl.open('miao-nai-direct-key', 1);
            request.onupgradeneeded = () => {
                if (!request.result.objectStoreNames?.contains('keys')) {
                    request.result.createObjectStore('keys');
                }
            };
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error || Error('浏览器拒绝访问本地存储'));
        } catch (error) {
            reject(error);
        }
    });

    const operation = async (mode, run) => {
        const db = await openDB();
        try {
            return await new Promise((resolve, reject) => {
                const tx = db.transaction('keys', mode);
                const request = run(tx.objectStore('keys'));
                let value;
                request.onsuccess = () => {
                    value = request.result;
                };
                tx.oncomplete = () => resolve(value);
                tx.onerror = () => reject(tx.error);
                tx.onabort = () => reject(tx.error || Error('Key 保存中断'));
            });
        } finally {
            db.close();
        }
    };

    const readPersistentSafe = async () => {
        if (!indexedDBImpl) return '';
        try {
            return (await operation('readonly', store => store.get(scope))) || '';
        } catch {
            return '';
        }
    };

    const forgetPersistent = async () => {
        if (!indexedDBImpl) return;
        await operation('readwrite', store => store.delete(scope));
    };

    const get = async () => {
        sessionKey ||= readTab();
        if (sessionKey) return sessionKey;
        sessionKey = await readPersistentSafe();
        return sessionKey;
    };

    async function set(value, remember = false) {
        if (remember) {
            if (value) {
                await operation('readwrite', store => store.put(value, scope));
            } else {
                await forgetPersistent();
            }
            writeTab('');
        } else {
            writeTab(value);
            try {
                await forgetPersistent();
            } catch {
                // Non-persistent storage must succeed even when IndexedDB is unavailable.
            }
        }
        sessionKey = value;
    }

    return {
        get,
        set,
        async remember(remember) {
            const key = await get();
            if (key || !remember) {
                await set(key, remember);
            }
            return Boolean(key);
        },
        async status() {
            const key = await get();
            const stored = await readPersistentSafe();
            return { available: !!key, persistent: !!key && stored === key };
        },
        forgetPersistent,
        async clear() {
            sessionKey = '';
            try {
                writeTab('', true);
            } finally {
                try {
                    await forgetPersistent();
                } catch (cause) {
                    throw Error('无法确认已清除设备保存的 Key，请检查浏览器存储权限后重试', { cause });
                }
            }
        },
    };
}

// An empty/masked input means save the actual current key again, never a no-op.
export async function saveCurrentKey({ input, vault, settings, writeServerKey, fingerprint, save }) {
    const supplied = String(input || '').trim();
    const key = supplied || await vault.get();
    if (!key) {
        throw Error('酒馆端保存过 Key，但当前浏览器没有可用的 Vibe Key。请补填一次并保存，圆点只是状态提示，不能还原 Key。');
    }
    const hash = await fingerprint(key);
    if (!supplied && settings.keyHash && settings.keyHash !== hash) {
        throw Error('本设备 Key 与酒馆当前 Key 不匹配，请重新填写');
    }
    const result = await writeServerKey(key);
    if (result === null) {
        throw Error('酒馆未能保存 Key，请检查连接或权限后重试');
    }
    const previousHash = settings.keyHash;
    const previousRevision = settings.connectionRevision;
    try {
        await vault.set(key, !!settings.rememberDirectKey);
    } catch (error) {
        settings.keyHash = previousHash;
        settings.connectionRevision = previousRevision;
        throw error;
    }
    if (previousHash !== hash) {
        settings.connectionRevision = (settings.connectionRevision || 0) + 1;
    }
    settings.keyHash = hash;
    save();
}
