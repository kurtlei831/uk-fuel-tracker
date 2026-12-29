/**
 * Compresses a captured camera image / uploaded file into a clean JPEG data URL
 * sized safely for multi-device cloud sync while keeping dashboard gauges and UK receipts sharp.
 */
export async function compressImageFile(
  file: File,
  maxDimension = 1080,
  quality = 0.74
): Promise<string> {
  const dataUrl = await readFileAsDataUrl(file);
  const img = await loadImage(dataUrl);

  const { width, height } = img;
  let targetW = width;
  let targetH = height;

  if (width > maxDimension || height > maxDimension) {
    if (width >= height) {
      targetW = maxDimension;
      targetH = Math.round((height / width) * maxDimension);
    } else {
      targetH = maxDimension;
      targetW = Math.round((width / height) * maxDimension);
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return dataUrl;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, targetW, targetH);

  let out = canvas.toDataURL('image/jpeg', quality);
  // Guarantee size safely under document sync ceiling (700KB target)
  if (out.length > 700_000) {
    out = canvas.toDataURL('image/jpeg', 0.54);
  }
  if (out.length > 750_000) {
    const smallCanvas = document.createElement('canvas');
    smallCanvas.width = Math.round(targetW * 0.72);
    smallCanvas.height = Math.round(targetH * 0.72);
    const sctx = smallCanvas.getContext('2d');
    if (sctx) {
      sctx.drawImage(canvas, 0, 0, smallCanvas.width, smallCanvas.height);
      out = smallCanvas.toDataURL('image/jpeg', 0.55);
    }
  }
  return out;
}

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });
}

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load image'));
    img.src = src;
  });
}

/**
 * Preprocesses a receipt or dashboard image on an offscreen canvas (grayscale + contrast boost)
 * before feeding into Tesseract.js for noticeably higher UK thermal receipt accuracy.
 */
export async function preprocessImageForOcr(dataUrl: string): Promise<string> {
  const img = await loadImage(dataUrl);
  const maxDim = 1800;
  let w = img.width;
  let h = img.height;
  if (w > maxDim || h > maxDim) {
    const scale = maxDim / Math.max(w, h);
    w = Math.round(w * scale);
    h = Math.round(h * scale);
  }

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return dataUrl;

  ctx.drawImage(img, 0, 0, w, h);
  const imageData = ctx.getImageData(0, 0, w, h);
  const d = imageData.data;

  const contrast = 1.45;
  const intercept = 128 * (1 - contrast);

  for (let i = 0; i < d.length; i += 4) {
    const gray = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    const boosted = Math.max(0, Math.min(255, gray * contrast + intercept));
    d[i] = boosted;
    d[i + 1] = boosted;
    d[i + 2] = boosted;
  }

  ctx.putImageData(imageData, 0, 0);
  return canvas.toDataURL('image/png');
}
