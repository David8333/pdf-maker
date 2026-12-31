import React, { useState } from 'react';
import {
  Check,
  GripVertical,
  RotateCcw,
  RotateCw,
  Trash2,
  ZoomIn,
  AlertCircle,
  Image as ImageIcon,
} from 'lucide-react';
import type {
  AutoRotateDirection,
  GridDensity,
  OrientationMode,
  PhotoItem,
  ViewMode,
} from '../types';
import { formatBytes, getEffectiveTransform } from '../utils/imageProcessor';

interface PhotoCardProps {
  photo: PhotoItem;
  thumbnailUrl?: string;
  thumbnailsPaused?: boolean;
  index: number;
  totalCount: number;
  viewMode: ViewMode;
  density: GridDensity;
  orientationMode: OrientationMode;
  autoRotateDirection: AutoRotateDirection;
  isSelected: boolean;
  isDragging: boolean;
  dropIndicator: 'before' | 'after' | null;
  onToggleSelect: (id: string, shiftKey: boolean, index: number) => void;
  onRotate: (id: string, delta: 90 | -90 | 180) => void;
  onRemove: (id: string) => void;
  onInspect: (id: string) => void;
  onMoveToPage: (id: string, targetPageOneBased: number) => void;
  onDragStart: (e: React.DragEvent, id: string) => void;
  onDragOver: (e: React.DragEvent, id: string) => void;
  onDragLeave: (e: React.DragEvent, id: string) => void;
  onDrop: (e: React.DragEvent, id: string) => void;
  onDragEnd: () => void;
}

/**
 * Lightweight GPU-accelerated rotated <img> preview inside a square contact-sheet frame
 * so 0/90/180/270 rotations never clip and use minimal memory compared to SVG layers.
 */
function RotatedThumbnail({
  photo,
  thumbnailUrl,
  thumbnailsPaused,
  totalRotation,
  compact,
}: {
  photo: PhotoItem;
  thumbnailUrl?: string;
  thumbnailsPaused?: boolean;
  totalRotation: number;
  compact?: boolean;
}) {
  if (photo.status === 'error') {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center text-red-600 p-2 text-center">
        <AlertCircle className="w-5 h-5 mb-1" aria-hidden="true" />
        <span className="text-[11px] leading-tight">{photo.errorMessage || '無法讀取'}</span>
      </div>
    );
  }

  if (!thumbnailUrl) {
    return (
      <div
        className={`w-full h-full flex flex-col items-center justify-center bg-slate-100 rounded ${
          thumbnailsPaused ? 'text-slate-400' : 'text-slate-300 animate-pulse'
        }`}
      >
        <ImageIcon className={compact ? 'w-3.5 h-3.5' : 'w-6 h-6'} aria-hidden="true" />
        {!compact && thumbnailsPaused && (
          <span className="mt-1.5 text-[11px] text-slate-400">點此預覽原圖</span>
        )}
      </div>
    );
  }

  return (
    <img
      src={thumbnailUrl}
      alt={photo.name}
      decoding="async"
      loading="lazy"
      draggable={false}
      referrerPolicy="no-referrer"
      style={totalRotation !== 0 ? { transform: `rotate(${totalRotation}deg)` } : undefined}
      className="max-w-full max-h-full object-contain bg-white shadow-[0_1px_2px_rgba(15,23,42,0.14)] transition-transform duration-150"
    />
  );
}

export const PhotoCard = React.memo(function PhotoCard({
  photo,
  thumbnailUrl,
  thumbnailsPaused,
  index,
  totalCount,
  viewMode,
  density,
  orientationMode,
  autoRotateDirection,
  isSelected,
  isDragging,
  dropIndicator,
  onToggleSelect,
  onRotate,
  onRemove,
  onInspect,
  onMoveToPage,
  onDragStart,
  onDragOver,
  onDragLeave,
  onDrop,
  onDragEnd,
}: PhotoCardProps) {
  const [editingPage, setEditingPage] = useState(false);
  const [pageInput, setPageInput] = useState('');

  const transform = getEffectiveTransform(
    photo.naturalWidth || 1,
    photo.naturalHeight || 1,
    photo.manualRotation,
    orientationMode,
    autoRotateDirection
  );

  const pageNumber = index + 1;
  const paddedPage = String(pageNumber).padStart(totalCount >= 100 ? 3 : 2, '0');

  const statusText = (() => {
    if (photo.status === 'error') return '讀取失敗';
    if (photo.manualRotation !== 0) return `手動轉 ${photo.manualRotation}°`;
    if (!photo.dimensionsKnown) {
      return orientationMode === 'portrait'
        ? '匯出自動對齊直向'
        : orientationMode === 'landscape'
          ? '匯出自動對齊橫向'
          : '匯出自動修正 EXIF';
    }
    if (transform.autoRotated) {
      return orientationMode === 'portrait' ? '已自動轉直' : '已自動轉橫';
    }
    return transform.outputOrientation === 'landscape' ? '橫向' : '直向';
  })();

  const startEditingPage = (e: React.MouseEvent) => {
    e.stopPropagation();
    setPageInput(String(pageNumber));
    setEditingPage(true);
  };

  const commitPageMove = () => {
    setEditingPage(false);
    const parsed = parseInt(pageInput, 10);
    if (!Number.isNaN(parsed) && parsed >= 1 && parsed <= totalCount && parsed !== pageNumber) {
      onMoveToPage(photo.id, parsed);
    }
  };

  if (viewMode === 'list') {
    return (
      <div
        draggable
        onDragStart={(e) => onDragStart(e, photo.id)}
        onDragOver={(e) => onDragOver(e, photo.id)}
        onDragLeave={(e) => onDragLeave(e, photo.id)}
        onDrop={(e) => onDrop(e, photo.id)}
        onDragEnd={onDragEnd}
        className={`relative group flex items-center gap-3 px-3 py-1.5 min-h-[48px] border-b border-slate-200 transition-colors ${
          isSelected ? 'bg-blue-50/70' : 'bg-white hover:bg-slate-50'
        } ${isDragging ? 'opacity-40' : ''}`}
      >
        {dropIndicator === 'before' && (
          <div className="pointer-events-none absolute inset-x-0 top-0 h-0.5 bg-blue-600 z-20" />
        )}
        {dropIndicator === 'after' && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-0.5 bg-blue-600 z-20" />
        )}

        <span
          className="text-slate-400 group-hover:text-slate-600 cursor-grab active:cursor-grabbing shrink-0"
          title="拖曳調整順序"
        >
          <GripVertical className="w-4 h-4" aria-hidden="true" />
        </span>

        <button
          type="button"
          onClick={(e) => onToggleSelect(photo.id, e.shiftKey, index)}
          aria-label={isSelected ? `取消選取第 ${pageNumber} 頁` : `選取第 ${pageNumber} 頁`}
          className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
            isSelected
              ? 'bg-blue-700 border-blue-700 text-white'
              : 'border-slate-300 bg-white hover:border-slate-500'
          }`}
        >
          {isSelected && <Check className="w-3 h-3" strokeWidth={3} aria-hidden="true" />}
        </button>

        {/* Editable page number */}
        <div className="w-12 shrink-0">
          {editingPage ? (
            <input
              type="number"
              min={1}
              max={totalCount}
              value={pageInput}
              autoFocus
              onChange={(e) => setPageInput(e.target.value)}
              onBlur={commitPageMove}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitPageMove();
                if (e.key === 'Escape') setEditingPage(false);
              }}
              className="w-12 px-1 py-0.5 text-xs font-mono tabular-nums text-slate-900 bg-white border border-blue-600 rounded focus:outline-none"
            />
          ) : (
            <button
              type="button"
              onClick={startEditingPage}
              title="點擊直接輸入目標頁碼"
              className="font-mono text-xs font-semibold tabular-nums text-slate-500 hover:text-blue-700 hover:underline"
            >
              #{paddedPage}
            </button>
          )}
        </div>

        {/* Mini square rotated preview */}
        <button
          type="button"
          onClick={() => onInspect(photo.id)}
          className="w-9 h-9 rounded bg-slate-100 border border-slate-200 p-0.5 shrink-0 flex items-center justify-center overflow-hidden hover:border-blue-500 transition-colors"
          title="放大檢視清晰度與方向"
        >
          <RotatedThumbnail
            photo={photo}
            thumbnailUrl={thumbnailUrl}
            thumbnailsPaused={thumbnailsPaused}
            totalRotation={transform.totalRotation}
            compact
          />
        </button>

        {/* Filename */}
        <div className="min-w-0 flex-1">
          <button
            type="button"
            onClick={() => onInspect(photo.id)}
            className="block w-full text-left text-sm font-medium text-slate-900 truncate hover:text-blue-700"
            title={photo.name}
          >
            {photo.name}
          </button>
        </div>

        {/* Dimensions & Orientation */}
        <div className="hidden sm:flex items-center gap-2 text-xs text-slate-500 shrink-0 tabular-nums">
          {photo.dimensionsKnown && (
            <>
              <span className="font-mono">
                {transform.outputWidth}×{transform.outputHeight}
              </span>
              <span aria-hidden="true">·</span>
            </>
          )}
          <span
            className={
              photo.status === 'error'
                ? 'text-red-600 font-medium'
                : photo.dimensionsKnown && !transform.matchesTargetOrientation
                  ? 'text-amber-700 font-medium'
                  : photo.dimensionsKnown && transform.autoRotated
                    ? 'text-blue-700 font-medium'
                    : 'text-slate-500'
            }
          >
            {statusText}
          </span>
        </div>

        {/* File size */}
        <div className="hidden lg:block w-20 text-right font-mono text-xs text-slate-500 tabular-nums shrink-0">
          {formatBytes(photo.size)}
        </div>

        {/* Row actions */}
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={() => onRotate(photo.id, -90)}
            title="逆時針旋轉 90°"
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 rounded transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => onRotate(photo.id, 90)}
            title="順時針旋轉 90°"
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 rounded transition-colors"
          >
            <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => onInspect(photo.id)}
            title="放大檢視清晰度"
            className="p-1.5 text-slate-500 hover:text-blue-700 hover:bg-blue-50 rounded transition-colors"
          >
            <ZoomIn className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => onRemove(photo.id)}
            title="移除此圖片"
            className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      draggable
      onDragStart={(e) => onDragStart(e, photo.id)}
      onDragOver={(e) => onDragOver(e, photo.id)}
      onDragLeave={(e) => onDragLeave(e, photo.id)}
      onDrop={(e) => onDrop(e, photo.id)}
      onDragEnd={onDragEnd}
      className={`relative group flex flex-col rounded-lg border bg-white transition-colors select-none ${
        isSelected
          ? 'border-blue-600 ring-1 ring-blue-600'
          : 'border-slate-200 hover:border-slate-300'
      } ${isDragging ? 'opacity-40' : ''}`}
    >
      {/* Drag drop target bar */}
      {dropIndicator === 'before' && (
        <div className="pointer-events-none absolute -left-1.5 inset-y-1 w-1 rounded-full bg-blue-600 z-20" />
      )}
      {dropIndicator === 'after' && (
        <div className="pointer-events-none absolute -right-1.5 inset-y-1 w-1 rounded-full bg-blue-600 z-20" />
      )}

      {/* Top micro header inside card: Page # + Select checkbox */}
      <div className="flex items-center justify-between px-2 py-1.5 border-b border-slate-100">
        <div className="flex items-center gap-1.5 min-w-0">
          <span
            className="text-slate-300 group-hover:text-slate-500 cursor-grab active:cursor-grabbing shrink-0"
            title="拖曳調整頁序"
          >
            <GripVertical className="w-3.5 h-3.5" aria-hidden="true" />
          </span>

          {editingPage ? (
            <input
              type="number"
              min={1}
              max={totalCount}
              value={pageInput}
              autoFocus
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => setPageInput(e.target.value)}
              onBlur={commitPageMove}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitPageMove();
                if (e.key === 'Escape') setEditingPage(false);
              }}
              className="w-12 px-1 py-0 text-xs font-mono tabular-nums text-slate-900 bg-white border border-blue-600 rounded focus:outline-none"
            />
          ) : (
            <button
              type="button"
              onClick={startEditingPage}
              title="點擊頁碼可直接移動到指定位置"
              className="font-mono text-xs font-semibold tabular-nums text-slate-700 hover:text-blue-700 hover:underline"
            >
              {paddedPage}
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleSelect(photo.id, e.shiftKey, index);
          }}
          aria-label={isSelected ? `取消選取第 ${pageNumber} 頁` : `選取第 ${pageNumber} 頁`}
          className={`w-4 h-4 rounded border flex items-center justify-center transition-colors ${
            isSelected
              ? 'bg-blue-700 border-blue-700 text-white'
              : 'border-slate-300 bg-white hover:border-slate-500'
          }`}
        >
          {isSelected && <Check className="w-3 h-3" strokeWidth={3} aria-hidden="true" />}
        </button>
      </div>

      {/* Square Contact-Sheet Stage: 0/90/180/270 rotations never clip and keep GPU memory minimal */}
      <div
        onClick={() => onInspect(photo.id)}
        className={`relative w-full aspect-square bg-slate-100/80 ${
          density === 'compact' ? 'p-1.5' : 'p-2.5'
        } flex items-center justify-center overflow-hidden cursor-pointer`}
      >
        <RotatedThumbnail
          photo={photo}
          thumbnailUrl={thumbnailUrl}
          thumbnailsPaused={thumbnailsPaused}
          totalRotation={transform.totalRotation}
        />

        {/* Hover/Focus Quick Action Bar */}
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute inset-x-1.5 bottom-1.5 flex items-center justify-center gap-0.5 py-1 px-1 rounded-md bg-slate-900/85 text-white opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity"
        >
          <button
            type="button"
            onClick={() => onRotate(photo.id, -90)}
            title="逆時針 90°"
            className="p-1 rounded hover:bg-white/20 transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => onRotate(photo.id, 90)}
            title="順時針 90°"
            className="p-1 rounded hover:bg-white/20 transition-colors"
          >
            <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => onInspect(photo.id)}
            title="放大檢視清晰度"
            className="p-1 rounded hover:bg-white/20 transition-colors"
          >
            <ZoomIn className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => onRemove(photo.id)}
            title="移除圖片"
            className="p-1 rounded hover:bg-red-500/80 transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Unboxed Metadata Footer */}
      <div className={density === 'compact' ? 'px-2 py-1.5' : 'px-2.5 py-2'}>
        <p className="text-xs font-medium text-slate-900 truncate" title={photo.name}>
          {photo.name}
        </p>
        <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-500 tabular-nums truncate">
          <span
            className={
              photo.status === 'error'
                ? 'text-red-600 font-medium'
                : !transform.matchesTargetOrientation
                  ? 'text-amber-700 font-medium'
                  : transform.autoRotated
                    ? 'text-blue-700 font-medium'
                    : 'text-slate-500'
            }
          >
            {statusText}
          </span>
          {density === 'comfortable' && photo.status === 'ready' && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-mono truncate">{formatBytes(photo.size)}</span>
            </>
          )}
        </div>
      </div>
    </div>
  );
});
