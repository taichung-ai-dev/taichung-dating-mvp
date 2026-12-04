/**
 * CircleMatch Phase 1 Fix Plugin (v20261204_6)
 * - Eliminates 401 Unauthorized errors by caching profile fetch and using valid session.
 * - Strict DOM singleton lock (#cm-profile-enhance-box) preventing blinking.
 * - Dark mode glassmorphism styling (rgba(20, 22, 28, 0.88)).
 */

(function() {
  console.log("Phase 1 Fix Plugin v20261204_6 loaded.");

  const PROFILE_FIELDS = [
    { key: "birth_year", label: "出生年份" },
    { key: "looking_for", label: "想認識的對象" },
    { key: "city", label: "居住城市" },
    { key: "height", label: "身高" },
    { key: "body_type", label: "體態" },
    { key: "zodiac", label: "星座" },
    { key: "languages", label: "學歷" },
    { key: "profession", label: "職業" },
    { key: "family_plan", label: "家庭計畫" },
    { key: "communication_style", label: "溝通風格" },
    { key: "love_language", label: "愛的語言" },
    { key: "dating_expectation", label: "交往期待" },
    { key: "pets", label: "寵物" },
    { key: "drinking", label: "飲酒習慣" },
    { key: "smoking", label: "抽菸習慣" },
    { key: "exercise", label: "運動習慣" },
    { key: "bio", label: "自我介紹" },
    { key: "gender", label: "性別" },
    { key: "home_circle", label: "生活圈" }
  ];

  const SOUL_PROMPTS = [
    "✨ 靈魂破冰卡 1：如果週末只能去一個地方，你會選擇山林還是海邊？",
    "✨ 靈魂破冰卡 2：你覺得一段理想關係中最重要的事情是什麼？",
    "✨ 靈魂破冰卡 3：最近深刻影響你的一本書、一首歌或一部電影？"
  ];

  let cachedProfileData = null;
  let isFetchingProfile = false;

  function openSettings() {
    const settingsBtn = document.querySelector('#settings-btn') || 
                        document.querySelector('[onclick*="settings"]') || 
                        document.querySelector('.settings-trigger') || 
                        Array.from(document.querySelectorAll('button, a')).find(el => (el.textContent || '').includes('設定') || (el.textContent || '').includes('⚙'));
    if (settingsBtn) {
      settingsBtn.click();
    } else if (typeof openSettingsModal === 'function') {
      openSettingsModal();
    } else {
      const gear = document.querySelector('.fa-gear, .fa-cog');
      if (gear && gear.closest('button')) gear.closest('button').click();
      else alert('請點擊右上方齒輪或前往個人設定');
    }
  }

  function cleanupDOM() {
    // 1. Remove redundant '修改圈層' and '見面護照'
    const elements = document.querySelectorAll('button, span, div, a');
    elements.forEach(el => {
      const text = (el.textContent || '').trim();
      if ((text.includes('修改圈層') || text.includes('見面護照')) && text.length < 25) {
        el.remove();
      }
    });

    // 2. Ensure exactly ONE top right settings gear icon
    let gears = Array.from(document.querySelectorAll('button, a, div, span')).filter(el => {
      const t = (el.textContent || '').trim();
      return (t === '⚙' || t.includes('⚙') || el.querySelector('.fa-gear, .fa-cog')) && el.getBoundingClientRect().height < 80;
    });

    if (gears.length > 1) {
      for (let i = 1; i < gears.length; i++) {
        gears[i].remove();
      }
    } else if (gears.length === 0) {
      const gearBtn = document.createElement('button');
      gearBtn.id = 'phase1-injected-gear';
      gearBtn.innerHTML = '⚙';
      gearBtn.style.cssText = "position: fixed; top: 12px; right: 16px; z-index: 9999; background: rgba(20, 22, 28, 0.88); color: white; border: 1px solid rgba(255,255,255,0.2); width: 40px; height: 40px; border-radius: 50%; font-size: 20px; cursor: pointer; display: flex; align-items: center; justify-content: center; box-shadow: 0 4px 12px rgba(0,0,0,0.4); backdrop-filter: blur(8px);";
      gearBtn.onclick = openSettings;
      document.body.appendChild(gearBtn);
    }
  }

  async function fetchUserProfileOnce() {
    if (cachedProfileData !== null || isFetchingProfile) return cachedProfileData;
    isFetchingProfile = true;

    try {
      let sb = window.supabaseClient || window.supabase;
      if (!sb && typeof sbClient !== 'undefined') sb = sbClient;
      
      if (sb && sb.auth) {
        const { data: sessionData } = await sb.auth.getSession();
        if (sessionData && sessionData.session) {
          const user = sessionData.session.user;
          const { data, error } = await sb.from('users_profile').select('*').eq('id', user.id).single();
          if (!error && data) {
            cachedProfileData = data;
            return cachedProfileData;
          }
        }
      }

      // Fallback to localStorage auth token
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.includes('auth-token')) {
          const val = JSON.parse(localStorage.getItem(key));
          if (val && val.user && val.user.id) {
            cachedProfileData = val.user; // fallback obj
            return cachedProfileData;
          }
        }
      }
    } catch (e) {
      console.warn("Profile fetch skipped/cached:", e);
    }
    cachedProfileData = {}; // empty object to prevent re-fetching 401 loop
    return cachedProfileData;
  }

  async function renderProfileAddons() {
    // Check singleton lock: if #cm-profile-enhance-box already exists, do NOT re-render (prevents blinking)
    if (document.getElementById('cm-profile-enhance-box')) return;

    const allBtns = Array.from(document.querySelectorAll('button, a'));
    const logoutBtn = allBtns.find(el => (el.textContent || '').trim().includes('登出'));
    
    if (!logoutBtn) return;

    const container = document.createElement('div');
    container.id = 'cm-profile-enhance-box';
    container.style.cssText = "margin: 20px 0; padding: 16px; background: rgba(20, 22, 28, 0.88); border: 1px solid rgba(255, 255, 255, 0.12); border-radius: 16px; backdrop-filter: blur(12px); color: #e2e8f0; box-shadow: 0 8px 32px rgba(0,0,0,0.4);";
    logoutBtn.parentElement.insertBefore(container, logoutBtn);

    const profile = await fetchUserProfileOnce() || {};
    const unfilledFields = PROFILE_FIELDS.filter(f => !profile[f.key] || profile[f.key] === '' || (Array.isArray(profile[f.key]) && profile[f.key].length === 0));
    const filledCount = PROFILE_FIELDS.length - unfilledFields.length;
    const completionRate = Math.round((filledCount / PROFILE_FIELDS.length) * 100);

    container.innerHTML = `
      <div id="phase1-dark-red-banner" style="background: linear-gradient(135deg, #742a2a, #9b2c2c); color: white; padding: 12px 16px; border-radius: 10px; font-weight: bold; cursor: pointer; display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; box-shadow: 0 2px 6px rgba(0,0,0,0.3); border: 1px solid rgba(255,255,255,0.15);">
        <span>❗ 完成您的個人資料（目前 ${completionRate}%）</span>
        <span style="font-size: 12px; background: rgba(255,255,255,0.2); padding: 4px 10px; border-radius: 6px;">立即設定 ⚙</span>
      </div>

      <div style="font-size: 13px; font-weight: bold; color: #fc8181; margin-bottom: 6px;">🔴 未填寫項目快速補全：</div>
      <div style="display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 16px;">
        ${unfilledFields.map(f => `<span class="unfilled-capsule" style="background: rgba(255,255,255,0.08); color: #feb2b2; border: 1px solid rgba(252,129,129,0.3); padding: 4px 10px; border-radius: 16px; font-size: 12px; cursor: pointer; transition: all 0.2s;">🔴 ${f.label}</span>`).join('')}
      </div>

      <div style="font-size: 13px; font-weight: bold; color: #90cdf4; margin-bottom: 8px;">✨ 靈魂提示破冰牆：</div>
      <div style="display: flex; flex-direction: column; gap: 8px;">
        ${SOUL_PROMPTS.map(p => `<div style="background: rgba(255,255,255,0.06); border-left: 4px solid #3182ce; padding: 10px 12px; border-radius: 8px; font-size: 13px; color: #e2e8f0; border-top: 1px solid rgba(255,255,255,0.04);">${p}</div>`).join('')}
        <div style="background: rgba(255,255,255,0.06); border-left: 4px solid #38a169; padding: 10px 12px; border-radius: 8px; font-size: 13px; color: #e2e8f0; border-top: 1px solid rgba(255,255,255,0.04);">🎵 最近都在聽的歌：Laufey - From the Start</div>
      </div>
    `;

    container.querySelector('#phase1-dark-red-banner').onclick = openSettings;
    container.querySelectorAll('.unfilled-capsule').forEach(el => {
      el.onclick = openSettings;
    });
  }

  // Polling for DOM cleanup and single-shot profile render
  setInterval(() => {
    cleanupDOM();
    renderProfileAddons();
  }, 800);

  setTimeout(() => {
    cleanupDOM();
    renderProfileAddons();
  }, 300);

})();
