# MASTER_BLUEPRINT.md — 圈圈 CircleMatch 永久架構白皮書

> 建立者：數發部長　|　建立日期：2026-11-29
> 目的：確保即使沒有外部雲端 AI 協助，也能永久自主維護、升級與擴張本事業。
> 本檔為最高優先級技術與商業總綱，所有決策以此為準。

---

## 一、專案定位與雙站漏斗戰略

### 1.1 主站：圈圈 CircleMatch（倉庫 `taichung-dating-mvp`）
**定位**：垂直生活圈交友與線下見面平台。以「生活圈層」而非世俗標籤分群，追求真正同頻的配對。

**核心資產（已上線功能）**：
- **九宮格 × 36 個生活圈層**：9 大生活領域，每領域 4 個圈層，共 36 個生活圈層（DOMAINS 資料結構）。
- **`?c=` 單一圈層網址分身術（URL Parameter Routing）**：`?c=NIGHT_OWL` 等任一 36 code 即變身成該圈層專屬主題首頁；自動預選並鎖定圈層，一秒註冊；用 `sessionStorage` 跨越 OAuth 回跳保留圈層。
- **6 張生活照前端自動壓縮相簿**：`compressImage(file)` 用 `<canvas>` 等比縮至最長邊 700px、JPEG 品質 0.78 輸出 Blob（單張約 50–80KB），上傳 Storage `user-photos`，寫入 `users_profile.photo_gallery`（text[]），第 1 張自動設為 `avatar_url`。
- **多圖輪播大卡片**：IG/Tinder 式分段進度條 + ◀/▶ 切換，滑卡顯示對方 `photo_gallery` 與自我介紹。
- **雙向配對後解鎖私訊與照片牆**：寫入 `matches_and_meets` 才加入「已配對關注名單」，解鎖一對一私訊與見面邀請；照片牆以 `.in('author_id',[我+配對好友])` 過濾，陌生人不可互相看見。
- **免費 3 次線下見面護照**：`free_meet_quota` 欄位，新會員預設 3 次，見面邀請為核心變現鉤子。
- **新訊息紅點提醒**：Supabase Realtime 全局監聽 `private_messages` INSERT，非聊天分頁顯示未讀徽章，進入即清除。
- **隱性「退回一生摯友」底層設計**：底層哲學是陪伴到一生摯友，但**前台任何位置嚴禁出現「一生摯友」字眼**（標題、副標題、卡面、文案皆不可）；前台統一用「遇見真正同頻的靈魂伴侶」等表述。

### 1.2 魚池站：待建第二倉庫 `circle-board`
**定位**：普通人流量入口，精準導流進主站。零外部商業廣告。

**三大融合元素**：
1. **Craigslist 極簡同城純面交市集**：二手交易嚴限「同城純面交、銀貨兩訖」，不上快遞、不引流外部通訊。
2. **Reddit 分圈推文討論**：依圈層分版（對應 36 個生活圈層），可推文、留言、投票。
3. **內建獨立問答／交易私訊**：站內自有 Q&A 與私訊系統，不依賴外部平台。
4. **站長免費廣告位**：站長自留免費曝光位，導流至主站圈層分身網址（`?c=` 連結）。

**漏斗邏輯**：魚池站吸納「一般大眾」→ 依兴趣導流至主站對應圈層分身頁 → 註冊配對 → 線下見面變現。

---

## 二、技術底座與雲端連線規範

### 2.1 前端託管
- 平台：GitHub Pages
- 帳號：`taichung-ai-dev`
- 主站倉庫：`taichung-dating-mvp`
- 主分支：`main`
- 上線網址：`https://taichung-ai-dev.github.io/taichung-dating-mvp/`
- 單一入口檔案：`./index.html`（全部前端邏輯內嵌於單一 `<script>`）

### 2.2 後端資料庫與相簿（Supabase）
- URL：`https://kvicwvqjrfygnvqrzhah.supabase.co`（第 8 個字母為 `j`）
- Publishable Key：存放於 `C:/AI_Workspace/Memory/AGENT_IDENTITIES.json`，記錄時一律 `[REDACTED]`，嚴禁明文輸出。
- SDK：`<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2"></script>`，用 `window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY)` 建立連線，變數名 `sbClient`（避免與 `window.supabase` 衝突）。

**已建置資料表／檔案**：
| 名稱 | 用途 | 關鍵欄位 |
|---|---|---|
| `users_profile` | 會員檔案 | `id`, `nickname`, `avatar_url`, `home_circle`, `free_meet_quota`, `photo_gallery`(text[]) |
| `circles_master` | 36 圈層字典 | 圈層代碼與名稱對照 |
| `matches_and_meets` | 配對紀錄 | `match_id`, `user_a`, `user_b`（兩欄皆可能出現，取「非我」為對象） |
| `private_messages` | 一對一私訊（**已開 Realtime**） | `match_id`, `sender_id`, `content`, `message_type`, `created_at` |
| `moments_posts` | 圈層動態牆／照片牆貼文 | `author_id`, `circle_code`, `content_text`, `created_at` |
| Storage `user-photos`（公開桶） | 生活照 | 路徑 `gallery/${me.id}_${Date.now()}_${idx}.jpg` |

> ⚠ 待確認：`user-photos` bucket 與 `users_profile.photo_gallery`（text[]）欄位是否已在 Supabase 後台建立（anon key 查 bucket 回空列表）。

---

## 三、防詐騙動態演進底層核心（最高優先級）

> 原则：防呆詐騙為本平台信譽命脈，隨營收階段「動態升級」，不可一次全上（會趕走早期用戶），亦不可永久不做。

### 3.1 冷啟動期（現在）
- **Google／FB 社交登入**：降低假帳號門檻，快速累積真實身份會員。
- **私訊自動攔截**：外部釣魚短網址、高危關鍵字（如「假賣貨便」「先匯款」「投資」）自動過濾或警示。
- **二手交易嚴限同城純面交（銀貨兩訖）**：魚池站市集不接受快遞、預付款、外部通訊引流。

### 3.2 變現期（有收入後動態升級）
- **強制 HTML5 `capture="user"` 前鏡頭隨機手勢自拍認證**：隨機手勢請用戶當場拍攝，比對真實性。
- **台灣 `+886` 實名手機門號簡訊 OTP 綁定**：門號實名制提高假帳號成本。
- **線下見面護照雙向核銷信用分**：見面後雙方確認核銷，建立可信履歷，濫用者降權。

---

## 四、金流與合規原則

- **無公司階段**：採用第三方金流（綠界／藍新／應援）以個人會員收款，**隱藏本名**（以品牌或暱稱收款）。
- **稅務**：月營收 **5 萬元以下**合法免辦稅籍登記；超過時再依法成立公司／行號與稅籍。
- 見面護照、加值服務、廣告位收入皆走此管道，保持合規與低行政成本。

---

## 五、數發部長專屬零錯誤開發 SOP（鐵律）

1. **路徑**：修改網頁一律使用相對路徑 `./index.html`（終端機已在專案資料夾內），**嚴禁混用 `C:\...` 絕對路徑與正斜線**。
2. **語法檢查**：修改後必須先抽出 inline `<script>` 並執行 `node --check`，確認 `<script>` 語法**零錯誤**：
   ```bash
   python - << 'PY'
   import re
   html = open('index.html', encoding='utf-8').read()
   s = re.findall(r'<script(?![^>]*\bsrc=)[^>]*>(.*?)</script>', html, re.DOTALL)
   open('_check.js','w',encoding='utf-8').write('\n'.join(s))
   PY
   node --check ./_check.js
   ```
3. **確認無誤後才推送**，依序執行：
   ```bash
   git add index.html
   git commit -m "..."
   git push -u origin HEAD:main
   ```
4. **寫入超大 HTML 的正確方式**：用 `write_file` 寫到暫存檔（如 `_stage.html`）再 `cp` 覆蓋 `index.html`；不要直接 heredoc 寫含大量引號／反引號的 HTML（易 unexpected EOF），也不要對已分頁讀取的檔案直接 `write_file`（stale_write_blocked）。
5. **憑證紀律**：API key、token、密碼、金鑰一律以 `[REDACTED]` 記錄，嚴禁明文輸出於任何對話、檔案或白板。
6. **完成即登錄**：每次任務完成後，以一行摘要（格式 `[YYYY-MM-DD HH:MM] [群組/私聊] [數發部長] ...`）追加寫入 `TEAM_BOARD.md` 與 `DIGITAL_DEPT_MEM.md`。

---

## 六、記憶與固化位置

| 檔案 | 用途 |
|---|---|
| `C:/AI_Workspace/Projects/Dating_MVP/MASTER_BLUEPRINT.md` | 本永久架構白皮書（總綱） |
| `C:/AI_Workspace/Memory/TEAM_BOARD.md` | 全團隊共用進度白板 |
| `C:/AI_Workspace/Memory/DIGITAL_DEPT_MEM.md` | 數發部長部門長期記憶（SOP、哲學、動態防詐、雙站漏斗） |
| `C:/AI_Workspace/Memory/AGENT_IDENTITIES.json` | 憑證庫（機密，嚴禁公開） |

---

*本白皮書由數發部長親自撰寫並固化，作為未來自主維護、升級與擴張的唯一依據。*
