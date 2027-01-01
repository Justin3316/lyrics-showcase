# Lyrics Showcase — 全音源即時歌詞展示器 (Desktop MVP v1)

低延遲、多主題視覺化的單機桌面版即時歌詞展示器。優先透過作業系統內建的 **Media Session**（Windows SMTC / macOS MediaRemote）零延遲掌握 YouTube（瀏覽器）、Spotify、Apple Music 與本地播放器的曲目與進度，並在查無曲目資訊時提供 **音訊指紋辨識（AudD / ACRCloud）** 作為備援，最後透過完全解耦的主題引擎以 60fps 在桌面演出同步歌詞。

---

## 核心特色

- **OS Media Session 優先（零原生 C++ 編譯依賴）**
  - **Windows**：內建 WinRT SMTC 監聽器（即時抓取標題、歌手、專輯、封面縮圖與播放進度）。
  - **macOS**：支援 `media-control` CLI（MediaRemote 全音源）並內建 AppleScript 備援（Spotify / Apple Music）。
  - **YouTube 標題清理**：自動移除 `[Official MV]`、`(Lyrics)`、`4K`、`【動態歌詞】` 等雜訊，大幅提升歌詞命中率。
- **音訊指紋辨識備援 (Audio Fingerprinting Fallback)**
  - 支援手動點擊「聽音辨歌」擷取 4–6 秒音訊，串接 **AudD** 或 **ACRCloud** API 辨識曲目與時間點。
- **高精準度同步歌詞管線 (Fast Lyrics Pipeline)**
  - 本地 JSON 快取 + **LRCLIB** 並行競速查詢（保留擴充其他 LRC / ELRC 來源的 `LyricsSource` 介面）。
  - 完整解析標準 LRC 與逐字增強型 **ELRC**（`<mm:ss.xx>word`），並依序優雅降級：`synced` → `plain` → `ambient`。
- **60fps 本機平滑計時與 Per-Track Offset 記憶**
  - 前端透過 `requestAnimationFrame` + 單調時鐘平滑內插，跳轉（Seek）或暫停時即時重新校準。
  - `[` / `]`（全域 `Ctrl+Shift+[` / `]`）微調 `±100ms`，自動依 `track_id` 寫入本地設定，下次播到同首歌自動套用。
- **3 款嚴格解耦的展示主題（僅消費 `LyricsFrame`）**
  1. **Liquid Album Glass**：擷取封面主色調做動態漸層毛玻璃，搭配 Apple Music 風格景深聚焦滾動。
  2. **Retro MV / Karaoke**：底部置中字幕條、高對比描邊字體、逐行/逐字卡拉 OK 掃描高亮，支援**透明視窗置頂模式（Overlay）**。
  3. **Kinetic Poster**：大字體海報排版，隨歌詞切換呈現強烈字重與位移轉場。
- **開箱即用 Demo 模式**：未偵測到播放中音源時自動載入內建 ELRC / 中文 LRC 示範曲目，立即體驗三款主題與所有互動功能。

---

## 快速開始

### 環境需求
- Node.js 20+（已驗證於 Node.js 24）
- Windows 10/11（SMTC）或 macOS（MediaRemote / AppleScript）

### 安裝與啟動

```bash
npm install
npm run dev
```

### 常用指令

```bash
npm run dev        # 啟動 Vite + Electron 開發模式
npm run build      # 編譯 TypeScript、Main/Preload 與 Renderer
npm run start      # 編譯並啟動桌面版
npm run typecheck  # 執行完整型別檢查
npm test           # 執行單元測試（標題清理、LRC/ELRC 解析、並行快取、60fps 同步引擎）
```

---

## 快捷鍵

| 快捷鍵 | 功能 |
| :--- | :--- |
| `[` / `]` | 調整目前曲目歌詞偏移 `-100ms` / `+100ms`（自動記憶） |
| `Ctrl+Shift+[` / `]` | 全域微調歌詞偏移（Overlay 置頂無焦點時亦有效） |
| `\` | 重設目前曲目偏移為 `0ms` |
| `1` / `2` / `3` | 切換 Liquid Album Glass / Retro MV / Kinetic Poster 主題 |
| `O` | 切換透明視窗置頂模式（Overlay） |

---

## 專案結構

```text
├── src/
│   ├── main/
│   │   ├── media-session/   # Windows SMTC / macOS MediaRemote 監聽、YouTube 標題清理、Demo 曲目
│   │   ├── fingerprint/     # (備援) AudD / ACRCloud 音訊指紋辨識服務
│   │   ├── ipc.ts           # Main ↔ Renderer IPC 橋接與全域快捷鍵
│   │   └── index.ts         # Electron 視窗與生命週期管理
│   ├── preload/
│   │   └── index.ts         # ContextBridge 安全介面 (window.lyricsBridge)
│   ├── pipeline/
│   │   ├── fetcher.ts       # 本地快取與 LRCLIB 等來源並行競速查詢
│   │   ├── parser.ts        # LRC / ELRC 正規化為 LyricsTimeline
│   │   └── store.ts         # 本地歌詞快取與 per-track offset_ms JSON 持久化
│   ├── shared/
│   │   └── types.ts         # 共用型別 (TrackInfo, LyricsTimeline, LyricsFrame, ThemeManifest)
│   └── renderer/
│       ├── engine/          # 60fps 平滑時間軸引擎、封面取色器、音訊樣本擷取
│       ├── state/           # Zustand store
│       ├── components/      # 自動隱藏懸浮控制列與設定面板
│       └── themes/          # 解耦主題元件 (LiquidGlass, RetroMV, KineticPoster) 與 ThemeManifest 註冊表
├── tests/                   # Vitest 單元測試
└── SPEC.md                  # v1 MVP 完整規格文件
```

---

## 擴充自訂主題

所有主題都只需要接收 `{ frame: LyricsFrame }`，在 `src/renderer/themes/index.ts` 新增一筆 `ThemeManifest` 即可立即出現在主題切換列中：

```ts
export const MyTheme: React.FC<ThemeComponentProps> = ({ frame }) => {
  return <div>{frame.current_line?.text}</div>;
};
```
