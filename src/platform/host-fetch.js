// Some native bridges do not settle fetch on abort; race the response as well.
export async function hostFetch(url, options = {}, { fetchImpl = fetch, timeoutMs = 30000 } = {}) {
    const controller = new AbortController();
    const external = options.signal;
    const onAbort = () => controller.abort(external?.reason);
    if (external) {
        if (external.aborted) {
            throw external.reason ?? Object.assign(Error('Aborted'), { name: 'AbortError' });
        }
        external.addEventListener('abort', onAbort, { once: true });
    }
    const {signal} = controller;
    let onCancel;
    const cancelled = new Promise((_, reject) => {
        onCancel = () => reject(signal.reason);
        signal.addEventListener('abort', onCancel, {once:true});
    });
    const timer = setTimeout(() => {
        controller.abort(Object.assign(Error('酒馆请求超时，请刷新列表后确认结果'), {name:'TimeoutError'}));
    }, timeoutMs);
    try {
        return await Promise.race([
            cancelled,
            Promise.resolve().then(() => {
                if (signal.aborted) throw signal.reason;
                return fetchImpl(url, { ...options, signal });
            }),
        ]);
    } finally {
        clearTimeout(timer);
        signal.removeEventListener('abort', onCancel);
        external?.removeEventListener('abort', onAbort);
    }
}
