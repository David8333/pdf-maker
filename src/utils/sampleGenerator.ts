/**
 * Generates 8 realistic high-resolution sample document & field photos (with mixed
 * portrait and sideways landscape orientations) so users can test orientation unification,
 * drag-and-drop sorting, text-clarity inspection, and real PDF export immediately.
 */

interface SampleSpec {
  fileName: string;
  width: number;
  height: number;
  title: string;
  subtitle: string;
  tag: string;
  accent: string;
  lines: string[];
  tableRows: [string, string, string][];
  sidewaysScan?: boolean;
}

const SAMPLES: SampleSpec[] = [
  {
    fileName: '01_工程驗收紀錄表.jpg',
    width: 1400,
    height: 1980,
    title: '建築機電設備驗收紀錄表',
    subtitle: '編號：DOC-2026-0412 · 第 1 頁（主配電盤檢核）',
    tag: '直式文件原稿',
    accent: '#1D4ED8',
    lines: [
      '1. 主斷路器絕緣電阻實測值皆大於 50 MΩ，符合台電屋內線路裝置規則。',
      '2. 接地銅排鎖固扭力經扭力扳手複驗合格，相序 R-S-T 標示清晰無誤。',
      '3. 緊急發電機切換測試（ATS）於 8.4 秒內完成供電切換，指標正常。',
      '4. 備註：現場溫濕度 24.5°C / 56% RH，已留存紅外線熱顯像佐證。',
    ],
    tableRows: [
      ['ATS 自動切換開關', '8.4 秒', '合格'],
      ['絕緣電阻測試 (L1-G)', '128 MΩ', '合格'],
      ['相序與電壓平衡', '220.4 V', '合格'],
      ['盤面標示與銘牌', '完整清晰', '合格'],
    ],
  },
  {
    fileName: '02_採購報價明細_橫拍.jpg',
    width: 1980,
    height: 1400,
    title: '年度設備採購報價單（橫向拍攝）',
    subtitle: '此範例刻意以橫向寬幅產生，測試「統一為直向」自動旋轉對齊',
    tag: '橫向拍攝範例',
    accent: '#0F766E',
    lines: [
      '交貨期限：簽約後 21 個日曆天內送達台北南港倉儲中心。',
      '付款條件：驗收合格並收受統一發票後 30 日電匯結清。',
      '保固條款：原廠硬體保固三年，含每季一次定期預防性保養檢修。',
    ],
    tableRows: [
      ['工業級溫濕度感測器 × 24', 'NT$ 86,400', '含校正報告'],
      ['高速光纖交換器 24-Port × 4', 'NT$ 124,000', '三年保固'],
      ['不斷電系統 3000VA × 6', 'NT$ 95,400', '含安裝定位'],
    ],
    sidewaysScan: true,
  },
  {
    fileName: '03_專案會議紀要.jpg',
    width: 1400,
    height: 1980,
    title: '第二季產品交付里程碑會議紀要',
    subtitle: '會議日期：2026 年 12 月 18 日 · 主持：林經理',
    tag: '直式會議筆記',
    accent: '#334155',
    lines: [
      '決議一：所有批次照片歸檔流程須統一轉成 A4 直向 PDF 並壓縮至 100 MB 以內。',
      '決議二：細小發票號碼與條碼在壓縮後仍須保持 100% 清晰可辨識，不得模糊。',
      '決議三：檔案依自然編號順序排列（IMG_1 至 IMG_500），並於頁尾加上頁碼。',
      '追蹤事項：由品保組於本週五前完成 300 頁實測檔案驗證並回覆報告。',
    ],
    tableRows: [
      ['批次上傳容量上限', '500 張', '已確認'],
      ['頁面方向一致性', '統一為直向', '已確認'],
      ['文字清晰度標準', '200 DPI 銳化', '已確認'],
    ],
  },
  {
    fileName: '04_現場配管平面圖_橫拍.jpg',
    width: 1980,
    height: 1400,
    title: 'B2 機房冷卻水管路配置示意圖',
    subtitle: '圖號：MEP-B2-009 · 比例尺 1:50（橫式拍攝原圖）',
    tag: '橫式圖面範例',
    accent: '#B45309',
    lines: [
      '主幹管採用 Ø150mm 不鏽鋼壓接管，保溫層厚度 30mm 並覆蓋鋁皮保護。',
      '壓力計與溫度計安裝於檢修平台高度 1.5m 處，便於日常巡檢抄表。',
    ],
    tableRows: [
      ['冰水主幹管 CHW-S', 'Ø150 mm', '7.2°C'],
      ['冰水回水管 CHW-R', 'Ø150 mm', '12.4°C'],
      ['冷凝排水管 CD', 'Ø50 mm', '坡度 1/100'],
    ],
    sidewaysScan: true,
  },
  {
    fileName: '05_差旅費用憑證彙整.jpg',
    width: 1400,
    height: 1980,
    title: '差旅交通費與住宿憑證黏貼單',
    subtitle: '申請人：陳品妍 · 部門：技術服務部 · 單號：EXP-8821',
    tag: '收據憑證掃描',
    accent: '#1D4ED8',
    lines: [
      '高鐵台北—左營標準車廂來回票券共 2 張，票號 2612-0849-1120。',
      '高雄商務旅館標準單人房住宿 2 晚，統一編號 24589012 已核對無誤。',
      '客戶端技術支援簽收單已附於次頁，共計報銷金額 NT$ 9,680 元整。',
    ],
    tableRows: [
      ['高鐵來回票（12/14–12/16）', 'NT$ 2,980', '已附票根'],
      ['商務住宿費（2 晚含稅）', 'NT$ 6,200', '電子發票'],
      ['市區計程車資（2 趟）', 'NT$ 500', '收據正本'],
    ],
  },
  {
    fileName: '06_合約條款附件.jpg',
    width: 1400,
    height: 1980,
    title: '技術維護服務合約 — 附件三（服務水準協議）',
    subtitle: '合約編號：SLA-2026-091 · 機密等級：內部限閱',
    tag: '合約掃描文件',
    accent: '#0F172A',
    lines: [
      '第一條：緊急故障（P1）回應時間不得超過 30 分鐘，4 小時內提供臨時復原方案。',
      '第二條：重大問題（P2）於 2 小時內回應，並於 1 個工作日內交付根因分析報告。',
      '第三條：年度系統可用率保證達 99.95% 以上，排定維護須提前七日書面通知。',
      '第四條：雙方就本協議交付之紙本文件皆須掃描建檔為不可竄改之 PDF 副本。',
    ],
    tableRows: [
      ['P1 系統中斷', '30 分鐘內', '4 小時復原'],
      ['P2 核心異常', '2 小時內', '1 工作日'],
      ['P3 一般諮詢', '1 工作日', '3 工作日'],
    ],
  },
  {
    fileName: '07_倉儲盤點清單_橫拍.jpg',
    width: 1980,
    height: 1400,
    title: '第四季零組件庫存抽盤清冊（橫拍）',
    subtitle: '盤點庫區：A 棟三樓恆溫室 · 複核：張志豪',
    tag: '橫向盤點表',
    accent: '#4338CA',
    lines: [
      '本次抽盤共計 128 項料號，帳料相符率 100%，無過期或受潮呆料。',
      '安全庫存水位低於警戒線之 2 項耗材已自動觸發請購單號 PR-2026-773。',
    ],
    tableRows: [
      ['SKU-A104 精密軸承', '帳面 420 / 實盤 420', '相符'],
      ['SKU-B219 光學濾片', '帳面 185 / 實盤 185', '相符'],
      ['SKU-C088 密封墊圈', '帳面 960 / 實盤 960', '相符'],
    ],
    sidewaysScan: true,
  },
  {
    fileName: '08_期末結案簽核頁.jpg',
    width: 1400,
    height: 1980,
    title: '專案結案報告與最終核定簽署頁',
    subtitle: '案件名稱：自動化歸檔流程導入專案 · 最終版本 v1.0',
    tag: '簽核歸檔頁',
    accent: '#15803D',
    lines: [
      '全案交付項目已於 2026 年 12 月 28 日完成教育訓練與系統平行驗證。',
      '使用單位確認批次 500 頁影像轉檔速度、方向一致性與壓縮清晰度均達驗收標準。',
      '本文件共計 8 頁範例資料，可直接點擊右側「開始轉檔並下載 PDF」驗證實際成品。',
    ],
    tableRows: [
      ['專案經理覆核', '林建宏', '2026/12/28'],
      ['品質保證確認', '吳雅婷', '2026/12/29'],
      ['單位主管核定', '陳國明', '2026/12/30'],
    ],
  },
];

function drawSampleToCanvas(spec: SampleSpec, index: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = spec.width;
  canvas.height = spec.height;
  const ctx = canvas.getContext('2d', { alpha: false })!;

  // Slight realistic off-white scanned paper background
  ctx.fillStyle = '#F7F7F4';
  ctx.fillRect(0, 0, spec.width, spec.height);

  // Subtle paper border & scan margin
  const pad = 76;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(pad - 20, pad - 20, spec.width - (pad - 20) * 2, spec.height - (pad - 20) * 2);
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 2;
  ctx.strokeRect(pad - 20, pad - 20, spec.width - (pad - 20) * 2, spec.height - (pad - 20) * 2);

  // Top header bar accent line
  ctx.fillStyle = spec.accent;
  ctx.fillRect(pad + 10, pad + 16, spec.width - (pad + 10) * 2, 6);

  // Small kicker text
  ctx.fillStyle = '#64748B';
  ctx.font = '600 24px "Plus Jakarta Sans", "Noto Sans TC", sans-serif';
  ctx.fillText(`SAMPLE ${String(index + 1).padStart(2, '0')} · ${spec.tag}`, pad + 12, pad + 72);

  // Main document title
  ctx.fillStyle = '#0F172A';
  ctx.font = '700 46px "Plus Jakarta Sans", "Noto Sans TC", sans-serif';
  ctx.fillText(spec.title, pad + 12, pad + 140);

  // Subtitle
  ctx.fillStyle = '#475569';
  ctx.font = '400 24px "Plus Jakarta Sans", "Noto Sans TC", sans-serif';
  ctx.fillText(spec.subtitle, pad + 12, pad + 188);

  // Divider
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(pad + 12, pad + 220);
  ctx.lineTo(spec.width - pad - 12, pad + 220);
  ctx.stroke();

  // Body lines (crisp small text to test readability after compression!)
  ctx.fillStyle = '#1E293B';
  ctx.font = '400 27px "Noto Sans TC", sans-serif';
  let y = pad + 286;
  for (const line of spec.lines) {
    ctx.fillText(line, pad + 16, y);
    y += 54;
  }

  // Structured data table
  y += 30;
  const tableW = spec.width - (pad + 16) * 2;
  const rowH = 68;

  ctx.fillStyle = '#F1F5F9';
  ctx.fillRect(pad + 16, y, tableW, rowH);
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(pad + 16, y, tableW, rowH);

  ctx.fillStyle = '#334155';
  ctx.font = '600 24px "Noto Sans TC", sans-serif';
  ctx.fillText('檢核項目 / 品名規格', pad + 40, y + 42);
  ctx.fillText('實測數據 / 金額', pad + 16 + tableW * 0.52, y + 42);
  ctx.fillText('備註 / 狀態', pad + 16 + tableW * 0.78, y + 42);

  y += rowH;
  for (const [col1, col2, col3] of spec.tableRows) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(pad + 16, y, tableW, rowH);
    ctx.strokeStyle = '#E2E8F0';
    ctx.strokeRect(pad + 16, y, tableW, rowH);

    ctx.fillStyle = '#0F172A';
    ctx.font = '500 24px "Noto Sans TC", sans-serif';
    ctx.fillText(col1, pad + 40, y + 42);

    ctx.fillStyle = '#1E293B';
    ctx.font = '500 24px "JetBrains Mono", "Noto Sans TC", monospace';
    ctx.fillText(col2, pad + 16 + tableW * 0.52, y + 42);

    ctx.fillStyle = spec.accent;
    ctx.font = '600 24px "Noto Sans TC", sans-serif';
    ctx.fillText(col3, pad + 16 + tableW * 0.78, y + 42);

    y += rowH;
  }

  // Fine-print readability test block (16px & 13px crisp text)
  const fineY = spec.height - pad - 210;
  ctx.strokeStyle = '#E2E8F0';
  ctx.strokeRect(pad + 16, fineY, tableW, 130);
  ctx.fillStyle = '#475569';
  ctx.font = '600 20px "Noto Sans TC", sans-serif';
  ctx.fillText('清晰度驗證微縮文字區（可開啟放大鏡檢視壓縮後銳利度）', pad + 38, fineY + 42);
  ctx.fillStyle = '#334155';
  ctx.font = '400 18px "JetBrains Mono", "Noto Sans TC", monospace';
  ctx.fillText(
    `SERIAL: TW-2026-PDF-${String(index + 1).padStart(3, '0')} · RESOLUTION: ${spec.width}×${spec.height}px · 1234567890`,
    pad + 38,
    fineY + 78
  );
  ctx.font = '400 15px "Noto Sans TC", sans-serif';
  ctx.fillText(
    '本段為 15px 細小字體測試列：確保在 500 頁批次壓縮後，發票號碼、合約條文、日期數字與中文筆畫皆保持清晰銳利不糊化。',
    pad + 38,
    fineY + 108
  );

  // Subtle geometric diagram in lower corner or orientation mark
  ctx.fillStyle = '#94A3B8';
  ctx.font = '500 18px "JetBrains Mono", monospace';
  ctx.fillText(
    `PAGE SRC #${String(index + 1).padStart(2, '0')} (${spec.width > spec.height ? 'LANDSCAPE' : 'PORTRAIT'})`,
    pad + 16,
    spec.height - pad - 24
  );

  return canvas;
}

export async function generateSamplePhotoFiles(): Promise<File[]> {
  const files: File[] = [];
  const baseTime = Date.now() - 8 * 60_000;

  for (let i = 0; i < SAMPLES.length; i++) {
    const spec = SAMPLES[i];
    const canvas = drawSampleToCanvas(spec, i);
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Sample generation failed'))), 'image/jpeg', 0.94);
    });
    canvas.width = 0;
    canvas.height = 0;
    files.push(
      new File([blob], spec.fileName, {
        type: 'image/jpeg',
        lastModified: baseTime + i * 60_000,
      })
    );
  }

  return files;
}
