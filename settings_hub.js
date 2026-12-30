/**
 * CircleMatch Settings Hub & Profile Completion Module
 * - Non-intrusive standalone script
 * - Does NOT touch auth, onAuthStateChange, or URL hash
 */
(function() {
  console.log("SettingsHub loaded successfully.");

  // Inject CSS for dark glass theme
  const style = document.createElement('style');
  style.innerHTML = `
    .settings-modal-overlay {
          position: fixed; top: 0; left: 0; width: 100%; height: 100%;
          background: rgba(11, 14, 20, 0.85); backdrop-filter: blur(12px);
          z-index: 99999; display: flex; flex-direction: column; justify-content: flex-start;
          align-items: stretch; overflow: hidden; padding: 0;
          padding-top: 0 !important;
          box-sizing: border-box;
          color: #f3f4f6; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        }
        .settings-modal-body {
          flex: 1 1 auto;
          width: 100%;
          overflow-y: auto;
          overscroll-behavior: contain;
          padding: 0 20px 20px;
          box-sizing: border-box;
        }
        .settings-card {
          background: #141824; border: 1px solid rgba(255, 255, 255, 0.1);
          border-radius: 16px; width: 100%; max-width: 600px; padding: 24px;
          box-sizing: border-box; margin: 0 auto 24px; box-shadow: 0 10px 30px rgba(0,0,0,0.5);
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

  // Global state for settings hub
    window.SettingsHub = {
      FILTER_KEY: 'cm_vn_filters',
            PROFILE_CACHE_KEY: 'cm_profile_cache_v1',
            DEFAULT_FILTERS: { ageMin:18, ageMax:35, expandAge:false, maxDistKm:40, expandDist:false, lookingFor:'all' },
      filterDirty: false,

      cmNum: function (v, fallback) {
        if (v === undefined || v === null || v === '') return fallback;
        var n = Number(v);
        return isFinite(n) ? n : fallback;
      },
      cmBool: function (v, fallback) {
        if (v === true || v === 1 || v === '1' || v === 'true') return true;
        if (v === false || v === 0 || v === '0' || v === 'false' || v === '') return false;
        return fallback;
      },
      cmNormalize: function (f) {
        f = f || {};
        var out = {
          ageMin: this.cmNum(f.ageMin, this.DEFAULT_FILTERS.ageMin),
          ageMax: this.cmNum(f.ageMax, this.DEFAULT_FILTERS.ageMax),
          expandAge: this.cmBool(f.expandAge, this.DEFAULT_FILTERS.expandAge),
          maxDistKm: this.cmNum(f.maxDistKm, this.DEFAULT_FILTERS.maxDistKm),
          expandDist: this.cmBool(f.expandDist, this.DEFAULT_FILTERS.expandDist),
          lookingFor: (f.lookingFor === 'female' || f.lookingFor === 'male') ? f.lookingFor : 'all'
        };
        if (out.ageMin > out.ageMax) { var t = out.ageMin; out.ageMin = out.ageMax; out.ageMax = t; }
        return out;
      },
      getFilters: function () {
        var raw = null, f = {};
        try { raw = localStorage.getItem(this.FILTER_KEY); if (raw) f = JSON.parse(raw) || {}; } catch (e) { f = {}; }
        if (!f || typeof f !== 'object') f = {};
        if (f.ageMin === undefined && f.ageMax === undefined) {
          var lm = parseInt(localStorage.getItem('hubAgeMin'), 10);
          var lx = parseInt(localStorage.getItem('hubAgeMax'), 10);
          if (isFinite(lm)) f.ageMin = lm;
          if (isFinite(lx)) f.ageMax = lx;
        }
        if (f.maxDistKm === undefined) {
          var ld = parseInt(localStorage.getItem('hubMaxDist'), 10);
          if (isFinite(ld)) f.maxDistKm = ld;
        }
        if (f.expandAge === undefined) {
          var le = localStorage.getItem('hubAutoExpandAge');
          if (le === 'true' || le === '1') f.expandAge = true;
        }
        if (f.expandDist === undefined) {
          var ld2 = localStorage.getItem('hubAutoExpandDist');
          if (ld2 === 'true' || ld2 === '1') f.expandDist = true;
        }
        if (f.lookingFor === undefined) {
          var llf = localStorage.getItem('hubLookingFor');
          if (llf) f.lookingFor = llf;
        }
        return this.cmNormalize(f);
      },
      setFilters: function (o) {
              var next = this.cmNormalize(Object.assign({}, this.getFilters(), o || {}));
              try { localStorage.setItem(this.FILTER_KEY, JSON.stringify(next)); } catch (e) {}
              return next;
            },
            resolveUserId: function () {
                    try {
                      if (window.currentUser && window.currentUser.id) return window.currentUser.id;
                    } catch (e) {}
                    try {
                      if (typeof currentUser !== 'undefined' && currentUser && currentUser.id) return currentUser.id;
                    } catch (e) {}
                    if (window.currentProfile && window.currentProfile.id) return window.currentProfile.id;
                    return null;
                  },
                  getSbClient: function () {
                    try {
                      if (typeof sbClient !== 'undefined' && sbClient) return sbClient;
                    } catch (e) {}
                    return window.sbClient || window.supabaseClient || null;
                  },
            applyProfileToFields: function (profile) {
              if (!profile) return;
              function set(id, value) {
                var el = document.getElementById(id);
                if (el && value !== undefined && value !== null && String(value) !== '') el.value = value;
              }
              set('pNickname', profile.nickname);
              set('pCity', profile.city);
              set('pHeight', profile.height);
              set('pBodyType', profile.body_type);
              set('pZodiac', profile.zodiac);
              set('pLanguages', profile.languages);
              set('pEducation', profile.education);
              set('pProfession', profile.profession);
              set('pFamilyPlan', profile.family_plan);
              set('pCommunication', profile.communication);
              set('pLoveStyle', profile.love_style);
              set('pDatingExpect', profile.dating_expect);
              set('pPets', profile.pets);
              set('pDrinking', profile.drinking);
              set('pSmoking', profile.smoking);
              set('pFitness', profile.fitness);
              set('pBio', profile.bio);
              // 核心欄位保留英文值，交給 settings_guard 的 alignCoreOptionDomains/syncCoreValues 統一成中文
              set('pGender', profile.gender);
              set('pLookingFor', profile.looking_for);
              set('pBirthYear', profile.birth_year);
              set('pCircleCode', profile.home_circle);
            },
            readProfileCache: function () {
              try {
                var raw = localStorage.getItem(this.PROFILE_CACHE_KEY);
                return raw ? JSON.parse(raw) : null;
              } catch (e) { return null; }
            },
            writeProfileCache: function (profile) {
              try { localStorage.setItem(this.PROFILE_CACHE_KEY, JSON.stringify(profile)); } catch (e) {}
            },
            applyFiltersToUI: function () {
        var f = this.getFilters();
        var minEl = document.getElementById('hubAgeMin');
        var maxEl = document.getElementById('hubAgeMax');
        var valRange = document.getElementById('valAgeRange');
        var valMin = document.getElementById('valAgeMin');
        var valMax = document.getElementById('valAgeMax');
        if (minEl) minEl.value = f.ageMin;
        if (maxEl) maxEl.value = f.ageMax;
        if (valMin) valMin.innerText = f.ageMin;
        if (valMax) valMax.innerText = f.ageMax;
        if (valRange) valRange.innerText = f.ageMin + ' - ' + f.ageMax;
        var dist = document.getElementById('hubMaxDist');
        if (dist) dist.value = f.maxDistKm;
        var valDist = document.getElementById('valMaxDist');
        if (valDist) valDist.innerText = f.maxDistKm;
        var looking = document.getElementById('hubLookingFor');
        if (looking) looking.value = f.lookingFor;
        var expandAge = document.getElementById('hubAutoExpandAge');
        if (expandAge) expandAge.checked = !!f.expandAge;
        var expandDist = document.getElementById('hubAutoExpandDist');
        if (expandDist) expandDist.checked = !!f.expandDist;
        this.filterDirty = false;
      },
      syncFiltersFromUI: function () {
        var min = parseInt(document.getElementById('hubAgeMin').value, 10);
        var max = parseInt(document.getElementById('hubAgeMax').value, 10);
        if (!isFinite(min)) min = this.DEFAULT_FILTERS.ageMin;
        if (!isFinite(max)) max = this.DEFAULT_FILTERS.ageMax;
        if (min > max) { var t = min; min = max; max = t; }
        var dist = parseInt(document.getElementById('hubMaxDist').value, 10);
        if (!isFinite(dist) || dist <= 0) dist = this.DEFAULT_FILTERS.maxDistKm;
        var looking = document.getElementById('hubLookingFor').value || 'all';
        if (looking !== 'female' && looking !== 'male') looking = 'all';
        var next = this.setFilters({
          ageMin: min, ageMax: max,
          expandAge: !!document.getElementById('hubAutoExpandAge').checked,
          maxDistKm: dist,
          expandDist: !!document.getElementById('hubAutoExpandDist').checked,
          lookingFor: looking
        });
        this.filterDirty = true;
        return next;
      },
      onAgeSliderChange: function () {
        var minEl = document.getElementById('hubAgeMin');
        var maxEl = document.getElementById('hubAgeMax');
        var valRange = document.getElementById('valAgeRange');
        var valMin = document.getElementById('valAgeMin');
        var valMax = document.getElementById('valAgeMax');
        if (!minEl || !maxEl || !valRange) return;
        var minVal = parseInt(minEl.value, 10);
        var maxVal = parseInt(maxEl.value, 10);
        if (minVal > maxVal) { minEl.value = maxVal; minVal = maxVal; }
        if (valMin) valMin.innerText = minVal;
        if (valMax) valMax.innerText = maxVal;
        valRange.innerText = minVal + ' - ' + maxVal;
        this.syncFiltersFromUI();
      },
      onMaxDistInput: function () {
        var el = document.getElementById('hubMaxDist');
        var out = document.getElementById('valMaxDist');
        if (el && out) out.innerText = el.value;
        this.syncFiltersFromUI();
      },
      onLookingForChange: function () { this.syncFiltersFromUI(); },
      onExpandDistChange: function () { this.syncFiltersFromUI(); },
      onExpandAgeChange: function () { this.syncFiltersFromUI(); },
      rebuildDeck: function () {
        if (typeof window.loadSwipeDeck === 'function') {
          try { var p = window.loadSwipeDeck(); if (p && p.catch) p.catch(function () {}); }
          catch (e) {}
        }
      },
      closeModal: function () {
        if (this.filterDirty) {
          this.syncFiltersFromUI();
          this.rebuildDeck();
        }
        var m = document.getElementById('settingsHubModal');
        if (m) m.remove();
      },
    openModal: function() {
      let existing = document.getElementById('settingsHubModal');
      if (existing) existing.remove();

      const modal = document.createElement('div');
      modal.id = 'settingsHubModal';
      modal.className = 'settings-modal-overlay';
      modal.innerHTML = `
              <div class="settings-modal-body">
              <div class="settings-card">
          <div class="settings-header">
                      <h2>⚙ 設定全能面板</h2>
                      <button type="button" class="settings-close-btn" id="hubCloseBtn" onclick="window.SettingsHub.closeModal()" aria-label="關閉設定">✕</button>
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
            <input type="range" id="hubMaxDist" min="1" max="161" value="40" oninput="window.SettingsHub.onMaxDistInput()">
                      </div>
                      <div class="settings-field">
                        <label><input type="checkbox" id="hubAutoExpandDist" onchange="window.SettingsHub.onExpandDistChange()"> 滑完自動顯示遠一點的對象</label>
                      </div>
                      <div class="settings-field">
                        <label>想認識的對象</label>
                        <select id="hubLookingFor" onchange="window.SettingsHub.onLookingForChange()">
                          <option value="all">不拘 / 所有人</option>
                          <option value="female">尋找女性</option>
                          <option value="male">尋找男性</option>
                        </select>
                      </div>
          <div class="settings-field">
            <label>年齡範圍: <span id="valAgeRange">18 - 35</span> 歲</label>
            <div style="display:flex; flex-direction:column; gap:6px;">
              <div style="display:flex; align-items:center; gap:8px;">
                <span style="font-size:12px; color:#9ca3af; min-width:40px;">最小</span>
                <input type="range" id="hubAgeMin" min="18" max="110" value="18" style="flex:1;" oninput="window.SettingsHub.onAgeSliderChange()">
                <span id="valAgeMin" style="font-size:12px; color:#fff; min-width:28px; text-align:right;">18</span>
              </div>
              <div style="display:flex; align-items:center; gap:8px;">
                <span style="font-size:12px; color:#9ca3af; min-width:40px;">最大</span>
                <input type="range" id="hubAgeMax" min="18" max="110" value="35" style="flex:1;" oninput="window.SettingsHub.onAgeSliderChange()">
                <span id="valAgeMax" style="font-size:12px; color:#fff; min-width:28px; text-align:right;">35</span>
              </div>
            </div>
          </div>
          <div class="settings-field">
            <label><input type="checkbox" id="hubAutoExpandAge" onchange="window.SettingsHub.onExpandAgeChange()"> 滑完顯示偏好範圍外部分對象</label>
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
                      <label>顯示名稱（不計入 20 項）</label>
                      <input type="text" id="pNickname" placeholder="例: 阿明">
                    </div>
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

          <!-- 16項選填 -->
          <div class="settings-field"><label>居住城市</label><input type="text" id="pCity" placeholder="例: 台中市西屯區"><div class="geo-residence-note" id="pResidenceNote">🏠 居住於 —</div></div>
          <div class="settings-field"><label>身高 (cm)</label><input type="number" id="pHeight" placeholder="例: 175"></div>
          <div class="settings-field"><label>體態風格</label><input type="text" id="pBodyType" placeholder="例: 運動健美、勻稱"></div>
          <div class="settings-field"><label>星座</label><select id="pZodiac"><option value="">請選擇</option><option>牡羊座</option><option>金牛座</option><option>雙子座</option><option>巨蟹座</option><option>獅子座</option><option>處女座</option><option>天秤座</option><option>天蠍座</option><option>射手座</option><option>摩羯座</option><option>水瓶座</option><option>雙魚座</option></select></div>
          <div class="settings-field"><label>新增語言</label><input type="text" id="pLanguages" placeholder="例: 中文、英文、日文"></div>
          <div class="settings-field"><label>教育程度</label><select id="pEducation"><option value="">請選擇</option><option>高中職</option><option>大學</option><option>碩士</option><option>博士</option></select></div>
          <div class="settings-field"><label>職業領域</label><input type="text" id="pProfession" placeholder="例: 軟體工程師、設計師"></div>
          <div class="settings-field"><label>家庭計畫</label><input type="text" id="pFamilyPlan" placeholder="例: 組織溫馨小家庭、頂客族"></div>
          <div class="settings-field"><label>溝通方式</label><input type="text" id="pCommunication" placeholder="例: 熱線電話、文字訊息"></div>
          <div class="settings-field"><label>戀愛模式</label><input type="text" id="pLoveStyle" placeholder="例: 黏踢踢、獨立互信"></div>
          <div class="settings-field"><label>交友期待</label><input type="text" id="pDatingExpect" placeholder="例: 以結婚為前提、尋找靈魂伴侶"></div>
          <div class="settings-field"><label>寵物</label><input type="text" id="pPets" placeholder="例: 貓奴、狗派"></div>
          <div class="settings-field"><label>飲酒習慣</label><input type="text" id="pDrinking" placeholder="例: 社交小酌、滴酒不沾"></div>
          <div class="settings-field"><label>吸菸習慣</label><input type="text" id="pSmoking" placeholder="例: 不抽菸"></div>
          <div class="settings-field"><label>健身頻率</label><input type="text" id="pFitness" placeholder="例: 每週 3 次重訓"></div>
          <div class="settings-field"><label>關於我自介</label><textarea id="pBio" rows="3" placeholder="簡單介紹您的興趣與生活風格..."></textarea></div>

          <button class="settings-save-btn" onclick="window.SettingsHub.saveData()">💾 儲存設定與更新完整度</button>
                  </div>
                  </div>
                `;
      document.body.appendChild(modal);
            modal.addEventListener('click', function (e) { if (e.target === modal) window.SettingsHub.closeModal(); });
            window.SettingsHub.loadData();
    },

    loadData: async function() {
          var sb = this.getSbClient();
          if (!sb) return;
          var uid = this.resolveUserId();
          if (!uid) return;
          var profile = null;
          try {
            const { data, error } = await sb.from('users_profile').select('*').eq('id', uid).single();
            if (!error && data) profile = data;
          } catch (e) {
            console.error("Error loading profile in settings hub:", e);
          }
          if (!profile && window.currentProfile) profile = window.currentProfile;
          if (!profile) profile = this.readProfileCache();
                    if (profile) {
                      window.currentProfile = Object.assign({}, window.currentProfile || {}, profile);
                      var baselineTs = Date.now();
                      window.__cmProfileLoadTs = baselineTs;
                      this.applyProfileToFields(profile);
                      this.updateProgressUI(profile);
                      document.dispatchEvent(new CustomEvent('cm:draft:baseline', { detail: { ts: baselineTs } }));
                    } else {
                      this.updateProgressUI();
                    }
          // 唯一真相：cm_vn_filters（含舊鍵遷移）→ 同步到面板
          window.SettingsHub.applyFiltersToUI();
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
      // 4 mandatory = 20%, 16 optional = 5% each -> total 20 items
      return Math.min(100, Math.round((filled / 20) * 100));
    },

    updateProgressUI: function(dataObj) {
      // Calculate based on DOM values
      const pct = window.SettingsHub.calculateCompletion();
      const bar = document.getElementById('hubCompletionBar');
      const txt = document.getElementById('hubCompletionText');
      if (bar) bar.style.width = pct + '%';
      if (txt) txt.innerText = pct + '%';
    },

    onAgeSliderChange: function() {
          var minEl = document.getElementById('hubAgeMin');
          var maxEl = document.getElementById('hubAgeMax');
          var valRange = document.getElementById('valAgeRange');
          var valMin = document.getElementById('valAgeMin');
          var valMax = document.getElementById('valAgeMax');
          if (!minEl || !maxEl || !valRange) return;
          var minVal = parseInt(minEl.value, 10);
          var maxVal = parseInt(maxEl.value, 10);
          if (minVal > maxVal) { minEl.value = maxVal; minVal = maxVal; }
          if (valMin) valMin.innerText = minVal;
          if (valMax) valMax.innerText = maxVal;
          valRange.innerText = minVal + ' - ' + maxVal;
          this.syncFiltersFromUI();
        },

    saveData: async function() {
          var sb = this.getSbClient();
          var uid = this.resolveUserId();
          if (!sb || !uid) {
                  alert("請先登入帳號！");
                  return;
                }
                if (this.filterDirty) {
                  this.syncFiltersFromUI();
                  this.filterDirty = false;
                  this.rebuildDeck();
                }
                const pct = window.SettingsHub.calculateCompletion();
          var nicknameEl = document.getElementById('pNickname');
          var nickname = nicknameEl ? nicknameEl.value.trim() : '';
          if (!nickname && window.currentProfile && window.currentProfile.nickname) nickname = window.currentProfile.nickname;
          if (!nickname && window.currentUser && window.currentUser.email) nickname = window.currentUser.email.split('@')[0];
          const payload = {
            id: uid,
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
              if (nickname) payload.nickname = nickname;

              try {
        const { error } = await sb.from('users_profile').upsert(payload);
        if (error) {
          alert("儲存失敗: " + error.message);
        } else {
          alert("⚙ 設定與個人檔案儲存成功！完整度已達 " + pct + "%");
                    window.SettingsHub.writeProfileCache(payload);
                    window.SettingsHub.updateProgressUI(payload);
                    document.dispatchEvent(new CustomEvent('cm:draft:cleared', { detail: { field: '#pBio' } }));
                    if (window.currentProfile) {
                      window.currentProfile = Object.assign(window.currentProfile, payload);
                    } else {
                      window.currentProfile = payload;
                    }
          // Check 20% barrier for mandatory fields
          const g = payload.gender, l = payload.looking_for, b = payload.birth_year, c = payload.home_circle;
          if (g && l && b && c) {
                      const barrier = document.getElementById('mandatoryBarrierOverlay');
                      if (barrier) barrier.remove();
                    }
                    this.filterDirty = false;
                    this.rebuildDeck();
                    document.getElementById('settingsHubModal').remove();
        }
      } catch (e) {
        alert("儲存異常: " + e.message);
      }
    },

    checkMandatoryBarrier: async function() {
      if (!window.sbClient || !window.currentUser) return;
      try {
        const { data, error } = await window.sbClient.from('users_profile').select('gender, looking_for, birth_year, home_circle').eq('id', window.currentUser.id).single();
        if (error || !data || !data.gender || !data.looking_for || !data.birth_year || !data.home_circle) {
          // Show 20% mandatory gateway overlay over card stack
          window.SettingsHub.showMandatoryBarrierModal();
        }
      } catch (e) {
        console.error("Barrier check error:", e);
      }
    },

    showMandatoryBarrierModal: function() {
      if (document.getElementById('mandatoryBarrierOverlay')) return;
      const overlay = document.createElement('div');
      overlay.id = 'mandatoryBarrierOverlay';
      overlay.style.cssText = `
        position: absolute; top: 0; left: 0; width: 100%; height: 100%;
        background: rgba(11, 14, 20, 0.95); backdrop-filter: blur(10px);
        z-index: 9999; display: flex; flex-direction: column; justify-content: center;
        align-items: center; padding: 24px; box-sizing: border-box; text-align: center; color: #fff;
      `;
      overlay.innerHTML = `
        <div style="background: #141824; border: 1px solid rgba(255,255,255,0.15); border-radius: 20px; padding: 30px; max-width: 400px; width: 100%; box-shadow: 0 15px 35px rgba(0,0,0,0.6);">
          <div style="font-size: 36px; margin-bottom: 12px;">🚀</div>
          <h3 style="margin: 0 0 10px 0; font-size: 20px; color: #60a5fa;">只需 10 秒完成 4 項基本設定</h3>
          <p style="font-size: 14px; color: #9ca3af; margin-bottom: 20px;">達 20% 核心完整度，即可立即解鎖配對滑卡！</p>
          
          <div style="text-align: left; margin-bottom: 16px;">
            <label style="font-size:12px; color:#9ca3af;">我的性別</label>
            <select id="bGender" style="width:100%; background:#0b0e14; border:1px solid rgba(255,255,255,0.2); border-radius:8px; padding:8px; color:#fff; margin-bottom:10px;">
              <option value="">請選擇</option><option value="male">男</option><option value="female">女</option><option value="other">多元性別</option>
            </select>
            <label style="font-size:12px; color:#9ca3af;">想認識的對象</label>
            <select id="bLookingFor" style="width:100%; background:#0b0e14; border:1px solid rgba(255,255,255,0.2); border-radius:8px; padding:8px; color:#fff; margin-bottom:10px;">
              <option value="">請選擇</option><option value="female">女生</option><option value="male">男生</option><option value="all">所有人</option>
            </select>
            <label style="font-size:12px; color:#9ca3af;">出生年份</label>
            <input type="number" id="bBirthYear" placeholder="例: 1995" style="width:100%; background:#0b0e14; border:1px solid rgba(255,255,255,0.2); border-radius:8px; padding:8px; color:#fff; margin-bottom:10px;">
            <label style="font-size:12px; color:#9ca3af;">所屬生活圈層</label>
            <select id="bCircleCode" style="width:100%; background:#0b0e14; border:1px solid rgba(255,255,255,0.2); border-radius:8px; padding:8px; color:#fff; margin-bottom:16px;">
              <option value="">請選擇生活圈層</option>
              ${ALL_CIRCLES_LIST.map(c => `<option value="${c}">${c}</option>`).join('')}
            </select>
          </div>

          <button onclick="window.SettingsHub.saveMandatoryBarrier()" style="width:100%; background:linear-gradient(135deg, #3b82f6, #8b5cf6); border:none; color:white; padding:12px; border-radius:10px; font-size:15px; font-weight:bold; cursor:pointer;">立即解鎖配對滑卡 (20%)</button>
        </div>
      `;
      // Append to card stack container if available, else body
      const cardContainer = document.getElementById('appView') || document.body;
      cardContainer.style.position = 'relative';
      cardContainer.appendChild(overlay);
    },

    saveMandatoryBarrier: async function() {
      const g = document.getElementById('bGender').value;
      const l = document.getElementById('bLookingFor').value;
      const b = parseInt(document.getElementById('bBirthYear').value);
      const c = document.getElementById('bCircleCode').value;

      if (!g || !l || !b || !c) {
        alert("請完整填寫上述 4 項必填設定才能解鎖！");
        return;
      }

      if (!window.sbClient || !window.currentUser) {
        alert("請先登入！");
        return;
      }

      try {
        const { error } = await window.sbClient.from('users_profile').upsert({
          id: window.currentUser.id,
          gender: g,
          looking_for: l,
          birth_year: b,
          home_circle: c,
          profile_completion: 20,
          updated_at: new Date().toISOString()
        });
        if (error) {
          alert("儲存失敗: " + error.message);
        } else {
          alert("🎉 解鎖成功！已達 20% 核心完整度，歡迎進入配對！");
          const overlay = document.getElementById('mandatoryBarrierOverlay');
          if (overlay) overlay.remove();
        }
      } catch (e) {
        alert("異常: " + e.message);
      }
    }
  };

})();
