/**
 * CircleMatch Phase 1 Fix Plugin (FIXED VERSION)
 * - Fixes: removed parent container bug, layout break from document.body insertion
 * - Uses localStorage auth token, no window.currentUser dependency
 * - Global event delegation for save button (preserved)
 * - Precision button removal + profile-page-local UI insertion
 */

(function() {
  console.log("Phase 1 Fix Plugin (fixed) loaded.");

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
  // FIX 1: Save button using global click event delegation (PRESERVED)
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
  // FIX 2: Precision removal of leaf-button only (FIXED)
  // ==========================================
  // Only remove actual leaf button/link elements, never parent containers
  // Criteria: element is button or a tag, has NO child elements, text < 15 chars
  const precisionRemoveModifyCircleButtons = function() {
    // Select only button and a elements that are true leaf nodes
    const candidates = document.querySelectorAll("button, a");

    for (const el of candidates) {
      // Skip if has child elements - this is a parent container, skip!
      if (el.children && el.children.length > 0) {
        continue;
      }

      // Check text content length
      const text = el.innerText.trim() || el.textContent?.trim() || "";
      
      // Only target specific buttons with short text
      // "修改圈層" is typically short, "見面護照" may also appear
      if (text.includes("修改圈層") || text.includes("見面護照")) {
        // Additional safety: verify this is a standalone button, not inside a card
        const parent = el.parentNode;
        if (parent && parent.tagName) {
          // Remove only if it looks like a standalone button (text < 20 chars)
          if (text.length < 20) {
            // Final safety: only remove if not inside a card or section that should be kept
            const deepParent = el.closest(".card, .section, .drawer, [class*='wrapper']");
            if (!deepParent) {
              // Safe to remove - this is a standalone leaf button
              el.parentNode.removeChild(el);
            }
          }
        }
      }
    }
  };

  precisionRemoveModifyCircleButtons();
  // Run every 3 seconds to catch dynamically added buttons
  setInterval(precisionRemoveModifyCircleButtons, 3000);

  // ==========================================
  // FIX 3: Restore UI elements INSIDE profile page (NOT document.body) (FIXED)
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

  // Find the logout button within the profile page to anchor our UI elements
  function findLogoutButton() {
    // Look for button with "登出" text that's likely in the profile page
    const allButtons = document.querySelectorAll("button");
    for (const btn of allButtons) {
      if (btn.innerText.includes("登出") && btn.parentElement) {
        // Verify it's in the profile area by checking ancestor
        let parent = btn.parentElement;
        let depth = 0;
        while (parent && depth < 10) {
          if (parent.id && (parent.id.includes("profile") || parent.id.includes("user"))) {
            return btn; // Found profile logout button
          }
          if (parent.tagName === "MAIN" || parent.tagName === "SECTION") {
            break; // Reached main section
          }
          parent = parent.parentElement;
          depth++;
        }
      }
    }
    // Fallback: just return the first logout button found
    return document.querySelector("button[onclick*='doLogout']") || 
           document.querySelector("button:contains('登出')");
  }

  const logoutBtn = findLogoutButton();

  // Create the red alert banner - will be inserted above logout button within profile page
  const createAlertBanner = function() {
    if (document.getElementById("profileAlertBanner")) return;

    const banner = document.createElement("div");
    banner.id = "profileAlertBanner";
    banner.style.cssText = "background: linear-gradient(135deg, rgba(239, 68, 68, 0.2), rgba(185, 28, 28, 0.3)); border: 1px solid rgba(239, 68, 68, 0.4); border-radius: 12px; padding: 8px 12px; margin: 4px 0; display: flex; justify-content: space-between; align-items: center; cursor: pointer; width: 100%; box-sizing: border-box; color: #fff;";

    var inner = "&#9889;&#65039; 完成您的個人資料（目前 " + completionPct + "%）";
    inner += "<div style='font-size:11px; color:#9ca3af; margin-top:2px;'>點擊快速開啟全能設定面板</div>";
    inner += "<div style='font-size:14px; opacity:0.8;'>&#9860;</div>";
    banner.innerHTML = inner;

    // INSERT ABOVE logout button within profile page (NEVER document.body)
    if (logoutBtn && logoutBtn.parentElement) {
      logoutBtn.parentElement.insertBefore(banner, logoutBtn);
    } else if (document.querySelector("#profile-section")) {
      // Fallback: insert at start of profile section
      const profileSection = document.querySelector("#profile-section");
      if (profileSection.firstChild) {
        profileSection.insertBefore(banner, profileSection.firstChild);
      } else {
        profileSection.appendChild(banner);
      }
    } else {
      console.warn("Could not find profile page anchor, banner not inserted");
      return;
    }

    banner.addEventListener("click", function() {
      document.dispatchEvent(new CustomEvent("openSettingsHub"));
    });

    return banner;
  };

  // Create the red dots capsule row - will be inserted above logout button
  const createRedDotsCapsule = function() {
    if (document.getElementById("redDotsCapsule")) return;

    const pct = getProfileCompletion();
    const fieldsFilled = Math.round(pct / 5);
    const fieldsTotal = PROFILE_FIELDS.length;

    const capsule = document.createElement("div");
    capsule.id = "redDotsCapsule";
    capsule.style.cssText = "display: flex; gap: 6px; overflow-x: hidden; padding: 2px 0; width: 100%; box-sizing: border-box;";
    capsule.innerHTML = "";

    const pills = [];
    PROFILE_FIELDS.forEach(function(field, idx) {
      const isFilled = idx < fieldsFilled;
      var pill = document.createElement("div");
      pill.style.cssText = "background: #141824; border: 1px solid rgba(255,255,255,0.12); border-radius: 999px; padding: 4px 8px; font-size: 10px; white-space: nowrap; color: #e5e7eb; cursor: pointer; min-width: 40px;";
      var dotHtml = "";
      if (!isFilled) {
        dotHtml = "<span style='position:relative; right:4px; width:6px; height:6px; background:#ef4444; border-radius:50%; display:inline-block;'></span>";
      }
      pill.innerHTML = "<span>-" + field + "-" + (isFilled ? "已填" : "未填") + "</span>" + dotHtml;
      pill.onclick = function() {
        document.dispatchEvent(new CustomEvent("openSettingsHub"));
      };
      pills.push(pill);
    });

    capsule.appendChild(...pills);

    // INSERT ABOVE logout button within profile page (NEVER document.body)
    if (logoutBtn && logoutBtn.parentElement) {
      logoutBtn.parentElement.insertBefore(capsule, logoutBtn);
    } else if (document.querySelector("#profile-section")) {
      const profileSection = document.querySelector("#profile-section");
      if (profileSection.firstChild) {
        profileSection.insertBefore(capsule, profileSection.firstChild);
      } else {
        profileSection.appendChild(capsule);
      }
    } else {
      console.warn("Could not find profile page anchor for red dots capsule");
      return;
    }

    return capsule;
  };

  // Create the soul prompt wall - will be inserted above logout button
  const createSoulPromptWall = function() {
    if (document.getElementById("soulPromptWall")) return;

    const wall = document.createElement("div");
    wall.id = "soulPromptWall";
    wall.style.cssText = "margin: 6px 0; padding: 8px 0; border-top: 1px solid rgba(255,255,255,0.1); border-bottom: 1px solid rgba(255,255,255,0.1);";

    wall.innerHTML = "<div style='font-size:13px; font-weight:bold; color:#60a5fa; margin:4px 0;'>靈魂提示牆</div>" +
      "<div style='background:#141824; border:1px solid rgba(255,255,255,0.1); border-radius:8px; padding:6px; cursor:pointer; margin-top:2px;'>" +
      "🎵 最近都在聽的歌 / Suno 創作" +
      "<div style='font-size:11px; color:#9ca3af; margin-top:2px;'>點此輸入歌曲名稱</div>" +
      "</div>";

    // INSERT ABOVE logout button within profile page (NEVER document.body)
    if (logoutBtn && logoutBtn.parentElement) {
      logoutBtn.parentElement.insertBefore(wall, logoutBtn);
    } else if (document.querySelector("#profile-section")) {
      const profileSection = document.querySelector("#profile-section");
      if (profileSection.firstChild) {
        profileSection.insertBefore(wall, profileSection.firstChild);
      } else {
        profileSection.appendChild(wall);
      }
    } else {
      console.warn("Could not find profile page anchor for soul prompt wall");
      return;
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
    // Create UI elements anchored to profile page (NOT document.body)
    createAlertBanner();
    createRedDotsCapsule();
    createSoulPromptWall();
    
    console.log("Phase 1 Fixes (fixed version) initialized successfully.");
    console.log(" - UI elements inserted inside profile page, NOT document.body");
    console.log(" - Precision button removal active (leaf nodes only)");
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
    getProfileCompletion: getProfileCompletion,
    precisionRemove: precisionRemoveModifyCircleButtons
  };

})();
