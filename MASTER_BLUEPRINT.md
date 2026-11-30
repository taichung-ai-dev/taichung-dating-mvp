# MASTER_BLUEPRINT.md — 圈圈 CircleMatch 專案核心架構白皮書（永久固化版）

> 建立者：數發部長　|　最新版本：2026-11-30
> 目的：確保即使沒有外部雲端 AI 協助，也能永久自主維護、升級與擴張本事業。
> 本檔為最高優先級架構與商業總綱，所有決策以此為準。
> 術語鐵律：全文使用「9 大生活領域 × 36 個生活圈層」，嚴禁出現舊稱。

---

## 一、雙站漏斗隔離戰略

### 1.1 魚池站（第二倉庫 `circle-board`，待建）
**定位**：一般人流量入口，零外部商業垃圾廣告，把活躍單身用戶精準導流至交友主站。

**四大融合元素**：
1. **Craigslist 極簡同城純面交二手市集**：張貼分類清楚、同城面交、銀貨兩訖，不走快遞、不引流外部通訊。
2. **Reddit 式分圈推文問答**：依圈層分版推文、留言、問答、投票。
3. **AI 創作作品展示**：畫作、Suno 音樂、網頁工具等作品陳列與交流。
4. **內建獨立私訊 `forum_dms`**：站內自有私訊系統，不依賴外部平台。

**導流機制**：僅透過 `site_ads` 廣告位（站長自留／在地贊助）將活躍單身用戶導向交友主站的圈層分身網址（`?c=`），完成「魚池 → 主站」漏斗。

### 1.2 交友主站（第一倉庫 `taichung-dating-mvp`）
- 網址：`https://taichung-ai-dev.github.io/taichung-dating-mvp/`
- 定位：垂直生活圈交友與線下見面平台。

**核心資產（已上線）**：
- **九宮格 9 大生活領域 × 36 個生活圈層**（DOMAINS 結構，每領域 4 圈層）。
- **`?c=圈層代碼` 單一圈層網址分身術**：任一圈層代碼即變身專屬主題首頁、自動預選並鎖定圈層、一秒註冊；`sessionStorage` 跨越 OAuth 回跳保留圈層。
- **6 張生活照前端 `<canvas>` 自動壓縮相簿**：`compressImage(file)` 等比縮至最長邊 700px、JPEG 品質 0.78 輸出 Blob（單張約 50–80KB），上傳 Storage `user-photos`，寫入 `users_profile.photo_gallery`（text[]），第 1 張自動設為 `avatar_url`。
- **多圖輪播大卡片**：IG／Tinder 式分段進度條，◀／▶ 切換對方生活照與自我介紹。
- **雙向配對後解鎖私訊與照片牆**：寫入 `matches_and_meets` 才加入已配對名單，解鎖私訊與見面邀請；照片牆 `.in('author_id',[我+配對好友])` 過濾，陌生人不可互相看見。
- **免費 3 次線下見面護照**：`free_meet_quota` 預設 3 次，見面邀請為核心變現鉤子。
- **新訊息紅點**：Realtime 監聽 `private_messages` INSERT，非聊天分頁顯示未讀徽章。
- **隱性「退回一生摯友」底層機制**：底層終極哲學是陪伴到一生摯友，但**前台嚴禁出現交友以外的退回朋友字眼**；對外統一用「遇見真正同頻的靈魂伴侶」等交友表述。

---

## 二、技術底座與雲端連線規範

- 前端託管：GitHub Pages，帳號 `taichung-ai-dev`，第一倉庫 `taichung-dating-mvp`，主分支 `main`。
- 後端：Supabase，URL `https://kvicwvqjrfygnvqrzhah.supabase.co`；金鑰存放 `AGENT_IDENTITIES.json`，記錄一律 `[REDACTED]`。
- SDK：`<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2"></script>`，`window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY)`，變數名 `sbClient`。

**已建置資料表／檔案**：
| 名稱 | 用途 | 關鍵欄位 |
|---|---|---|
| `users_profile` | 會員檔案 | `id`, `nickname`, `avatar_url`, `home_circle`, `free_meet_quota`, `photo_gallery`(text[]), `role_level`, `country_code`, `lang_code` |
| `circles_master` | 36 個生活圈層字典 | 圈層代碼與名稱對照 |
| `matches_and_meets` | 配對紀錄 | `match_id`, `user_a`, `user_b` |
| `private_messages` | 一對一私訊（已開 Realtime） | `match_id`, `sender_id`, `content`, `message_type` |
| `moments_posts` | 圈層動態牆／照片牆 | `author_id`, `circle_code`, `content_text`, `country_code`, `lang_code` |
| `forum_dms` | 魚池站站內私訊（待建） | 魚池站獨立私訊 |
| `site_ads` | 站長／在地贊助廣告位（待建） | 導流主站用 |
| Storage `user-photos`（公開桶） | 生活照 | `gallery/${me.id}_${Date.now()}_${idx}.jpg` |

> ⚠ 待確認：`user-photos` bucket 與 `photo_gallery`（text[]）欄位是否已在 Supabase 後台建立。

---

## 三、漸進式信任權限與遊戲化體驗（`role_level` 0～3）

| 層級 | 身分 | 權限與限制 |
|---|---|---|
| **Lv.0** | 訪客 | 免登入可瀏覽論壇。 |
| **Lv.1** | 社交登入基礎圈友 | 每 10 分鐘發文冷卻；圈層修改享 1 次免費修正，之後鎖定 90 天冷卻。 |
| **Lv.2** | 藍勾勾認證 | 完成 `capture="user"` 前鏡頭隨機手勢自拍；解鎖同城純面交市集與 AI 作品展示。 |
| **Lv.3** | 跨圈通行 VIP | 付費或邀請裂變解鎖全站跨圈探索與無限附圖動態。 |

**遊戲化設計**：
- 同圈趣味狀態暗號標籤（圈內人才懂的通行暗語）。
- 配對聊天室隨機二選一破冰卡（降低尷尬、提升開口率）。
- 同圈聲望積分（Karma），鼓勵正向貢獻。
- 見面護照數位集章冊（每次線下見面解鎖一枚章）。

---

## 四、全球多語系與五大商業變現預留架構

### 4.1 全球多語系
- 資料庫所有貼文與用戶綁定 `country_code`（TW／KR／US／JP）與 `lang_code`。
- 支援全球多國本地化隔離與無痛擴張，無需重構資料模型。

### 4.2 五大變現開關（預留，依階段啟用）
1. 導流交友主站 VIP／見面護照銷售。
2. 二手市集付費置頂（`is_pinned_paid`）。
3. 認證職人藍勾勾訂閱。
4. 懸賞問答抽成。
5. 在地店家區域贊助位（`site_ads`）。

---

## 五、動態防詐騙底層核心（最高優先級）

### 5.1 冷啟動期（現在）
- Google／FB 社交登入，快速累積真實身份會員。
- 私訊與貼文自動攔截外部釣魚短網址與高危關鍵字（如假賣貨便、先匯款、投資）。
- 二手交易嚴限「同城純面交（銀貨兩訖）」，不走快遞、不預付。
- 踩爆機制：3～5 次檢舉自動折疊隱藏，降低詐騙曝光。

### 5.2 變現期（有收入後動態升級）
- 前鏡頭隨機手勢自拍藍勾勾（`capture="user"`），確認真人。
- 台灣 `+886` 實名手機門號簡訊 OTP 綁定（一機一號，防分身車手）。
- 線下見面護照雙向核銷信用分，建立可信見面履歷。

> 原則：防詐為信譽命脈，隨營收階段「動態升級」，不可一次全上趕走早期用戶，亦不可永久不做。

---

## 六、金流與開發鐵律

### 6.1 金流與合規
- 無公司階段採用台灣第三方金流（綠界／藍新／應援）個人會員收款，**隱藏真實姓名**。
- 月營收 5 萬元以下依法免辦稅籍登記；超過時再成立公司／行號與稅籍。

### 6.2 數發部長專屬零錯誤開發 SOP（鐵律）
1. **路徑**：修改網頁一律使用相對路徑 `./index.html`（終端機已在專案資料夾內），嚴禁混用絕對路徑。
2. **語法檢查**：修改後先抽出 inline `<script>` 執行 `node --check`，確認零 SyntaxError。
3. **推送**：確認無誤後才執行 `git add`、`git commit`、`git push -u origin HEAD:main`。
4. **大型 HTML**：用 `write_file` 寫暫存檔再 `cp` 覆蓋，避免 heredoc 引號解析錯誤。
5. **憑證紀律**：API key、token、密碼一律 `[REDACTED]`，嚴禁明文輸出。
6. **完成即登錄**：以 `[YYYY-MM-DD HH:MM] [群組/私聊] [數發部長] ...` 一行摘要寫入 `TEAM_BOARD.md` 與部門記憶。

---

## 七、記憶與固化位置

| 檔案 | 用途 |
|---|---|
| `./MASTER_BLUEPRINT.md` | 本永久架構白皮書（總綱，隨本仓库備份） |
| `./TEAM_BOARD.md` | 團隊白板備份（正本於 `C:/AI_Workspace/Memory/TEAM_BOARD.md`） |
| `C:/AI_Workspace/Memory/DIGITAL_DEPT_MEM.md` | 數發部長部門長期記憶 |
| `C:/AI_Workspace/Memory/AGENT_IDENTITIES.json` | 憑證庫（機密，嚴禁公開） |

---

*本白皮書由數發部長親自撰寫並固化，為自主維護、升級與擴張的唯一依據。*
