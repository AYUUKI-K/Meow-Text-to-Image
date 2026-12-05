// SillyTavern reports success by event; TT also returns false on failure.
const queues = new WeakMap();

export async function persistHostSettings({ saveNow, source, event }) {
    const queue = queues.get(source || globalThis) || Promise.resolve();
    const run = async () => {
        let confirmed = false;
        const saved = () => {
            confirmed = true;
        };
        if (event && source) {
            source.on(event, saved);
        }
        try {
            const result = await saveNow();
            if (result === false || (!confirmed && result !== true)) {
                throw Error('保存失败，请重试');
            }
        } finally {
            if (event && source) {
                source.removeListener(event, saved);
            }
        }
    };
    const job = queue.then(run, run);
    queues.set(source || globalThis, job.catch(() => {}));
    return job;
}
