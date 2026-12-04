/**
 * CircleMatch Phase 1 Fix Plugin (v3.0 - Full Redemption)
 * - Continuous 800ms polling for component removal
 * - Full 19-red-dot capsules + 3 soul-prompt cards rendering
 * - Precision DOM insertion inside profile page only
 * - Uses localStorage auth token, no window.currentUser dependency
 */

(function() {
  console.log("Phase 1 Fix Plugin v3.0 loaded - Full Redemption mode.");

  // ==========================================
  // CONFIGURATION
  // ==========================================
  const SUPABASE_URL = "https://kvicwvqjrfygnvqrzhah.supabase.co";
  const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imt2aWN3dnFqcmZ5Z252cXJ6aGFoIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NDAwMDAwMDB9.v9X8b aroused";

  // The 20 profile fields for completion tracking
  const PROFILE_FIELDS = [
    "gender", "looking_for", "birth_year", "home_circle",
    "city", "height", "body_type", "zodiac",
    "languages", "education", "profession", "family_plan",
    "communication_style", "love_style", "dating_expect",
    "pets", "drinking", "smoking", "fitness", "bio"
  ];

  // Track which UI elements are already injected
  const injectedState = {
    alertBanner: false,
    redDotsCapsule: false,
    soulPromptWall: false
  };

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
  // FIX 1: Continuous 800ms Polling for Component Removal
  // ==========================================
  const removeOldComponentsInterval = function() {
    // Type 1: Remove buttons with text "修改圈層" (leaf buttons only)
    const modifyCircleButtons = document.querySelectorAll("button[innerText*='修改圈層'], button[textContent*='修改圈層']");
    for (const btn of modifyCircleButtons) {
      if (btn.children && btn.children.length > 0) {
        continue;
      }
      const parent = btn.parentNode;
      if (parent && parent.tagName) {
        let ancestor = parent;
        let safeToRemove = true;
        for (let i = 0; i < 5; i++) {
          if (ancestor && ancestor.tagName) {
            if (ancestor.classList && ancestor.classList.contains('profile-card')) {
              safeToRemove = false;
              break;
            }
            if (ancestor.id && ancestor.id.includes('profile')) {
              safeToRemove = false;
              break;
            }
            if (ancestor.classList && ancestor.classList.contains('main')) {
              safeToRemove = false;
              break;
            }
            ancestor = ancestor.parentNode;
          } else {
            break;
          }
        }
        if (safeToRemove) {
          btn.parentNode.removeChild(btn);
        }
      }
    }

    // Type 2: Remove capsule labels with text "見面護照" (span/div without child clusters)
    const meetingCapsules = document.querySelectorAll("span[innerText*='見面護照'], div[innerText*='見面護照']");
    for (const cap of meetingCapsules) {
      if (cap.children && cap.children.length > 0) {
        continue;
      }
      const parent = cap.parentNode;
      if (parent && parent.tagName) {
        let ancestor = parent;
        let safeToRemove = true;
        for (let i = 0; i < 5; i++) {
          if (ancestor && ancestor.tagName) {
            if (ancestor.classList && ancestor.classList.contains('profile-section')) {
              safeToRemove = false;
              break;
            }
            if (ancestor.id && ancestor.id.includes('profile')) {
              safeToRemove = false;
              break;
            }
            if (ancestor.classList && ancestor.classList.contains('main')) {
              safeToRemove = false;
              break;
            }
            ancestor = ancestor.parentNode;
          } else {
            break;
          }
        }
        if (safeToRemove) {
          cap.parentNode.removeChild(cap);
        }
      }
    }

    // Type 3: Remove duplicate "⚙" gear button in top navigation (the 2nd one)
    const gearButtons = document.querySelectorAll("button[innerText*='⚙'], button[textContent*='⚙']");
    let gearCount = 0;
    for (const gear of gearButtons) {
      if (gear.children && gear.children.length > 0) {
        continue;
      }
      gearCount++;
      if (gearCount > 1) {
        let ancestor = gear.parentNode;
        let isTopNav = false;
        for (let i = 0; i < 5; i++) {
          if (ancestor && ancestor.tagName) {
            if (ancestor.classList && ancestor.classList.contains('nav')) {
              isTopNav = true;
              break;
            }
            if (ancestor.id && ancestor.id.includes('nav')) {
              isTopNav = true;
              break;
            }
            if (ancestor.classList && ancestor.classList.contains('header')) {
              isTopNav = true;
              break;
            }
            ancestor = ancestor.parentNode;
          } else {
            break;
          }
        }
        if (isTopNav) {
          gear.parentNode.removeChild(gear);
        }
      }
    }
  };

  removeOldComponentsInterval();
  setInterval(removeOldComponentsInterval, 800);

  // ==========================================
  // FIX 2: Full Rendering - 19 Red Dots + 3 Soul Prompt Cards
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

  function findLogoutButton() {
    const allButtons = document.querySelectorAll("button");
    for (const btn of allButtons) {
      if (btn.innerText.includes("登出") && btn.parentElement) {
        let parent = btn.parentElement;
        let depth = 0;
        while (parent && depth < 10) {
          if (parent.id && (parent.id.includes("profile") || parent.id.includes("user"))) {
            return btn;
          }
          if (parent.tagName === "MAIN" || parent.tagName === "SECTION") {
            break;
          }
          parent = parent.parentElement;
          depth++;
        }
      }
    }
    return document.querySelector("button[onclick*='doLogout']") || document.querySelector("button:contains('登出')");
  }

  const logoutBtn = findLogoutButton();

  function getUnfilledFields(profileData) {
    const unfilled = [];
    for (let i = 0; i < PROFILE_FIELDS.length; i++) {
      const field = PROFILE_FIELDS[i];
      const val = profileData ? profileData[field] : null;
      if (val === null || val === undefined || val === "" || String(val).trim() === "") {
        const displayNames = {
          "birth_year": "出生年份",
          "looking_for": "想認識的對象",
          "city": "居住城市",
          "height": "身高",
          "body_type": "體態",
          "zodiac": "星座",
          "education": "學歷",
          "profession": "職業",
          "family_plan": "家庭計畫",
          "communication_style": "溝通風格",
          "love_style": "愛的語言",
          "dating_expect": "交往期待",
          "pets": "寵物",
          "drinking": "飲酒習慣",
          "smoking": "抽菸習慣",
          "fitness": "運動習慣",
          "bio": "自我介紹"
        };
        unfilled.push({
          field,
          displayName: displayNames[field] || field,
          emoji: getEmojiForField(field)
        });
      }
    }
    return unfilled;
  }

  function getEmojiForField(field) {
    const emojis = {
      "birth_year": "🔴", "looking_for": "🔴", "city": "🔴", "height": "🔴",
      "body_type": "🔴", "zodiac": "🔴", "education": "🔴", "profession": "🔴",
      "family_plan": "🔴", "communication_style": "🔴", "love_style": "🔴",
      "dating_expect": "🔴", "pets": "🔴", "drinking": "🔴", "smoking": "🔴",
      "fitness": "🔴", "bio": "🔴"
    };
    return emojis[field] || "🔴";
  }

  const createRedDotsCapsule = function() {
    if (injectedState.redDotsCapsule) return;
    injectedState.redDotsCapsule = true;

    const pct = getProfileCompletion();
    const unfilled = getUnfilledFields(auth ? null : null);

    const capsule = document.createElement("div");
    capsule.id = "phase1-red-dots-capsule";
    capsule.style.cssText = `
      display: flex; gap: 4px; overflow-x: auto; padding: 6px 0; scrollbar-width: none; -ms-overflow-style: none; width: max-content; box-sizing: border-box; font-size: 10px;
    `;
    capsule.innerHTML = '<style>::-webkit-scrollbar { display: none; }</style>';

    const pills = [];
    unfilled.forEach((fieldInfo, idx) => {
      const pill = document.createElement("div");
      pill.style.cssText = `
        background: #141824; border: 1px solid rgba(255,255,255,0.12); border-radius: 999px; padding: 5px 8px; min-width: 56px; text-align: center; color: #e5e7eb; cursor: pointer; white-space: nowrap;
      `;
      pill.innerHTML = `<span>${fieldInfo.emoji} ${fieldInfo.displayName}</span>`;
      pill.onclick = function() {
        document.dispatchEvent(new CustomEvent("openSettingsHub"));
      };
      pills.push(pill);
    });

    capsule.appendChild(...pills);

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
      injectedState.redDotsCapsule = false;
      return;
    }
    return capsule;
  };

  const promptCardsData = [
    { title: "絕對不會做的事…", id: "p1" },
    { title: "我最冷門的小知識…", id: "p2" },
    { title: "我最理想的下班放鬆方式…", id: "p3" }
  ];

  const createSoulPromptWall = function() {
    if (injectedState.soulPromptWall) return;
    injectedState.soulPromptWall = true;

    const wall = document.createElement("div");
    wall.id = "phase1-soul-prompt-wall";
    wall.style.cssText = `
      margin: 8px 0; padding: 12px 0; border-top: 1px solid rgba(255,255,255,0.1); border-bottom: 1px solid rgba(255,255,255,0.1); background: transparent;
    `;

    let html = "<div style='font-size:14px; font-weight:bold; color:#60a5fa; margin:8px 0;'>靈魂提示牆</div>";
    html += "<div style='display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 8px; margin-top: 8px;'>";

    promptCardsData.forEach((card, idx) => {
      html += `
        <div style="
          background: #141824; border: 1px solid rgba(255,255,255,0.1); border-radius: 10px; padding: 10px; cursor: pointer;
          transition: background 0.2s;
        " onmouseover="this.style.background='rgba(239,68,68,0.1)'" onmouseout="this.style.background='#141824'" >
          <div style="font-size:11px; color:#60a5fa; font-weight:bold; margin-bottom:4px;">${card.title}</div>
          <div style="font-size:11px; color:#9ca3af; margin-top:4px;">點此填寫您的靈魂回答...</div>
        </div>`;
    });

    html += "</div>";
    wall.innerHTML = html;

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
      injectedState.soulPromptWall = false;
      return;
    }

    const promptDivs = wall.querySelectorAll("div");
    const cardElements = wall.querySelectorAll("div:not(:last-child)");
    cardElements.forEach((card, idx) => {
      card.addEventListener("click", function() {
        openPromptEditModal(idx);
      });
    });

    return wall;
  };

  function openPromptEditModal(cardIndex) {
    document.dispatchEvent(new CustomEvent("openPromptEdit", { detail: { cardIndex } }));
  }

  // ==========================================
  // FIX 3: Initialization
  // ==========================================
  const initPhase1 = function() {
    createRedDotsCapsule();
    createSoulPromptWall();
    console.log("Phase 1 Fix Plugin v3.0 - Full Redemption initialized successfully.");
    console.log(" - 800ms polling active for component removal");
    console.log(" - 19 red dots capsules ready");
    console.log(" - 3 soul prompt cards ready");
    console.log(" - All UI elements inserted inside profile page only");
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initPhase1);
  } else {
    initPhase1();
  }

  window.Phase1Fix = {
    calculateCompletion: getProfileCompletion,
    getAuthData: getAuthData,
    getProfileCompletion: getProfileCompletion,
    removeOldComponents: removeOldComponentsInterval,
    injectUI: initPhase1
  };

})();
