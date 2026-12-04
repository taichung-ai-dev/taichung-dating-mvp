/**
 * CircleMatch Phase 1 Fix Plugin (v20261204_4)
 * - Removes invalid CSS selector usage, uses standard .textContent.includes(...)
 * - Removes redundant '修改圈層' and '見面護照' buttons / extra settings gear icons
 * - Automatically extracts SUPABASE_ANON_KEY from document or fallback, fetches users_profile via localStorage auth token, renders 19 unfulfilled red dot capsules + dark red banner.
 */

(function() {
  console.log("Phase 1 Fix Plugin v20261204_4 loaded.");

  // Configuration
  const SUPABASE_URL = "https://kvicwvqjrfygnvqrzhah.supabase.co";
  
  // Extract SUPABASE_ANON_KEY or use fallback if not found in HTML
  function getSupabaseKey() {
    // 1. Try finding in document script tags or global variables
    const scripts = document.querySelectorAll('script');
    for (let s of scripts) {
      const text = s.textContent || '';
      const match = text.match(/SUPABASE_KEY\s*=\s*['"]([^'"]+)['"]/);
      if (match && match[1]) return match[1];
    }
    if (typeof SUPABASE_KEY !== 'undefined') return SUPABASE_KEY;
    // Fallback known key from project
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
    { key: "languages", label: "學歷" }, // or languages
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

  // 1. DOM Cleanup & Gear icon filtering (every 800ms)
  function cleanupDOM() {
    // Remove buttons, spans, divs, a containing '修改圈層' or '見面護照'
    const elements = document.querySelectorAll('button, span, div, a');
    elements.forEach(el => {
      const text = (el.textContent || '').trim();
      
      // Check '修改圈層'
      if (text.includes('修改圈層') && text.length < 15) {
        // Direct remove without ancestor check
        el.remove();
        return;
      }
      
      // Check '見面護照'
      if (text.includes('見面護照') && text.length < 20) {
        el.remove();
        return;
      }
    });

    // Handle top navigation bar gear icons ('⚙')
    const gearButtons = Array.from(document.querySelectorAll('button, a, div, span')).filter(el => {
      const t = (el.textContent || '').trim();
      if (t === '⚙' || t.includes('⚙')) {
        const rect = el.getBoundingClientRect();
        return rect.width < 60 && rect.height < 60;
      }
      return false;
    });

    if (gearButtons.length > 1) {
      // Keep the last one (settings_hub.js), remove the rest
      for (let i = 0; i < gearButtons.length - 1; i++) {
        gearButtons[i].remove();
      }
    }
  }

  // 2. Profile Unfilled Red Dot Capsules & Banner Rendering
  async function renderUnfilledRedDots() {
    // Find profile container or profile view
    const profileView = document.querySelector('#profile-view') || document.querySelector('.profile-section') || document.querySelector('[data-view="profile"]') || document.querySelector('main');
    if (!profileView) return;

    // Check if our custom container already exists
    let container = document.getElementById('phase1-unfilled-capsules-container');
    if (!container) {
      container = document.createElement('div');
      container.id = 'phase1-unfilled-capsules-container';
      container.style.cssText = "margin: 16px 0; padding: 12px; background: #fff5f5; border: 1px solid #feb2b2; border-radius: 12px;";
      
      // Insert at the top of profileView
      profileView.prepend(container);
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

    // Fetch user profile from Supabase if possible
    let unfilledFields = [...PROFILE_FIELDS]; // default all unfulfilled if no fetch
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
        }
      } catch (err) {
        console.error("Failed to fetch profile for red dots:", err);
      }
    }

    // Render dark red banner + capsules
    container.innerHTML = `
      <div id="phase1-dark-red-banner" style="background: #9b2c2c; color: white; padding: 10px 16px; border-radius: 8px; font-weight: bold; cursor: pointer; display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
        <span>🔥 還有 ${unfilledFields.length} 項個人資料未填寫，點此立即完善設定！</span>
        <span style="font-size: 12px; background: rgba(255,255,255,0.2); padding: 4px 8px; border-radius: 4px;">開啟設定 ⚙</span>
      </div>
      <div style="display: flex; flex-wrap: wrap; gap: 6px;">
        ${unfilledFields.map(f => `<span class="unfilled-capsule" style="background: #fff; color: #c53030; border: 1px solid #fc8181; padding: 4px 10px; border-radius: 16px; font-size: 13px; cursor: pointer; box-shadow: 0 1px 2px rgba(0,0,0,0.05);">🔴 ${f.label}</span>`).join('')}
      </div>
    `;

    // Click trigger to open settings panel
    const openSettings = () => {
      const settingsBtn = document.querySelector('#settings-btn') || document.querySelector('[onclick*="settings"]') || document.querySelector('.settings-trigger') || Array.from(document.querySelectorAll('button, a')).find(el => (el.textContent || '').includes('設定') || (el.textContent || '').includes('⚙'));
      if (settingsBtn) {
        settingsBtn.click();
      } else if (typeof openSettingsModal === 'function') {
        openSettingsModal();
      } else {
        // fallback dispatch custom event or click gear
        const gear = document.querySelector('button svg path');
        if (gear && gear.closest('button')) gear.closest('button').click();
      }
    };

    container.querySelector('#phase1-dark-red-banner').onclick = openSettings;
    container.querySelectorAll('.unfilled-capsule').forEach(el => {
      el.onclick = openSettings;
    });
  }

  // Run cleanup and red dots periodically
  setInterval(() => {
    cleanupDOM();
    renderUnfilledRedDots();
  }, 800);

  // Initial run
  setTimeout(() => {
    cleanupDOM();
    renderUnfilledRedDots();
  }, 300);

})();
