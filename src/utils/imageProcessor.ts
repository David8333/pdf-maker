import type {
  AutoRotateDirection,
  ClarityMode,
  EffectiveTransform,
  OrientationMode,
  PdfSettings,
  PhotoItem,
  RotationAngle,
} from '../types';
import { readImageDimensionsFast } from './imageHeader';

const THUMBNAIL_MAX_EDGE = 160;
const THUMBNAIL_QUALITY = 0.68;

// Single reused canvas nodes; explicitly set width=0, height=0 after each use so
// WebKit/iOS Safari and Blink immediately release GPU IOSurface backing stores.
let sharedThumbCanvas: HTMLCanvasElement | null = null;
let sharedExportCanvas: HTMLCanvasElement | null = null;

function getThumbCanvas(): HTMLCanvasElement {
  if (!sharedThumbCanvas) {
    sharedThumbCanvas = document.createElement('canvas');
  }
  return sharedThumbCanvas;
}

function getExportCanvas(): HTMLCanvasElement {
  if (!sharedExportCanvas) {
    sharedExportCanvas = document.createElement('canvas');
  }
  return sharedExportCanvas;
}

function resetCanvasBacking(canvas: HTMLCanvasElement): void {
  canvas.width = 0;
  canvas.height = 0;
}

export function releaseSharedCanvases(): void {
  if (sharedThumbCanvas) {
    resetCanvasBacking(sharedThumbCanvas);
    sharedThumbCanvas = null;
  }
  if (sharedExportCanvas) {
    resetCanvasBacking(sharedExportCanvas);
    sharedExportCanvas = null;
  }
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function normalizeRotation(deg: number): RotationAngle {
  const normalized = ((deg % 360) + 360) % 360;
  if (normalized === 90 || normalized === 180 || normalized === 270) {
    return normalized;
  }
  return 0;
}

export function getEffectiveTransform(
  naturalWidth: number,
  naturalHeight: number,
  manualRotation: RotationAngle,
  orientationMode: OrientationMode,
  autoRotateDirection: AutoRotateDirection
): EffectiveTransform {
  let baseAutoRotation: RotationAngle = 0;

  if (orientationMode === 'portrait' && naturalWidth > naturalHeight) {
    baseAutoRotation = autoRotateDirection;
  } else if (orientationMode === 'landscape' && naturalHeight > naturalWidth) {
    baseAutoRotation = autoRotateDirection;
  }

  const totalRotation = normalizeRotation(baseAutoRotation + manualRotation);
  const swapsAxes = totalRotation === 90 || totalRotation === 270;
  const outputWidth = swapsAxes ? naturalHeight : naturalWidth;
  const outputHeight = swapsAxes ? naturalWidth : naturalHeight;

  const outputOrientation: 'portrait' | 'landscape' | 'square' =
    outputWidth === outputHeight
      ? 'square'
      : outputHeight > outputWidth
        ? 'portrait'
        : 'landscape';

  const matchesTargetOrientation =
    orientationMode === 'original' ||
    outputOrientation === 'square' ||
    outputOrientation === orientationMode;

  return {
    baseAutoRotation,
    totalRotation,
    autoRotated: baseAutoRotation !== 0,
    outputWidth,
    outputHeight,
    outputOrientation,
    matchesTargetOrientation,
  };
}

const HEIC_EXT_RE = /\.(heic|heif)$/i;
const HEIC_MIME_RE = /^image\/(heic|heif)(-sequence)?$/i;

export function isHeicFile(file: File): boolean {
  return HEIC_EXT_RE.test(file.name) || (!!file.type && HEIC_MIME_RE.test(file.type));
}

let heicModulePromise: Promise<typeof import('heic-to')> | null = null;
function loadHeicModule() {
  if (!heicModulePromise) {
    heicModulePromise = import('heic-to');
  }
  return heicModulePromise;
}

async function decodeHeicWithWasm(
  file: File,
  options?: { resizeWidth?: number; resizeQuality?: 'pixelated' | 'low' | 'medium' | 'high' }
): Promise<{
  source: ImageBitmap | HTMLImageElement;
  width: number;
  height: number;
  cleanup: () => void;
}> {
  const { heicTo } = await loadHeicModule();

  // Prefer direct ImageBitmap output (skips intermediate JPEG re-encoding & cuts peak RAM)
  if (typeof createImageBitmap === 'function') {
    const bitmapOptions: ImageBitmapOptions = {};
    if (options?.resizeWidth && options.resizeWidth > 0) {
      bitmapOptions.resizeWidth = Math.round(options.resizeWidth);
      bitmapOptions.resizeQuality = options.resizeQuality || 'medium';
    }

    try {
      const bitmap = await heicTo({
        blob: file,
        type: 'bitmap',
        options: Object.keys(bitmapOptions).length > 0 ? bitmapOptions : undefined,
      });
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => {
          try {
            bitmap.close();
          } catch {
            // ignore
          }
        },
      };
    } catch {
      // Retry direct bitmap without resize options
      try {
        const bitmap = await heicTo({ blob: file, type: 'bitmap' });
        return {
          source: bitmap,
          width: bitmap.width,
          height: bitmap.height,
          cleanup: () => {
            try {
              bitmap.close();
            } catch {
              // ignore
            }
          },
        };
      } catch {
        // Fall through to JPEG Blob fallback below
      }
    }
  }

  // Fallback: convert HEIC -> JPEG Blob and decode via HTMLImageElement
  const jpegBlob = await heicTo({ blob: file, type: 'image/jpeg', quality: 0.92 });
  const url = URL.createObjectURL(jpegBlob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('無法解碼 HEIC/HEIF 圖片'));
      el.src = url;
    });
    return {
      source: img,
      width: img.naturalWidth,
      height: img.naturalHeight,
      cleanup: () => {
        img.src = '';
        URL.revokeObjectURL(url);
      },
    };
  } catch (err) {
    URL.revokeObjectURL(url);
    throw err;
  }
}

/**
 * Produces a browser-displayable Object URL for viewing the "original" image in the inspector.
 * For HEIC/HEIF on non-Safari browsers, decodes cleanly to a high-quality JPEG Blob on demand.
 */
export async function createOriginalDisplayUrl(file: File): Promise<string> {
  if (!isHeicFile(file)) {
    return URL.createObjectURL(file);
  }

  // Check if browser natively renders HEIC (e.g. Safari on macOS / iOS)
  const rawUrl = URL.createObjectURL(file);
  const canRenderNative = await new Promise<boolean>((resolve) => {
    const probe = new Image();
    probe.onload = () => resolve(probe.naturalWidth > 0);
    probe.onerror = () => resolve(false);
    probe.src = rawUrl;
  });

  if (canRenderNative) {
    return rawUrl;
  }
  URL.revokeObjectURL(rawUrl);

  const { heicTo } = await loadHeicModule();
  const jpegBlob = await heicTo({ blob: file, type: 'image/jpeg', quality: 0.94 });
  return URL.createObjectURL(jpegBlob);
}

/**
 * Decodes an image File with EXIF orientation automatically applied.
 * Supports JPG, PNG, WebP, BMP, GIF, AVIF, and HEIC/HEIF (native-first on Safari,
 * lazy WASM fallback via `heic-to` on Chrome/Edge/Firefox).
 */
export async function decodeImageSource(
  file: File,
  options?: { resizeWidth?: number; resizeQuality?: 'pixelated' | 'low' | 'medium' | 'high' }
): Promise<{
  source: ImageBitmap | HTMLImageElement;
  width: number;
  height: number;
  cleanup: () => void;
}> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmapOptions: ImageBitmapOptions = {
        imageOrientation: 'from-image',
      };
      if (options?.resizeWidth && options.resizeWidth > 0) {
        bitmapOptions.resizeWidth = Math.round(options.resizeWidth);
        bitmapOptions.resizeQuality = options.resizeQuality || 'medium';
      }
      const bitmap = await createImageBitmap(file, bitmapOptions);
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => {
          try {
            bitmap.close();
          } catch {
            // ignore already closed
          }
        },
      };
    } catch {
      if (options?.resizeWidth) {
        try {
          const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
          return {
            source: bitmap,
            width: bitmap.width,
            height: bitmap.height,
            cleanup: () => {
              try {
                bitmap.close();
              } catch {
                // ignore
              }
            },
          };
        } catch {
          // Fall through to HEIC WASM or HTMLImageElement
        }
      }
    }
  }

  // Try HEIC/HEIF software decoder if file is HEIC (by extension/MIME or magic bytes)
  if (isHeicFile(file)) {
    return decodeHeicWithWasm(file, options);
  }

  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('無法解碼圖片格式'));
      el.src = url;
    });
    return {
      source: img,
      width: img.naturalWidth,
      height: img.naturalHeight,
      cleanup: () => {
        img.src = '';
        URL.revokeObjectURL(url);
      },
    };
  } catch (err) {
    URL.revokeObjectURL(url);
    // Last-resort check: handle HEIC files saved with a .jpg or missing extension
    try {
      const { isHeic } = await loadHeicModule();
      if (await isHeic(file)) {
        return await decodeHeicWithWasm(file, options);
      }
    } catch {
      // ignore fallback probe error
    }
    throw err;
  }
}

function canvasToBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('無法產生 JPEG 圖片資料'));
      },
      'image/jpeg',
      quality
    );
  });
}

/**
 * Synchronous, ZERO-I/O ingestion: reads 0 bytes from disk and decodes 0 pixels.
 */
export function createInstantPhotoItem(file: File, indexSeed: number): PhotoItem {
  const id = `${Date.now().toString(36)}-${indexSeed}-${Math.random().toString(36).slice(2, 7)}`;
  return {
    id,
    file,
    name: file.name,
    size: file.size,
    lastModified: file.lastModified || Date.now(),
    naturalWidth: 1200,
    naturalHeight: 1600,
    dimensionsKnown: false,
    manualRotation: 0,
    status: 'ready',
  };
}

/**
 * Generates a tiny (160px) JPEG thumbnail Blob URL using lazy 64 KB header check +
 * native pre-downscaling and immediate 0x0 GPU backing release.
 */
export async function generateThumbnailForPhoto(
  photo: PhotoItem
): Promise<{ thumbnailUrl: string; naturalWidth?: number; naturalHeight?: number }> {
  let knownW = photo.dimensionsKnown ? photo.naturalWidth : 0;
  let knownH = photo.dimensionsKnown ? photo.naturalHeight : 0;

  if (!photo.dimensionsKnown) {
    const meta = await readImageDimensionsFast(photo.file);
    if (meta) {
      knownW = meta.width;
      knownH = meta.height;
    }
  }

  const shouldPreScale =
    knownW > 0 && knownH > 0 && Math.max(knownW, knownH) > THUMBNAIL_MAX_EDGE * 1.5;

  const decoded = await decodeImageSource(
    photo.file,
    shouldPreScale
      ? { resizeWidth: THUMBNAIL_MAX_EDGE, resizeQuality: 'low' }
      : undefined
  );

  try {
    const { source, width, height } = decoded;
    const scale = Math.min(1, THUMBNAIL_MAX_EDGE / Math.max(width, height, 1));
    const thumbW = Math.max(1, Math.round(width * scale));
    const thumbH = Math.max(1, Math.round(height * scale));

    const canvas = getThumbCanvas();
    canvas.width = thumbW;
    canvas.height = thumbH;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('瀏覽器不支援 Canvas 2D');

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, thumbW, thumbH);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'low';
    ctx.drawImage(source, 0, 0, thumbW, thumbH);

    const blob = await canvasToBlob(canvas, THUMBNAIL_QUALITY);
    const thumbnailUrl = URL.createObjectURL(blob);

    resetCanvasBacking(canvas);

    return {
      thumbnailUrl,
      naturalWidth: knownW > 0 ? knownW : width,
      naturalHeight: knownH > 0 ? knownH : height,
    };
  } finally {
    decoded.cleanup();
  }
}

/**
 * Memory-efficient 3-row sliding-window clarity/sharpening filter.
 * Uses only ~20 KB of scratch memory instead of cloning a 10-20 MB full-frame buffer!
 */
function applyClarityFilter(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  mode: ClarityMode
): void {
  if (mode === 'none' || width < 3 || height < 3) return;
  const imgData = ctx.getImageData(0, 0, width, height);
  const src = imgData.data;

  // Step 1: Document contrast & paper brightness lift (in-place, 0 extra RAM)
  if (mode === 'document') {
    const contrast = 1.18;
    const intercept = 128 * (1 - contrast) + 8;
    for (let i = 0; i < src.length; i += 4) {
      let r = src[i] * contrast + intercept;
      let g = src[i + 1] * contrast + intercept;
      let b = src[i + 2] * contrast + intercept;
      if (r > 225 && g > 225 && b > 225) {
        r = Math.min(255, r + (255 - r) * 0.45);
        g = Math.min(255, g + (255 - g) * 0.45);
        b = Math.min(255, b + (255 - b) * 0.45);
      }
      src[i] = r < 0 ? 0 : r > 255 ? 255 : r;
      src[i + 1] = g < 0 ? 0 : g > 255 ? 255 : g;
      src[i + 2] = b < 0 ? 0 : b > 255 ? 255 : b;
    }
  }

  // Step 2: 3-row sliding-window 4-neighbor unsharp mask (~20 KB RAM total!)
  const gain = (mode === 'document' ? 0.34 : 0.24) * 2.2;
  const stride = width * 4;
  let prevRow = new Uint8ClampedArray(stride);
  let currRow = new Uint8ClampedArray(stride);
  let nextRow = new Uint8ClampedArray(stride);

  prevRow.set(src.subarray(0, stride));
  currRow.set(src.subarray(stride, stride * 2));

  for (let y = 1; y < height - 1; y++) {
    const rowOffset = y * stride;
    nextRow.set(src.subarray(rowOffset + stride, rowOffset + stride * 2));

    for (let x = 1; x < width - 1; x++) {
      const col = x * 4;
      const outIdx = rowOffset + col;

      for (let c = 0; c < 3; c++) {
        const center = currRow[col + c];
        const neighbors =
          (prevRow[col + c] + nextRow[col + c] + currRow[col - 4 + c] + currRow[col + 4 + c]) *
          0.25;
        const sharpened = center + (center - neighbors) * gain;
        src[outIdx + c] = sharpened < 0 ? 0 : sharpened > 255 ? 255 : sharpened;
      }
    }

    // Rotate 3 row buffers without allocating new memory
    const tmp = prevRow;
    prevRow = currRow;
    currRow = nextRow;
    nextRow = tmp;
  }

  ctx.putImageData(imgData, 0, 0);
}

export interface ProcessedImageResult {
  blob: Blob;
  width: number;
  height: number;
  byteLength: number;
}

/**
 * Memory-bounded single-photo processor returning a browser-managed JPEG Blob directly
 * (NEVER copies the JPEG into JS Heap via arrayBuffer()!).
 */
export async function processPhotoForPdf(
  photo: PhotoItem,
  settings: PdfSettings
): Promise<ProcessedImageResult> {
  let knownLongEdge = photo.dimensionsKnown
    ? Math.max(photo.naturalWidth, photo.naturalHeight)
    : 0;

  if (!photo.dimensionsKnown) {
    const meta = await readImageDimensionsFast(photo.file);
    if (meta) {
      knownLongEdge = Math.max(meta.width, meta.height);
    }
  }

  // Tight native pre-downscale cuts peak bitmap RAM 4x-12x while keeping crisp sharpness
  const preDecodeWidth =
    knownLongEdge > settings.maxLongEdge * 1.25
      ? Math.ceil(settings.maxLongEdge * 1.15)
      : undefined;

  const decoded = await decodeImageSource(
    photo.file,
    preDecodeWidth ? { resizeWidth: preDecodeWidth, resizeQuality: 'high' } : undefined
  );

  const canvas = getExportCanvas();
  try {
    const { source, width: decW, height: decH } = decoded;
    const transform = getEffectiveTransform(
      decW,
      decH,
      photo.manualRotation,
      settings.orientationMode,
      settings.autoRotateDirection
    );

    const longEdge = Math.max(decW, decH, 1);
    const scale = Math.min(1, settings.maxLongEdge / longEdge);

    const preW = Math.max(1, Math.round(decW * scale));
    const preH = Math.max(1, Math.round(decH * scale));

    const swapsAxes = transform.totalRotation === 90 || transform.totalRotation === 270;
    const outW = swapsAxes ? preH : preW;
    const outH = swapsAxes ? preW : preH;

    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d', {
      alpha: false,
      willReadFrequently: settings.clarityMode !== 'none',
    });
    if (!ctx) {
      throw new Error('無法建立影像處理畫布');
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, outW, outH);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    ctx.save();
    ctx.translate(outW / 2, outH / 2);
    if (transform.totalRotation !== 0) {
      ctx.rotate((transform.totalRotation * Math.PI) / 180);
    }
    ctx.drawImage(source, -preW / 2, -preH / 2, preW, preH);
    ctx.restore();

    // Free decoded ImageBitmap IMMEDIATELY before running clarity filter or JPEG encode!
    decoded.cleanup();

    if (settings.clarityMode !== 'none') {
      applyClarityFilter(ctx, outW, outH, settings.clarityMode);
    }

    const blob = await canvasToBlob(canvas, settings.jpegQuality);

    // Immediately release GPU IOSurface backing store
    resetCanvasBacking(canvas);

    return {
      blob,
      width: outW,
      height: outH,
      byteLength: blob.size,
    };
  } catch (err) {
    decoded.cleanup();
    resetCanvasBacking(canvas);
    throw err;
  }
}

/**
 * Estimates total compressed PDF size based on uploaded photo sizes & resolutions.
 */
export function estimateCompressedBytes(photos: PhotoItem[], settings: PdfSettings): number {
  const readyPhotos = photos.filter((p) => p.status === 'ready');
  if (readyPhotos.length === 0) return 0;

  const q = settings.jpegQuality;
  const bpp = 0.22 + Math.pow(q, 2.8) * 1.45;
  const clarityMultiplier =
    settings.clarityMode === 'document' ? 1.06 : settings.clarityMode === 'sharpen' ? 1.04 : 1.0;

  let totalBytes = 12 * 1024;
  for (const photo of readyPhotos) {
    if (photo.dimensionsKnown) {
      const longEdge = Math.max(photo.naturalWidth, photo.naturalHeight, 1);
      const scale = Math.min(1, settings.maxLongEdge / longEdge);
      const targetPixels = photo.naturalWidth * scale * (photo.naturalHeight * scale);
      const estPhotoBytes = Math.min(
        photo.size * 1.15,
        Math.max(18 * 1024, (targetPixels * bpp * clarityMultiplier) / 8)
      );
      totalBytes += estPhotoBytes + 1400;
    } else {
      const resFactor = Math.pow(settings.maxLongEdge / 1650, 1.5);
      const qualFactor = 0.45 + Math.pow(q, 2.4) * 0.95;
      const estPhotoBytes = Math.min(
        photo.size * 0.95,
        Math.max(24 * 1024, 125 * 1024 * resFactor * qualFactor * clarityMultiplier)
      );
      totalBytes += estPhotoBytes + 1400;
    }
  }
  return Math.round(totalBytes);
}
