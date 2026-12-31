# 卷頁工坊 — 批次照片轉 PDF

支援一次匯入最多 500 張照片合併為單一 PDF，全程於瀏覽器本機零複製串流處理（不經伺服器上傳），內建 EXIF 方向統一、拖曳與頁碼跳轉排序、文字銳化與壓縮預覽。

## 部署至 Vercel

本專案為純前端靜態應用程式（Vite + React），**無須設定任何環境變數**，即可直接部署到 Vercel：

1. 將此專案推送至 GitHub / GitLab / Bitbucket 儲存庫。
2. 前往 [Vercel](https://vercel.com/new) 匯入該儲存庫。
3. Vercel 會自動讀取專案內的 `vercel.json`（Framework: `Vite`、Build Command: `npm run build`、Output Directory: `dist`），直接點擊 **Deploy** 即可完成。

或使用 Vercel CLI 直接部署：

```bash
npx vercel --prod
```
