# Lyrics Showcase — 全音源即時歌詞展示器 (Desktop MVP v1)

低延遲、多主題視覺化的單機桌面版即時歌詞展示器。優先透過作業系統內建的 **Media Session**（Windows SMTC / macOS MediaRemote）零延遲掌握 YouTube（瀏覽器）、Spotify、Apple Music 與本地播放器的曲目與進度，搭配 **LRCLIB 多階段搜尋**、**中文別名自動反查**、**SponsorBlock 非音樂片段扣除**與 **WASAPI 系統音訊指紋 MV 自動校準（AudD / ACRCloud）**，最後透過完全解耦的 **COTODAMA 畫廊級主題引擎**以 60fps 在桌面演出同步歌詞。

---

## 核心特色

- **OS Media Session 優先（零原生 C++ 編譯依賴）**
  - **Windows**：內建 WinRT SMTC 監聽器（即時抓取標題、歌手、專輯、封面縮圖與播放進度）。
  - **macOS**：支援 `media-control` CLI（MediaRemote 全音源）並內建 AppleScript 備援（Spotify / Apple Music）。
- **高精準度同步歌詞管線 (Fast Lyrics Pipeline)**
  - 本地 JSON 快取 + **LRCLIB** 並行競速查詢（保留擴充其他 LRC / ELRC 來源的 `LyricsSource` 介面）。
  - 完整解析標準 LRC 與逐字增強型 **ELRC**（`<mm:ss.xx>word`），並依序優雅降級：`synced` → `plain` → `ambient`。
- **強制繁體歌詞開關（香港繁體標準，保留台灣繁體）**
  - 預設開啟（可於 **設定** 面板即時切換），透過 `opencc-js` 進行**詞彙級轉換**（`cn → hk`），精準區分「一簡對多繁」（如 `小丑` 保留 `小丑`、`很丑` 轉為 `很醜`、`頭髮` 與 `出發`、`皇后` 與 `後面`）。
  - 智慧保留原本已是台灣／香港繁體的字形（如 `裡面的臺灣故事` 維持原樣不改寫），支援 ELRC 逐字脈絡轉換且完全不污染磁碟上的原始快取。
- **60fps 本機平滑計時與各版本獨立偏移記憶**
  - 前端透過 `requestAnimationFrame` + 單調時鐘平滑內插，跳轉（Seek）或暫停時即時重新校準。
  - 偏移記憶採用 `track_id@<曲長2秒分桶>s`，同首歌的 **MV 版、Topic 原曲版、Live 版**各自獨立保存 `offset_ms`（上限 `±3 分鐘`），同時共用同一份歌詞快取。
- **2 款 COTODAMA 畫廊級動態字體主題（僅消費 `LyricsFrame`，Zero UI Chrome）**
  - 主畫面預設無任何按鈕與邊框，滑鼠移動時才平滑浮現極簡霧黑控制列；四角顯示 `10px` 大寫 `JetBrains Mono` 極微資訊並覆蓋 `opacity: 0.035` SVG 紙感顆粒紋理。
  1. **Gallery Serif (COTODAMA Calm / Ballad)**：深曜石底色（`#0A0A0C`）搭配最高 12% 透明度的封面柔和光暈、`Cormorant Garamond` + `Noto Serif TC` 細體襯線字、柔焦動態呼吸縮放，並支援中日文**直書排版（`vertical-rl`）**切換。
  2. **Swiss Kinetic Poster (COTODAMA Upbeat / Editorial)**：暖白畫廊紙本（`#F4F3EF`）、墨黑粗體無襯線字（`#111111`）與 `1px` 建築感細框線，逐詞遮罩彈入並隨樂句自動切換三種不對稱版面編排。
- **開箱即用 Demo 模式**：未偵測到播放中音源時自動載入內建 ELRC / 中文 LRC 示範曲目，立即體驗兩款主題與所有互動功能。
- **本機 Web Audio 即時節拍／能量引擎（60fps）**
  - 透過共用的 Windows WASAPI 系統音訊 Loopback 接進 `AnalyserNode`（零增益 sink 防止回授），即時計算 `bass`、`energy`、`beatPulse` 與具遲滯防抖的副歌偵測 `isHighEnergy`，直接寫入 `LyricsFrame` 供解耦主題取用。

---

## 完整清洗、比對與校準規則總覽

### 1. YouTube / Media Session 標題清理規則（[titleCleaner.ts](src/main/media-session/titleCleaner.ts)）
- 移除 `- YouTube` / `- YouTube Music` 分頁後綴與歌手頻道後綴（`- Topic`、`Official`、`VEVO`、`Music Channel`）。
- 移除括號內雜訊標籤：`[Official MV]`、`(Lyrics)`、`4K`、`HD`、`【動態歌詞】`、`《完整版》` 等。
- 移除結尾雜訊字樣（包含**無空白緊接中文或括號**的結尾，如 `逾越生死MV` → `逾越生死`）。
- **`|` / `｜` / `//` 多段落智慧挑選**：不盲目砍掉 `|` 右側，而是分別去雜訊後評分，保留含歌手/歌名的主段落（例如 `KOLOR MV | KOLOR -【進退】Official Music Video` → 保留 `KOLOR -【進退】`）。
- **歌手與歌名拆解格式**：
  - `Artist - Song`、`Artist -【Song】`
  - `Artist「Song」`、`Artist『Song』`、`Artist【Song】`
  - `<Song> MV by <Artist> feat. ...`（例如 `時差 MV by KOLOR feat. Evelyn Choi` → `KOLOR` / `時差`）
- **移除 `feat.` / `ft.` / `featuring` 後綴**，提高歌詞庫命中率。

### 2. LRCLIB 多階段搜尋與防誤配規則（[fetcher.ts](src/pipeline/fetcher.ts)）
- **三階段搜尋瀑布流：**
  1. **精準查詢**：有歌手與歌名時先呼叫 `GET /api/get`（帶 `track_name`、`artist_name`、`album_name`、`duration`）。
  2. **多階段模糊搜尋 (`GET /api/search`)**：依序嘗試：
     - `${artist} ${title}`（標準歌手＋歌名）
     - `${title}`（丟棄不可靠的 YouTube 頻道名稱，如 `officialKOLORvids`）
     - 純 CJK 段落（如 `KOLOR 大吟釀` → `大吟釀`）
  3. **中文歌名別名反查（免費、免 API Key）**：當原標題不含中文字且前兩階段查無同步歌詞時，自動搜尋 YouTube 尋找同歌手且含中文的標題（排除 `medley`、`串燒`、`合輯`、`live`、`concert`、`cover`、`reaction`），清理出中文歌名後重查 LRCLIB：
     - `C AllStar - In Memory Of You` → 反查出 **`逾越生死`** → 命中 LRCLIB 同步歌詞
     - `C AllStar - Precious` → 反查出 **`此刻無價`** → 命中 LRCLIB 同步歌詞
- **候選計分與雙重防誤配門檻（`scoreCandidate()`）：**
  - **規則 A — 歌名必符**：`trackName` 必須與查詢歌名完全相同（`+50`）或互相包含（`+25`），否則直接淘汰回傳 `-100`（防止搜尋 `C AllStar Precious` 時誤抓精選輯《`Precious Moment C AllCollection`》裡的其他歌如《再不再見》）。
  - **規則 B — 歌手必符**：若查詢帶有歌手名，候選結果的歌手必須相符（完全相同 `+40`、互相包含 `+20`）或查詢標題本身同時包含候選歌手名與歌名（`+45`，支援 `KOLOR 大吟釀`），否則直接淘汰回傳 `-100`（防止 `C AllStar - In Memory Of You` 誤配給 `Omar The Seraph` 的英文歌）。
  - **偏好原版錄音室版本**：若查詢未提及 `live`、`remix`、`acoustic`、`instrumental`、`karaoke`、`cover`，候選歌名或專輯包含上述關鍵字時扣 `12` 分。
  - **曲長加權**：差 `≤ 2s` `+30`、`≤ 5s` `+15`、`> 15s` `-25`。
  - **歌詞類型加權**：`syncedLyrics` `+35`、`plainLyrics` `+10`；最終分數需 `≥ 20` 才採用。

### 3. SponsorBlock 非線性時間軸規則（[sponsorblock.ts](src/pipeline/sponsorblock.ts)）
- 僅針對**瀏覽器來源**（Chrome / Edge / Firefox / Brave / Arc / Safari 等）查詢免費的 SponsorBlock `music_offtopic` 區段。
- **歌詞零等待**：LRCLIB 歌詞抓到即立刻推送顯示，不阻塞等待 SponsorBlock。
- **原曲長度直接跳過**：若影片長度與 LRCLIB 原曲差異 `≤ 4 秒`，認定無片頭劇情，跳過查詢。
- **`videoDuration` 一致性驗證**：若 SponsorBlock 回傳的 `videoDuration` 與目前播放影片長度相差超過 `±5 秒`，直接整筆作廢（防止把 402s MV 的 60s 片頭誤套用到 334s Topic 原曲版上）。
- 區段生效時：在片頭／中間對白／片尾等非音樂區段自動暫停歌詞進度（左下角顯示 `NON-MUSIC · SPONSORBLOCK`），音樂恢復後扣除累計非音樂秒數無縫接軌。

### 4. Windows WASAPI 音訊指紋 MV 自動校準規則（[fingerprint/index.ts](src/main/fingerprint/index.ts)、[ipc.ts](src/main/ipc.ts)）
- **音源擷取**：優先使用靜默 Windows WASAPI 系統音訊 Loopback（戴耳機亦可辨識），無法取得時退回麥克風；取樣長度 `4–6` 秒。
- **零網路延遲誤差公式**：記錄錄音結束瞬間的影片位置 `sampleEndMediaPosMs`，計算：`offset_ms = studioSampleEndMs - mediaSampleEndMs`
- **自動觸發條件**：
  1. 已開啟「MV 自動校準偏移」且已設定 ACRCloud / AudD 金鑰。
  2. SponsorBlock 未命中區段，且該曲目版本尚無已記憶的偏移值。
  3. 兩邊皆有曲長時，曲長差異 **`> 4 秒`**（否則檢查標題含 `MV` / `Music Video` 等關鍵字）。
- **嚴格防誤調防護：**
  1. **ACRCloud 狀態與信心度**：必須 `status.code === 0`，依最高 `score` 排序並淘汰 **`score < 60`** 的弱信心度結果。
  2. **曲目一致性驗證 (`isTrackMatchCompatible`)**：回傳的歌名或歌手必須與目前 SMTC 曲目相符，拒絕將片頭對白／音效誤判成其他歌曲的結果。
  3. **異常偏移上限**：非有限數值、負時間戳，或 **`|offset_ms| > 120s`** 一律略過，避免寫入錯誤大偏移。
  4. **`±1500ms` 死區門檻（Deadzone）**：若 **`|offset_ms| < 1500ms`**，視為已與錄音室原曲對齊，**維持 `0ms`** 不引入微延遲誤差。
  5. **片頭劇情自動重試（Auto-Retry）**：遇到未辨識、信心度過低或曲目不符時，不放棄該曲目，於播放中**每隔 8 秒自動重試（最多 6 次）**；切歌或暫停立即中止。

### 5. 各版本獨立偏移記憶與安全同步規則（[types.ts](src/shared/types.ts)、[store.ts](src/pipeline/store.ts)、[data/offsets.json](data/offsets.json)）
- `buildOffsetKey()` 產生 `track_id@<曲長2秒分桶>s`（例如 MV 版 `kolor::時差@322s`、原曲版 `kolor::時差@278s`）。
- 同首歌的不同版本**獨立記憶 `offset_ms`**、互不汙染，同時共用同一筆 `track_id` 歌詞快取（上限 500 筆、TTL 30 天）。
- 偏移儲存範圍為 `±180,000ms`（`±3 分鐘`），調回 `0ms` 時自動清除該筆設定。
- **與私密設定完全分離：** API 金鑰與歌詞快取僅保存在本機 `%APPDATA%\lyrics-showcase\lyrics-showcase-store.json`；每次手動或自動校準出新的版本偏移時，會自動將**純淨的 `offsets` 字典**同步寫入 repo 內的 [data/offsets.json](data/offsets.json)（不含任何金鑰），可安心直接 `git push` 分享或備份。

---

## 快速開始

### 環境需求
- Node.js 20+（已驗證於 Node.js 24）
- Windows 10/11（SMTC / WASAPI Loopback）或 macOS（MediaRemote / AppleScript）

### 安裝與啟動

```bash
npm install
npm run dev
```

### 啟用 MV 音訊指紋自動校準（選用）
1. 滑鼠移動叫出頂部控制列，點擊 **設定**。
2. 選擇 **ACRCloud Identify v1**（填入專案的 `Host`、`Access Key`、`Access Secret`）或 **AudD API**。
3. 勾選 **「MV 自動校準偏移（SponsorBlock + 音訊指紋）」** 並儲存即可。

### 常用指令

```bash
npm run dev        # 啟動 Vite + Electron 開發模式
npm run build      # 編譯 TypeScript、Main/Preload 與 Renderer
npm run start      # 編譯並啟動桌面版
npm run typecheck  # 執行完整型別檢查
npm test           # 執行單元測試（31 項）
```

---

## 快捷鍵

| 快捷鍵 | 功能 |
| :--- | :--- |
| `[` / `]` | 調整目前曲目版本歌詞偏移 `-100ms` / `+100ms`（自動記憶） |
| `Shift + [` / `]` | 大步進調整目前曲目版本歌詞偏移 `-1s` / `+1s` |
| `Ctrl+Shift+[` / `]` | 全域微調歌詞偏移（Overlay 置頂無焦點時亦有效） |
| `\` | 重設目前曲目版本偏移為 `0ms` |
| `1` / `2` | 切換 Gallery Serif / Swiss Kinetic 主題 |
| `V` | 切換中日文直書排版（`writing-mode: vertical-rl`，適用於 Gallery Serif） |
| `F` / `F11` | 切換全螢幕模式（按 `Esc` 退出） |
| `O` | 切換透明視窗置頂模式（Overlay） |

---

## 專案結構

```text
├── src/
│   ├── main/
│   │   ├── media-session/   # Windows SMTC / macOS MediaRemote 監聽、YouTube 標題清理、Demo 曲目
│   │   ├── fingerprint/     # (備援) ACRCloud / AudD 音訊指紋辨識、曲目一致性驗證與 Deadzone 偏移校準
│   │   ├── ipc.ts           # Main ↔ Renderer IPC 橋接、全域快捷鍵與 MV 自動校準調度
│   │   └── index.ts         # Electron 視窗、WASAPI Loopback 權限與生命週期管理
│   ├── preload/
│   │   └── index.ts         # ContextBridge 安全介面 (window.lyricsBridge)
│   ├── pipeline/
│   │   ├── fetcher.ts       # 本地快取、LRCLIB 多階段搜尋、雙重防誤配與中文別名反查
│   │   ├── sponsorblock.ts  # SponsorBlock music_offtopic 查詢、videoDuration 驗證與非線性時間映射
│   │   ├── parser.ts        # LRC / ELRC 正規化為 LyricsTimeline
│   │   └── store.ts         # 本地歌詞快取與 per-version offset_ms JSON 持久化
│   ├── shared/
│   │   └── types.ts         # 共用型別與 buildTrackId / buildOffsetKey
│   └── renderer/
│       ├── engine/          # 60fps 平滑時間軸引擎、Web Audio 節拍/能量引擎、封面取色器、WASAPI Loopback 擷取、強制繁體轉換 (`traditionalConverter.ts`)
│       ├── state/           # Zustand store（含自動校準重試迴圈）
│       ├── components/      # 滑鼠移動浮現控制列與可捲動設定面板（支援 Esc / 背景點擊關閉）
│       └── themes/          # 解耦 COTODAMA 主題元件 (GallerySerif, SwissKineticPoster)
├── tests/                   # Vitest 單元測試（31 項）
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
