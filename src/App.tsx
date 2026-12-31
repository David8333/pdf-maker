import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowUpDown,
  ArrowUpToLine,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  FolderUp,
  ImagePlus,
  LayoutGrid,
  List,
  RotateCcw,
  RotateCw,
  Search,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import {
  COMPRESSION_PRESETS,
  DEFAULT_PDF_SETTINGS,
  MAX_PHOTOS,
  type CompressionPreset,
  type ExportProgress,
  type GridDensity,
  type PdfSettings,
  type PhotoItem,
  type SortKey,
  type ViewMode,
} from './types';
import {
  createInstantPhotoItem,
  estimateCompressedBytes,
  formatBytes,
  getEffectiveTransform,
  normalizeRotation,
  releaseSharedCanvases,
} from './utils/imageProcessor';
import { thumbnailCache } from './utils/thumbnailCache';
import { generateBatchPdf } from './utils/pdfGenerator';
import { generateSamplePhotoFiles } from './utils/sampleGenerator';
import { TopBar } from './components/TopBar';
import { EmptyDropzone } from './components/EmptyDropzone';
import { PhotoCard } from './components/PhotoCard';
import { SettingsSidebar } from './components/SettingsSidebar';
import { ClarityInspectorModal } from './components/ClarityInspectorModal';
import { ExportProgressModal } from './components/ExportProgressModal';

const NATURAL_COLLATOR = new Intl.Collator('zh-Hant', {
  numeric: true,
  sensitivity: 'base',
});

const SUPPORTED_EXTENSIONS = /\.(jpe?g|png|webp|bmp|gif|avif)$/i;
const HEIC_EXTENSION = /\.(heic|heif)$/i;
const LARGE_BATCH_THRESHOLD = 100;

function isSupportedImageFile(file: File): boolean {
  if (HEIC_EXTENSION.test(file.name) || file.type === 'image/heic' || file.type === 'image/heif') {
    return false;
  }
  if (file.type && file.type.startsWith('image/')) {
    return file.type !== 'image/svg+xml';
  }
  return SUPPORTED_EXTENSIONS.test(file.name);
}

/**
 * Fast drop collector: uses synchronous `dt.files` whenever no folders are dropped
 * (zero async FileEntry overhead for 300-500 dropped files!). Falls back to recursive
 * traversal only when a folder is present.
 */
async function collectFilesFromDataTransfer(dt: DataTransfer): Promise<File[]> {
  const items = Array.from(dt.items || []);
  const entries = items
    .map((item) => (typeof item.webkitGetAsEntry === 'function' ? item.webkitGetAsEntry() : null))
    .filter((entry): entry is FileSystemEntry => entry !== null);

  const hasDirectory = entries.some((entry) => entry.isDirectory);
  if (!hasDirectory) {
    return Array.from(dt.files || []);
  }

  const collected: File[] = [];

  async function traverse(entry: FileSystemEntry): Promise<void> {
    if (entry.isFile) {
      const fileEntry = entry as FileSystemFileEntry;
      await new Promise<void>((resolve) => {
        fileEntry.file(
          (file) => {
            collected.push(file);
            resolve();
          },
          () => resolve()
        );
      });
    } else if (entry.isDirectory) {
      const dirEntry = entry as FileSystemDirectoryEntry;
      const reader = dirEntry.createReader();
      let batch: FileSystemEntry[] = [];
      do {
        batch = await new Promise<FileSystemEntry[]>((resolve) => {
          reader.readEntries(
            (results) => resolve(results),
            () => resolve([])
          );
        });
        for (const child of batch) {
          await traverse(child);
        }
      } while (batch.length > 0);
    }
  }

  for (const entry of entries) {
    await traverse(entry);
  }
  return collected;
}

function triggerDownload(url: string, filename: string) {
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export default function App() {
  const [photos, setPhotos] = useState<PhotoItem[]>([]);
  const [settings, setSettings] = useState<PdfSettings>(DEFAULT_PDF_SETTINGS);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [density, setDensity] = useState<GridDensity>('comfortable');
  const [searchQuery, setSearchQuery] = useState('');
  const [orientationFilter, setOrientationFilter] = useState<'all' | 'auto-rotated' | 'manual'>('all');
  const [activeSection, setActiveSection] = useState<'workspace' | 'orientation' | 'compression' | 'layout'>('workspace');

  // Pagination & Low-Memory Mode (auto-enabled for >= 100 photos so 300-500 uploads never crash RAM)
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState<24 | 48 | 100>(24);
  const [thumbnailsPaused, setThumbnailsPaused] = useState(false);

  // Version counter bumped when LRU thumbnail cache populates a visible thumbnail
  const [thumbVersion, setThumbVersion] = useState(0);

  // Upload & Notice state
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const [noticeBanner, setNoticeBanner] = useState<{ tone: 'info' | 'warning'; text: string } | null>(null);
  const [isLoadingSamples, setIsLoadingSamples] = useState(false);

  // Batch move-to-page input state
  const [batchMoveInput, setBatchMoveInput] = useState('');
  const [showBatchMovePrompt, setShowBatchMovePrompt] = useState(false);

  // Inspector & Export Modal state
  const [inspectedPhotoId, setInspectedPhotoId] = useState<string | null>(null);
  const [exportProgress, setExportProgress] = useState<ExportProgress | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  // Drag-and-drop reorder state
  const [draggedIds, setDraggedIds] = useState<string[]>([]);
  const [dropTarget, setDropTarget] = useState<{ id: string; position: 'before' | 'after' } | null>(null);
  const lastClickedIndexRef = useRef<number | null>(null);
  const dragCounterRef = useRef(0);

  // File inputs & scroll refs
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const workspaceRef = useRef<HTMLDivElement | null>(null);
  const orientationSectionRef = useRef<HTMLDivElement | null>(null);
  const compressionSectionRef = useRef<HTMLDivElement | null>(null);
  const layoutSectionRef = useRef<HTMLDivElement | null>(null);

  const photosRef = useRef<PhotoItem[]>([]);
  photosRef.current = photos;

  useEffect(() => {
    return () => {
      thumbnailCache.clearAll();
      releaseSharedCanvases();
    };
  }, []);

  // Derived metrics
  const metrics = useMemo(() => {
    let readyCount = 0;
    let unprobedCount = 0;
    let totalOriginalBytes = 0;
    let autoRotatedCount = 0;
    let manualRotatedCount = 0;
    let mismatchedCount = 0;

    for (const p of photos) {
      if (p.status === 'ready') {
        readyCount++;
        totalOriginalBytes += p.size;
        if (p.manualRotation !== 0) manualRotatedCount++;
        if (!p.dimensionsKnown) {
          unprobedCount++;
        } else {
          const t = getEffectiveTransform(
            p.naturalWidth,
            p.naturalHeight,
            p.manualRotation,
            settings.orientationMode,
            settings.autoRotateDirection
          );
          if (t.autoRotated) autoRotatedCount++;
          if (!t.matchesTargetOrientation) mismatchedCount++;
        }
      }
    }

    const estimatedPdfBytes = estimateCompressedBytes(photos, settings);
    return {
      readyCount,
      unprobedCount,
      totalOriginalBytes,
      autoRotatedCount,
      manualRotatedCount,
      mismatchedCount,
      estimatedPdfBytes,
    };
  }, [photos, settings]);

  // Filtered photo list for display (preserving original page indices)
  const displayedItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return photos
      .map((photo, originalIndex) => ({ photo, originalIndex }))
      .filter(({ photo }) => {
        if (q && !photo.name.toLowerCase().includes(q)) return false;
        if (orientationFilter === 'all') return true;
        if (orientationFilter === 'manual') return photo.manualRotation !== 0;
        if (!photo.dimensionsKnown) return false;
        const t = getEffectiveTransform(
          photo.naturalWidth || 1,
          photo.naturalHeight || 1,
          photo.manualRotation,
          settings.orientationMode,
          settings.autoRotateDirection
        );
        return t.autoRotated;
      });
  }, [photos, searchQuery, orientationFilter, settings.orientationMode, settings.autoRotateDirection]);

  // Pagination slice
  const totalPages = Math.max(1, Math.ceil(displayedItems.length / pageSize));
  const safeCurrentPage = Math.min(currentPage, totalPages);

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const visibleItems = useMemo(() => {
    const start = (safeCurrentPage - 1) * pageSize;
    return displayedItems.slice(start, start + pageSize);
  }, [displayedItems, safeCurrentPage, pageSize]);

  // Stable key of visible photo IDs so backfilling dimensions doesn't re-trigger the thumbnail queue
  const visibleIdsKey = useMemo(
    () => visibleItems.map((item) => item.photo.id).join(','),
    [visibleItems]
  );

  // Lazily decode thumbnails ONLY for the current page, strictly 1 at a time, ONLY when not paused!
  useEffect(() => {
    if (thumbnailsPaused || visibleItems.length === 0) {
      thumbnailCache.pruneQueue(new Set());
      return;
    }

    let cancelled = false;
    const visibleIdSet = new Set(visibleItems.map((item) => item.photo.id));
    thumbnailCache.pruneQueue(visibleIdSet);

    const missing = visibleItems
      .map((item) => item.photo)
      .filter((photo) => photo.status === 'ready' && !thumbnailCache.get(photo.id));

    if (missing.length === 0) return;

    for (const photo of missing) {
      thumbnailCache.enqueue(photo).then((res) => {
        if (cancelled || !res) return;
        setThumbVersion((v) => v + 1);

        if (!photo.dimensionsKnown && res.naturalWidth && res.naturalHeight) {
          setPhotos((prev) =>
            prev.map((p) =>
              p.id === photo.id
                ? {
                    ...p,
                    naturalWidth: res.naturalWidth!,
                    naturalHeight: res.naturalHeight!,
                    dimensionsKnown: true,
                  }
                : p
            )
          );
        }
      });
    }

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleIdsKey, thumbnailsPaused]);

  // TRUE ZERO-I/O INSTANT INGESTION: 0 bytes read, 0 images decoded on upload!
  const ingestFiles = useCallback((rawFiles: File[]) => {
    const heicCount = rawFiles.filter(
      (f) => HEIC_EXTENSION.test(f.name) || f.type === 'image/heic' || f.type === 'image/heif'
    ).length;
    const imageFiles = rawFiles.filter(isSupportedImageFile);
    const otherIgnoredCount = rawFiles.length - imageFiles.length - heicCount;

    if (imageFiles.length === 0) {
      if (heicCount > 0) {
        setNoticeBanner({
          tone: 'warning',
          text: `偵測到 ${heicCount} 個 HEIC/HEIF 檔案；瀏覽器無法直接解碼 HEIC，請先於手機設定「最相容 (JPEG)」或轉成 JPG 後再上傳。`,
        });
      } else if (rawFiles.length > 0) {
        setNoticeBanner({
          tone: 'warning',
          text: '未偵測到支援的圖片檔案（支援 JPG、PNG、WebP、BMP）。',
        });
      }
      return;
    }

    // Natural filename sort so IMG_2 precedes IMG_10 immediately on upload
    imageFiles.sort((a, b) => NATURAL_COLLATOR.compare(a.name, b.name));

    const currentCount = photosRef.current.length;
    const remainingSlots = Math.max(0, MAX_PHOTOS - currentCount);

    if (remainingSlots === 0) {
      setNoticeBanner({
        tone: 'warning',
        text: `目前已達單次上限 ${MAX_PHOTOS} 張照片，請先移除部分照片再繼續匯入。`,
      });
      return;
    }

    const accepted = imageFiles.slice(0, remainingSlots);
    const overflowCount = imageFiles.length - accepted.length;
    const nextTotal = currentCount + accepted.length;

    // Synchronously wrap File handles (~2ms for 500 photos, <1 MB RAM, 0 disk I/O!)
    const newlyCreated = accepted.map((file, idx) => createInstantPhotoItem(file, currentCount + idx));

    // Automatically activate Low-Memory Safe Mode when batch reaches >= 100 photos
    const enteredLowMemory = nextTotal >= LARGE_BATCH_THRESHOLD;
    if (enteredLowMemory) {
      thumbnailCache.clearAll();
      setThumbnailsPaused(true);
      setViewMode('list');
      setPageSize(24);
    }

    setPhotos((prev) => [...prev, ...newlyCreated]);

    const messages: string[] = [];
    if (enteredLowMemory) {
      messages.push(
        `已快速載入共 ${nextTotal} 張照片並自動啟用「省記憶體模式」（暫停背景縮圖以防止瀏覽器當機）。您可直接排序、點擊任一項目單張檢視，或直接匯出 PDF（匯出時將自動校正每張方向）`
      );
    }
    if (overflowCount > 0) {
      messages.push(`達上限 ${MAX_PHOTOS} 張，已略過超出之 ${overflowCount} 張`);
    }
    if (heicCount > 0) {
      messages.push(`已略過 ${heicCount} 個瀏覽器不支援直接讀取的 HEIC 檔案`);
    }
    if (otherIgnoredCount > 0) {
      messages.push(`已略過 ${otherIgnoredCount} 個非圖片檔案`);
    }

    if (messages.length > 0) {
      setNoticeBanner({
        tone: overflowCount > 0 || heicCount > 0 ? 'warning' : 'info',
        text: messages.join('；') + '。',
      });
    } else {
      setNoticeBanner(null);
    }
  }, []);

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (files.length > 0) {
      ingestFiles(files);
    }
  };

  const handleLoadSamples = async () => {
    setIsLoadingSamples(true);
    try {
      const sampleFiles = await generateSamplePhotoFiles();
      ingestFiles(sampleFiles);
    } finally {
      setIsLoadingSamples(false);
    }
  };

  // Global file drop handlers
  const handleStageDragEnter = (e: React.DragEvent) => {
    if (draggedIds.length > 0) return;
    if (e.dataTransfer.types.includes('Files')) {
      e.preventDefault();
      dragCounterRef.current++;
      setIsDraggingFiles(true);
    }
  };

  const handleStageDragOver = (e: React.DragEvent) => {
    if (draggedIds.length > 0) return;
    if (e.dataTransfer.types.includes('Files')) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
    }
  };

  const handleStageDragLeave = (e: React.DragEvent) => {
    if (draggedIds.length > 0) return;
    if (e.dataTransfer.types.includes('Files')) {
      e.preventDefault();
      dragCounterRef.current = Math.max(0, dragCounterRef.current - 1);
      if (dragCounterRef.current === 0) {
        setIsDraggingFiles(false);
      }
    }
  };

  const handleStageDrop = async (e: React.DragEvent) => {
    if (draggedIds.length > 0) return;
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    dragCounterRef.current = 0;
    setIsDraggingFiles(false);
    const files = await collectFilesFromDataTransfer(e.dataTransfer);
    if (files.length > 0) {
      ingestFiles(files);
    }
  };

  // Selection handlers
  const handleToggleSelect = useCallback((id: string, shiftKey: boolean, index: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (shiftKey && lastClickedIndexRef.current !== null) {
        const start = Math.min(lastClickedIndexRef.current, index);
        const end = Math.max(lastClickedIndexRef.current, index);
        for (let i = start; i <= end; i++) {
          const item = photosRef.current[i];
          if (item) next.add(item.id);
        }
      } else {
        if (next.has(id)) next.delete(id);
        else next.add(id);
      }
      lastClickedIndexRef.current = index;
      return next;
    });
  }, []);

  const handleSelectAllFiltered = () => {
    setSelectedIds(new Set(displayedItems.map((d) => d.photo.id)));
  };

  const handleClearSelection = () => {
    setSelectedIds(new Set());
    setShowBatchMovePrompt(false);
  };

  // Rotation & Removal
  const handleRotateSingle = useCallback((id: string, delta: 90 | -90 | 180) => {
    setPhotos((prev) =>
      prev.map((p) =>
        p.id === id ? { ...p, manualRotation: normalizeRotation(p.manualRotation + delta) } : p
      )
    );
  }, []);

  const handleResetSingleRotation = useCallback((id: string) => {
    setPhotos((prev) => prev.map((p) => (p.id === id ? { ...p, manualRotation: 0 } : p)));
  }, []);

  const handleResetAllManualRotations = useCallback(() => {
    setPhotos((prev) =>
      prev.map((p) => (p.manualRotation !== 0 ? { ...p, manualRotation: 0 } : p))
    );
  }, []);

  const handleBatchRotate = (delta: 90 | -90 | 180) => {
    if (selectedIds.size === 0) return;
    setPhotos((prev) =>
      prev.map((p) =>
        selectedIds.has(p.id)
          ? { ...p, manualRotation: normalizeRotation(p.manualRotation + delta) }
          : p
      )
    );
  };

  const handleRemoveSingle = useCallback((id: string) => {
    thumbnailCache.revoke(id);
    setPhotos((prev) => prev.filter((p) => p.id !== id));
    setSelectedIds((prev) => {
      if (!prev.has(id)) return prev;
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  }, []);

  const handleRemoveSelected = () => {
    if (selectedIds.size === 0) return;
    for (const id of selectedIds) {
      thumbnailCache.revoke(id);
    }
    setPhotos((prev) => prev.filter((p) => !selectedIds.has(p.id)));
    setSelectedIds(new Set());
    setShowBatchMovePrompt(false);
  };

  const handleClearAll = () => {
    thumbnailCache.clearAll();
    releaseSharedCanvases();
    setPhotos([]);
    setSelectedIds(new Set());
    setSearchQuery('');
    setOrientationFilter('all');
    setCurrentPage(1);
    setThumbnailsPaused(false);
    setNoticeBanner(null);
  };

  // Reordering helpers
  const handleMoveSingleToPage = useCallback((id: string, targetPageOneBased: number) => {
    setPhotos((prev) => {
      const fromIdx = prev.findIndex((p) => p.id === id);
      if (fromIdx === -1) return prev;
      const clampedIdx = Math.max(0, Math.min(prev.length - 1, targetPageOneBased - 1));
      if (fromIdx === clampedIdx) return prev;
      const next = [...prev];
      const [item] = next.splice(fromIdx, 1);
      next.splice(clampedIdx, 0, item);
      return next;
    });
  }, []);

  const handleBatchMove = (targetPosition: 'top' | 'bottom' | number) => {
    if (selectedIds.size === 0) return;
    setPhotos((prev) => {
      const moving = prev.filter((p) => selectedIds.has(p.id));
      const remaining = prev.filter((p) => !selectedIds.has(p.id));
      if (targetPosition === 'top') {
        return [...moving, ...remaining];
      }
      if (targetPosition === 'bottom') {
        return [...remaining, ...moving];
      }
      const insertIdx = Math.max(0, Math.min(remaining.length, targetPosition - 1));
      const next = [...remaining];
      next.splice(insertIdx, 0, ...moving);
      return next;
    });
    setShowBatchMovePrompt(false);
    setBatchMoveInput('');
  };

  const handleSort = (sortKey: SortKey) => {
    setPhotos((prev) => {
      const next = [...prev];
      switch (sortKey) {
        case 'name-asc':
          next.sort((a, b) => NATURAL_COLLATOR.compare(a.name, b.name));
          break;
        case 'name-desc':
          next.sort((a, b) => NATURAL_COLLATOR.compare(b.name, a.name));
          break;
        case 'date-asc':
          next.sort((a, b) => a.lastModified - b.lastModified);
          break;
        case 'date-desc':
          next.sort((a, b) => b.lastModified - a.lastModified);
          break;
        case 'size-desc':
          next.sort((a, b) => b.size - a.size);
          break;
        case 'size-asc':
          next.sort((a, b) => a.size - b.size);
          break;
        case 'reverse':
          next.reverse();
          break;
      }
      return next;
    });
    setCurrentPage(1);
  };

  // Drag & Drop Card Reordering
  const handleCardDragStart = useCallback(
    (e: React.DragEvent, id: string) => {
      const group = selectedIds.has(id)
        ? photosRef.current.filter((p) => selectedIds.has(p.id)).map((p) => p.id)
        : [id];
      setDraggedIds(group);
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', id);
    },
    [selectedIds]
  );

  const handleCardDragOver = useCallback(
    (e: React.DragEvent, targetId: string) => {
      if (draggedIds.length === 0) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      if (draggedIds.includes(targetId)) {
        setDropTarget(null);
        return;
      }
      const rect = e.currentTarget.getBoundingClientRect();
      const pos: 'before' | 'after' =
        viewMode === 'list'
          ? e.clientY < rect.top + rect.height / 2
            ? 'before'
            : 'after'
          : e.clientX < rect.left + rect.width / 2
            ? 'before'
            : 'after';
      setDropTarget((prev) =>
        prev && prev.id === targetId && prev.position === pos ? prev : { id: targetId, position: pos }
      );
    },
    [draggedIds, viewMode]
  );

  const handleCardDragLeave = useCallback((_e: React.DragEvent, targetId: string) => {
    setDropTarget((prev) => (prev && prev.id === targetId ? null : prev));
  }, []);

  const handleCardDrop = useCallback(
    (e: React.DragEvent, targetId: string) => {
      e.preventDefault();
      e.stopPropagation();
      if (draggedIds.length === 0 || draggedIds.includes(targetId)) {
        setDraggedIds([]);
        setDropTarget(null);
        return;
      }

      const rect = e.currentTarget.getBoundingClientRect();
      const pos: 'before' | 'after' =
        viewMode === 'list'
          ? e.clientY < rect.top + rect.height / 2
            ? 'before'
            : 'after'
          : e.clientX < rect.left + rect.width / 2
            ? 'before'
            : 'after';

      setPhotos((prev) => {
        const dragSet = new Set(draggedIds);
        const moving = prev.filter((p) => dragSet.has(p.id));
        const remaining = prev.filter((p) => !dragSet.has(p.id));
        const targetIdx = remaining.findIndex((p) => p.id === targetId);
        if (targetIdx === -1) return prev;
        const insertIdx = pos === 'after' ? targetIdx + 1 : targetIdx;
        const next = [...remaining];
        next.splice(insertIdx, 0, ...moving);
        return next;
      });

      setDraggedIds([]);
      setDropTarget(null);
    },
    [draggedIds, viewMode]
  );

  const handleCardDragEnd = useCallback(() => {
    setDraggedIds([]);
    setDropTarget(null);
  }, []);

  // Settings handlers
  const handleChangeSettings = useCallback((patch: Partial<PdfSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleSelectPreset = useCallback((presetId: Exclude<CompressionPreset, 'custom'>) => {
    const spec = COMPRESSION_PRESETS.find((p) => p.id === presetId);
    if (!spec) return;
    setSettings((prev) => ({
      ...prev,
      preset: spec.id,
      jpegQuality: spec.jpegQuality,
      maxLongEdge: spec.maxLongEdge,
      clarityMode: spec.clarityMode,
    }));
  }, []);

  const handleNavigateSection = (section: 'workspace' | 'orientation' | 'compression' | 'layout') => {
    setActiveSection(section);
    const map = {
      workspace: workspaceRef,
      orientation: orientationSectionRef,
      compression: compressionSectionRef,
      layout: layoutSectionRef,
    };
    map[section].current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleOpenClarityTest = () => {
    const selectedFirst = photos.find((p) => selectedIds.has(p.id) && p.status === 'ready');
    const firstReady = selectedFirst || photos.find((p) => p.status === 'ready');
    if (firstReady) {
      setInspectedPhotoId(firstReady.id);
    }
  };

  const handleToggleThumbnails = () => {
    setThumbnailsPaused((prev) => {
      const nextPaused = !prev;
      if (nextPaused) {
        thumbnailCache.clearAll();
        releaseSharedCanvases();
        setThumbVersion((v) => v + 1);
      }
      return nextPaused;
    });
  };

  // Batch PDF Export
  const handleStartExport = async () => {
    if (metrics.readyCount === 0) return;

    // Release all preview thumbnails before exporting 300-500 photos so 100% RAM goes to PDF streaming
    thumbnailCache.clearAll();
    releaseSharedCanvases();
    setThumbVersion((v) => v + 1);

    if (exportProgress?.finalBlobUrl) {
      URL.revokeObjectURL(exportProgress.finalBlobUrl);
    }

    const controller = new AbortController();
    abortControllerRef.current = controller;

    setExportProgress({
      phase: 'processing',
      completed: 0,
      total: metrics.readyCount,
      currentFileName: photos[0]?.name || '',
      accumulatedBytes: 0,
      elapsedMs: 0,
    });

    try {
      const result = await generateBatchPdf(
        photos,
        settings,
        (prog) => setExportProgress(prog),
        controller.signal
      );

      if (result.phase === 'done' && result.finalBlobUrl && result.finalFileName) {
        triggerDownload(result.finalBlobUrl, result.finalFileName);
      }
    } catch (err) {
      setExportProgress({
        phase: 'error',
        completed: 0,
        total: metrics.readyCount,
        currentFileName: '',
        accumulatedBytes: 0,
        elapsedMs: 0,
        errorMessage: err instanceof Error ? err.message : 'PDF 產生失敗',
      });
    } finally {
      abortControllerRef.current = null;
    }
  };

  const handleCancelExport = () => {
    abortControllerRef.current?.abort();
  };

  const handleCloseExportModal = () => {
    if (exportProgress?.finalBlobUrl) {
      URL.revokeObjectURL(exportProgress.finalBlobUrl);
    }
    setExportProgress(null);
  };

  const handleDownloadAgain = () => {
    if (exportProgress?.finalBlobUrl && exportProgress.finalFileName) {
      triggerDownload(exportProgress.finalBlobUrl, exportProgress.finalFileName);
    }
  };

  const isExporting =
    exportProgress?.phase === 'processing' || exportProgress?.phase === 'finalizing';

  const gridClass =
    density === 'compact'
      ? 'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 gap-3'
      : 'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-4';

  const rangeStart = (safeCurrentPage - 1) * pageSize + 1;
  const rangeEnd = Math.min(displayedItems.length, safeCurrentPage * pageSize);

  const renderPaginationBar = () => {
    if (displayedItems.length <= 24) return null;

    const pageButtons: (number | 'ellipsis')[] = [];
    for (let p = 1; p <= totalPages; p++) {
      if (
        p === 1 ||
        p === totalPages ||
        (p >= safeCurrentPage - 1 && p <= safeCurrentPage + 1)
      ) {
        pageButtons.push(p);
      } else if (pageButtons[pageButtons.length - 1] !== 'ellipsis') {
        pageButtons.push('ellipsis');
      }
    }

    return (
      <div className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-xs text-slate-600 tabular-nums">
        <div className="flex items-center gap-3">
          <span>
            顯示第 <strong className="font-mono text-slate-900">{rangeStart}–{rangeEnd}</strong> 張
            <span className="mx-1.5 text-slate-300">/</span>
            共 <strong className="font-mono text-slate-900">{displayedItems.length}</strong> 張
          </span>

          <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-md">
            {([24, 48, 100] as const).map((sz) => (
              <button
                key={sz}
                type="button"
                onClick={() => {
                  setPageSize(sz);
                  setCurrentPage(1);
                }}
                className={`px-2 py-0.5 rounded font-medium transition-colors whitespace-nowrap ${
                  pageSize === sz
                    ? 'bg-white text-slate-950 shadow-sm'
                    : 'text-slate-600 hover:text-slate-950'
                }`}
              >
                {sz} 張/頁
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={safeCurrentPage <= 1}
            onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
            aria-label="上一頁"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 transition-colors"
          >
            <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
            上一頁
          </button>

          {pageButtons.map((item, idx) =>
            item === 'ellipsis' ? (
              <span key={`e-${idx}`} className="px-1.5 text-slate-400">
                …
              </span>
            ) : (
              <button
                key={item}
                type="button"
                onClick={() => setCurrentPage(item)}
                className={`min-w-[28px] px-2 py-1 rounded-md font-mono font-medium transition-colors ${
                  item === safeCurrentPage
                    ? 'bg-blue-700 text-white'
                    : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                {item}
              </button>
            )
          )}

          <button
            type="button"
            disabled={safeCurrentPage >= totalPages}
            onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
            aria-label="下一頁"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 transition-colors"
          >
            下一頁
            <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    );
  };

  void thumbVersion;

  return (
    <div
      className="min-h-screen flex flex-col bg-slate-50 text-slate-900"
      onDragEnter={handleStageDragEnter}
      onDragOver={handleStageDragOver}
      onDragLeave={handleStageDragLeave}
      onDrop={handleStageDrop}
    >
      {/* Hidden File & Folder Inputs */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="image/jpeg,image/png,image/webp,image/bmp,image/gif,image/avif"
        onChange={handleFileInputChange}
        className="hidden"
      />
      <input
        ref={folderInputRef}
        type="file"
        multiple
        webkitdirectory=""
        onChange={handleFileInputChange}
        className="hidden"
      />

      {/* Strict 3-Zone Top Bar */}
      <TopBar
        photoCount={metrics.readyCount}
        isExporting={isExporting}
        activeSection={activeSection}
        onNavigateSection={handleNavigateSection}
        onExportClick={handleStartExport}
      />

      {/* Global File Drop Overlay when photos already exist */}
      {isDraggingFiles && photos.length > 0 && (
        <div className="pointer-events-none fixed inset-0 z-40 bg-blue-900/20 backdrop-blur-[1px] flex items-center justify-center p-6">
          <div className="bg-white border-2 border-dashed border-blue-600 rounded-xl px-10 py-8 text-center shadow-lg">
            <ImagePlus className="w-8 h-8 text-blue-700 mx-auto mb-2" aria-hidden="true" />
            <p className="text-base font-semibold text-slate-950">放開滑鼠以加入照片至佇列</p>
            <p className="mt-1 text-xs text-slate-500 tabular-nums">
              剩餘可匯入 {Math.max(0, MAX_PHOTOS - photos.length)} 張（上限 {MAX_PHOTOS} 張）
            </p>
          </div>
        </div>
      )}

      {/* Main Workspace + Right Settings Studio */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-[calc(100vh-3.5rem)]">
        {/* Left Main Stage */}
        <main ref={workspaceRef} className="flex-1 min-w-0 flex flex-col scroll-mt-16">
          {/* Notice Banner */}
          {noticeBanner && (
            <div
              className={`px-4 sm:px-6 py-2.5 border-b flex items-center justify-between gap-3 text-xs leading-relaxed ${
                noticeBanner.tone === 'warning'
                  ? 'bg-amber-50 border-amber-200 text-amber-900'
                  : 'bg-blue-50/70 border-blue-200 text-blue-950'
              }`}
            >
              <span>{noticeBanner.text}</span>
              <button
                type="button"
                onClick={() => setNoticeBanner(null)}
                aria-label="關閉提示"
                className="p-0.5 hover:opacity-70 shrink-0"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          {photos.length === 0 ? (
            <div className="flex-1 flex items-center">
              <EmptyDropzone
                isDraggingFiles={isDraggingFiles}
                isLoadingSamples={isLoadingSamples}
                onSelectFiles={() => fileInputRef.current?.click()}
                onSelectFolder={() => folderInputRef.current?.click()}
                onLoadSamples={handleLoadSamples}
              />
            </div>
          ) : (
            <>
              {/* Workspace Toolbar */}
              <div className="bg-white border-b border-slate-200 px-4 sm:px-6 py-3 flex flex-col gap-3">
                {/* Row 1: Add photos + Unboxed summary metrics + Memory toggle + Clear all */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={photos.length >= MAX_PHOTOS}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-500 transition-colors whitespace-nowrap shrink-0"
                    >
                      <ImagePlus className="w-3.5 h-3.5" aria-hidden="true" />
                      新增照片
                    </button>

                    <button
                      type="button"
                      onClick={() => folderInputRef.current?.click()}
                      disabled={photos.length >= MAX_PHOTOS}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                    >
                      <FolderUp className="w-3.5 h-3.5" aria-hidden="true" />
                      匯入資料夾
                    </button>

                    <div className="ml-1 flex items-center gap-2 text-xs text-slate-500 tabular-nums">
                      <span>
                        已載入{' '}
                        <strong
                          className={`font-mono ${
                            photos.length >= MAX_PHOTOS ? 'text-amber-700' : 'text-slate-900'
                          }`}
                        >
                          {photos.length} / {MAX_PHOTOS}
                        </strong>{' '}
                        張
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{formatBytes(metrics.totalOriginalBytes)}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={handleToggleThumbnails}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                        thumbnailsPaused
                          ? 'bg-blue-50 border-blue-200 text-blue-800 hover:bg-blue-100'
                          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                      }`}
                    >
                      {thumbnailsPaused ? (
                        <>
                          <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                          載入本頁縮圖
                        </>
                      ) : (
                        <>
                          <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                          省記憶體（隱藏縮圖）
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={handleClearAll}
                      className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-red-600 transition-colors whitespace-nowrap shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      清空全部
                    </button>
                  </div>
                </div>

                {/* Row 2: Search, Orientation Filter, Quick Sort, View Mode & Density */}
                <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2.5 border-t border-slate-100">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative">
                      <Search
                        className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => {
                          setSearchQuery(e.target.value);
                          setCurrentPage(1);
                        }}
                        placeholder="搜尋檔名…"
                        className="w-40 sm:w-48 pl-8 pr-7 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-blue-600 focus:outline-none"
                      />
                      {searchQuery && (
                        <button
                          type="button"
                          onClick={() => {
                            setSearchQuery('');
                            setCurrentPage(1);
                          }}
                          aria-label="清除搜尋"
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                        >
                          <X className="w-3 h-3" aria-hidden="true" />
                        </button>
                      )}
                    </div>

                    <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg text-xs">
                      {(
                        [
                          { id: 'all', label: '全部' },
                          { id: 'auto-rotated', label: `已自動轉向 (${metrics.autoRotatedCount})` },
                          { id: 'manual', label: `手動旋轉 (${metrics.manualRotatedCount})` },
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => {
                            setOrientationFilter(tab.id);
                            setCurrentPage(1);
                          }}
                          className={`px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap tabular-nums ${
                            orientationFilter === tab.id
                              ? 'bg-white text-slate-950 shadow-sm'
                              : 'text-slate-600 hover:text-slate-950'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="inline-flex items-center gap-1.5 bg-white border border-slate-200 rounded-lg px-2 py-1">
                      <ArrowUpDown className="w-3.5 h-3.5 text-slate-500 shrink-0" aria-hidden="true" />
                      <select
                        aria-label="一鍵排序圖片順序"
                        defaultValue=""
                        onChange={(e) => {
                          if (e.target.value) {
                            handleSort(e.target.value as SortKey);
                            e.target.value = '';
                          }
                        }}
                        className="text-xs font-medium text-slate-700 bg-transparent focus:outline-none cursor-pointer pr-1"
                      >
                        <option value="" disabled>
                          快速排序…
                        </option>
                        <option value="name-asc">檔名自然排序 (A → Z)</option>
                        <option value="name-desc">檔名自然排序 (Z → A)</option>
                        <option value="date-asc">拍攝 / 修改時間 (舊 → 新)</option>
                        <option value="date-desc">拍攝 / 修改時間 (新 → 舊)</option>
                        <option value="size-desc">檔案大小 (大 → 小)</option>
                        <option value="size-asc">檔案大小 (小 → 大)</option>
                        <option value="reverse">反轉目前順序</option>
                      </select>
                    </div>

                    {viewMode === 'grid' && (
                      <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg text-xs">
                        <button
                          type="button"
                          onClick={() => setDensity('comfortable')}
                          className={`px-2 py-1 rounded-md font-medium transition-colors whitespace-nowrap ${
                            density === 'comfortable'
                              ? 'bg-white text-slate-950 shadow-sm'
                              : 'text-slate-600 hover:text-slate-950'
                          }`}
                        >
                          標準
                        </button>
                        <button
                          type="button"
                          onClick={() => setDensity('compact')}
                          className={`px-2 py-1 rounded-md font-medium transition-colors whitespace-nowrap ${
                            density === 'compact'
                              ? 'bg-white text-slate-950 shadow-sm'
                              : 'text-slate-600 hover:text-slate-950'
                          }`}
                        >
                          緊湊
                        </button>
                      </div>
                    )}

                    <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg">
                      <button
                        type="button"
                        onClick={() => setViewMode('grid')}
                        title="縮圖格線檢視"
                        className={`p-1.5 rounded-md transition-colors ${
                          viewMode === 'grid'
                            ? 'bg-white text-slate-950 shadow-sm'
                            : 'text-slate-500 hover:text-slate-950'
                        }`}
                      >
                        <LayoutGrid className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setViewMode('list')}
                        title="高密度列表檢視"
                        className={`p-1.5 rounded-md transition-colors ${
                          viewMode === 'list'
                            ? 'bg-white text-slate-950 shadow-sm'
                            : 'text-slate-500 hover:text-slate-950'
                        }`}
                      >
                        <List className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Contextual Batch Selection Action Bar */}
              {selectedIds.size > 0 && (
                <div className="sticky top-14 z-20 bg-slate-900 text-white px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex items-center gap-3 text-xs">
                    <span className="font-semibold tabular-nums">已選取 {selectedIds.size} 張</span>
                    <button
                      type="button"
                      onClick={
                        selectedIds.size === displayedItems.length
                          ? handleClearSelection
                          : handleSelectAllFiltered
                      }
                      className="inline-flex items-center gap-1 text-slate-300 hover:text-white underline underline-offset-2 whitespace-nowrap"
                    >
                      {selectedIds.size === displayedItems.length ? (
                        <>
                          <Square className="w-3.5 h-3.5" aria-hidden="true" />
                          取消全選
                        </>
                      ) : (
                        <>
                          <CheckSquare className="w-3.5 h-3.5" aria-hidden="true" />
                          全選全部 ({displayedItems.length})
                        </>
                      )}
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleBatchRotate(-90)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-slate-800 hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap"
                    >
                      <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                      左轉 90°
                    </button>
                    <button
                      type="button"
                      onClick={() => handleBatchRotate(90)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-slate-800 hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap"
                    >
                      <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
                      右轉 90°
                    </button>
                    <button
                      type="button"
                      onClick={() => handleBatchMove('top')}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-slate-800 hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap"
                    >
                      <ArrowUpToLine className="w-3.5 h-3.5" aria-hidden="true" />
                      移至最前
                    </button>
                    <button
                      type="button"
                      onClick={() => handleBatchMove('bottom')}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-slate-800 hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap"
                    >
                      <ArrowDownToLine className="w-3.5 h-3.5" aria-hidden="true" />
                      移至最後
                    </button>

                    {showBatchMovePrompt ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          const target = parseInt(batchMoveInput, 10);
                          if (!Number.isNaN(target) && target >= 1) {
                            handleBatchMove(target);
                          }
                        }}
                        className="inline-flex items-center gap-1 bg-slate-800 px-2 py-0.5 rounded-md"
                      >
                        <span className="text-xs text-slate-300">移至第</span>
                        <input
                          type="number"
                          min={1}
                          max={photos.length}
                          value={batchMoveInput}
                          autoFocus
                          onChange={(e) => setBatchMoveInput(e.target.value)}
                          placeholder="頁碼"
                          className="w-14 px-1.5 py-0.5 text-xs font-mono text-slate-900 bg-white rounded focus:outline-none"
                        />
                        <button
                          type="submit"
                          className="px-2 py-0.5 text-xs font-semibold bg-blue-600 hover:bg-blue-500 rounded"
                        >
                          確定
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowBatchMovePrompt(false)}
                          className="p-0.5 text-slate-400 hover:text-white"
                        >
                          <X className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </form>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setShowBatchMovePrompt(true)}
                        className="px-2.5 py-1 text-xs font-medium bg-slate-800 hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap"
                      >
                        移至指定頁碼…
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={handleRemoveSelected}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-red-600 hover:bg-red-700 rounded-md transition-colors whitespace-nowrap"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      刪除
                    </button>
                  </div>
                </div>
              )}

              {/* Subtle Reorder Hint + Top Pagination */}
              <div className="px-4 sm:px-6 pt-3 pb-1">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                  <span>
                    提示：拖曳列或卡片即可調整順序，點擊頁碼可直接輸入跳轉位置（1–{photos.length}），點擊任一項目可單張預覽清晰度。
                  </span>
                </div>
                {renderPaginationBar()}
              </div>

              {/* Photo Contact Sheet / High-Density List */}
              <div className="flex-1 px-4 sm:px-6 py-2">
                {visibleItems.length === 0 ? (
                  <div className="py-16 text-center bg-white border border-slate-200 rounded-xl">
                    <p className="text-sm font-medium text-slate-700">沒有符合目前篩選條件的圖片</p>
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        setOrientationFilter('all');
                        setCurrentPage(1);
                      }}
                      className="mt-3 px-3.5 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors"
                    >
                      重置篩選條件
                    </button>
                  </div>
                ) : viewMode === 'list' ? (
                  <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                    <div className="flex items-center gap-3 px-3 py-2 bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                      <span className="w-4 shrink-0" />
                      <button
                        type="button"
                        onClick={
                          selectedIds.size === displayedItems.length && displayedItems.length > 0
                            ? handleClearSelection
                            : handleSelectAllFiltered
                        }
                        aria-label="全選或取消全選"
                        className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                          selectedIds.size === displayedItems.length && displayedItems.length > 0
                            ? 'bg-blue-700 border-blue-700 text-white'
                            : 'border-slate-300 bg-white'
                        }`}
                      >
                        {selectedIds.size === displayedItems.length && displayedItems.length > 0 && (
                          <span className="block w-2 h-0.5 bg-white" />
                        )}
                      </button>
                      <span className="w-12 shrink-0">頁碼</span>
                      <span className="w-9 shrink-0">預覽</span>
                      <span className="flex-1 min-w-0">檔案名稱</span>
                      <span className="hidden sm:block shrink-0">方向狀態</span>
                      <span className="hidden lg:block w-20 text-right shrink-0">原始大小</span>
                      <span className="w-[116px] text-right shrink-0">操作</span>
                    </div>

                    {visibleItems.map(({ photo, originalIndex }) => (
                      <PhotoCard
                        key={photo.id}
                        photo={photo}
                        thumbnailUrl={thumbnailsPaused ? undefined : thumbnailCache.get(photo.id)}
                        thumbnailsPaused={thumbnailsPaused}
                        index={originalIndex}
                        totalCount={photos.length}
                        viewMode="list"
                        density={density}
                        orientationMode={settings.orientationMode}
                        autoRotateDirection={settings.autoRotateDirection}
                        isSelected={selectedIds.has(photo.id)}
                        isDragging={draggedIds.includes(photo.id)}
                        dropIndicator={
                          dropTarget && dropTarget.id === photo.id ? dropTarget.position : null
                        }
                        onToggleSelect={handleToggleSelect}
                        onRotate={handleRotateSingle}
                        onRemove={handleRemoveSingle}
                        onInspect={setInspectedPhotoId}
                        onMoveToPage={handleMoveSingleToPage}
                        onDragStart={handleCardDragStart}
                        onDragOver={handleCardDragOver}
                        onDragLeave={handleCardDragLeave}
                        onDrop={handleCardDrop}
                        onDragEnd={handleCardDragEnd}
                      />
                    ))}
                  </div>
                ) : (
                  <div className={gridClass}>
                    {visibleItems.map(({ photo, originalIndex }) => (
                      <PhotoCard
                        key={photo.id}
                        photo={photo}
                        thumbnailUrl={thumbnailsPaused ? undefined : thumbnailCache.get(photo.id)}
                        thumbnailsPaused={thumbnailsPaused}
                        index={originalIndex}
                        totalCount={photos.length}
                        viewMode="grid"
                        density={density}
                        orientationMode={settings.orientationMode}
                        autoRotateDirection={settings.autoRotateDirection}
                        isSelected={selectedIds.has(photo.id)}
                        isDragging={draggedIds.includes(photo.id)}
                        dropIndicator={
                          dropTarget && dropTarget.id === photo.id ? dropTarget.position : null
                        }
                        onToggleSelect={handleToggleSelect}
                        onRotate={handleRotateSingle}
                        onRemove={handleRemoveSingle}
                        onInspect={setInspectedPhotoId}
                        onMoveToPage={handleMoveSingleToPage}
                        onDragStart={handleCardDragStart}
                        onDragOver={handleCardDragOver}
                        onDragLeave={handleCardDragLeave}
                        onDrop={handleCardDrop}
                        onDragEnd={handleCardDragEnd}
                      />
                    ))}
                  </div>
                )}

                {/* Bottom Pagination */}
                <div className="mt-2 pb-4">{renderPaginationBar()}</div>
              </div>
            </>
          )}
        </main>

        {/* Right Settings & Export Studio Sidebar */}
        <SettingsSidebar
          settings={settings}
          photoCount={photos.length}
          readyCount={metrics.readyCount}
          unprobedCount={metrics.unprobedCount}
          totalOriginalBytes={metrics.totalOriginalBytes}
          estimatedPdfBytes={metrics.estimatedPdfBytes}
          autoRotatedCount={metrics.autoRotatedCount}
          manualRotatedCount={metrics.manualRotatedCount}
          mismatchedCount={metrics.mismatchedCount}
          isExporting={isExporting}
          onChangeSettings={handleChangeSettings}
          onSelectPreset={handleSelectPreset}
          onResetAllManualRotations={handleResetAllManualRotations}
          onOpenClarityTest={handleOpenClarityTest}
          onStartExport={handleStartExport}
          sectionRefs={{
            orientation: orientationSectionRef,
            compression: compressionSectionRef,
            layout: layoutSectionRef,
          }}
        />
      </div>

      {/* Full-Resolution Clarity & Orientation Inspector Modal */}
      <ClarityInspectorModal
        photos={photos}
        activePhotoId={inspectedPhotoId}
        settings={settings}
        onClose={() => setInspectedPhotoId(null)}
        onSelectPhotoId={setInspectedPhotoId}
        onRotatePhoto={handleRotateSingle}
        onResetPhotoRotation={handleResetSingleRotation}
      />

      {/* Streaming Batch PDF Export Progress & Summary Modal */}
      <ExportProgressModal
        progress={exportProgress}
        totalOriginalBytes={metrics.totalOriginalBytes}
        onCancel={handleCancelExport}
        onDownloadAgain={handleDownloadAgain}
        onClose={handleCloseExportModal}
      />
    </div>
  );
}
