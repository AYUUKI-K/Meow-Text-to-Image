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
    let timer;
    try {
        return await Promise.race([
            Promise.resolve().then(() => fetchImpl(url, { ...options, signal: controller.signal })),
            new Promise((_, reject) => {
                timer = setTimeout(() => {
                    const error = Object.assign(Error('酒馆请求超时，请刷新列表后确认结果'), { name: 'TimeoutError' });
                    reject(error);
                    controller.abort(error);
                }, timeoutMs);
            }),
        ]);
    } finally {
        clearTimeout(timer);
        external?.removeEventListener('abort', onAbort);
    }
}
