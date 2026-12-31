import type { ExportProgress, MarginMode, PageSizeMode, PdfSettings, PhotoItem } from '../types';
import { processPhotoForPdf, releaseSharedCanvases } from './imageProcessor';
import { StreamingPdfWriter } from './streamingPdfWriter';

// Standard page sizes in PDF points (72 pt = 1 inch)
const PAGE_POINTS = {
  a4: { width: 595.28, height: 841.89 },
  letter: { width: 612, height: 792 },
};

const MARGIN_POINTS: Record<MarginMode, number> = {
  none: 0,
  narrow: 17, // ~6 mm
  standard: 34, // ~12 mm
};

function computePageDimensions(
  pageSize: PageSizeMode,
  imgWidth: number,
  imgHeight: number
): { pageWidth: number; pageHeight: number } {
  const isLandscape = imgWidth > imgHeight;

  if (pageSize === 'fit') {
    const scale = 841.89 / Math.max(imgWidth, imgHeight, 1);
    return {
      pageWidth: Math.max(72, imgWidth * scale),
      pageHeight: Math.max(72, imgHeight * scale),
    };
  }

  const base = PAGE_POINTS[pageSize];
  return isLandscape
    ? { pageWidth: base.height, pageHeight: base.width }
    : { pageWidth: base.width, pageHeight: base.height };
}

function sanitizeFileName(raw: string): string {
  const trimmed = raw.trim().replace(/[\\/:*?"<>|]+/g, '_') || '批次合併文件';
  return trimmed.toLowerCase().endsWith('.pdf') ? trimmed : `${trimmed}.pdf`;
}

/**
 * Generates a single PDF from up to 500 photos using our zero-copy Blob-backed
 * StreamingPdfWriter (<2 MB JS Heap for 500 pages, zero full-file Uint8Array copies).
 */
export async function generateBatchPdf(
  photos: PhotoItem[],
  settings: PdfSettings,
  onProgress: (progress: ExportProgress) => void,
  signal: AbortSignal
): Promise<ExportProgress> {
  const readyPhotos = photos.filter((p) => p.status === 'ready');
  const total = readyPhotos.length;
  const startTime = performance.now();

  if (total === 0) {
    throw new Error('沒有可轉換的有效圖片');
  }

  const writer = new StreamingPdfWriter();
  const baseMargin = MARGIN_POINTS[settings.margin];
  const footerReserve = settings.showPageNumbers ? 20 : 0;

  let accumulatedBytes = 0;
  let writtenPages = 0;
  let skippedCount = 0;

  try {
    for (let i = 0; i < total; i++) {
      if (signal.aborted) {
        writer.dispose();
        const cancelled: ExportProgress = {
          phase: 'cancelled',
          completed: i,
          total,
          currentFileName: readyPhotos[i].name,
          accumulatedBytes,
          elapsedMs: performance.now() - startTime,
        };
        onProgress(cancelled);
        return cancelled;
      }

      const photo = readyPhotos[i];
      onProgress({
        phase: 'processing',
        completed: i,
        total,
        currentFileName: photo.name,
        accumulatedBytes,
        elapsedMs: performance.now() - startTime,
      });

      try {
        const processed = await processPhotoForPdf(photo, settings);
        accumulatedBytes += processed.byteLength;

        const { pageWidth, pageHeight } = computePageDimensions(
          settings.pageSize,
          processed.width,
          processed.height
        );

        const sideMargin = settings.pageSize === 'fit' ? 0 : baseMargin;
        const topMargin = settings.pageSize === 'fit' ? 0 : baseMargin;
        const bottomMargin =
          settings.pageSize === 'fit'
            ? footerReserve > 0
              ? 22
              : 0
            : Math.max(baseMargin, footerReserve);

        const availW = Math.max(10, pageWidth - sideMargin * 2);
        const availH = Math.max(10, pageHeight - topMargin - bottomMargin);

        const fitScale = Math.min(availW / processed.width, availH / processed.height);
        const drawW = processed.width * fitScale;
        const drawH = processed.height * fitScale;

        const drawX = sideMargin + (availW - drawW) / 2;
        const drawY = bottomMargin + (availH - drawH) / 2;

        writtenPages++;
        writer.addJpegPage({
          jpegBlob: processed.blob,
          imgWidth: processed.width,
          imgHeight: processed.height,
          pageWidth,
          pageHeight,
          drawX,
          drawY,
          drawW,
          drawH,
          pageNumberLabel: settings.showPageNumbers ? `${writtenPages} / ${total}` : undefined,
        });
      } catch {
        skippedCount++;
      }

      // Periodic GC breathing pauses so mobile WebKit / Chrome reclaim native ImageBitmap & IOSurface memory
      const yieldMs = i % 15 === 14 ? 90 : 16;
      await new Promise<void>((resolve) => setTimeout(resolve, yieldMs));
    }

    if (signal.aborted) {
      writer.dispose();
      const cancelled: ExportProgress = {
        phase: 'cancelled',
        completed: total,
        total,
        currentFileName: '',
        accumulatedBytes,
        elapsedMs: performance.now() - startTime,
      };
      onProgress(cancelled);
      return cancelled;
    }

    if (writtenPages === 0) {
      writer.dispose();
      throw new Error('所有圖片皆無法解碼，請確認圖片格式為 JPG、PNG、WebP 或 HEIC/HEIF。');
    }

    onProgress({
      phase: 'finalizing',
      completed: total,
      total,
      currentFileName: '正在封裝 PDF 檔案（零複製串流）…',
      accumulatedBytes,
      elapsedMs: performance.now() - startTime,
    });

    await new Promise<void>((resolve) => setTimeout(resolve, 40));

    const pdfBlob = writer.finalize();
    const finalBlobUrl = URL.createObjectURL(pdfBlob);
    const finalFileName = sanitizeFileName(settings.fileName);

    const doneState: ExportProgress = {
      phase: 'done',
      completed: writtenPages,
      total: writtenPages,
      currentFileName:
        skippedCount > 0 ? `${finalFileName}（已略過 ${skippedCount} 張無法解碼圖片）` : finalFileName,
      accumulatedBytes: pdfBlob.size,
      elapsedMs: performance.now() - startTime,
      finalBlobUrl,
      finalSizeBytes: pdfBlob.size,
      finalFileName,
    };

    onProgress(doneState);
    return doneState;
  } finally {
    releaseSharedCanvases();
  }
}
