# Lucky Reels 好在線

輕量級靜態 H5 老虎機**娛樂演示**。所有籌碼均為虛擬幣，無真實金 money 交易，不參與任何博弈行為。

## 檔案結構

```
casino-game/
├── index.html      # 語意化首頁 + SEO/GEO meta + JSON-LD
├── styles.css      # 響應式樣式、無障礙、dark theme
├── game.js         # Canvas 2D 遊戲引擎（狀態機 / 音效 / 粒子）
├── favicon.svg     # 網站圖示
├── og-image.svg    # Open Graph / Twitter Card 分享圖
├── manifest.json   # PWA manifest
├── robots.txt      # 爬蟲指引
└── sitemap.xml     # 網站地圖
```

## 部署方式

純靜態專案，無需建置步驟，可直接部署到任何靜態托管平台：

- **Netlify / Vercel / Cloudflare Pages**：將此目錄設為 publish root 即可。
- **GitHub Pages**：推送到 `gh-pages` 分支或設定 Pages from `main /docs`。
- **Nginx / Apache**：將目錄設為 document root。
- **WorkBuddy 發布應用**：直接發布此目錄。

> 部署前請將 `index.html`、`robots.txt`、`sitemap.xml` 中的 `https://vip-4.github.io/lucky-reels/` 替換為實際網域名稱。

## SEO / GEO 設計重點

| 項目 | 實作 |
|------|------|
| Meta | title、description、keywords、robots、canonical |
| 社群 | Open Graph（含 image dimensions / alt）、Twitter Card |
| 結構化資料 | WebApplication、FAQPage、BreadcrumbList（JSON-LD） |
| 可索引內容 | 語意化 H1–H3、特色/玩法/FAQ/技術說明等文字區塊 |
| GEO | FAQPage 結構化 Q&A、簡短可引用陳述、清晰階層 |
| 效能 | 關鍵 CSS 內聯、無外部相依、總體積 < 50 KB |
| 無障礙 | skip link、ARIA live、keyboard focus、reduced-motion |

## 注意事項

1. **不要在前端放置任何 API key 或密鑰**。本專案完全不需要後端或憑證。
2. 正式博弈系統必須由伺服器端 RNG 決定結果，前端僅作表現層；本演示隨機數僅供展示。
3. iOS Safari 會限制音訊自動播放，本專案已在使用者首次互動時呼叫 `AudioContext.resume()` 解鎖。
4. 若部署在子路徑，請確認 `manifest.json` 的 `start_url` / `scope` 與實際路徑一致。
