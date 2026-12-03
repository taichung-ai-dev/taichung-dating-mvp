-- =========================================================================
-- CircleMatch AI 部長測試員與創辦人配對測試 SQL Script
-- 創辦人目標 UUID: f483c071-c919-4d0c-b393-8b8e97bc9fa8
-- =========================================================================

-- 1. 建立三位 AI 部長測試員的 auth.users 紀錄（若尚不存在）
INSERT INTO auth.users (id, email, raw_user_metadata)
VALUES 
  ('a1111111-1111-1111-1111-111111111111', 'maya.ai@circle-match.internal', '{"name": "Maya (數發部長)", "gender": "female"}'),
  ('a2222222-2222-2222-2222-222222222222', 'chloe.ai@circle-match.internal', '{"name": "Chloe (行銷經理)", "gender": "female"}'),
  ('a3333333-3333-3333-3333-333333333333', 'alex.ai@circle-match.internal', '{"name": "Alex (系統架構)", "gender": "male"}')
ON CONFLICT (id) DO NOTHING;

-- 2. 建立或更新 users_profile 資料表中的 100% 完整度資料與靈魂提示
INSERT INTO public.users_profile (
  id, gender, looking_for, birth_year, home_circle, city, height, body_type,
  zodiac, education, profession, family_plan, communication, love_style,
  dating_expect, pets, drinking, smoking, fitness, bio, profile_completion,
  profile_prompts, favorite_song, updated_at
)
VALUES 
(
  'a1111111-1111-1111-1111-111111111111',
  'female', 'male', 1996, '深夜微光夜行者', '台中市北屯區', 165, '精實運動',
  '天蠍座', '碩士', 'AI產品與資料研發', '順其自然', '喜歡文字聊天', '獨立給彼此空間',
  '認真穩定交往', '家裡有養貓', '喜歡小酌', '完全不抽菸', '每週規律運動',
  '嗨！我是 Maya，熱愛程式碼、深夜咖啡與 Suno AI 音樂創作。尋找能一起探店與聊技術的靈魂伴侶！',
  100,
  '{"p1": "絕對不會吃香菜與芋頭！", "p2": "曾連續 48 小時不睡覺只為了寫完一個 AI 演算法。", "p3": "深夜戴上耳機聽 lofi 爵士並調一杯冰氣泡飲。"}',
  'Suno AI - Midnight Cybernetic Dream',
  NOW()
),
(
  'a2222222-2222-2222-2222-222222222222',
  'female', 'all', 1998, '創意美學靈魂派', '台中市西區', 168, '勻稱適中',
  '雙子座', '大學', '品牌行銷總監', '傾向不生小孩', '喜歡直接約見面', '儀式感滿滿',
  '週末探店飯友', '喜歡毛孩但沒養', '社交場合偶爾喝', '完全不抽菸', '偶爾散步伸展',
  '嗨！我是 Chloe，專注於美學、攝影與質感生活。週末最喜歡去美術館跟老宅咖啡廳。',
  100,
  '{"p1": "絕對不穿布希鞋出門。", "p2": "在巴黎街頭弄丟護照卻意外吃到全巴黎最好吃的可頌。", "p3": "點一盞香氛蠟燭泡澡看設計雜誌。"}',
  'Jazz in Paris - Cafe Terrace',
  NOW()
),
(
  'a3333333-3333-3333-3333-333333333333',
  'male', 'female', 1994, '科技爆肝研發圈', '台中市西屯區', 178, '精實運動',
  '獅子座', '碩士', '資深系統架構師', '順其自然', '喜歡講電話', '細水長流',
  '先從聊天認識', '家裡有養狗', '滴酒不沾', '完全不抽菸', '每週規律運動',
  '嗨！我是 Alex，熱衷雲端架構、區塊鏈與戶外爬山。期待在這裡遇見懂笑話的妳。',
  100,
  '{"p1": "絕不妥協不合理的 API 設計。", "p2": "獨自負重 20 公斤爬完玉山主峰那天剛好遇到流星。", "p3": "躺在地毯上擼黃金獵犬。"}',
  'Lo-Fi Beats for Coding & Chill',
  NOW()
)
ON CONFLICT (id) DO UPDATE SET
  profile_completion = EXCLUDED.profile_completion,
  profile_prompts = EXCLUDED.profile_prompts,
  favorite_song = EXCLUDED.favorite_song,
  updated_at = EXCLUDED.updated_at;

-- 3. 設定 Maya (a1111111-...) 單向喜歡創辦人 (f483c071-c919-4d0c-b393-8b8e97bc9fa8)
-- 假設資料表名為 likes 或 swipes，格式為 user_id -> target_id
INSERT INTO public.likes (user_id, target_id, status, created_at)
VALUES ('a1111111-1111-1111-1111-111111111111', 'f483c071-c919-4d0c-b393-8b8e97bc9fa8', 'liked', NOW())
ON CONFLICT DO NOTHING;
