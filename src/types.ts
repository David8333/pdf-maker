export const MAX_PHOTOS = 500;

export type OrientationMode = 'portrait' | 'landscape' | 'original';
export type AutoRotateDirection = 90 | 270;
export type RotationAngle = 0 | 90 | 180 | 270;
export type CompressionPreset = 'crisp' | 'balanced' | 'compact' | 'custom';
export type ClarityMode = 'none' | 'sharpen' | 'document';
export type PageSizeMode = 'a4' | 'letter' | 'fit';
export type MarginMode = 'none' | 'narrow' | 'standard';
export type ViewMode = 'grid' | 'list';
export type GridDensity = 'comfortable' | 'compact';
export type SortKey =
  | 'name-asc'
  | 'name-desc'
  | 'date-asc'
  | 'date-desc'
  | 'size-desc'
  | 'size-asc'
  | 'reverse';

export interface PhotoItem {
  id: string;
  file: File;
  name: string;
  size: number;
  lastModified: number;
  /** EXIF-corrected upright width in pixels */
  naturalWidth: number;
  /** EXIF-corrected upright height in pixels */
  naturalHeight: number;
  /** True once exact dimensions are known from fast header parser or decode */
  dimensionsKnown: boolean;
  /** User-applied manual rotation on top of auto-orientation alignment */
  manualRotation: RotationAngle;
  status: 'ready' | 'error';
  errorMessage?: string;
}

export interface PdfSettings {
  fileName: string;
  orientationMode: OrientationMode;
  autoRotateDirection: AutoRotateDirection;
  preset: CompressionPreset;
  /** JPEG quality 0.45 - 0.96 */
  jpegQuality: number;
  /** Maximum long-edge resolution in pixels (1000 - 3000) */
  maxLongEdge: number;
  clarityMode: ClarityMode;
  pageSize: PageSizeMode;
  margin: MarginMode;
  showPageNumbers: boolean;
}

export interface EffectiveTransform {
  baseAutoRotation: RotationAngle;
  totalRotation: RotationAngle;
  autoRotated: boolean;
  outputWidth: number;
  outputHeight: number;
  outputOrientation: 'portrait' | 'landscape' | 'square';
  matchesTargetOrientation: boolean;
}

export interface ExportProgress {
  phase: 'processing' | 'finalizing' | 'done' | 'cancelled' | 'error';
  completed: number;
  total: number;
  currentFileName: string;
  accumulatedBytes: number;
  elapsedMs: number;
  finalBlobUrl?: string;
  finalSizeBytes?: number;
  finalFileName?: string;
  errorMessage?: string;
}

export interface PresetSpec {
  id: Exclude<CompressionPreset, 'custom'>;
  label: string;
  shortDesc: string;
  jpegQuality: number;
  maxLongEdge: number;
  clarityMode: ClarityMode;
  estimatedKbPerPhoto: number;
}

export const COMPRESSION_PRESETS: PresetSpec[] = [
  {
    id: 'crisp',
    label: '極致清晰',
    shortDesc: '細字文件、合約與高畫質掃描',
    jpegQuality: 0.86,
    maxLongEdge: 2200,
    clarityMode: 'sharpen',
    estimatedKbPerPhoto: 260,
  },
  {
    id: 'balanced',
    label: '平衡推薦',
    shortDesc: '200 DPI 清晰可讀與理想檔案大小',
    jpegQuality: 0.76,
    maxLongEdge: 1650,
    clarityMode: 'sharpen',
    estimatedKbPerPhoto: 135,
  },
  {
    id: 'compact',
    label: '輕量傳輸',
    shortDesc: '150 DPI 適合通訊軟體與郵件寄送',
    jpegQuality: 0.66,
    maxLongEdge: 1280,
    clarityMode: 'sharpen',
    estimatedKbPerPhoto: 78,
  },
];

export const DEFAULT_PDF_SETTINGS: PdfSettings = {
  fileName: '批次合併文件',
  orientationMode: 'portrait',
  autoRotateDirection: 90,
  preset: 'balanced',
  jpegQuality: 0.76,
  maxLongEdge: 1650,
  clarityMode: 'sharpen',
  pageSize: 'a4',
  margin: 'narrow',
  showPageNumbers: true,
};
