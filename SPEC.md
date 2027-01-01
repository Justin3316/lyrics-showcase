# 全音源即時歌詞 Showcase App — 單機桌面版 MVP 規格（v1 落地版）

## 1. 核心概念
打造一個**低延遲、多主題視覺化**的單機桌面版即時歌詞展示器。優先透過作業系統內建的 Media Session 即時掌握 YouTube（瀏覽器）、Spotify、Apple Music 與本地播放器的曲目與進度，並在讀不到資訊時以「音訊指紋辨識」作為備援，最後透過高度解耦的主題引擎在桌面演出同步歌詞。

---

## 2. 推薦技術棧 (Tech Stack)
- **桌面框架：** Electron + TypeScript（對 Windows SMTC / macOS MediaRemote 套件支援度高，且 UI 動畫生態最成熟）
- **前端與狀態：** React + Tailwind CSS + Framer Motion + Zustand
- **本地快取：** SQLite 或輕量 JSON store（儲存歌詞快取與各曲目專屬 `offset_ms`）

---

## 3. 端到端資料流（單機版，無 WebSocket）

### 階段 1：曲目與進度偵測（OS Media Session 優先，指紋辨識備援）
- **主路徑 — OS Media Session（零延遲、零成本）：**
  - 監聽系統媒體控制介面（Windows SMTC / macOS MediaRemote），即時取得 `title`、`artist`、`album`、`cover_url`、`duration_ms`、`position_ms` 與播放狀態（Playing / Paused）。
  - 針對 YouTube 標題做輕量清理（移除 `[Official MV]`、`(Lyrics)`、`4K` 等雜訊字樣），提高歌詞命中率。
- **備援路徑 — 音訊指紋辨識 (Audio Fingerprinting Fallback)：**
  - 僅在「Media Session 無資料」、「標題清理後仍查無歌詞」或使用者手動點擊「聽音辨歌」時觸發。
  - 擷取 4–6 秒系統音訊 loopback（或麥克風）送往辨識 API（如 LRCLIB 搭配 AudD / ACRCloud / Shazamio），取得曲目資訊與 `position_ms`。

### 階段 2：高精準度同步歌詞管線 (Fast Lyrics Pipeline)
- **多來源並行競速 (Parallel Racing)：**
  - 同時查詢**本地快取**與外部同步歌詞庫（優先接入免費且穩定度高的 **LRCLIB**，並保留擴充其他 LRC / ELRC 來源的介面）。
- **統一時間軸格式 (`LyricsTimeline`)：**
  - 將 LRC / ELRC 正規化為統一結構，支援行級時間戳（`start_ms`, `end_ms`）與可選的逐字進度。
- **優雅降級（v1 不跑本機重型 AI 模型）：**
  - 有同步歌詞 → 進入即時同步演出模式。
  - 僅有純文字歌詞 → 切換為可手動捲動的靜態歌詞排版。
  - 完全查無歌詞 → 自動切換為「專輯封面＋純粹視覺氛圍」模式。

### 階段 3：本機 60fps 平滑計時與手動偏移記憶 (Local Sync Engine)
- **高頻內插計時：** 不依賴 OS 每秒回報的粗糙時間戳，前端以 `requestAnimationFrame`（60fps）平滑推算 `current_time_ms`，並在偵測到跳轉（Seek）或暫停時即時重新校準。
- **Per-Track Offset 記憶：**
  - 提供全域快捷鍵（例如 `[` / `]` 調整 `±100ms`）微調歌詞延遲。
  - 系統自動依 `track_id` 將 `offset_ms` 存入本地設定，下次播到同一首歌直接套用完美同步。

### 階段 4：本機記憶體狀態同步 (IPC → Zustand)
- Electron Main Process 透過標準 IPC 將曲目變更、歌詞時間軸與校準時間點推送至 Renderer。
- Renderer 統一計算並維護單一標準狀態物件 `LyricsFrame`：
  - `track`: 歌名、歌手、專輯封面、主色調（供主題取色）
  - `current_time_ms`、`offset_ms`、`is_playing`
  - `active_line_index`、`line_progress` (`0.0 – 1.0`)、前/後文歌詞陣列
  - `mode`: `'synced' | 'plain' | 'ambient'`

### 階段 5：可替換主題引擎 (Theme Showcase Engine)
- **嚴格解耦：** 所有主題元件只接收 `LyricsFrame`，內部**不碰**任何 OS API、爬蟲或音訊邏輯。
- **v1 內建 3 款主題：**
  1. **Liquid Album Glass**：擷取專輯封面主色調做動態漸層毛玻璃，搭配 Apple Music 風格的景深聚焦滾動。
  2. **Retro MV / Karaoke**：底部置中字幕條、高對比描邊字體與逐行掃描高亮，支援透明視窗置頂模式（Overlay）。
  3. **Kinetic Poster**：大字體海報排版，隨歌詞切換做強烈字重與位移轉場。
- **擴充介面：** 定義 `ThemeManifest`（`id`, `name`, `preview`, `component`），方便後續新增自訂主題。
