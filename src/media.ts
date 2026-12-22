// High-efficiency client-side photo & media optimization prior to PQ-E2EE encryption
// - Resizes photos proportionally (default 960px max edge, strips EXIF metadata via canvas re-encode)
// - Adaptively encodes WebP (with JPEG fallback) targeting <= 170 KB for ultra-fast encrypted delivery
// - Supports small audio/media clips up to 240 KB raw

import type { MediaPayload } from './types';

export type ImageOptimizeQuality = 'compact' | 'balanced';

const QUALITY_PROFILES: Record<
  ImageOptimizeQuality,
  { maxDim: number; targetBytes: number; qualities: number[] }
> = {
  compact: {
    maxDim: 640,
    targetBytes: 85 * 1024,
    qualities: [0.72, 0.58, 0.45, 0.34],
  },
  balanced: {
    maxDim: 960,
    targetBytes: 170 * 1024,
    qualities: [0.8, 0.68, 0.56, 0.44, 0.34],
  },
};

const MAX_AUDIO_BYTES = 240 * 1024; // ~240 KB raw -> ~325 KB encrypted JSON

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function dataUrlByteLength(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx < 0) return dataUrl.length;
  const b64 = dataUrl.slice(commaIdx + 1);
  return Math.floor((b64.length * 3) / 4);
}

function loadImageElement(file: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not decode this image file. Try a JPEG, PNG, WebP, or GIF image.'));
    };
    img.src = url;
  });
}

function encodeCanvasAdaptive(
  canvas: HTMLCanvasElement,
  targetBytes: number,
  qualities: number[]
): { dataUrl: string; mimeType: string; bytes: number } {
  // Check WebP support (produces ~30% smaller files than JPEG)
  const testWebp = canvas.toDataURL('image/webp', 0.7);
  const preferWebp = testWebp.startsWith('data:image/webp');
  const mimeType = preferWebp ? 'image/webp' : 'image/jpeg';

  let bestUrl = '';
  let bestBytes = Number.POSITIVE_INFINITY;

  for (const q of qualities) {
    const candidate = canvas.toDataURL(mimeType, q);
    const bytes = dataUrlByteLength(candidate);
    bestUrl = candidate;
    bestBytes = bytes;
    if (bytes <= targetBytes) {
      break;
    }
  }

  // Final hard cap fallback: downscale 70% if still over 220 KB
  if (bestBytes > 220 * 1024 && canvas.width > 320 && canvas.height > 320) {
    const smaller = document.createElement('canvas');
    smaller.width = Math.max(240, Math.round(canvas.width * 0.7));
    smaller.height = Math.max(180, Math.round(canvas.height * 0.7));
    const sctx = smaller.getContext('2d');
    if (sctx) {
      sctx.imageSmoothingEnabled = true;
      sctx.imageSmoothingQuality = 'high';
      sctx.drawImage(canvas, 0, 0, smaller.width, smaller.height);
      const smallerUrl = smaller.toDataURL(mimeType, 0.45);
      const smallerBytes = dataUrlByteLength(smallerUrl);
      if (smallerBytes < bestBytes) {
        bestUrl = smallerUrl;
        bestBytes = smallerBytes;
      }
    }
  }

  return { dataUrl: bestUrl, mimeType, bytes: bestBytes };
}

export async function optimizeMediaFile(
  file: File,
  mode: ImageOptimizeQuality = 'balanced',
  caption = ''
): Promise<MediaPayload> {
  if (file.type.startsWith('image/')) {
    if (file.size > 25 * 1024 * 1024) {
      throw new Error('Image is larger than 25 MB. Please choose a smaller photo.');
    }
    const img = await loadImageElement(file);
    const profile = QUALITY_PROFILES[mode];
    const scale = Math.min(1, profile.maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const targetW = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
    const targetH = Math.max(1, Math.round((img.naturalHeight || 1) * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser canvas unavailable for image optimization.');
    }
    // Fill white background only when exporting JPEG to avoid black alpha
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const encoded = encodeCanvasAdaptive(canvas, profile.targetBytes, profile.qualities);
    if (encoded.bytes > 280 * 1024) {
      throw new Error('Optimized image still exceeded the 280 KB encrypted message budget. Try Compact mode.');
    }

    return {
      mediaType: 'image',
      mimeType: encoded.mimeType,
      dataUrl: encoded.dataUrl,
      caption: Array.from(caption.trim()).slice(0, 240).join(''),
      width: targetW,
      height: targetH,
      originalBytes: file.size,
      optimizedBytes: encoded.bytes,
      fileName: file.name.slice(0, 80),
    };
  }

  if (file.type.startsWith('audio/')) {
    if (file.size > MAX_AUDIO_BYTES) {
      throw new Error(
        `Audio clip is ${formatBytes(file.size)} — max encrypted audio attachment is ${formatBytes(MAX_AUDIO_BYTES)}.`
      );
    }
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Failed to read audio file.'));
      reader.readAsDataURL(file);
    });
    return {
      mediaType: 'audio',
      mimeType: file.type || 'audio/mpeg',
      dataUrl,
      caption: Array.from(caption.trim()).slice(0, 240).join(''),
      originalBytes: file.size,
      optimizedBytes: file.size,
      fileName: file.name.slice(0, 80),
    };
  }

  throw new Error('Supported media: Photos (JPEG, PNG, WebP, GIF) and short Audio clips (up to 240 KB).');
}

export function encodeRetroCanvasSnapshot(
  canvas: HTMLCanvasElement,
  caption = 'Retro YaPoo! Cam Snapshot'
): MediaPayload {
  const encoded = encodeCanvasAdaptive(canvas, 80 * 1024, [0.76, 0.62, 0.5]);
  return {
    mediaType: 'image',
    mimeType: encoded.mimeType,
    dataUrl: encoded.dataUrl,
    caption: Array.from(caption.trim()).slice(0, 240).join(''),
    width: canvas.width,
    height: canvas.height,
    originalBytes: canvas.width * canvas.height * 4,
    optimizedBytes: encoded.bytes,
    fileName: `yapoo-cam-${Date.now()}.${encoded.mimeType === 'image/webp' ? 'webp' : 'jpg'}`,
  };
}

export function parseDecryptedMediaPayload(plaintextJson: string): MediaPayload | null {
  try {
    const parsed = JSON.parse(plaintextJson) as Partial<MediaPayload>;
    if (
      (parsed.mediaType === 'image' || parsed.mediaType === 'audio') &&
      typeof parsed.dataUrl === 'string' &&
      (parsed.dataUrl.startsWith('data:image/') || parsed.dataUrl.startsWith('data:audio/'))
    ) {
      return {
        mediaType: parsed.mediaType,
        mimeType: String(parsed.mimeType || ''),
        dataUrl: parsed.dataUrl,
        caption: String(parsed.caption || ''),
        width: typeof parsed.width === 'number' ? parsed.width : undefined,
        height: typeof parsed.height === 'number' ? parsed.height : undefined,
        originalBytes: typeof parsed.originalBytes === 'number' ? parsed.originalBytes : 0,
        optimizedBytes: typeof parsed.optimizedBytes === 'number' ? parsed.optimizedBytes : 0,
        fileName: typeof parsed.fileName === 'string' ? parsed.fileName : undefined,
      };
    }
  } catch {
    // not valid media JSON
  }
  return null;
}
