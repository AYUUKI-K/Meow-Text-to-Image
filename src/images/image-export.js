export async function loadJSZip() {
    if (!globalThis.JSZip) {
        await import('/lib/jszip.min.js');
    }
    if (!globalThis.JSZip) {
        throw Error('ZIP 组件加载失败，请刷新后重试');
    }
    return globalThis.JSZip;
}

export async function decodeImage(blob) {
    if (typeof createImageBitmap === 'function') {
        try {
            return await createImageBitmap(blob);
        } catch {
            // Fall back to HTMLImageElement when createImageBitmap rejects or lacks support.
        }
    }
    const url = URL.createObjectURL(blob);
    const image = new Image();
    try {
        return await new Promise((resolve, reject) => {
            image.onload = () => resolve(image);
            image.onerror = () => reject(Error('无法读取图片，请重新下载'));
            image.src = url;
        });
    } finally {
        URL.revokeObjectURL(url);
    }
}

export function blobBase64(blob) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(',')[1]);
        reader.onerror = () => reject(Error('图片读取失败'));
        reader.onabort = () => reject(Error('图片读取已取消'));
        reader.readAsDataURL(blob);
    });
}

export async function prepareImageExport(blob, name = 'miao-image.png', format = 'png') {
    if (format !== 'jpg') return { blob, name };
    const image = await decodeImage(blob);
    const canvas = document.createElement('canvas');
    try {
        canvas.width = image.naturalWidth || image.width;
        canvas.height = image.naturalHeight || image.height;
        if (!canvas.width || !canvas.height) {
            throw Error('图片尺寸无效，无法导出 JPG');
        }
        const context = canvas.getContext('2d');
        if (!context) {
            throw Error('浏览器无法转换 JPG');
        }
        context.fillStyle = '#fff';
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(image, 0, 0);
        const jpg = await new Promise((resolve, reject) => {
            canvas.toBlob(
                value => (value?.type === 'image/jpeg' ? resolve(value) : reject(Error('JPG 转换失败，请重试或选择 PNG'))),
                'image/jpeg',
                0.92,
            );
        });
        const base = String(name || '').replace(/\.(?:png|jpe?g|webp)$/i, '').trim() || 'miao-image';
        return { blob: jpg, name: base + '.jpg' };
    } finally {
        image.close?.();
        canvas.width = 0;
        canvas.height = 0;
    }
}
