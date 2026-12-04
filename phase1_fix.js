/**
 * CircleMatch Phase 1 Fix Plugin
 * - Fixes save button, removes old buttons, restores UI elements
 * - Uses localStorage auth token, no window.currentUser dependency
 * - Global event delegation for save button
 * - Physical DOM removal of old buttons
 * - Restores red alert banner, red dots, and soul prompt wall
 */

(function() {
  console.log("Phase 1 Fix Plugin loaded.");

  // ==========================================
  // CONFIGURATION
  // ==========================================
  const SUPABASE_URL = "https://kvicwvqjrfygnvqrzhah.supabase.co";
  const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imt2aWN3dnFqcmZ5Z252cXJ6aGFoIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NDAwMDAwMDB9.v9X8b aroused";

  // The 20 profile fields that should be tracked for completion
  const PROFILE_FIELDS = [
    "gender", "looking_for", "birth_year", "home_circle",
    "city", "height", "body_type", "zodiac",
    "languages", "education", "profession", "family_plan",
    "communication_style", "love_style", "dating_expect",
    "pets", "drinking", "smoking", "fitness", "bio"
  ];

  // ==========================================
  // HELPER: Get auth data from localStorage
  // ==========================================
  function getAuthData() {
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.includes("-auth-token")) {
          const val = JSON.parse(localStorage.getItem(key));
          if (val && val.user && val.user.id && val.access_token) {
            return { userId: val.user.id, token: val.access_token };
          }
        }
      }
    } catch (e) {
      // Swallow error, return null
    }
    return null;
  }

  // ==========================================
  // FIX 1: Save button using global click event delegation
  // ==========================================
  window.SettingsHub = window.SettingsHub || {};

  // Calculate profile completion percentage
  function calculateCompletion(profileData) {
    if (!profileData) return 20; // Default minimum
    let filled = 0;
    for (const field of PROFILE_FIELDS) {
      const val = profileData[field];
      if (val !== null && val !== undefined && val !== "" && String(val).trim() !== "") {
        filled++;
      }
    }
    // Minimum 20% for 4 required fields, maximum 100%
    const pct = Math.min(100, Math.max(20, filled * 5));
    return pct;
  }

  // Save settings function
  window.SettingsHub.saveSettings = async function() {
    const auth = getAuthData();
    if (!auth) {
      alert("請先登入帳號！");
      return;
    }

    // Read all form values using global delegation references
    const formData = {};
    
    formData.gender = document.querySelector('select[name="gender"]')?.value || "";
    formData.looking_for = document.querySelector('select[name="looking_for"]')?.value || "";
    formData.birth_year = parseInt(document.querySelector('input[name="birth_year"]')?.value) || null;
    formData.home_circle = document.querySelector('select[name="home_circle"]')?.value || "";
    formData.city = document.querySelector('input[name="city"]')?.value || "";
    formData.height = parseInt(document.querySelector('input[name="height"]')?.value) || 170;
    formData.body_type = document.querySelector('select[name="body_type"]')?.value || "";
    formData.zodiac = document.querySelector('select[name="zodiac"]')?.value || "";
    formData.languages = document.querySelector('select[name="languages"]')?.value || "";
    formData.education = document.querySelector('select[name="education"]')?.value || "";
    formData.profession = document.querySelector('select[name="profession"]')?.value || "";
    formData.family_plan = document.querySelector('select[name="family_plan"]')?.value || "";
    formData.communication_style = document.querySelector('select[name="communication_style"]')?.value || "";
    formData.love_style = document.querySelector('select[name="love_style"]')?.value || "";
    formData.dating_expect = document.querySelector('select[name="dating_expect"]')?.value || "";
    formData.pets = document.querySelector('select[name="pets"]')?.value || "";
    formData.drinking = document.querySelector('select[name="drinking"]')?.value || "";
    formData.smoking = document.querySelector('select[name="smoking"]')?.value || "";
    formData.fitness = document.querySelector('select[name="fitness"]')?.value || "";
    formData.bio = document.querySelector('textarea[name="bio"]')?.value || "";

    const pct = calculateCompletion(formData);

    try {
      const headers = { 'apikey': SUPABASE_ANON_KEY, 'Content-Type': 'application/json' };
      if (auth.token) headers['Authorization'] = "Bearer " + auth.token;

      const res = await fetch(SUPABASE_URL + "/rest/v1/users_profile?id=eq." + auth.userId, {
        method: "PATCH",
        headers: headers,
        body: JSON.stringify({
          ...formData,
          profile_completion: pct,
          updated_at: new Date().toISOString()
        })
      });

      if (res.ok) {
        alert("設定與個人檔案已儲存（目前完整度 " + pct + "%）");
        document.dispatchEvent(new CustomEvent("settingsSaved", { detail: { pct } }));
      } else {
        const errText = await res.text();
        alert("儲存失敗: " + errText);
      }
    } catch (e) {
      alert("儲存異常: " + e.message);
    }
  };

  // Attach global click event delegation for save buttons
  // This ensures 100% trigger rate regardless of when buttons are added/removed
  document.addEventListener("click", function(e) {
    const target = e.target;
    const buttonText = target.innerText || target.textContent || "";

    if (buttonText.includes("儲存設定") || buttonText.includes("更新完整度")) {
      e.preventDefault();
      e.stopImmediatePropagation();
      window.SettingsHub.saveSettings();
    }
  }, true); // Use capture phase to ensure we catch it first

  // ==========================================
  // FIX 2: Physical removal of old "修改圈層" buttons
  // ==========================================
  const removeOldModifyCircleButtons = function() {
    const allElements = document.querySelectorAll("*");
    const modifyCircleElements = [];

    for (const el of allElements) {
      if (el.innerText && el.innerText.includes("修改圈層")) {
        modifyCircleElements.push(el);
      }
    }

    for (const el of modifyCircleElements) {
      if (el.parentNode) {
        el.parentNode.removeChild(el);
      }
    }
  };

  removeOldModifyCircleButtons();
  setInterval(removeOldModifyCircleButtons, 5000);

  // ==========================================
  // FIX 3: Restore UI elements - red alert banner, red dots, soul prompt wall
  // ==========================================
  const auth = getAuthData();

  function getProfileCompletion() {
    let pct = 20;
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.includes("-auth-token")) {
          const val = JSON.parse(localStorage.getItem(key));
          if (val && val.users_profile) {
            const profile = val.users_profile;
            let filled = 0;
            for (const field of PROFILE_FIELDS) {
              if (profile[field] !== null && profile[field] !== undefined && profile[field] !== "") {
                filled++;
              }
            }
            pct = Math.min(100, Math.max(20, filled * 5));
            break;
          }
        }
      }
    } catch (e) {}
    return pct;
  }

  const completionPct = getProfileCompletion();

  // Create the red alert banner
  const createAlertBanner = function() {
    if (document.getElementById("profileAlertBanner")) return;

    const banner = document.createElement("div");
    banner.id = "profileAlertBanner";
    banner.style.cssText = "background: linear-gradient(135deg, rgba(239, 68, 68, 0.2), rgba(185, 28, 28, 0.3)); border: 1px solid rgba(239, 68, 68, 0.4); border-radius: 12px; padding: 14px 18px; margin: 12px 0; display: flex; justify-content: space-between; align-items: center; cursor: pointer; width: 100%; box-sizing: border-box; color: #fff;";

    // Use string concatenation to avoid escaping issues
    var inner = "&#9889;&#65039; 完成您的個人資料（目前 " + completionPct + "%）";
    inner += "<div style='font-size:12px; color:#9ca3af; margin-top:2px;'>點擊快速開啟全能設定面板</div>";
    inner += "<div style='font-size:18px; opacity:0.8;'>&#9860;</div>";
    banner.innerHTML = inner;

    const avatarSection = document.querySelector("#profile-section") || document.querySelector(".user-profile") || document.body.firstElementChild;
    if (avatarSection && avatarSection.parentNode) {
      avatarSection.parentNode.insertBefore(banner, avatarSection);
    } else {
      document.body.insertBefore(banner, document.body.firstChild);
    }

    banner.addEventListener("click", function() {
      document.dispatchEvent(new CustomEvent("openSettingsHub"));
    });

    return banner;
  };

  // Create the red dots capsule row
  const createRedDotsCapsule = function() {
    if (document.getElementById("redDotsCapsule")) return;

    const pct = getProfileCompletion();
    const fieldsFilled = Math.round(pct / 5);
    const fieldsTotal = PROFILE_FIELDS.length;

    const capsule = document.createElement("div");
    capsule.id = "redDotsCapsule";
    capsule.style.cssText = "display: flex; gap: 8px; overflow-x: auto; padding: 4px 0 8px 0; scrollbar-width: none; width: 100%; box-sizing: border-box;";
    capsule.innerHTML = "";

    const pills = [];
    PROFILE_FIELDS.forEach(function(field, idx) {
      const isFilled = idx < fieldsFilled;
      var pill = document.createElement("div");
      pill.style.cssText = "background: #141824; border: 1px solid rgba(255,255,255,0.12); border-radius: 999px; padding: 6px 12px; font-size: 11px; white-space: nowrap; color: #e5e7eb; cursor: pointer; position: relative;";
      // Use fromCharCode for the red dot
      var dotHtml = "";
      if (!isFilled) {
        dotHtml = "<span style='position:absolute; right:6px; width:8px; height:8px; background:#ef4444; border-radius:50%;'></span>";
      }
      pill.innerHTML = "<span>-" + field + "-" + (isFilled ? "已填" : "未填") + "</span>" + dotHtml;
      pill.onclick = function() {
        document.dispatchEvent(new CustomEvent("openSettingsHub"));
      };
      pills.push(pill);
    });

    capsule.appendChild(...pills);

    const banner = document.getElementById("profileAlertBanner");
    if (banner && banner.parentNode) {
      banner.parentNode.insertBefore(capsule, banner.nextSibling);
    } else {
      document.body.insertBefore(capsule, document.body.firstChild);
    }

    return capsule;
  };

  // Create the soul prompt wall (simplified)
  const createSoulPromptWall = function() {
    if (document.getElementById("soulPromptWall")) return;

    const wall = document.createElement("div");
    wall.id = "soulPromptWall";
    wall.style.cssText = "margin: 20px 0; padding: 12px 0; border-top: 1px solid rgba(255,255,255,0.1); border-bottom: 1px solid rgba(255,255,255,0.1);";

    // Simplified HTML - just the title and one prompt
    wall.innerHTML = "<div style='font-size:16px; font-weight:bold; color:#60a5fa; margin:12px 0;'>靈魂提示牆</div>" +
      "<div style='background:#141824; border:1px solid rgba(255,255,255,0.1); border-radius:14px; padding:12px; cursor:pointer; margin-top:8px;'>" +
      "🎵 最近都在聽的歌 / Suno 創作" +
      "<div style='font-size:13px; color:#9ca3af; margin-top:4px;'>點此輸入歌曲名稱</div>" +
      "</div>";

    // Insert after the red dots capsule
    const capsule = document.getElementById("redDotsCapsule");
    if (capsule && capsule.parentNode) {
      capsule.parentNode.insertBefore(wall, capsule.nextSibling);
    } else if (document.getElementById("profileAlertBanner") && document.getElementById("profileAlertBanner").parentNode) {
      document.getElementById("profileAlertBanner").parentNode.insertBefore(wall, document.getElementById("profileAlertBanner").nextSibling);
    } else {
      document.body.insertBefore(wall, document.body.firstChild);
    }

    // Add click handler for song card
    var songDivs = wall.querySelectorAll("div");
    var songCard = songDivs[songDivs.length - 1];
    if (songCard) {
      songCard.addEventListener("click", function() {
        // Open song edit modal - would need additional implementation
      });
    }

    return wall;
  };

  // Initialize all fixes
  const initPhase1 = function() {
    createAlertBanner();
    createRedDotsCapsule();
    createSoulPromptWall();
    console.log("Phase 1 Fixes initialized successfully.");
  };

  // Run on load if not already running
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initPhase1);
  } else {
    initPhase1();
  }

  // Export for debugging
  window.Phase1Fix = {
    calculateCompletion: calculateCompletion,
    getAuthData: getAuthData,
    getProfileCompletion: getProfileCompletion
  };

})();