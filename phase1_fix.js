/**
 * CircleMatch Phase 1 Fix Plugin (v20261204_5)
 * - Ensures exactly ONE settings gear icon at top right (renders one if missing).
 * - Renders dark red banner, 19 unfulfilled red dot capsules, and 3 soul prompt cards right above the '登出' button in the profile section.
 */

(function() {
  console.log("Phase 1 Fix Plugin v20261204_5 loaded.");

  const SUPABASE_URL = "https://kvicwvqjrfygnvqrzhah.supabase.co";
  
  function getSupabaseKey() {
    const scripts = document.querySelectorAll('script');
    for (let s of scripts) {
      const text = s.textContent || '';
      const match = text.match(/SUPABASE_KEY\s*=\s*['"]([^'"]+)['"]/);
      if (match && match[1]) return match[1];
    }
    if (typeof SUPABASE_KEY !== 'undefined') return SUPABASE_KEY;
    return "sb_publishable_f0zl8u-g5aUnvODo_UoQlg_Io7dRsA3";
  }

  const SUPABASE_ANON_KEY = getSupabaseKey();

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

  function openSettings() {
    // Try existing settings button or trigger
    const settingsBtn = document.querySelector('#settings-btn') || 
                        document.querySelector('[onclick*="settings"]') || 
                        document.querySelector('.settings-trigger') || 
                        Array.from(document.querySelectorAll('button, a')).find(el => (el.textContent || '').includes('設定') || (el.textContent || '').includes('⚙'));
    if (settingsBtn) {
      settingsBtn.click();
    } else if (typeof openSettingsModal === 'function') {
      openSettingsModal();
    } else {
      // Fallback: dispatch custom event or look for gear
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
    // Find top header or navbar container
    const navbar = document.querySelector('header') || document.querySelector('nav') || document.querySelector('.top-nav') || document.querySelector('.fixed.top-0');
    
    // Find all potential gear elements
    let gears = Array.from(document.querySelectorAll('button, a, div, span')).filter(el => {
      const t = (el.textContent || '').trim();
      return (t === '⚙' || t.includes('⚙') || el.querySelector('.fa-gear, .fa-cog')) && el.getBoundingClientRect().height < 80;
    });

    if (gears.length > 1) {
      // Keep only the first one, remove the rest
      for (let i = 1; i < gears.length; i++) {
        gears[i].remove();
      }
    } else if (gears.length === 0) {
      // If none exists, create and inject one in the top right header/navbar
      const targetContainer = navbar || document.body.firstElementChild;
      if (targetContainer) {
        const gearBtn = document.createElement('button');
        gearBtn.id = 'phase1-injected-gear';
        gearBtn.innerHTML = '⚙';
        gearBtn.style.cssText = "position: fixed; top: 12px; right: 16px; z-index: 9999; background: rgba(0,0,0,0.6); color: white; border: none; width: 40px; height: 40px; border-radius: 50%; font-size: 20px; cursor: pointer; display: flex; align-items: center; justify-content: center; box-shadow: 0 2px 6px rgba(0,0,0,0.3);";
        gearBtn.onclick = openSettings;
        document.body.appendChild(gearBtn);
      }
    }
  }

  async function renderProfileAddons() {
    // Find '登出' button in the profile section
    const allBtns = Array.from(document.querySelectorAll('button, a'));
    const logoutBtn = allBtns.find(el => (el.textContent || '').trim().includes('登出'));
    
    if (!logoutBtn) return;

    let container = document.getElementById('phase1-profile-addons-container');
    if (!container) {
      container = document.createElement('div');
      container.id = 'phase1-profile-addons-container';
      container.style.cssText = "margin: 20px 0; padding: 16px; background: #fff5f5; border: 1px solid #feb2b2; border-radius: 16px;";
      logoutBtn.parentElement.insertBefore(container, logoutBtn);
    }

    // Get auth token from localStorage
    let userToken = null;
    let userId = null;
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.includes('auth-token')) {
        try {
          const val = JSON.parse(localStorage.getItem(key));
          if (val && val.access_token) {
            userToken = val.access_token;
            userId = val.user && val.user.id;
          }
        } catch (e) {}
      }
    }

    let unfilledFields = [...PROFILE_FIELDS];
    let filledCount = 0;
    if (userId && userToken) {
      try {
        const res = await fetch(`${SUPABASE_URL}/rest/v1/users_profile?id=eq.${userId}&select=*`, {
          headers: {
            'apikey': SUPABASE_ANON_KEY,
            'Authorization': `Bearer ${userToken}`
          }
        });
        const data = await res.json();
        if (data && data.length > 0) {
          const profile = data[0];
          unfilledFields = PROFILE_FIELDS.filter(f => !profile[f.key] || profile[f.key] === '' || (Array.isArray(profile[f.key]) && profile[f.key].length === 0));
          filledCount = PROFILE_FIELDS.length - unfilledFields.length;
        }
      } catch (err) {
        console.error("Failed to fetch profile:", err);
      }
    }

    const completionRate = Math.round((filledCount / PROFILE_FIELDS.length) * 100);

    container.innerHTML = `
      <div id="phase1-dark-red-banner" style="background: linear-gradient(135deg, #9b2c2c, #c53030); color: white; padding: 12px 16px; border-radius: 10px; font-weight: bold; cursor: pointer; display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; box-shadow: 0 2px 4px rgba(0,0,0,0.1);">
        <span>❗ 完成您的個人資料（目前 ${completionRate}%）</span>
        <span style="font-size: 12px; background: rgba(255,255,255,0.25); padding: 4px 10px; border-radius: 6px;">立即設定 ⚙</span>
      </div>

      <div style="font-size: 13px; font-weight: bold; color: #742a2a; margin-bottom: 6px;">🔴 未填寫項目快速補全：</div>
      <div style="display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 16px;">
        ${unfilledFields.map(f => `<span class="unfilled-capsule" style="background: #fff; color: #c53030; border: 1px solid #fc8181; padding: 4px 10px; border-radius: 16px; font-size: 12px; cursor: pointer; box-shadow: 0 1px 2px rgba(0,0,0,0.05);">🔴 ${f.label}</span>`).join('')}
      </div>

      <div style="font-size: 13px; font-weight: bold; color: #2d3748; margin-bottom: 8px;">✨ 靈魂提示破冰牆：</div>
      <div style="display: flex; flex-direction: column; gap: 8px;">
        ${SOUL_PROMPTS.map(p => `<div style="background: #fff; border-left: 4px solid #3182ce; padding: 10px 12px; border-radius: 8px; font-size: 13px; color: #2d3748; box-shadow: 0 1px 3px rgba(0,0,0,0.05);">${p}</div>`).join('')}
        <div style="background: #fff; border-left: 4px solid #38a169; padding: 10px 12px; border-radius: 8px; font-size: 13px; color: #2d3748; box-shadow: 0 1px 3px rgba(0,0,0,0.05);">🎵 最近都在聽的歌：Laufey - From the Start</div>
      </div>
    `;

    // Bind click events
    container.querySelector('#phase1-dark-red-banner').onclick = openSettings;
    container.querySelectorAll('.unfilled-capsule').forEach(el => {
      el.onclick = openSettings;
    });
  }

  setInterval(() => {
    cleanupDOM();
    renderProfileAddons();
  }, 800);

  setTimeout(() => {
    cleanupDOM();
    renderProfileAddons();
  }, 300);

})();
