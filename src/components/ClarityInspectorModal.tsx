import { useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  FlipVertical2,
  Loader2,
  RotateCcw,
  RotateCw,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { PdfSettings, PhotoItem } from '../types';
import {
  createOriginalDisplayUrl,
  formatBytes,
  getEffectiveTransform,
  processPhotoForPdf,
} from '../utils/imageProcessor';

interface ClarityInspectorModalProps {
  photos: PhotoItem[];
  activePhotoId: string | null;
  settings: PdfSettings;
  onClose: () => void;
  onSelectPhotoId: (id: string) => void;
  onRotatePhoto: (id: string, delta: 90 | -90 | 180) => void;
  onResetPhotoRotation: (id: string) => void;
}

export function ClarityInspectorModal({
  photos,
  activePhotoId,
  settings,
  onClose,
  onSelectPhotoId,
  onRotatePhoto,
  onResetPhotoRotation,
}: ClarityInspectorModalProps) {
  const [compareMode, setCompareMode] = useState<'compressed' | 'original'>('compressed');
  const [zoom, setZoom] = useState<'fit' | '100' | '160'>('fit');
  const [isProcessing, setIsProcessing] = useState(false);
  const [isLoadingOriginal, setIsLoadingOriginal] = useState(false);
  const [compressedUrl, setCompressedUrl] = useState<string | null>(null);
  const [compressedBytes, setCompressedBytes] = useState<number>(0);
  const [compressedDims, setCompressedDims] = useState<{ w: number; h: number } | null>(null);
  const [originalUrl, setOriginalUrl] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const currentIndex = photos.findIndex((p) => p.id === activePhotoId);
  const photo = currentIndex >= 0 ? photos[currentIndex] : null;

  // Keyboard navigation
  useEffect(() => {
    if (!photo) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowLeft' && currentIndex > 0) {
        onSelectPhotoId(photos[currentIndex - 1].id);
      } else if (e.key === 'ArrowRight' && currentIndex < photos.length - 1) {
        onSelectPhotoId(photos[currentIndex + 1].id);
      } else if (e.key.toLowerCase() === 'r') {
        onRotatePhoto(photo.id, 90);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [photo, currentIndex, photos, onClose, onSelectPhotoId, onRotatePhoto]);

  // Create original display URL (supports HEIC/HEIF on Chrome/Edge/Firefox cleanly)
  useEffect(() => {
    if (!photo || photo.status !== 'ready' || compareMode !== 'original') {
      return;
    }
    let cancelled = false;
    let createdUrl: string | null = null;
    setIsLoadingOriginal(true);

    createOriginalDisplayUrl(photo.file)
      .then((url) => {
        if (cancelled) {
          URL.revokeObjectURL(url);
          return;
        }
        createdUrl = url;
        setOriginalUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return url;
        });
        setIsLoadingOriginal(false);
      })
      .catch(() => {
        if (!cancelled) {
          setIsLoadingOriginal(false);
        }
      });

    return () => {
      cancelled = true;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [photo, compareMode]);

  // Clear previous original URL when switching photo
  useEffect(() => {
    setOriginalUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
  }, [photo?.id]);

  // Run exact PDF processing pipeline for real clarity & file-size benchmark
  useEffect(() => {
    if (!photo || photo.status !== 'ready') return;

    let cancelled = false;
    let createdUrl: string | null = null;
    setIsProcessing(true);
    setErrorMsg(null);

    processPhotoForPdf(photo, settings)
      .then((res) => {
        if (cancelled) return;
        createdUrl = URL.createObjectURL(res.blob);
        setCompressedUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return createdUrl;
        });
        setCompressedBytes(res.byteLength);
        setCompressedDims({ w: res.width, h: res.height });
        setIsProcessing(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setErrorMsg(err instanceof Error ? err.message : '預覽產生失敗');
        setIsProcessing(false);
      });

    return () => {
      cancelled = true;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [
    photo,
    photo?.manualRotation,
    settings.orientationMode,
    settings.autoRotateDirection,
    settings.jpegQuality,
    settings.maxLongEdge,
    settings.clarityMode,
  ]);

  if (!photo) return null;

  const transform = getEffectiveTransform(
    photo.naturalWidth || 1,
    photo.naturalHeight || 1,
    photo.manualRotation,
    settings.orientationMode,
    settings.autoRotateDirection
  );

  const reductionPct =
    photo.size > 0 && compressedBytes > 0
      ? Math.round(((photo.size - compressedBytes) / photo.size) * 100)
      : 0;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 flex flex-col"
      role="dialog"
      aria-modal="true"
      aria-label={`清晰度與方向檢視：${photo.name}`}
    >
      {/* Top Toolbar */}
      <div className="bg-white border-b border-slate-200 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex items-center gap-3">
          <span className="font-mono text-xs font-semibold text-slate-500 tabular-nums shrink-0">
            第 {currentIndex + 1} / {photos.length} 頁
          </span>
          <span className="text-slate-300" aria-hidden="true">
            /
          </span>
          <h3 className="text-sm font-semibold text-slate-950 truncate max-w-[200px] sm:max-w-md">
            {photo.name}
          </h3>
        </div>

        {/* Mode & Zoom controls */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setCompareMode('compressed')}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                compareMode === 'compressed'
                  ? 'bg-white text-slate-950 shadow-sm'
                  : 'text-slate-600 hover:text-slate-950'
              }`}
            >
              PDF 壓縮後效果
            </button>
            <button
              type="button"
              onClick={() => setCompareMode('original')}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                compareMode === 'original'
                  ? 'bg-white text-slate-950 shadow-sm'
                  : 'text-slate-600 hover:text-slate-950'
              }`}
            >
              原始原圖
            </button>
          </div>

          <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg">
            {(
              [
                { id: 'fit', label: '適應視窗' },
                { id: '100', label: '100%' },
                { id: '160', label: '160%' },
              ] as const
            ).map((z) => (
              <button
                key={z.id}
                type="button"
                onClick={() => setZoom(z.id)}
                className={`px-2.5 py-1 text-xs font-mono font-medium rounded-md transition-colors whitespace-nowrap ${
                  zoom === z.id
                    ? 'bg-white text-slate-950 shadow-sm'
                    : 'text-slate-600 hover:text-slate-950'
                }`}
              >
                {z.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="關閉檢視視窗"
            className="p-1.5 text-slate-500 hover:text-slate-950 hover:bg-slate-100 rounded-lg transition-colors"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Main Viewport Canvas */}
      <div className="relative flex-1 overflow-auto bg-slate-900 flex items-center justify-center p-4 sm:p-8">
        {/* Prev / Next Navigation Buttons */}
        {currentIndex > 0 && (
          <button
            type="button"
            onClick={() => onSelectPhotoId(photos[currentIndex - 1].id)}
            aria-label="上一張照片"
            className="fixed left-3 sm:left-6 top-1/2 -translate-y-1/2 z-20 p-2.5 rounded-full bg-white/90 hover:bg-white text-slate-900 shadow-md transition-colors"
          >
            <ChevronLeft className="w-5 h-5" aria-hidden="true" />
          </button>
        )}

        {currentIndex < photos.length - 1 && (
          <button
            type="button"
            onClick={() => onSelectPhotoId(photos[currentIndex + 1].id)}
            aria-label="下一張照片"
            className="fixed right-3 sm:right-6 top-1/2 -translate-y-1/2 z-20 p-2.5 rounded-full bg-white/90 hover:bg-white text-slate-900 shadow-md transition-colors"
          >
            <ChevronRight className="w-5 h-5" aria-hidden="true" />
          </button>
        )}

        {errorMsg ? (
          <div className="text-sm text-red-300">{errorMsg}</div>
        ) : compareMode === 'compressed' ? (
          <div className="relative flex items-center justify-center">
            {isProcessing && (
              <div className="absolute inset-0 z-10 flex items-center justify-center bg-slate-950/40 rounded">
                <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-md bg-slate-900 text-white text-xs">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  套用壓縮與銳化預覽中…
                </div>
              </div>
            )}
            {compressedUrl && (
              <img
                src={compressedUrl}
                alt={`壓縮後預覽：${photo.name}`}
                referrerPolicy="no-referrer"
                style={
                  zoom === 'fit'
                    ? { maxHeight: 'calc(100vh - 170px)', maxWidth: 'calc(100vw - 110px)' }
                    : zoom === '100' && compressedDims
                      ? { width: `${compressedDims.w}px`, maxWidth: 'none' }
                      : compressedDims
                        ? { width: `${Math.round(compressedDims.w * 1.6)}px`, maxWidth: 'none' }
                        : undefined
                }
                className="bg-white shadow-2xl object-contain"
              />
            )}
          </div>
        ) : isLoadingOriginal ? (
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-md bg-slate-800 text-white text-xs">
            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            正在解碼原圖（HEIC/高解析圖片）…
          </div>
        ) : (
          originalUrl && (
            <img
              src={originalUrl}
              alt={`原始原圖：${photo.name}`}
              referrerPolicy="no-referrer"
              style={
                zoom === 'fit'
                  ? { maxHeight: 'calc(100vh - 170px)', maxWidth: 'calc(100vw - 110px)' }
                  : zoom === '100'
                    ? { width: `${photo.naturalWidth}px`, maxWidth: 'none' }
                    : { width: `${Math.round(photo.naturalWidth * 1.6)}px`, maxWidth: 'none' }
              }
              className="bg-white shadow-2xl object-contain"
            />
          )
        )}
      </div>

      {/* Bottom Comparison & Rotation Bar */}
      <div className="bg-white border-t border-slate-200 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-4">
        {/* Real Compression Metrics (unboxed tabular text) */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 tabular-nums">
          <span>
            原圖 <strong className="font-mono text-slate-900">{formatBytes(photo.size)}</strong>
            <span className="ml-1 font-mono text-slate-400">
              ({photo.naturalWidth}×{photo.naturalHeight})
            </span>
          </span>
          <span aria-hidden="true">→</span>
          <span>
            壓縮後{' '}
            <strong className="font-mono text-slate-950">
              {compressedBytes > 0 ? formatBytes(compressedBytes) : '計算中…'}
            </strong>
            {compressedDims && (
              <span className="ml-1 font-mono text-slate-400">
                ({compressedDims.w}×{compressedDims.h})
              </span>
            )}
          </span>
          {compressedBytes > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span
                className={`font-semibold ${
                  reductionPct >= 0 ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                {reductionPct >= 0 ? `體積減少 ${reductionPct}%` : `體積增加 ${Math.abs(reductionPct)}%`}
              </span>
            </>
          )}
          <span aria-hidden="true">·</span>
          <span>
            總旋轉 <strong className="font-mono text-slate-900">{transform.totalRotation}°</strong>
          </span>
        </div>

        {/* Rotation & Zoom Quick Controls */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setZoom((z) => (z === 'fit' ? '100' : z === '100' ? '160' : 'fit'))}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap"
          >
            {zoom === '160' ? (
              <ZoomOut className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <ZoomIn className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            切換縮放
          </button>

          <button
            type="button"
            onClick={() => onRotatePhoto(photo.id, -90)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            左轉 90°
          </button>

          <button
            type="button"
            onClick={() => onRotatePhoto(photo.id, 90)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap"
          >
            <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
            右轉 90°
          </button>

          <button
            type="button"
            onClick={() => onRotatePhoto(photo.id, 180)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap"
          >
            <FlipVertical2 className="w-3.5 h-3.5" aria-hidden="true" />
            倒轉 180°
          </button>

          {photo.manualRotation !== 0 && (
            <button
              type="button"
              onClick={() => onResetPhotoRotation(photo.id)}
              className="px-2.5 py-1.5 text-xs font-medium text-blue-700 hover:text-blue-900 hover:underline whitespace-nowrap"
            >
              重設
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
