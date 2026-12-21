const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB source limit

function loadImageFromFile(file: File): Promise<{ img: HTMLImageElement; revoke: () => void }> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ img, revoke: () => URL.revokeObjectURL(objectUrl) });
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not read the selected image file.'));
    };
    img.src = objectUrl;
  });
}

/**
 * Center-crops and compresses a user-selected image into a portrait data URL
 * strictly sized to fit inside Firestore document/subcollection limits.
 */
export async function compressAvatarImage(
  file: File,
  maxDimension = 384,
  maxDataUrlLength = 190000
): Promise<string> {
  if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
    throw new Error('Please upload a JPG, PNG, or WebP image.');
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error('Image is too large. Please pick a file under 10 MB.');
  }

  const { img, revoke } = await loadImageFromFile(file);
  try {
    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    if (!srcW || !srcH) {
      throw new Error('Invalid image dimensions.');
    }

    const side = Math.min(srcW, srcH);
    const sx = (srcW - side) / 2;
    // Slight upper bias preserves faces/heads for tall portraits
    const sy = Math.max(0, (srcH - side) * 0.2);

    const dimensions = [maxDimension, 320, 256, 192];
    const formats: Array<'image/webp' | 'image/jpeg'> = ['image/webp', 'image/jpeg'];
    const qualities = [0.84, 0.72, 0.6, 0.48];

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Image processing is not supported in this browser.');
    }

    for (const dim of dimensions) {
      canvas.width = dim;
      canvas.height = dim;
      ctx.clearRect(0, 0, dim, dim);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, sx, sy, side, side, 0, 0, dim, dim);

      for (const fmt of formats) {
        for (const quality of qualities) {
          const dataUrl = canvas.toDataURL(fmt, quality);
          if (
            dataUrl.startsWith(`data:${fmt};base64,`) &&
            dataUrl.length <= maxDataUrlLength
          ) {
            return dataUrl;
          }
        }
      }
    }

    throw new Error('Image could not be compressed small enough. Try a simpler photo.');
  } finally {
    revoke();
  }
}
