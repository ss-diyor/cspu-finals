const SAFE_AVATAR_DATA_URI_RE = /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/;
const MAX_AVATAR_DATA_URI_LEN = 24000;
const MAX_RAW_FILE_BYTES = 15 * 1024 * 1024;

/**
 * Validates that an avatar URL is a strict, safe, compact raster data URI.
 * Blocks SVG/HTML/JS/external URLs so untrusted player inputs can never execute scripts or track viewers.
 */
export function isSafeAvatarUrl(url?: string | null): url is string {
  if (typeof url !== 'string') return false;
  if (url.length === 0 || url.length > MAX_AVATAR_DATA_URI_LEN) return false;
  return SAFE_AVATAR_DATA_URI_RE.test(url);
}

interface DecodedImage {
  width: number;
  height: number;
  draw: (ctx: CanvasRenderingContext2D, sx: number, sy: number, sw: number, sh: number, size: number) => void;
  cleanup: () => void;
}

async function decodeImageFile(file: File): Promise<DecodedImage> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        width: bitmap.width,
        height: bitmap.height,
        draw: (ctx, sx, sy, sw, sh, size) => {
          ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, size, size);
        },
        cleanup: () => bitmap.close(),
      };
    } catch {
      // Fall back to HTMLImageElement below for older mobile WebViews
    }
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('AVATAR_IMAGE_INVALID'));
      el.src = objectUrl;
    });
    return {
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      draw: (ctx, sx, sy, sw, sh, size) => {
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, size, size);
      },
      cleanup: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

function encodeCanvas(canvas: HTMLCanvasElement, quality: number): string {
  const webp = canvas.toDataURL('image/webp', quality);
  if (webp.startsWith('data:image/webp;base64,') && webp.length <= 18500) {
    return webp;
  }
  const jpeg = canvas.toDataURL('image/jpeg', quality);
  if (jpeg.startsWith('data:image/jpeg;base64,')) {
    return jpeg;
  }
  return webp;
}

/**
 * Center-crops and compresses any phone camera/gallery photo into a crisp
 * 1:1 circular-ready thumbnail (~4-9 KB WebP/JPEG data URI) directly on the device.
 */
export async function compressPlayerAvatarFile(file: File): Promise<string> {
  if (!file.type || !file.type.startsWith('image/')) {
    throw new Error('AVATAR_IMAGE_INVALID');
  }
  if (file.size > MAX_RAW_FILE_BYTES) {
    throw new Error('AVATAR_IMAGE_TOO_LARGE');
  }

  const decoded = await decodeImageFile(file);
  try {
    const { width, height } = decoded;
    if (width < 8 || height < 8) {
      throw new Error('AVATAR_IMAGE_INVALID');
    }

    const side = Math.min(width, height);
    const sx = Math.floor((width - side) / 2);
    const sy = Math.floor((height - side) / 2);

    const attempts: Array<{ size: number; quality: number }> = [
      { size: 128, quality: 0.78 },
      { size: 112, quality: 0.72 },
      { size: 96, quality: 0.66 },
      { size: 80, quality: 0.6 },
    ];

    for (const step of attempts) {
      const canvas = document.createElement('canvas');
      canvas.width = step.size;
      canvas.height = step.size;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('AVATAR_IMAGE_INVALID');
      }
      ctx.fillStyle = '#F6F5F0';
      ctx.fillRect(0, 0, step.size, step.size);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      decoded.draw(ctx, sx, sy, side, side, step.size);

      const dataUrl = encodeCanvas(canvas, step.quality);
      if (isSafeAvatarUrl(dataUrl) && dataUrl.length <= 19000) {
        return dataUrl;
      }
    }

    throw new Error('AVATAR_IMAGE_TOO_LARGE');
  } finally {
    decoded.cleanup();
  }
}
