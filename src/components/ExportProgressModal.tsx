import { CheckCircle2, FileDown, Loader2, X, AlertCircle } from 'lucide-react';
import type { ExportProgress } from '../types';
import { formatBytes } from '../utils/imageProcessor';

interface ExportProgressModalProps {
  progress: ExportProgress | null;
  totalOriginalBytes: number;
  onCancel: () => void;
  onDownloadAgain: () => void;
  onClose: () => void;
}

function formatDuration(ms: number): string {
  const sec = Math.max(0, Math.round(ms / 1000));
  if (sec < 60) return `${sec} 秒`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m} 分 ${s} 秒`;
}

export function ExportProgressModal({
  progress,
  totalOriginalBytes,
  onCancel,
  onDownloadAgain,
  onClose,
}: ExportProgressModalProps) {
  if (!progress) return null;

  const pct =
    progress.total > 0 ? Math.min(100, Math.round((progress.completed / progress.total) * 100)) : 0;

  const etaMs =
    progress.phase === 'processing' && progress.completed > 0
      ? (progress.elapsedMs / progress.completed) * (progress.total - progress.completed)
      : null;

  const finalReductionPct =
    progress.finalSizeBytes && totalOriginalBytes > 0
      ? Math.round(((totalOriginalBytes - progress.finalSizeBytes) / totalOriginalBytes) * 100)
      : null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="PDF 轉檔進度"
    >
      <div className="w-full max-w-md bg-white rounded-xl border border-slate-200 shadow-xl overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-base font-semibold text-slate-950">
            {progress.phase === 'done' && 'PDF 轉檔完成'}
            {progress.phase === 'processing' && '正在逐頁壓縮與合併 PDF'}
            {progress.phase === 'finalizing' && '正在封裝 PDF 檔案'}
            {progress.phase === 'cancelled' && '已取消轉檔'}
            {progress.phase === 'error' && '轉檔過程發生錯誤'}
          </h3>
          {(progress.phase === 'done' ||
            progress.phase === 'cancelled' ||
            progress.phase === 'error') && (
            <button
              type="button"
              onClick={onClose}
              aria-label="關閉視窗"
              className="p-1 text-slate-400 hover:text-slate-700 rounded"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          )}
        </div>

        {/* Body */}
        <div className="px-6 py-5">
          {(progress.phase === 'processing' || progress.phase === 'finalizing') && (
            <>
              <div className="flex items-baseline justify-between text-sm">
                <span className="font-medium text-slate-700 inline-flex items-center gap-2">
                  <Loader2 className="w-4 h-4 text-blue-700 animate-spin" aria-hidden="true" />
                  {progress.phase === 'finalizing' ? '寫入最終 PDF 結構…' : '處理中'}
                </span>
                <span className="font-mono font-semibold text-slate-950 tabular-nums">
                  {progress.completed} / {progress.total} 頁 ({pct}%)
                </span>
              </div>

              <div className="mt-3 h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-blue-700 transition-all duration-150"
                  style={{ width: `${pct}%` }}
                />
              </div>

              <p className="mt-3 text-xs text-slate-500 truncate" title={progress.currentFileName}>
                目前檔案：{progress.currentFileName}
              </p>

              <div className="mt-4 pt-3 border-t border-slate-100 grid grid-cols-3 gap-2 text-xs tabular-nums">
                <div>
                  <span className="block text-slate-400">已耗時</span>
                  <span className="font-mono text-slate-800">{formatDuration(progress.elapsedMs)}</span>
                </div>
                <div>
                  <span className="block text-slate-400">預估剩餘</span>
                  <span className="font-mono text-slate-800">
                    {etaMs !== null ? formatDuration(etaMs) : '計算中…'}
                  </span>
                </div>
                <div>
                  <span className="block text-slate-400">累計體積</span>
                  <span className="font-mono text-slate-800">
                    {formatBytes(progress.accumulatedBytes)}
                  </span>
                </div>
              </div>
            </>
          )}

          {progress.phase === 'done' && (
            <div>
              <div className="flex items-start gap-3">
                <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900 break-all">
                    {progress.finalFileName}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    檔案已自動開始下載，若瀏覽器未彈出儲存視窗，請點擊下方按鈕重新下載。
                  </p>
                </div>
              </div>

              <dl className="mt-5 pt-4 border-t border-slate-100 grid grid-cols-2 gap-y-3 gap-x-4 text-xs tabular-nums">
                <div>
                  <dt className="text-slate-500">總頁數</dt>
                  <dd className="mt-0.5 font-mono text-sm font-semibold text-slate-950">
                    {progress.total} 頁
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">輸出 PDF 大小</dt>
                  <dd className="mt-0.5 font-mono text-sm font-semibold text-slate-950">
                    {formatBytes(progress.finalSizeBytes || 0)}
                    {finalReductionPct !== null && finalReductionPct > 0 && (
                      <span className="ml-1.5 text-xs font-medium text-emerald-700">
                        (-{finalReductionPct}%)
                      </span>
                    )}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">原始圖片總計</dt>
                  <dd className="mt-0.5 font-mono text-slate-700">
                    {formatBytes(totalOriginalBytes)}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">總處理時間</dt>
                  <dd className="mt-0.5 font-mono text-slate-700">
                    {formatDuration(progress.elapsedMs)}
                  </dd>
                </div>
              </dl>
            </div>
          )}

          {progress.phase === 'cancelled' && (
            <p className="text-sm text-slate-600">
              您已取消本次批次轉檔作業（已處理 {progress.completed} / {progress.total} 頁），您的圖片清單與排序皆完整保留。
            </p>
          )}

          {progress.phase === 'error' && (
            <div className="flex items-start gap-2.5 text-sm text-red-700">
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
              <p>{progress.errorMessage || '產生 PDF 時發生未預期錯誤，請降低解析度或減少張數後重試。'}</p>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
          {progress.phase === 'processing' || progress.phase === 'finalizing' ? (
            <button
              type="button"
              onClick={onCancel}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors"
            >
              取消轉檔
            </button>
          ) : progress.phase === 'done' ? (
            <>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors"
              >
                返回編輯
              </button>
              <button
                type="button"
                onClick={onDownloadAgain}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors"
              >
                <FileDown className="w-3.5 h-3.5" aria-hidden="true" />
                重新下載 PDF
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors"
            >
              關閉
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
