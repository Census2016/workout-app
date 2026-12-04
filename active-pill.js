(function() {
  var SESSION_STORAGE_KEY = 'elevate_active_session';
  var hasActiveSession = false;
  var pillSyncInterval = null;

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function injectStyles() {
    if (document.getElementById('elevateActivePillStyles')) return;
    var style = document.createElement('style');
    style.id = 'elevateActivePillStyles';
    style.textContent =
      '#activeWorkoutPill {' +
        'display: none;' +
        'position: fixed;' +
        'left: 14px;' +
        'right: 14px;' +
        'bottom: 62px;' +
        'max-width: 612px;' +
        'margin: 0 auto;' +
        'background: rgba(26, 33, 46, 0.97);' +
        'backdrop-filter: blur(12px);' +
        '-webkit-backdrop-filter: blur(12px);' +
        'border: 1.5px solid rgba(59, 130, 246, 0.55);' +
        'border-radius: 16px;' +
        'padding: 10px 12px 10px 14px;' +
        'align-items: center;' +
        'justify-content: space-between;' +
        'gap: 10px;' +
        'z-index: 44;' +
        'box-shadow: 0 12px 32px rgba(0, 0, 0, 0.65), 0 0 16px rgba(59, 130, 246, 0.2);' +
        'cursor: pointer;' +
        'transition: transform 0.12s ease, border-color 0.2s ease;' +
      '}' +
      '#activeWorkoutPill.visible { display: flex; }' +
      '#activeWorkoutPill:active { transform: scale(0.985); }' +
      '.awp-left { display: flex; align-items: center; gap: 11px; min-width: 0; flex: 1; }' +
      '.awp-dot {' +
        'width: 10px; height: 10px; border-radius: 50%;' +
        'background: var(--green); box-shadow: 0 0 8px var(--green);' +
        'flex-shrink: 0; animation: awpPulse 1.8s infinite;' +
      '}' +
      '.awp-dot.is-paused { background: var(--amber); box-shadow: none; animation: none; }' +
      '@keyframes awpPulse {' +
        '0%, 100% { opacity: 1; transform: scale(1); }' +
        '50% { opacity: 0.45; transform: scale(0.88); }' +
      '}' +
      '.awp-info { display: flex; flex-direction: column; min-width: 0; }' +
      '.awp-title {' +
        'font-size: 0.94rem; font-weight: 800; color: var(--text);' +
        'white-space: nowrap; overflow: hidden; text-overflow: ellipsis;' +
      '}' +
      '.awp-meta {' +
        'font-size: 0.78rem; font-weight: 600; color: var(--muted);' +
        'font-variant-numeric: tabular-nums;' +
      '}' +
      '.awp-actions { display: flex; align-items: center; gap: 8px; flex-shrink: 0; }' +
      '.awp-resume-tag {' +
        'font-size: 0.74rem; font-weight: 800; color: #60a5fa;' +
        'background: rgba(59, 130, 246, 0.16); border: 1px solid rgba(59, 130, 246, 0.35);' +
        'padding: 4px 9px; border-radius: 999px;' +
      '}' +
      '.awp-discard-btn {' +
        'width: 32px; height: 32px; padding: 0; border-radius: 9px;' +
        'background: var(--red-bg); border: 1px solid rgba(239, 68, 68, 0.35);' +
        'color: #fca5a5; font-size: 0.9rem; font-weight: 800;' +
        'display: inline-flex; align-items: center; justify-content: center;' +
      '}';
    document.head.appendChild(style);
  }

  function ensurePillElement() {
    if (document.getElementById('activeWorkoutPill')) return;
    injectStyles();

    var pill = document.createElement('div');
    pill.id = 'activeWorkoutPill';
    pill.setAttribute('role', 'button');
    pill.setAttribute('tabindex', '0');
    pill.setAttribute('aria-label', 'Resume active workout');
    pill.innerHTML =
      '<div class="awp-left">' +
        '<span class="awp-dot" id="awpLiveDot"></span>' +
        '<div class="awp-info">' +
          '<div class="awp-title" id="awpWorkoutTitle">Active Workout</div>' +
          '<div class="awp-meta" id="awpWorkoutMeta">00:00:00 &middot; 0/0 sets</div>' +
        '</div>' +
      '</div>' +
      '<div class="awp-actions">' +
        '<span class="awp-resume-tag">Resume</span>' +
        '<button type="button" class="awp-discard-btn" id="awpDiscardBtn" title="Discard Workout" aria-label="Discard Workout">&#10005;</button>' +
      '</div>';

    document.body.appendChild(pill);

    pill.addEventListener('click', function(e) {
      if (e.target.closest('#awpDiscardBtn')) return;
      resumeMinimizedWorkout();
    });

    document.getElementById('awpDiscardBtn').addEventListener('click', function(e) {
      e.stopPropagation();
      discardActiveSession();
    });
  }

  function getSetsProgress() {
    if (typeof draftWorkout === 'undefined' || !draftWorkout || !Array.isArray(draftWorkout.exercises)) {
      return { done: 0, total: 0 };
    }
    var done = 0;
    var total = 0;
    draftWorkout.exercises.forEach(function(ex) {
      (ex.sets || []).forEach(function(s) {
        total++;
        if (s.done) done++;
      });
    });
    return { done: done, total: total };
  }

  function saveSessionSnapshot() {
    if (!hasActiveSession || typeof draftWorkout === 'undefined' || !draftWorkout) return;
    try {
      var payload = {
        draftWorkout: draftWorkout,
        baselinePRsForSession: typeof baselinePRsForSession !== 'undefined' ? baselinePRsForSession : {},
        timerSeconds: typeof timerSeconds === 'number' ? timerSeconds : 0,
        timerState: typeof timerState === 'string' ? timerState : 'running',
        savedAt: Date.now()
      };
      localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(payload));
    } catch (e) {}
  }

  function clearSessionSnapshot() {
    hasActiveSession = false;
    try {
      localStorage.removeItem(SESSION_STORAGE_KEY);
    } catch (e) {}
    hidePill();
  }

  function isActiveScreenVisible() {
    var activeScr = document.getElementById('screen-active');
    return Boolean(activeScr && activeScr.classList.contains('active'));
  }

  function hidePill() {
    var pill = document.getElementById('activeWorkoutPill');
    if (pill) pill.classList.remove('visible');
  }

  function updatePillUI() {
    ensurePillElement();
    var pill = document.getElementById('activeWorkoutPill');
    if (!pill) return;

    if (!hasActiveSession || typeof draftWorkout === 'undefined' || !draftWorkout || isActiveScreenVisible()) {
      pill.classList.remove('visible');
      return;
    }

    var titleEl = document.getElementById('awpWorkoutTitle');
    var metaEl = document.getElementById('awpWorkoutMeta');
    var dotEl = document.getElementById('awpLiveDot');

    var sec = typeof timerSeconds === 'number' ? timerSeconds : 0;
    var timeStr = typeof formatTime === 'function' ? formatTime(sec) : '00:00:00';
    var prog = getSetsProgress();

    if (titleEl) titleEl.textContent = draftWorkout.name || 'Active Workout';
    if (metaEl) metaEl.innerHTML = escapeHtml(timeStr) + ' &middot; ' + prog.done + '/' + prog.total + ' sets';
    if (dotEl) {
      var paused = typeof timerState === 'string' && timerState === 'paused';
      dotEl.classList.toggle('is-paused', paused);
    }

    pill.classList.add('visible');
  }

  function minimizeActiveWorkout() {
    if (typeof draftWorkout === 'undefined' || !draftWorkout) {
      if (typeof showScreen === 'function') showScreen('screen-menu');
      return;
    }
    hasActiveSession = true;
    saveSessionSnapshot();
    if (typeof renderMainMenu === 'function') renderMainMenu();
    if (typeof showScreen === 'function') showScreen('screen-menu');
    updatePillUI();
  }

  function resumeMinimizedWorkout() {
    if (!hasActiveSession || typeof draftWorkout === 'undefined' || !draftWorkout) return;
    hidePill();
    if (typeof renderExercises === 'function') renderExercises('active');
    if (typeof showScreen === 'function') showScreen('screen-active');
  }

  function discardActiveSession() {
    var prog = getSetsProgress();
    var sec = typeof timerSeconds === 'number' ? timerSeconds : 0;
    if (prog.done > 0 || sec > 10) {
      if (!confirm('Discard this in-progress workout? Unsaved sets will be lost.')) {
        return;
      }
    }

    if (typeof timerInterval !== 'undefined' && timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
    }
    if (typeof timerSeconds !== 'undefined') timerSeconds = 0;
    if (typeof timerState !== 'undefined') timerState = 'stopped';
    if (typeof stopRestTimer === 'function') stopRestTimer();

    clearSessionSnapshot();
    if (typeof renderMainMenu === 'function') renderMainMenu();
    if (typeof showScreen === 'function') showScreen('screen-menu');
  }

  function restoreSavedSessionIfAny() {
    var raw = null;
    try {
      raw = localStorage.getItem(SESSION_STORAGE_KEY);
    } catch (e) {}
    if (!raw) return;

    try {
      var data = JSON.parse(raw);
      if (!data || !data.draftWorkout || !Array.isArray(data.draftWorkout.exercises)) {
        clearSessionSnapshot();
        return;
      }

      if (typeof draftWorkout !== 'undefined') draftWorkout = data.draftWorkout;
      if (typeof baselinePRsForSession !== 'undefined') baselinePRsForSession = data.baselinePRsForSession || {};

      var elapsedSinceSave = 0;
      if (data.timerState === 'running' && data.savedAt) {
        elapsedSinceSave = Math.max(0, Math.floor((Date.now() - data.savedAt) / 1000));
      }

      if (typeof timerSeconds !== 'undefined') {
        timerSeconds = (parseInt(data.timerSeconds, 10) || 0) + elapsedSinceSave;
      }

      var titleEl = document.getElementById('activeWorkoutTitle');
      if (titleEl) titleEl.textContent = draftWorkout.name || 'Workout';

      var timerEl = document.getElementById('activeTimer');
      if (timerEl && typeof formatTime === 'function') {
        timerEl.textContent = formatTime(timerSeconds);
      }

      if (typeof timerInterval !== 'undefined' && timerInterval) {
        clearInterval(timerInterval);
        timerInterval = null;
      }

      if (data.timerState === 'running') {
        if (typeof timerState !== 'undefined') timerState = 'running';
        if (typeof updateLiveStatusUI === 'function') updateLiveStatusUI('running');
        timerInterval = setInterval(function() {
          timerSeconds++;
          var el = document.getElementById('activeTimer');
          if (el && typeof formatTime === 'function') el.textContent = formatTime(timerSeconds);
        }, 1000);
      } else {
        if (typeof timerState !== 'undefined') timerState = 'paused';
        if (typeof updateLiveStatusUI === 'function') updateLiveStatusUI('paused');
      }

      hasActiveSession = true;
      updatePillUI();
    } catch (err) {
      clearSessionSnapshot();
    }
  }

  function wireHooks() {
    ensurePillElement();

    var backBtn = document.getElementById('activeBackBtn');
    if (backBtn) {
      var cleanBack = backBtn.cloneNode(true);
      backBtn.parentNode.replaceChild(cleanBack, backBtn);
      cleanBack.addEventListener('click', minimizeActiveWorkout);
    }

    var finishConfirmBtn = document.getElementById('modalConfirmFinishBtn');
    if (finishConfirmBtn) {
      finishConfirmBtn.addEventListener('click', function() {
        clearSessionSnapshot();
      });
    }

    if (typeof window.openActiveWorkout === 'function') {
      var origOpen = window.openActiveWorkout;
      window.openActiveWorkout = function(workoutId, idxFallback) {
        origOpen(workoutId, idxFallback);
        hasActiveSession = true;
        saveSessionSnapshot();
        hidePill();
      };
    }

    if (typeof window.showScreen === 'function') {
      var origShowScreen = window.showScreen;
      window.showScreen = function(screenId, focusElementId) {
        origShowScreen(screenId, focusElementId);
        if (screenId === 'screen-active' && typeof draftWorkout !== 'undefined' && draftWorkout) {
          hasActiveSession = true;
        }
        updatePillUI();
      };
    }

    if (!pillSyncInterval) {
      pillSyncInterval = setInterval(function() {
        if (!hasActiveSession) return;
        saveSessionSnapshot();
        updatePillUI();
      }, 1000);
    }

    window.addEventListener('beforeunload', saveSessionSnapshot);
    restoreSavedSessionIfAny();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', wireHooks);
  } else {
    wireHooks();
  }
})();
