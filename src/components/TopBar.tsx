import { FileDown } from 'lucide-react';

interface TopBarProps {
  photoCount: number;
  isExporting: boolean;
  activeSection: 'workspace' | 'orientation' | 'compression' | 'layout';
  onNavigateSection: (section: 'workspace' | 'orientation' | 'compression' | 'layout') => void;
  onExportClick: () => void;
}

export function TopBar({
  photoCount,
  isExporting,
  activeSection,
  onNavigateSection,
  onExportClick,
}: TopBarProps) {
  const navItems: { id: 'workspace' | 'orientation' | 'compression' | 'layout'; label: string }[] = [
    { id: 'workspace', label: '圖片整理' },
    { id: 'orientation', label: '方向一致' },
    { id: 'compression', label: '清晰壓縮' },
    { id: 'layout', label: '版面輸出' },
  ];

  return (
    <header className="sticky top-0 z-30 h-14 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-8">
      {/* Zone 1: Brand wordmark only */}
      <button
        type="button"
        onClick={() => onNavigateSection('workspace')}
        className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
      >
        卷頁工坊
      </button>

      {/* Zone 2: Clean single-line navigation links */}
      <nav
        aria-label="工作區導覽"
        className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600"
      >
        {navItems.map((item) => {
          const isActive = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigateSection(item.id)}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                isActive
                  ? 'text-slate-950 border-blue-700'
                  : 'text-slate-600 border-transparent hover:text-slate-950 hover:border-slate-300'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>

      {/* Zone 3: Single Primary Action */}
      <div className="flex items-center shrink-0">
        <button
          type="button"
          onClick={onExportClick}
          disabled={photoCount === 0 || isExporting}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 active:bg-blue-900 disabled:bg-slate-200 disabled:text-slate-500 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-blue-600"
        >
          <FileDown className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span className="tabular-nums">
            {photoCount > 0 ? `匯出 PDF（${photoCount} 頁）` : '匯出 PDF'}
          </span>
        </button>
      </div>
    </header>
  );
}
