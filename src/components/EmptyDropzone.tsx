import { FolderUp, ImagePlus, Layers } from 'lucide-react';

interface EmptyDropzoneProps {
  isDraggingFiles: boolean;
  isLoadingSamples: boolean;
  onSelectFiles: () => void;
  onSelectFolder: () => void;
  onLoadSamples: () => void;
}

export function EmptyDropzone({
  isDraggingFiles,
  isLoadingSamples,
  onSelectFiles,
  onSelectFolder,
  onLoadSamples,
}: EmptyDropzoneProps) {
  return (
    <div className="w-full max-w-4xl mx-auto py-8 sm:py-12 px-4 sm:px-6">
      <div
        className={`rounded-xl border-2 border-dashed transition-colors p-8 sm:p-14 text-center bg-white ${
          isDraggingFiles
            ? 'border-blue-600 bg-blue-50/40'
            : 'border-slate-300 hover:border-slate-400'
        }`}
      >
        <div className="w-12 h-12 mx-auto rounded-xl bg-slate-100 text-blue-700 flex items-center justify-center mb-6">
          <ImagePlus className="w-6 h-6" aria-hidden="true" />
        </div>

        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 max-w-2xl mx-auto [text-wrap:balance]">
          一次上傳最多 500 張照片，整齊合併為一份清晰 PDF
        </h1>

        <p className="mt-3 text-sm sm:text-base text-slate-600 max-w-xl mx-auto leading-relaxed">
          拖曳照片或資料夾至此處即可開始。所有壓縮、方向自動對齊與 PDF 封裝皆在您的瀏覽器本機完成，檔案不經外部伺服器。
        </p>

        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={onSelectFiles}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-blue-600"
          >
            <ImagePlus className="w-4 h-4 shrink-0" aria-hidden="true" />
            選擇照片（最多 500 張）
          </button>

          <button
            type="button"
            onClick={onSelectFolder}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 hover:text-slate-950 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-blue-600"
          >
            <FolderUp className="w-4 h-4 shrink-0" aria-hidden="true" />
            匯入整個資料夾
          </button>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-center gap-2 text-xs text-slate-500">
          <span>支援 JPG · PNG · WebP · HEIC / HEIF · BMP</span>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={onLoadSamples}
            disabled={isLoadingSamples}
            className="inline-flex items-center gap-1 text-blue-700 hover:text-blue-900 font-medium underline underline-offset-4 disabled:opacity-50"
          >
            <Layers className="w-3.5 h-3.5" aria-hidden="true" />
            {isLoadingSamples ? '正在建立範例文件…' : '載入 8 張範例文件體驗'}
          </button>
        </div>

        <p className="mt-3 text-xs text-slate-400 max-w-lg mx-auto">
          上傳超過 100 張時會自動啟用省記憶體模式（極速清單不預先解圖）；若手機或瀏覽器單次選取過多檔案容易閃退，亦可分批點選「新增照片」累積至 500 張後一次合併。
        </p>
      </div>

      {/* Unboxed editorial workflow guide below hairline divider */}
      <div className="mt-10 pt-8 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">01. 500 張串流批次處理</h2>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
            採用低記憶體縮圖與逐頁串流寫入架構，處理數百張高解析手機照片依然流暢穩定。
          </p>
        </div>
        <div>
          <h2 className="text-sm font-semibold text-slate-900">02. EXIF 與方向自動一致</h2>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
            自動修正相機旋轉標記，並將直橫混雜的照片統一對齊為直向或橫向，不歪斜不倒置。
          </p>
        </div>
        <div>
          <h2 className="text-sm font-semibold text-slate-900">03. 拖曳與頁碼精準排序</h2>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
            支援拖曳調序、自然檔名排序（IMG_2 在 IMG_10 前）、多選搬移與直接輸入頁碼跳轉。
          </p>
        </div>
        <div>
          <h2 className="text-sm font-semibold text-slate-900">04. 文字銳化清晰壓縮</h2>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
            多階縮放搭配文件清晰增強，大幅減少檔案體積同時確保發票、合約與手寫字清楚可讀。
          </p>
        </div>
      </div>
    </div>
  );
}
