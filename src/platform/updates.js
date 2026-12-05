export function createExtensionUpdater({ moduleURL, getGlobal = () => false, getHeaders, fetchImpl = fetch, now = Date.now }) {
    const path = new URL(moduleURL).pathname.split('/third-party/')[1];
    let name = '';
    if (path) {
        try {
            name = decodeURIComponent(path.split('/')[0]);
        } catch {
            name = '';
        }
    }
    if (!name || /[\\/]/.test(name) || name === '.' || name === '..') {
        throw Error('无法识别当前插件安装目录');
    }

    let cached = null;
    let checkedAt = 0;
    let pending = null;
    let pendingInstall = null;
    let installed = false;
    let epoch = 0;

    const request = async endpoint => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(Object.assign(Error('请求超时'), { name: 'TimeoutError' })), 60000);
        let response;
        try {
            response = await fetchImpl('/api/extensions/' + endpoint, {
                method: 'POST',
                headers: getHeaders(),
                body: JSON.stringify({ extensionName: name, global: getGlobal('third-party/' + name) === true }),
                signal: controller.signal,
            });
        } finally {
            clearTimeout(timer);
        }
        if (!response.ok) {
            throw Error(`插件${endpoint === 'version' ? '检查' : '更新'}失败：HTTP ${response.status}。请检查酒馆服务器网络或插件管理权限。`);
        }
        const data = await response.json();
        if (typeof data?.isUpToDate !== 'boolean') {
            throw Error('酒馆返回了无效的更新信息');
        }
        return data;
    };

    return {
        check(force = false) {
            if (pending) return pending;
            if (!force && cached && now() - checkedAt < 600000) {
                return Promise.resolve(cached);
            }
            const generation = epoch;
            pending = request('version')
                .then(data => {
                    const snapshot = { ...data, needsReload: installed };
                    if (generation === epoch) {
                        cached = snapshot;
                        checkedAt = now();
                    }
                    return snapshot;
                })
                .finally(() => {
                    pending = null;
                });
            return pending;
        },
        install() {
            if (pendingInstall) return pendingInstall;
            pendingInstall = request('update')
                .then(result => {
                    installed = true;
                    cached = null;
                    epoch++;
                    return result;
                })
                .finally(() => {
                    pendingInstall = null;
                });
            return pendingInstall;
        },
    };
}
