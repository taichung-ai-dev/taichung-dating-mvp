/**
 * CircleMatch Settings Hub & Profile Completion Module (v3)
 * - Non-intrusive standalone script
 * - Does NOT touch auth, onAuthStateChange, or URL hash
 */
(function() {
  console.log("SettingsHub v3 loaded successfully.");

  // Inject CSS for dark glass theme & custom dual slider
  const style = document.createElement('style');
  style.innerHTML = `
    .settings-modal-overlay {
      position: fixed; top: 0; left: 0; width: 100%; height: 100%;
      background: rgba(11, 14, 20, 0.85); backdrop-filter: blur(12px);
      z-index: 99999; display: flex; flex-direction: column; justify-content: flex-start;
      align-items: center; overflow-y: auto; padding: 20px; box-sizing: border-box;
      color: #f3f4f6; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }
    .settings-card {
      background: #141824; border: 1px solid rgba(255, 255, 255, 0.1);
      border-radius: 16px; width: 100%; max-width: 600px; padding: 24px;
      box-sizing: border-box; margin-bottom: 24px; box-shadow: 0 10px 30px rgba(0,0,0,0.5);
    }
    .settings-header {
      display: flex; justify-content: space-between; align-items: center;
      margin-bottom: 20px; border-bottom: 1px solid rgba(255,255,255,0.1); padding-bottom: 12px;
    }
    .settings-header h2 { margin: 0; font-size: 20px; color: #fff; }
    .settings-close-btn {
      background: rgba(255,255,255,0.1); border: none; color: #fff; padding: 8px 16px;
      border-radius: 8px; cursor: pointer; font-weight: bold;
    }
    .settings-close-btn:hover { background: rgba(255,255,255,0.2); }
    .settings-section-title {
      font-size: 16px; font-weight: bold; color: #60a5fa; margin: 16px 0 8px 0;
      border-left: 4px solid #3b82f6; padding-left: 8px;
    }
    .settings-field { margin-bottom: 14px; }
    .settings-field label { display: block; font-size: 13px; color: #9ca3af; margin-bottom: 6px; }
    .settings-field input, .settings-field select, .settings-field textarea {
      width: 100%; background: #0b0e14; border: 1px solid rgba(255,255,255,0.15);
      border-radius: 8px; padding: 10px; color: #fff; font-size: 14px; box-sizing: border-box;
    }
    .settings-field select { background-color: #1e2436; color: #fff; }
    .settings-field input[type="range"] { accent-color: #3b82f6; }
    .settings-field input[type="checkbox"] { width: auto; margin-right: 8px; }
    .settings-save-btn {
      width: 100%; background: linear-gradient(135deg, #3b82f6, #8b5cf6);
      border: none; color: white; padding: 14px; border-radius: 10px;
      font-size: 16px; font-weight: bold; cursor: pointer; margin-top: 10px;
      box-shadow: 0 4px 15px rgba(59, 130, 246, 0.4);
    }
    .settings-save-btn:hover { opacity: 0.9; }
    .progress-bar-container {
      background: #0b0e14; border-radius: 999px; height: 12px; width: 100%;
      border: 1px solid rgba(255,255,255,0.1); overflow: hidden; margin: 10px 0;
    }
    .progress-bar-fill {
      background: linear-gradient(90deg, #3b82f6, #ec4899); height: 100%; width: 0%;
      transition: width 0.4s ease;
    }
    .vip-gold-badge {
      background: linear-gradient(135deg, #fbbf24, #d97706); color: #111;
      padding: 2px 8px; border-radius: 4px; font-size: 11px; font-weight: bold;
    }
  `;
  document.head.appendChild(style);

  // 36中文生活圈層清單
  const ALL_CIRCLES_LIST = [
    "校園戀愛新手村", "碩博學術研究深水區", "海外留學歸國組", "跨校社團才藝圈",
    "科技爆肝研發圈", "AI數據與產品設計圈", "網路電商數位行銷圈", "硬體製造品保工程圈",
    "輪班制白衣天使", "醫師與心理治療專業圈", "警消軍職守護者", "社工與照護助人工作者",
    "高壓商務與房產業務圈", "金融投資財會法務圈", "穩定體制安全感圈", "剛出社會職場新鮮人",
    "文藝創作者與設計師", "獨立音樂與影視工作者", "餐飲職人與甜點師", "自由接案SOHO族",
    "戶外山岳與露營探險者", "健身重訓與極限運動狂", "瑜伽心靈與慢活養生者", "路跑與馬拉松同好會",
    "貓奴與狗癡毛孩守護圈", "美食饕客與微醺品酒會", "桌遊劇本殺與動漫宅", "投資理財與被動收入社群",
    "極簡主義生活實踐者", "環保永續與綠色生活者", "心靈成長與塔羅占星師", "深夜咖啡館夜貓子",
    "單身頂客與生活享樂圈", "重機與自駕車旅行圈", "手作職人與底片攝影圈", "語言交換跨國文化圈"
  ];

  window.SettingsHub = {
    openModal: function() {
      let existing = document.getElementById('settingsHubModal');
      if (existing) existing.remove();

      const modal = document.createElement('div');
      modal.id = 'settingsHubModal';
      modal.className = 'settings-modal-overlay';
      modal.innerHTML = `
        <div class="settings-card">
          <div class="settings-header">
            <h2>⚙ 設定全能面板</h2>
            <button class="settings-close-btn" onclick="document.getElementById('settingsHubModal').remove()">關閉</button>
          </div>
          
          <div style="margin-bottom: 20px;">
            <div style="display:flex; justify-content:space-between; align-items:center; font-size:14px; font-weight:bold; margin-bottom:6px;">
              <span>📊 檔案完整度</span>
              <span id="hubCompletionText">0%</span>
            </div>
            <div class="progress-bar-container">
              <div id="hubCompletionBar" class="progress-bar-fill"></div>
            </div>
            <div style="font-size:12px; color:#9ca3af;">完成 4 項核心必填達 20% 即解鎖配對，填滿 20 項達 100% 提升 5 倍配對率！</div>
          </div>

          <div class="settings-section-title">🔍 尋找設定（免費基礎雷達）</div>
          <div class="settings-field">
            <label>最大探索距離: <span id="valMaxDist">40</span> 公里</label>
            <input type="range" id="hubMaxDist" min="1" max="161" value="40" oninput="document.getElementById('valMaxDist').innerText=this.value">
          </div>
          <div class="settings-field">
            <label><input type="checkbox" id="hubAutoExpandDist" checked> 滑完自動顯示遠一點的對象</label>
          </div>
          <div class="settings-field">
            <label>想認識的對象</label>
            <select id="hubLookingFor">
              <option value="all">不拘 / 所有人</option>
              <option value="female">尋找女性</option>
              <option value="male">尋找男性</option>
            </select>
          </div>

          <!-- 1. 年齡範圍 18~110 歲 全齡雙滑軌 -->
          <div class="settings-field">
            <label>年齡範圍: <span id="valAgeRange">18 - 45</span> 歲</label>
            <div style="display:flex; gap:10px; align-items:center; margin-bottom:6px;">
              <span style="font-size:12px; color:#9ca3af; min-width:35px;">最小</span>
              <input type="range" id="hubAgeMin" min="18" max="110" value="18" style="flex:1;" oninput="window.SettingsHub.onAgeSliderChange()">
            </div>
            <div style="display:flex; gap:10px; align-items:center;">
              <span style="font-size:12px; color:#9ca3af; min-width:35px;">最大</span>
              <input type="range" id="hubAgeMax" min="18" max="110" value="45" style="flex:1;" oninput="window.SettingsHub.onAgeSliderChange()">
            </div>
          </div>

          <div class="settings-field">
            <label><input type="checkbox" id="hubAutoExpandAge" checked> 滑完顯示偏好範圍外部分對象</label>
          </div>

          <div class="settings-section-title">✨ VIP 進階偏好篩選 <span class="vip-gold-badge">VIP 尊榮</span></div>
          <div class="settings-field">
            <label>對方最低照片張數: <span id="valMinPhotos">2</span> 張</label>
            <input type="range" id="hubMinPhotos" min="1" max="6" value="2" oninput="document.getElementById('valMinPhotos').innerText=this.value">
          </div>
          <div class="settings-field">
            <label><input type="checkbox" id="hubRequireBio" checked> 僅顯示填寫關於我自介的對象</label>
          </div>
          <div class="settings-field">
            <label>指定對方教育程度</label>
            <select id="hubFilterEdu">
              <option value="">不指定</option>
              <option value="大學">大學 / 學院</option>
              <option value="碩士以上">碩士 / 博士</option>
              <option value="高中職">高中職</option>
            </select>
          </div>

          <div class="settings-section-title">👤 我的 20 項個人檔案詳情</div>
          <div class="settings-field">
            <label>我的性別 * (必填 5%)</label>
            <select id="pGender">
              <option value="">請選擇</option>
              <option value="male">男</option>
              <option value="female">女</option>
              <option value="other">多元性別</option>
            </select>
          </div>
          <div class="settings-field">
            <label>想認識的對象 * (必填 5%)</label>
            <select id="pLookingFor">
              <option value="">請選擇</option>
              <option value="female">女生</option>
              <option value="male">男生</option>
              <option value="all">所有人</option>
            </select>
          </div>
          <div class="settings-field">
            <label>出生年份 * (必填 5%)</label>
            <input type="number" id="pBirthYear" placeholder="例: 1995" min="1930" max="2008">
          </div>
          <div class="settings-field">
            <label>所屬生活圈層 (36選1) * (必填 5%)</label>
            <select id="pCircleCode">
              <option value="">請選擇生活圈層</option>
              ${ALL_CIRCLES_LIST.map(c => `<option value="${c}">${c}</option>`).join('')}
            </select>
          </div>

          <!-- 16項選填（含升級版下拉選單） -->
          <div class="settings-field"><label>所在城市</label><input type="text" id="pCity" placeholder="例: 台中市西屯區"></div>
          <div class="settings-field"><label>身高 (cm)</label><input type="number" id="pHeight" placeholder="例: 175"></div>
          
          <div class="settings-field">
            <label>體態風格</label>
            <select id="pBodyType">
              <option value="">請選擇</option>
              <option value="精實運動">精實運動</option>
              <option value="勻稱適中">勻稱適中</option>
              <option value="豐滿肉感">豐滿肉感</option>
              <option value="偏瘦修長">偏瘦修長</option>
              <option value="暫不公開">暫不公開</option>
            </select>
          </div>

          <div class="settings-field"><label>星座</label><select id="pZodiac"><option value="">請選擇</option><option>牡羊座</option><option>金牛座</option><option>雙子座</option><option>巨蟹座</option><option>獅子座</option><option>處女座</option><option>天秤座</option><option>天蠍座</option><option>射手座</option><option>摩羯座</option><option>水瓶座</option><option>雙魚座</option></select></div>
          <div class="settings-field"><label>新增語言</label><input type="text" id="pLanguages" placeholder="例: 中文、英文、日文"></div>
          <div class="settings-field"><label>教育程度</label><select id="pEducation"><option value="">請選擇</option><option>高中職</option><option>大學</option><option>碩士</option><option>博士</option></select></div>
          <div class="settings-field"><label>職業領域</label><input type="text" id="pProfession" placeholder="例: 軟體工程師、設計師"></div>
          
          <div class="settings-field">
            <label>家庭計畫</label>
            <select id="pFamilyPlan">
              <option value="">請選擇</option>
              <option value="希望有小孩">希望有小孩</option>
              <option value="傾向不生小孩">傾向不生小孩</option>
              <option value="順其自然">順其自然</option>
              <option value="已有小孩">已有小孩</option>
            </select>
          </div>

          <div class="settings-field">
            <label>溝通方式</label>
            <select id="pCommunication">
              <option value="">請選擇</option>
              <option value="喜歡文字聊天">喜歡文字聊天</option>
              <option value="喜歡講電話">喜歡講電話</option>
              <option value="喜歡直接約見面">喜歡直接約見面</option>
              <option value="慢熱型">慢熱型</option>
            </select>
          </div>

          <div class="settings-field">
            <label>戀愛模式</label>
            <select id="pLoveStyle">
              <option value="">請選擇</option>
              <option value="喜歡黏在一起">喜歡黏在一起</option>
              <option value="獨立給彼此空間">獨立給彼此空間</option>
              <option value="細水長流">細水長流</option>
              <option value="儀式感滿滿">儀式感滿滿</option>
            </select>
          </div>

          <div class="settings-field">
            <label>交友期待</label>
            <select id="pDatingExpect">
              <option value="">請選擇</option>
              <option value="認真穩定交往">認真穩定交往</option>
              <option value="找同圈層知己">找同圈層知己</option>
              <option value="週末探店飯友">週末探店飯友</option>
              <option value="先從聊天認識">先從聊天認識</option>
            </select>
          </div>

          <div class="settings-field">
            <label>寵物</label>
            <select id="pPets">
              <option value="">請選擇</option>
              <option value="家裡有養貓">家裡有養貓</option>
              <option value="家裡有養狗">家裡有養狗</option>
              <option value="喜歡毛孩但沒養">喜歡毛孩但沒養</option>
              <option value="對毛過敏">對毛過敏</option>
            </select>
          </div>

          <div class="settings-field">
            <label>飲酒習慣</label>
            <select id="pDrinking">
              <option value="">請選擇</option>
              <option value="喜歡小酌">喜歡小酌</option>
              <option value="社交場合偶爾喝">社交場合偶爾喝</option>
              <option value="滴酒不沾">滴酒不沾</option>
            </select>
          </div>

          <div class="settings-field">
            <label>吸菸習慣</label>
            <select id="pSmoking">
              <option value="">請選擇</option>
              <option value="完全不抽菸">完全不抽菸</option>
              <option value="偶爾電子菸">偶爾電子菸</option>
              <option value="有抽菸習慣">有抽菸習慣</option>
            </select>
          </div>

          <div class="settings-field">
            <label>健身頻率</label>
            <select id="pFitness">
              <option value="">請選擇</option>
              <option value="每週規律運動">每週規律運動</option>
              <option value="偶爾散步伸展">偶爾散步伸展</option>
              <option value="佛系不運動">佛系不運動</option>
            </select>
          </div>

          <div class="settings-field"><label>關於我自介</label><textarea id="pBio" rows="3" placeholder="簡單介紹您的興趣與生活風格..."></textarea></div>

          <button class="settings-save-btn" onclick="window.SettingsHub.saveData()">💾 儲存設定與更新完整度</button>
        </div>
      `;
      document.body.appendChild(modal);
      window.SettingsHub.loadData();
    },

    onAgeSliderChange: function() {
      let minEl = document.getElementById('hubAgeMin');
      let maxEl = document.getElementById('hubAgeMax');
      let valSpan = document.getElementById('valAgeRange');
      if (!minEl || !maxEl || !valSpan) return;
      let minVal = parseInt(minEl.value);
      let maxVal = parseInt(maxEl.value);
      if (minVal > maxVal) {
        // Automatically adjust to prevent inversion
        minEl.value = maxVal;
        minVal = maxVal;
      }
      valSpan.innerText = `${minVal} - ${maxVal}`;
    },

    loadData: async function() {
      if (!window.sbClient || !window.currentUser) return;
      try {
        const { data, error } = await window.sbClient.from('users_profile').select('*').eq('id', window.currentUser.id).single();
        if (data) {
          if (data.gender) document.getElementById('pGender').value = data.gender;
          if (data.looking_for) document.getElementById('pLookingFor').value = data.looking_for;
          if (data.birth_year) document.getElementById('pBirthYear').value = data.birth_year;
          if (data.home_circle) document.getElementById('pCircleCode').value = data.home_circle;
          if (data.city) document.getElementById('pCity').value = data.city;
          if (data.height) document.getElementById('pHeight').value = data.height;
          if (data.body_type) document.getElementById('pBodyType').value = data.body_type;
          if (data.zodiac) document.getElementById('pZodiac').value = data.zodiac;
          if (data.languages) document.getElementById('pLanguages').value = data.languages;
          if (data.education) document.getElementById('pEducation').value = data.education;
          if (data.profession) document.getElementById('pProfession').value = data.profession;
          if (data.family_plan) document.getElementById('pFamilyPlan').value = data.family_plan;
          if (data.communication) document.getElementById('pCommunication').value = data.communication;
          if (data.love_style) document.getElementById('pLoveStyle').value = data.love_style;
          if (data.dating_expect) document.getElementById('pDatingExpect').value = data.dating_expect;
          if (data.pets) document.getElementById('pPets').value = data.pets;
          if (data.drinking) document.getElementById('pDrinking').value = data.drinking;
          if (data.smoking) document.getElementById('pSmoking').value = data.smoking;
          if (data.fitness) document.getElementById('pFitness').value = data.fitness;
          if (data.bio) document.getElementById('pBio').value = data.bio;

          window.SettingsHub.updateProgressUI();
        }
      } catch (e) {
        console.error("Error loading profile in settings hub:", e);
      }
    },

    calculateCompletion: function() {
      const fields = [
        'pGender', 'pLookingFor', 'pBirthYear', 'pCircleCode',
        'pCity', 'pHeight', 'pBodyType', 'pZodiac', 'pLanguages', 'pEducation',
        'pProfession', 'pFamilyPlan', 'pCommunication', 'pLoveStyle', 'pDatingExpect',
        'pPets', 'pDrinking', 'pSmoking', 'pFitness', 'pBio'
      ];
      let filled = 0;
      fields.forEach(id => {
        const el = document.getElementById(id);
        if (el && el.value && el.value.trim() !== '') filled++;
      });
      return Math.min(100, Math.round((filled / 20) * 100));
    },

    updateProgressUI: function() {
      const pct = window.SettingsHub.calculateCompletion();
      const bar = document.getElementById('hubCompletionBar');
      const txt = document.getElementById('hubCompletionText');
      if (bar) bar.style.width = pct + '%';
      if (txt) txt.innerText = pct + '%';
    },

    saveData: async function() {
      if (!window.sbClient || !window.currentUser) {
        alert("請先登入帳號！");
        return;
      }
      const pct = window.SettingsHub.calculateCompletion();
      const payload = {
        id: window.currentUser.id,
        gender: document.getElementById('pGender').value,
        looking_for: document.getElementById('pLookingFor').value,
        birth_year: parseInt(document.getElementById('pBirthYear').value) || null,
        home_circle: document.getElementById('pCircleCode').value,
        city: document.getElementById('pCity').value,
        height: parseInt(document.getElementById('pHeight').value) || null,
        body_type: document.getElementById('pBodyType').value,
        zodiac: document.getElementById('pZodiac').value,
        languages: document.getElementById('pLanguages').value,
        education: document.getElementById('pEducation').value,
        profession: document.getElementById('pProfession').value,
        family_plan: document.getElementById('pFamilyPlan').value,
        communication: document.getElementById('pCommunication').value,
        love_style: document.getElementById('pLoveStyle').value,
        dating_expect: document.getElementById('pDatingExpect').value,
        pets: document.getElementById('pPets').value,
        drinking: document.getElementById('pDrinking').value,
        smoking: document.getElementById('pSmoking').value,
        fitness: document.getElementById('pFitness').value,
        bio: document.getElementById('pBio').value,
        profile_completion: pct,
        updated_at: new Date().toISOString()
      };

      try {
        const { error } = await window.sbClient.from('users_profile').upsert(payload);
        if (error) {
          alert("儲存失敗: " + error.message);
        } else {
          alert("⚙ 設定與個人檔案儲存成功！完整度已達 " + pct + "%");
          window.SettingsHub.updateProgressUI();
          if (window.currentProfile) {
            window.currentProfile = Object.assign(window.currentProfile, payload);
          }
          const g = payload.gender, l = payload.looking_for, b = payload.birth_year, c = payload.home_circle;
          if (g && l && b && c) {
            const barrier = document.getElementById('mandatoryBarrierOverlay');
            if (barrier) barrier.remove();
          }
          document.getElementById('settingsHubModal').remove();
        }
      } catch (e) {
        alert("儲存異常: " + e.message);
      }
    }
  };

  // Inject gear icon into top header or navbar if exists
  window.addEventListener('DOMContentLoaded', () => {
    setTimeout(() => {
      let header = document.querySelector('header') || document.querySelector('.flex.justify-between');
      if (header && !document.getElementById('gearSettingsBtn')) {
        const gearBtn = document.createElement('button');
        gearBtn.id = 'gearSettingsBtn';
        gearBtn.innerHTML = '⚙';
        gearBtn.style.cssText = 'background:rgba(255,255,255,0.1); border:none; color:#fff; font-size:20px; width:40px; height:40px; border-radius:50%; cursor:pointer; display:flex; align-items:center; justify-content:center; margin-left:10px;';
        gearBtn.onclick = () => window.SettingsHub.openModal();
        header.appendChild(gearBtn);
      }
    }, 1500);
  });

})();





/**
 * CircleMatch Profile Page Visual Guide & Soul Prompts Wall (v7)
 * - Immediate unconditional skeleton rendering
 * - Reuses window.sbClient & window.currentUser from v3 settings hub
 */
(function() {
  console.log("SettingsHub v7 Profile Enhancements loaded.");

  const styleV7 = document.createElement('style');
  styleV7.innerHTML = `
    .profile-alert-banner-v7 {
      background: linear-gradient(135deg, rgba(239, 68, 68, 0.2), rgba(185, 28, 28, 0.3));
      border: 1px solid rgba(239, 68, 68, 0.4); border-radius: 12px;
      padding: 14px 18px; margin: 12px 0; display: flex; justify-content: space-between; align-items: center;
      cursor: pointer; transition: transform 0.2s; width: 100%; box-sizing: border-box;
    }
    .profile-alert-banner-v7:hover { transform: scale(1.01); }
    .pill-scroll-container-v7 {
      display: flex; gap: 8px; overflow-x: auto; padding: 4px 0 12px 0;
      scrollbar-width: none; width: 100%; box-sizing: border-box;
    }
    .pill-scroll-container-v7::-webkit-scrollbar { display: none; }
    .red-dot-pill-v7 {
      background: #141824; border: 1px solid rgba(255,255,255,0.12);
      border-radius: 999px; padding: 8px 14px; font-size: 13px; white-space: nowrap;
      display: flex; align-items: center; gap: 6px; cursor: pointer; position: relative; color: #e5e7eb;
    }
    .red-dot-pill-v7.filled { border-color: rgba(59, 130, 246, 0.5); color: #60a5fa; }
    .red-dot-indicator-v7 {
      width: 8px; height: 8px; background: #ef4444; border-radius: 50%; display: inline-block;
      box-shadow: 0 0 6px #ef4444;
    }
    .soul-prompt-card-v7 {
      background: #141824; border: 1px solid rgba(255,255,255,0.1);
      border-radius: 14px; padding: 16px; margin-bottom: 12px; cursor: pointer;
      transition: border-color 0.2s; width: 100%; box-sizing: border-box;
    }
    .soul-prompt-card-v7:hover { border-color: rgba(59,130,246,0.5); }
    .soul-prompt-title-v7 { font-size: 13px; color: #60a5fa; margin-bottom: 6px; font-weight: bold; }
    .soul-prompt-content-v7 { font-size: 14px; color: #9ca3af; font-style: italic; }
    .custom-prompt-overlay-v7 {
      position: fixed; top: 0; left: 0; width: 100%; height: 100%;
      background: rgba(11, 14, 20, 0.85); backdrop-filter: blur(10px);
      z-index: 999999; display: flex; justify-content: center; align-items: center; padding: 20px; box-sizing: border-box;
    }
    .custom-prompt-box-v7 {
      background: #141824; border: 1px solid rgba(255,255,255,0.2); border-radius: 16px;
      padding: 24px; max-width: 450px; width: 100%; color: #fff; box-shadow: 0 10px 30px rgba(0,0,0,0.6);
    }
  `;
  document.head.appendChild(styleV7);

  window.SettingsHub.v7Inject = function() {
    // 1. Find element with "修改圈層"
    const candidates = Array.from(document.querySelectorAll('button, a, div, span'));
    const targetCircleEl = candidates.find(el => el.innerText && el.innerText.includes('修改圈層') && el.innerText.length < 15);

    if (targetCircleEl && !targetCircleEl.dataset.v7Done) {
      targetCircleEl.dataset.v7Done = '1';

      const wrapper = document.createElement('div');
      wrapper.id = 'v7TopWrapper';
      wrapper.style.cssText = 'width: 100%; margin-top: 12px;';

      const banner = document.createElement('div');
      banner.className = 'profile-alert-banner-v7';
      banner.innerHTML = `
        <div>
          <div style="font-weight:bold; font-size:15px; color:#f87171;">❗ 完成您的個人資料（點擊補齊衝刺 100%）</div>
          <div style="font-size:12px; color:#9ca3af; margin-top:2px;">點擊快速開啟全能設定面板，解鎖 5 倍配對率！</div>
        </div>
        <div style="font-size:18px;">⚙️</div>
      `;
      banner.onclick = () => {
        if (window.SettingsHub && window.SettingsHub.openModal) window.SettingsHub.openModal();
      };
      wrapper.appendChild(banner);

      const pillRow = document.createElement('div');
      pillRow.className = 'pill-scroll-container-v7';
      
      const pillFields = ['身高', '職業', '學歷', '性別與對象', '體態風格', '家庭計畫', '寵物習慣', '語言能力'];
      pillFields.forEach(label => {
        const pill = document.createElement('div');
        pill.className = 'red-dot-pill-v7';
        pill.innerHTML = `
          <span>＋ ${label}</span>
          <span class="red-dot-indicator-v7"></span>
        `;
        pill.onclick = () => {
          if (window.SettingsHub && window.SettingsHub.openModal) window.SettingsHub.openModal();
        };
        pillRow.appendChild(pill);
      });
      wrapper.appendChild(pillRow);

      targetCircleEl.insertAdjacentElement('afterend', wrapper);
    }

    // 2. Find element with "登出"
    const targetLogoutEl = candidates.find(el => el.innerText && (el.innerText.includes('登出') || el.innerText.includes('登出帳號')) && el.innerText.length < 10);

    if (targetLogoutEl && !targetLogoutEl.dataset.v7LogoutDone) {
      targetLogoutEl.dataset.v7LogoutDone = '1';

      const promptsWrapper = document.createElement('div');
      promptsWrapper.id = 'v7PromptsWrapper';
      promptsWrapper.style.cssText = 'width: 100%; margin-bottom: 20px;';

      const soulHeader = document.createElement('div');
      soulHeader.style.cssText = 'font-size: 16px; font-weight: bold; color: #60a5fa; margin: 20px 0 10px 0; display:flex; justify-content:space-between; align-items:center;';
      soulHeader.innerHTML = `<span>💬 我的「靈魂提示」破冰牆</span> <span style="font-size:12px; color:#9ca3af;">點擊編輯</span>`;
      promptsWrapper.appendChild(soulHeader);

      const promptsGrid = document.createElement('div');
      promptsGrid.style.cssText = 'display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 12px;';
      
      const promptConfigs = [
        { key: 'p1', title: '絕對不會做的事…' },
        { key: 'p2', title: '我最奇怪但真實的故事是…' },
        { key: 'p3', title: '深夜下班最放鬆的儀式…' }
      ];

      promptConfigs.forEach((item, idx) => {
        const card = document.createElement('div');
        card.className = 'soul-prompt-card-v7';
        if (idx === 2) card.style.gridColumn = 'span 2';
        card.innerHTML = `
          <div class="soul-prompt-title-v7">${item.title}</div>
          <div class="soul-prompt-content-v7">點此填寫您的靈魂回答...</div>
        `;
        card.onclick = () => window.SettingsHub.editSoulPromptV7(item.key, item.title);
        promptsGrid.appendChild(card);
      });
      promptsWrapper.appendChild(promptsGrid);

      const songCard = document.createElement('div');
      songCard.className = 'soul-prompt-card-v7';
      songCard.innerHTML = `
        <div class="soul-prompt-title-v7">🎵 最近都在聽的歌 / Suno 創作</div>
        <div class="soul-prompt-content-v7">點此輸入歌曲名稱或 Suno 連結...</div>
      `;
      songCard.onclick = () => window.SettingsHub.editSongModalV7();
      promptsWrapper.appendChild(songCard);

      targetLogoutEl.insertAdjacentElement('beforebegin', promptsWrapper);
    }
  };

  window.SettingsHub.editSoulPromptV7 = async function(promptKey, titleText) {
    if (!window.sbClient || !window.currentUser) {
      alert("請先登入帳號！");
      return;
    }
    // Fetch current profile prompts
    let existingObj = {};
    try {
      const { data } = await window.sbClient.from('users_profile').select('profile_prompts').eq('id', window.currentUser.id).single();
      if (data && data.profile_prompts) {
        existingObj = typeof data.profile_prompts === 'string' ? JSON.parse(data.profile_prompts) : data.profile_prompts;
      }
    } catch (e) {}

    const currentVal = existingObj[promptKey] || '';

    const overlay = document.createElement('div');
    overlay.className = 'custom-prompt-overlay-v7';
    overlay.innerHTML = `
      <div class="custom-prompt-box-v7">
        <h3 style="margin-top:0; color:#60a5fa;">編輯 ${titleText}</h3>
        <textarea id="modalPromptInputV7" rows="4" style="width:100%; background:#0b0e14; border:1px solid rgba(255,255,255,0.2); border-radius:8px; padding:10px; color:#fff; font-size:14px; box-sizing:border-box; margin-bottom:16px;">${currentVal}</textarea>
        <div style="display:flex; gap:10px; justify-content:flex-end;">
          <button id="modalCancelBtnV7" style="background:rgba(255,255,255,0.1); border:none; color:#fff; padding:8px 16px; border-radius:8px; cursor:pointer;">取消</button>
          <button id="modalSaveBtnV7" style="background:#3b82f6; border:none; color:#fff; padding:8px 16px; border-radius:8px; cursor:pointer; font-weight:bold;">儲存</button>
        </div>
      </div>
    `;
    document.body.appendChild(overlay);

    document.getElementById('modalCancelBtnV7').onclick = () => overlay.remove();
    document.getElementById('modalSaveBtnV7').onclick = async () => {
      const newVal = document.getElementById('modalPromptInputV7').value.trim();
      existingObj[promptKey] = newVal;
      
      try {
        const { error } = await window.sbClient.from('users_profile').update({
          profile_prompts: JSON.stringify(existingObj),
          updated_at: new Date().toISOString()
        }).eq('id', window.currentUser.id);

        if (error) alert("更新失敗: " + error.message);
        else {
          alert("靈魂提示儲存成功！");
          overlay.remove();
        }
      } catch (e) {
        alert("異常: " + e.message);
      }
    };
  };

  window.SettingsHub.editSongModalV7 = async function() {
    if (!window.sbClient || !window.currentUser) {
      alert("請先登入帳號！");
      return;
    }
    let currentSong = '';
    try {
      const { data } = await window.sbClient.from('users_profile').select('favorite_song').eq('id', window.currentUser.id).single();
      if (data && data.favorite_song) currentSong = data.favorite_song;
    } catch (e) {}

    const overlay = document.createElement('div');
    overlay.className = 'custom-prompt-overlay-v7';
    overlay.innerHTML = `
      <div class="custom-prompt-box-v7">
        <h3 style="margin-top:0; color:#60a5fa;">🎵 最近都在聽的歌 / Suno 創作</h3>
        <input type="text" id="modalSongInputV7" value="${currentSong}" placeholder="輸入歌名或 Suno 連結..." style="width:100%; background:#0b0e14; border:1px solid rgba(255,255,255,0.2); border-radius:8px; padding:10px; color:#fff; font-size:14px; box-sizing:border-box; margin-bottom:16px;">
        <div style="display:flex; gap:10px; justify-content:flex-end;">
          <button id="modalSongCancelV7" style="background:rgba(255,255,255,0.1); border:none; color:#fff; padding:8px 16px; border-radius:8px; cursor:pointer;">取消</button>
          <button id="modalSongSaveV7" style="background:#3b82f6; border:none; color:#fff; padding:8px 16px; border-radius:8px; cursor:pointer; font-weight:bold;">儲存</button>
        </div>
      </div>
    `;
    document.body.appendChild(overlay);

    document.getElementById('modalSongCancelV7').onclick = () => overlay.remove();
    document.getElementById('modalSongSaveV7').onclick = async () => {
      const newVal = document.getElementById('modalSongInputV7').value.trim();
      try {
        const { error } = await window.sbClient.from('users_profile').update({
          favorite_song: newVal,
          updated_at: new Date().toISOString()
        }).eq('id', window.currentUser.id);

        if (error) alert("更新失敗: " + error.message);
        else {
          alert("歌曲儲存成功！");
          overlay.remove();
        }
      } catch (e) {
        alert("異常: " + e.message);
      }
    };
  };

  setInterval(() => {
    if (window.SettingsHub && window.SettingsHub.v7Inject) {
      window.SettingsHub.v7Inject();
    }
  }, 800);

})();
