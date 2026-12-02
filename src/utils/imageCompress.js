/**
 * Automatically compresses/resizes large image files on the client before upload
 * so uploads stay fast and do not hit reverse-proxy 413 Payload Too Large limits.
 *
 * @param {File} file - Original file selected or pasted by the user
 * @param {number} [maxBytes=870400] - Target max size in bytes (~850 KB)
 * @returns {Promise<File>} Compressed File or original File if no compression is needed/possible
 */
export async function compressImageIfNeeded(file, maxBytes = 850 * 1024) {
    if (!(file instanceof File)) return file;
    if (!file.type.startsWith('image/')) return file;
    if (file.type === 'image/svg+xml' || file.type === 'image/gif') return file;
    if (file.size <= maxBytes) return file;

    const objectUrl = URL.createObjectURL(file);
    try {
        const img = await new Promise((resolve, reject) => {
            const image = new Image();
            image.onload = () => resolve(image);
            image.onerror = reject;
            image.src = objectUrl;
        });

        const attempts = [
            { maxDim: 1920, quality: 0.85 },
            { maxDim: 1600, quality: 0.78 },
            { maxDim: 1280, quality: 0.68 },
            { maxDim: 1024, quality: 0.58 },
        ];

        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        if (!ctx) return file;

        let bestBlob = null;

        for (const { maxDim, quality } of attempts) {
            let { width, height } = img;
            if (width > maxDim || height > maxDim) {
                const ratio = Math.min(maxDim / width, maxDim / height);
                width = Math.max(1, Math.round(width * ratio));
                height = Math.max(1, Math.round(height * ratio));
            }

            canvas.width = width;
            canvas.height = height;
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, width, height);
            ctx.drawImage(img, 0, 0, width, height);

            const blob = await new Promise((resolve) =>
                canvas.toBlob(resolve, 'image/jpeg', quality)
            );
            if (!blob) continue;

            if (!bestBlob || blob.size < bestBlob.size) {
                bestBlob = blob;
            }
            if (blob.size <= maxBytes) {
                break;
            }
        }

        if (!bestBlob || bestBlob.size >= file.size) {
            return file;
        }

        const baseName = file.name.replace(/\.[^.]+$/, '') || 'image';
        return new File([bestBlob], `${baseName}.jpg`, {
            type: 'image/jpeg',
            lastModified: Date.now(),
        });
    } catch {
        return file;
    } finally {
        URL.revokeObjectURL(objectUrl);
    }
}
