# ⏳ CircleMatch Dating_MVP 專案時光膠囊 (Project Time Capsule)

## 🌐 雙站官方網址
- **交友主站 (CircleMatch)**: https://taichung-ai-dev.github.io/taichung-dating-mvp/
- **創作者佈告欄 (Circle Board)**: https://taichung-ai-dev.github.io/circle-board/

## 🛠️ Supabase 核心資料庫架構
- **專案 URL**: `https://kvicwvqjrfygnvqrzhah.supabase.co`
- **主要資料表 (`users_profile`)**:
  - `id` (UUID, PK, references auth.users)
  - `gender` (TEXT - 我的性別)
  - `looking_for` (TEXT - 想認識的對象)
  - `birth_year` (INTEGER - 出生年份)
  - `home_circle` (TEXT - 36個中文生活圈層)
  - `profile_completion` (INTEGER - 完整度百分比 20% ~ 100%)
  - `profile_prompts` (TEXT/JSON - 3 張靈魂提示卡回答紀錄)
  - `favorite_song` (TEXT - 最近都在聽的歌 / Suno 創作)
  - `city`, `height`, `body_type`, `zodiac`, `languages`, `education`, `profession`, `family_plan`, `communication`, `love_style`, `dating_expect`, `pets`, `drinking`, `smoking`, `fitness`, `bio`, `updated_at`

## 🔒 公私頭像與隱私隔離規範
- 用戶上傳之生活照與個人檔案嚴禁洩漏至公開頻道，所有通訊與私密照片僅限配對成功或解鎖私訊後雙向可見。
- 嚴禁在任何公開倉庫明文寫入 API Key 或密鑰，統一透過 Supabase Anon Key 與授權 Token 進行安全呼叫。

## 🚀 開發進度與里程碑
1. **v1~v3**：建立 `settings_hub.js` 外掛模組，實裝 20% 核心必填解鎖關卡、⚙ 尋找設定雷達、VIP 篩選器與 20 項個人檔案完整度進度條。
2. **v4~v8**：實裝個人資料頁紅色驚嘆號引導、未填項目小紅點膠囊列、靈魂提示破冰牆與最近在聽音樂卡片，並改用無條件 DOM 骨架渲染與 localStorage 授權憑證。
3. **保活排程**：建立 GitHub Actions 365天雲端心跳保活機制，防止 Supabase 免費資料庫因長期閒置而休眠。
