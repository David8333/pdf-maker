import {
  FileDown,
  RotateCcw,
  RotateCw,
  SlidersHorizontal,
  ZoomIn,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import {
  COMPRESSION_PRESETS,
  type AutoRotateDirection,
  type ClarityMode,
  type CompressionPreset,
  type MarginMode,
  type OrientationMode,
  type PageSizeMode,
  type PdfSettings,
} from '../types';
import { formatBytes } from '../utils/imageProcessor';

interface SettingsSidebarProps {
  settings: PdfSettings;
  photoCount: number;
  readyCount: number;
  unprobedCount: number;
  totalOriginalBytes: number;
  estimatedPdfBytes: number;
  autoRotatedCount: number;
  manualRotatedCount: number;
  mismatchedCount: number;
  isExporting: boolean;
  onChangeSettings: (patch: Partial<PdfSettings>) => void;
  onSelectPreset: (preset: Exclude<CompressionPreset, 'custom'>) => void;
  onResetAllManualRotations: () => void;
  onOpenClarityTest: () => void;
  onStartExport: () => void;
  sectionRefs: {
    orientation: React.RefObject<HTMLDivElement | null>;
    compression: React.RefObject<HTMLDivElement | null>;
    layout: React.RefObject<HTMLDivElement | null>;
  };
}

const LONG_EDGE_OPTIONS: { value: number; label: string; dpiHint: string }[] = [
  { value: 1280, label: '1280 px', dpiHint: '約 150 DPI' },
  { value: 1650, label: '1650 px', dpiHint: '約 200 DPI' },
  { value: 2200, label: '2200 px', dpiHint: '約 260 DPI' },
  { value: 3000, label: '3000 px', dpiHint: '約 350 DPI' },
];

export function SettingsSidebar({
  settings,
  photoCount,
  readyCount,
  unprobedCount,
  totalOriginalBytes,
  estimatedPdfBytes,
  autoRotatedCount,
  manualRotatedCount,
  mismatchedCount,
  isExporting,
  onChangeSettings,
  onSelectPreset,
  onResetAllManualRotations,
  onOpenClarityTest,
  onStartExport,
  sectionRefs,
}: SettingsSidebarProps) {
  const reductionPct =
    totalOriginalBytes > 0 && estimatedPdfBytes > 0
      ? Math.round(((totalOriginalBytes - estimatedPdfBytes) / totalOriginalBytes) * 100)
      : 0;

  return (
    <aside className="w-full lg:w-[352px] xl:w-[372px] shrink-0 bg-white border-t lg:border-t-0 lg:border-l border-slate-200 flex flex-col">
      <div className="flex-1 overflow-y-auto divide-y divide-slate-200">
        {/* Section 1: Orientation Consistency */}
        <section ref={sectionRefs.orientation} className="p-5 scroll-mt-16">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900">1. 方向一致化</h2>
            {manualRotatedCount > 0 && (
              <button
                type="button"
                onClick={onResetAllManualRotations}
                className="text-xs font-medium text-blue-700 hover:text-blue-900 hover:underline whitespace-nowrap shrink-0"
              >
                重置 {manualRotatedCount} 張手動旋轉
              </button>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-500 leading-relaxed">
            自動修正手機 EXIF 旋轉，並將直橫混雜的照片統一對齊。
          </p>

          <div
            role="radiogroup"
            aria-label="頁面方向模式"
            className="mt-3 grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg"
          >
            {(
              [
                { id: 'portrait', label: '統一為直向' },
                { id: 'landscape', label: '統一為橫向' },
                { id: 'original', label: '依原圖方向' },
              ] as { id: OrientationMode; label: string }[]
            ).map((opt) => {
              const active = settings.orientationMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => onChangeSettings({ orientationMode: opt.id })}
                  className={`px-2 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-white text-slate-950 shadow-sm'
                      : 'text-slate-600 hover:text-slate-950'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {settings.orientationMode !== 'original' && (
            <div className="mt-3 flex items-center justify-between gap-2 text-xs">
              <span className="text-slate-600 shrink-0">自動轉向角度</span>
              <div className="inline-flex items-center gap-1 p-0.5 bg-slate-100 rounded-md">
                {(
                  [
                    { val: 90, label: '順時針 90°', Icon: RotateCw },
                    { val: 270, label: '逆時針 90°', Icon: RotateCcw },
                  ] as { val: AutoRotateDirection; label: string; Icon: typeof RotateCw }[]
                ).map(({ val, label, Icon }) => {
                  const active = settings.autoRotateDirection === val;
                  return (
                    <button
                      key={val}
                      type="button"
                      onClick={() => onChangeSettings({ autoRotateDirection: val })}
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-white text-slate-950 shadow-sm'
                          : 'text-slate-600 hover:text-slate-950'
                      }`}
                    >
                      <Icon className="w-3 h-3" aria-hidden="true" />
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Live Orientation Alignment Summary */}
          {readyCount > 0 && (
            <div className="mt-3 pt-3 border-t border-slate-100 text-xs leading-relaxed">
              {settings.orientationMode === 'original' ? (
                <p className="text-slate-600">
                  目前保留每張圖片 EXIF 校正後的原始直橫方向。
                </p>
              ) : mismatchedCount > 0 ? (
                <div className="flex items-start gap-1.5 text-amber-700">
                  <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden="true" />
                  <span>
                    有 <strong className="font-mono tabular-nums">{mismatchedCount}</strong> 張因手動旋轉與目標方向不同，可點上方「重置手動旋轉」恢復全冊一致。
                  </span>
                </div>
              ) : unprobedCount > 0 ? (
                <div className="flex items-start gap-1.5 text-emerald-700">
                  <CheckCircle2 className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden="true" />
                  <span>
                    匯出時將逐頁讀取 EXIF 並自動將全冊 <strong className="font-mono tabular-nums">{readyCount}</strong> 頁統一對齊為
                    {settings.orientationMode === 'portrait' ? '直向' : '橫向'}。
                  </span>
                </div>
              ) : (
                <div className="flex items-start gap-1.5 text-emerald-700">
                  <CheckCircle2 className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden="true" />
                  <span>
                    全冊 <strong className="font-mono tabular-nums">{readyCount}</strong> 頁方向已完全一致
                    {autoRotatedCount > 0 && (
                      <>
                        （含自動對齊 <strong className="font-mono tabular-nums">{autoRotatedCount}</strong> 張）
                      </>
                    )}
                    。
                  </span>
                </div>
              )}
            </div>
          )}
        </section>

        {/* Section 2: Compression & Clarity */}
        <section ref={sectionRefs.compression} className="p-5 scroll-mt-16">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900">2. 壓縮與文字清晰度</h2>
            <span className="text-xs font-mono text-slate-500 tabular-nums">
              {settings.maxLongEdge}px · {Math.round(settings.jpegQuality * 100)}%
            </span>
          </div>

          {/* Presets */}
          <div className="mt-3 grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
            {COMPRESSION_PRESETS.map((preset) => {
              const active = settings.preset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onSelectPreset(preset.id)}
                  className={`px-2 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-white text-slate-950 shadow-sm'
                      : 'text-slate-600 hover:text-slate-950'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          <p className="mt-2 text-xs text-slate-500">
            {settings.preset === 'custom'
              ? '已套用自訂解析度與壓縮品質參數。'
              : COMPRESSION_PRESETS.find((p) => p.id === settings.preset)?.shortDesc}
          </p>

          {/* Max Long-Edge Resolution */}
          <div className="mt-4">
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              長邊解析度上限（避免過度縮圖導致糊字）
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              {LONG_EDGE_OPTIONS.map((opt) => {
                const active = settings.maxLongEdge === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() =>
                      onChangeSettings({ maxLongEdge: opt.value, preset: 'custom' })
                    }
                    className={`flex items-center justify-between px-2.5 py-1.5 rounded-md border text-xs transition-colors ${
                      active
                        ? 'border-blue-600 bg-blue-50/60 text-blue-900 font-medium'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    <span className="font-mono tabular-nums">{opt.label}</span>
                    <span className="text-[11px] text-slate-500">{opt.dpiHint}</span>
                  </button>
                );
              })}
            </div>
            {readyCount >= 100 && settings.maxLongEdge >= 2200 && (
              <p className="mt-1.5 text-[11px] text-amber-700 leading-relaxed">
                超過 100 頁時建議改選 1650 px（約 200 DPI）或 1280 px，在手機與瀏覽器上最穩定且依然清晰可讀。
              </p>
            )}
          </div>

          {/* JPEG Quality Slider */}
          <div className="mt-4">
            <div className="flex items-center justify-between text-xs mb-1">
              <label htmlFor="jpeg-quality-range" className="font-medium text-slate-700">
                JPEG 畫質保留
              </label>
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {Math.round(settings.jpegQuality * 100)}%
              </span>
            </div>
            <input
              id="jpeg-quality-range"
              type="range"
              min={50}
              max={96}
              step={2}
              value={Math.round(settings.jpegQuality * 100)}
              onChange={(e) =>
                onChangeSettings({
                  jpegQuality: Number(e.target.value) / 100,
                  preset: 'custom',
                })
              }
              className="w-full accent-blue-700 cursor-pointer"
            />
            <div className="flex justify-between text-[11px] text-slate-400 mt-0.5">
              <span>體積較小 (50%)</span>
              <span>清晰均衡 (76%)</span>
              <span>極致原畫 (96%)</span>
            </div>
          </div>

          {/* Clarity / Text Sharpening Mode */}
          <div className="mt-4">
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              文字清晰強化
            </label>
            <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
              {(
                [
                  { id: 'none', label: '關閉' },
                  { id: 'sharpen', label: '輕度銳化' },
                  { id: 'document', label: '文件增白' },
                ] as { id: ClarityMode; label: string }[]
              ).map((opt) => {
                const active = settings.clarityMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onChangeSettings({ clarityMode: opt.id })}
                    className={`px-2 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-white text-slate-950 shadow-sm'
                        : 'text-slate-600 hover:text-slate-950'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
            <p className="mt-1.5 text-[11px] text-slate-500 leading-relaxed">
              {settings.clarityMode === 'none' && '保持原始相機色調與平滑質感，適合人像或風景照片。'}
              {settings.clarityMode === 'sharpen' && '縮圖後自動進行邊緣銳化，讓發票、表格與細字保持清晰。'}
              {settings.clarityMode === 'document' && '提亮紙張底色並強化墨水對比，專為翻拍文件與筆記設計。'}
            </p>
          </div>

          {/* Size Estimation + Live Clarity Test */}
          {readyCount > 0 && (
            <div className="mt-4 pt-3.5 border-t border-slate-100">
              <div className="flex items-baseline justify-between text-xs">
                <span className="text-slate-500">原始圖片總計</span>
                <span className="font-mono text-slate-700 tabular-nums">
                  {formatBytes(totalOriginalBytes)}
                </span>
              </div>
              <div className="mt-1 flex items-baseline justify-between text-xs">
                <span className="text-slate-700 font-medium">預估 PDF 大小</span>
                <span className="font-mono font-semibold text-slate-950 tabular-nums">
                  約 {formatBytes(estimatedPdfBytes)}
                  {reductionPct > 0 && (
                    <span className="ml-1.5 text-emerald-700">(-{reductionPct}%)</span>
                  )}
                </span>
              </div>

              <button
                type="button"
                onClick={onOpenClarityTest}
                className="mt-3 w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-blue-800 bg-blue-50/70 border border-blue-200 rounded-lg hover:bg-blue-100/70 transition-colors"
              >
                <ZoomIn className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                實測壓縮後清晰度與實際大小
              </button>
            </div>
          )}
        </section>

        {/* Section 3: Page Layout & Output */}
        <section ref={sectionRefs.layout} className="p-5 scroll-mt-16">
          <h2 className="text-sm font-semibold text-slate-900">3. 版面與輸出</h2>

          <div className="mt-3">
            <label htmlFor="pdf-filename" className="block text-xs font-medium text-slate-700 mb-1">
              輸出檔名
            </label>
            <div className="flex items-center rounded-lg border border-slate-300 bg-white focus-within:border-blue-600 focus-within:ring-1 focus-within:ring-blue-600 overflow-hidden">
              <input
                id="pdf-filename"
                type="text"
                value={settings.fileName}
                onChange={(e) => onChangeSettings({ fileName: e.target.value })}
                placeholder="批次合併文件"
                className="flex-1 min-w-0 px-3 py-1.5 text-sm text-slate-900 bg-transparent focus:outline-none"
              />
              <span className="px-2.5 py-1.5 text-xs font-mono text-slate-500 bg-slate-50 border-l border-slate-200 shrink-0">
                .pdf
              </span>
            </div>
          </div>

          <div className="mt-3.5">
            <label className="block text-xs font-medium text-slate-700 mb-1.5">紙張尺寸</label>
            <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
              {(
                [
                  { id: 'a4', label: 'A4 標準' },
                  { id: 'letter', label: 'Letter' },
                  { id: 'fit', label: '原圖滿版' },
                ] as { id: PageSizeMode; label: string }[]
              ).map((opt) => {
                const active = settings.pageSize === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onChangeSettings({ pageSize: opt.id })}
                    className={`px-2 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-white text-slate-950 shadow-sm'
                        : 'text-slate-600 hover:text-slate-950'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {settings.pageSize !== 'fit' && (
            <div className="mt-3.5">
              <label className="block text-xs font-medium text-slate-700 mb-1.5">頁面留白</label>
              <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
                {(
                  [
                    { id: 'none', label: '無邊距' },
                    { id: 'narrow', label: '窄邊距' },
                    { id: 'standard', label: '標準 12mm' },
                  ] as { id: MarginMode; label: string }[]
                ).map((opt) => {
                  const active = settings.margin === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onChangeSettings({ margin: opt.id })}
                      className={`px-2 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-white text-slate-950 shadow-sm'
                          : 'text-slate-600 hover:text-slate-950'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <label className="mt-4 flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={settings.showPageNumbers}
              onChange={(e) => onChangeSettings({ showPageNumbers: e.target.checked })}
              className="w-4 h-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
            />
            <span>頁尾置中加入頁碼（例如 1 / {Math.max(photoCount, 500)}）</span>
          </label>
        </section>
      </div>

      {/* Bottom Sticky Action Area */}
      <div className="p-4 border-t border-slate-200 bg-slate-50/80">
        <button
          type="button"
          onClick={onStartExport}
          disabled={readyCount === 0 || isExporting}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 active:bg-blue-900 disabled:bg-slate-200 disabled:text-slate-500 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-blue-600"
        >
          <FileDown className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span className="tabular-nums">
            {readyCount > 0 ? `開始轉檔並下載 PDF（${readyCount} 頁）` : '請先上傳照片'}
          </span>
        </button>

        <div className="mt-2 flex items-center justify-center gap-1.5 text-[11px] text-slate-500">
          <SlidersHorizontal className="w-3 h-3 shrink-0" aria-hidden="true" />
          <span>純本機瀏覽器運算 · 照片絕不上傳雲端</span>
        </div>
      </div>
    </aside>
  );
}
