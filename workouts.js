// State & Storage
var workouts = JSON.parse(localStorage.getItem('user_workouts') || '[]');
var prHistory = JSON.parse(localStorage.getItem('user_pr_history') || '{}');
var exerciseSessionHistory = JSON.parse(localStorage.getItem('user_exercise_history') || '{}');

var draftWorkout = null;
var editingWorkoutId = null;
var previousScreen = 'screen-menu';
var returnTargetExId = null;
var baselinePRsForSession = {};

// Exercise History Modal State
var activeHistoryExKey = '';
var activeHistoryExName = '';
var activeHistoryMetric = '1rm';

var REST_OPTIONS = [
  { label: '15s', sec: 15 },
  { label: '30s', sec: 30 },
  { label: '45s', sec: 45 },
  { label: '60s', sec: 60 },
  { label: '90s', sec: 90 },
  { label: '2m', sec: 120 },
  { label: '2m 30s', sec: 150 },
  { label: '3m', sec: 180 },
  { label: '4m', sec: 240 },
  { label: '5m', sec: 300 }
];

// Workout Timer State
var timerSeconds = 0;
var timerInterval = null;
var timerState = 'stopped';

// Rest Timer State
var restSecondsLeft = 0;
var restTotalSeconds = 60;
var restInterval = null;
var audioCtx = null;

var DUMBBELL_SVG = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 6.5v11"/><path d="M17.5 6.5v11"/><path d="M3 8.5v7"/><path d="M21 8.5v7"/><path d="M6.5 12h11"/></svg>';
var ORDER_ICON_SVG = '<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><circle cx="9" cy="5" r="2"/><circle cx="15" cy="5" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="9" cy="19" r="2"/><circle cx="15" cy="19" r="2"/></svg>';

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function normalizeExKey(name) {
  return String(name || '').trim().toLowerCase();
}

function saveWorkoutsToStorage() {
  localStorage.setItem('user_workouts', JSON.stringify(workouts));
}

function saveExerciseHistoryToStorage() {
  localStorage.setItem('user_exercise_history', JSON.stringify(exerciseSessionHistory));
}

function getTodayIsoDate() {
  var d = new Date();
  return d.getFullYear() + '-' +
    String(d.getMonth() + 1).padStart(2, '0') + '-' +
    String(d.getDate()).padStart(2, '0');
}

function formatHistorySessionDate(isoDay) {
  if (!isoDay) return { month: '', day: '' };
  var parts = String(isoDay).split('-');
  if (parts.length !== 3) return { month: isoDay, day: '' };
  var d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
  if (isNaN(d.getTime())) return { month: isoDay, day: '' };
  return {
    month: d.toLocaleDateString(undefined, { month: 'short' }),
    day: String(d.getDate())
  };
}

function formatCompactChartDate(isoDay) {
  var info = formatHistorySessionDate(isoDay);
  return info.day ? (info.month + ' ' + info.day) : info.month;
}

function seedPRsAndHistoryFromExistingWorkouts() {
  var prUpdated = false;
  var histUpdated = false;
  var todayIso = getTodayIsoDate();

  workouts.forEach(function(w) {
    (w.exercises || []).forEach(function(ex) {
      var key = normalizeExKey(ex.name);
      if (!key) return;
      if (!prHistory[key]) {
        prHistory[key] = { maxWeight: 0, repsByWeight: {} };
      }

      var validSets = [];
      (ex.sets || []).forEach(function(s) {
        var wt = parseFloat(s.lbs);
        var rp = parseInt(s.reps, 10);
        if (wt > 0 && rp >= 1) {
          if (wt > prHistory[key].maxWeight) {
            prHistory[key].maxWeight = wt;
            prUpdated = true;
          }
          var wtKey = String(wt);
          if (!prHistory[key].repsByWeight[wtKey] || rp > prHistory[key].repsByWeight[wtKey]) {
            prHistory[key].repsByWeight[wtKey] = rp;
            prUpdated = true;
          }
          validSets.push({
            lbs: wt,
            reps: rp,
            est1RM: computeSet1RM(wt, rp) || Math.round(wt),
            isPR: false
          });
        }
      });

      if (validSets.length > 0 && (!exerciseSessionHistory[key] || exerciseSessionHistory[key].length === 0)) {
        var maxWt = 0;
        var max1RM = 0;
        var totalVol = 0;
        validSets.forEach(function(vs) {
          if (vs.lbs > maxWt) maxWt = vs.lbs;
          if (vs.est1RM > max1RM) max1RM = vs.est1RM;
          totalVol += (vs.lbs * vs.reps);
        });
        exerciseSessionHistory[key] = [{
          id: 'seed-' + (w.id || Date.now()) + '-' + key,
          isoDay: w.lastCompletedIso || todayIso,
          workoutName: w.name || 'Workout',
          sets: validSets,
          maxWeight: maxWt,
          max1RM: max1RM,
          totalVolume: Math.round(totalVol)
        }];
        histUpdated = true;
      }
    });
  });

  if (prUpdated) {
    localStorage.setItem('user_pr_history', JSON.stringify(prHistory));
  }
  if (histUpdated) {
    saveExerciseHistoryToStorage();
  }
}

// ==================== AUDIO & REST TIMER ====================
function unlockAudio() {
  if (!audioCtx) {
    var AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (AudioContextClass) audioCtx = new AudioContextClass();
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume();
  }
}

function playDingSound() {
  try {
    unlockAudio();
    if (!audioCtx) return;
    var now = audioCtx.currentTime;

    var osc1 = audioCtx.createOscillator();
    var gain1 = audioCtx.createGain();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(880, now);
    gain1.gain.setValueAtTime(0.35, now);
    gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
    osc1.connect(gain1);
    gain1.connect(audioCtx.destination);
    osc1.start(now);
    osc1.stop(now + 0.55);

    var osc2 = audioCtx.createOscillator();
    var gain2 = audioCtx.createGain();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(1318.5, now + 0.14);
    gain2.gain.setValueAtTime(0.35, now + 0.14);
    gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.85);
    osc2.connect(gain2);
    gain2.connect(audioCtx.destination);
    osc2.start(now + 0.14);
    osc2.stop(now + 0.85);
  } catch (err) {}
}

function playPRSound() {
  try {
    unlockAudio();
    if (!audioCtx) return;
    var now = audioCtx.currentTime;
    var notes = [523.25, 659.25, 783.99, 1046.50];

    notes.forEach(function(freq, i) {
      var osc = audioCtx.createOscillator();
      var gain = audioCtx.createGain();
      var start = now + (i * 0.08);
      var dur = i === notes.length - 1 ? 0.55 : 0.22;

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.3, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + dur);

      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(start);
      osc.stop(start + dur);
    });
  } catch (err) {}
}

function startRestTimer(seconds) {
  unlockAudio();
  clearInterval(restInterval);
  restTotalSeconds = parseInt(seconds, 10) || 60;
  restSecondsLeft = restTotalSeconds;
  updateRestBannerDisplay();
  var banner = document.getElementById('restBanner');
  if (banner) banner.classList.add('active');

  restInterval = setInterval(function() {
    restSecondsLeft--;
    if (restSecondsLeft <= 0) {
      clearInterval(restInterval);
      restInterval = null;
      var disp = document.getElementById('restCountdownDisplay');
      if (disp) disp.textContent = '00:00';
      updateRestRing(0);
      playDingSound();
      if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
      setTimeout(function() {
        var b = document.getElementById('restBanner');
        if (b) b.classList.remove('active');
      }, 1500);
    } else {
      updateRestBannerDisplay();
    }
  }, 1000);
}

function stopRestTimer() {
  clearInterval(restInterval);
  restInterval = null;
  var banner = document.getElementById('restBanner');
  if (banner) banner.classList.remove('active');
}

function updateRestRing(ratio) {
  var ring = document.getElementById('restRingProgress');
  if (!ring) return;
  var circumference = 88;
  var offset = circumference * (1 - Math.max(0, Math.min(1, ratio)));
  ring.style.strokeDashoffset = offset;
}

function updateRestBannerDisplay() {
  var m = String(Math.floor(restSecondsLeft / 60)).padStart(2, '0');
  var s = String(restSecondsLeft % 60).padStart(2, '0');
  var disp = document.getElementById('restCountdownDisplay');
  if (disp) disp.textContent = m + ':' + s;
  updateRestRing(restTotalSeconds > 0 ? (restSecondsLeft / restTotalSeconds) : 0);
}

// ==================== NAVIGATION ====================
function showScreen(screenId, focusElementId) {
  document.querySelectorAll('.screen').forEach(function(s) { s.classList.remove('active'); });
  var targetScreen = document.getElementById(screenId);
  if (targetScreen) targetScreen.classList.add('active');

  var nav = document.getElementById('bottomNav');
  var isMainTab = (screenId === 'screen-menu' || screenId === 'screen-weight');

  if (nav) {
    if (isMainTab) {
      nav.classList.add('active');
      var tabW = document.getElementById('navTabWorkouts');
      var tabB = document.getElementById('navTabWeight');
      if (tabW) tabW.classList.toggle('active', screenId === 'screen-menu');
      if (tabB) tabB.classList.toggle('active', screenId === 'screen-weight');
    } else {
      nav.classList.remove('active');
    }
  }

  if (focusElementId) {
    var targetEl = document.getElementById(focusElementId);
    if (targetEl) {
      targetEl.scrollIntoView({ behavior: 'auto', block: 'center' });
      return;
    }
  }
  window.scrollTo(0, 0);
}

// ==================== MAIN MENU ====================
function renderMainMenu() {
  var container = document.getElementById('workoutListContainer');
  if (!container) return;

  if (workouts.length === 0) {
    container.innerHTML = '<div style="text-align:center; color:var(--muted); padding:44px 16px; background:var(--card); border-radius:16px; border:1px dashed var(--border);">No workouts saved yet.<br/>Tap <strong>+ Add Workout</strong> above to create your first routine.</div>';
    return;
  }

  var totalWorkouts = workouts.length;

  container.innerHTML = workouts.map(function(w, idx) {
    var exList = w.exercises || [];
    var exCount = exList.length;
    var totalSets = exList.reduce(function(acc, ex) {
      return acc + ((ex.sets || []).length);
    }, 0);

    var exPlural = exCount === 1 ? 'Exercise' : 'Exercises';
    var setPlural = totalSets === 1 ? 'Set' : 'Sets';

    var inlineDurationHtml = w.lastDuration
      ? '<span class="wc-last-inline">Last: ' + escapeHtml(w.lastDuration) + '</span>'
      : '<span class="wc-last-inline">New</span>';

    var upDisabled = idx === 0 ? ' disabled' : '';
    var downDisabled = idx === totalWorkouts - 1 ? ' disabled' : '';
    var safeId = escapeHtml(w.id);

    return '<div class="workout-card">' +
      '<div class="wc-top" data-action="open-workout" data-id="' + safeId + '" data-idx="' + idx + '">' +
        '<div class="wc-icon-tile">' + DUMBBELL_SVG + '</div>' +
        '<div class="wc-main">' +
          '<div class="wc-title-row">' +
            '<h3>' + escapeHtml(w.name) + '</h3>' +
            inlineDurationHtml +
          '</div>' +
          '<p>' + exCount + ' ' + exPlural + ' &middot; ' + totalSets + ' ' + setPlural + '</p>' +
        '</div>' +
        '<div class="wc-actions">' +
          '<button type="button" class="sec sm wc-move-btn" data-action="move-workout-up" data-idx="' + idx + '" aria-label="Move workout up"' + upDisabled + '>&#9650;</button>' +
          '<button type="button" class="sec sm wc-move-btn" data-action="move-workout-down" data-idx="' + idx + '" aria-label="Move workout down"' + downDisabled + '>&#9660;</button>' +
          '<button type="button" class="dots-btn" data-action="toggle-dots" data-id="' + safeId + '" aria-label="Options">&#8942;</button>' +
        '</div>' +
      '</div>' +
      '<div id="drop-' + safeId + '" class="dropdown" style="display:none;">' +
        '<div data-action="edit-workout" data-id="' + safeId + '" data-idx="' + idx + '">Edit Routine</div>' +
        '<div class="del" data-action="delete-workout" data-id="' + safeId + '" data-idx="' + idx + '">Delete</div>' +
      '</div>' +
    '</div>';
  }).join('');
}

function closeAllDropdowns() {
  document.querySelectorAll('.dropdown').forEach(function(d) { d.style.display = 'none'; });
}

function findWorkoutByIdOrIdx(workoutId, idxFallback) {
  var found = null;
  if (workoutId) {
    found = workouts.find(function(w) { return String(w.id) === String(workoutId); });
  }
  if (!found && typeof idxFallback === 'number' && !isNaN(idxFallback) && workouts[idxFallback]) {
    found = workouts[idxFallback];
  }
  return found;
}

// ==================== TEMPLATE EDITOR ====================
function openTemplateEditor(workoutId, idxFallback) {
  closeAllDropdowns();
  var found = workoutId ? findWorkoutByIdOrIdx(workoutId, idxFallback) : null;
  editingWorkoutId = found ? found.id : (workoutId || null);

  if (found) {
    draftWorkout = JSON.parse(JSON.stringify(found));
    if (!Array.isArray(draftWorkout.exercises)) draftWorkout.exercises = [];
    draftWorkout.exercises.forEach(function(ex) {
      if (typeof ex.note !== 'string') ex.note = '';
      ex.noteOpen = Boolean(ex.note && ex.note.trim().length > 0);
    });
    document.getElementById('templatePageTitle').textContent = 'Edit Workout';
  } else {
    draftWorkout = {
      id: Date.now().toString(),
      name: '',
      lastDuration: null,
      exercises: []
    };
    document.getElementById('templatePageTitle').textContent = 'New Workout Template';
  }

  document.getElementById('templateWorkoutName').value = draftWorkout.name;
  renderExercises('template');
  showScreen('screen-template');
}

function saveWorkoutTemplate() {
  var nameInput = document.getElementById('templateWorkoutName').value.trim();
  draftWorkout.name = nameInput || 'Untitled Workout';
  draftWorkout.exercises.forEach(function(ex) {
    delete ex.noteOpen;
  });

  if (editingWorkoutId) {
    var idx = workouts.findIndex(function(w) { return String(w.id) === String(editingWorkoutId); });
    if (idx !== -1) workouts[idx] = draftWorkout;
    else workouts.push(draftWorkout);
  } else {
    workouts.push(draftWorkout);
  }

  saveWorkoutsToStorage();
  renderMainMenu();
  showScreen('screen-menu');
}

// ==================== ACTIVE WORKOUT & PR TROPHIES ====================
function updateLiveStatusUI(state) {
  var pillBtn = document.getElementById('timerControlBtn');
  var iconEl = document.getElementById('timerToggleIcon');
  if (!pillBtn || !iconEl) return;

  pillBtn.classList.remove('is-live', 'is-paused');

  if (state === 'running') {
    pillBtn.classList.add('is-live');
    iconEl.innerHTML = '&#10074;&#10074;';
  } else if (state === 'paused') {
    pillBtn.classList.add('is-paused');
    iconEl.innerHTML = '&#9654;';
  } else {
    iconEl.innerHTML = '&#9654;';
  }
}

function startWorkoutTimer() {
  clearInterval(timerInterval);
  timerState = 'running';
  updateLiveStatusUI('running');
  timerInterval = setInterval(function() {
    timerSeconds++;
    var timerEl = document.getElementById('activeTimer');
    if (timerEl) timerEl.textContent = formatTime(timerSeconds);
  }, 1000);
}

function openActiveWorkout(workoutId, idxFallback) {
  closeAllDropdowns();
  var found = findWorkoutByIdOrIdx(workoutId, idxFallback);
  if (!found) return;

  draftWorkout = JSON.parse(JSON.stringify(found));
  if (!Array.isArray(draftWorkout.exercises)) draftWorkout.exercises = [];

  draftWorkout.exercises.forEach(function(ex) {
    if (!ex.restSec) ex.restSec = 60;
    if (typeof ex.note !== 'string') ex.note = '';
    ex.noteOpen = Boolean(ex.note && ex.note.trim().length > 0);
    if (!Array.isArray(ex.sets)) ex.sets = [];
    ex.sets.forEach(function(s) {
      s.prevLbs = s.lbs || '';
      s.prevReps = s.reps || '';
      s.done = false;
      s.isPR = false;
    });
  });

  baselinePRsForSession = JSON.parse(JSON.stringify(prHistory));
  evaluateSessionPRs();

  document.getElementById('activeWorkoutTitle').textContent = draftWorkout.name;

  clearInterval(timerInterval);
  timerInterval = null;
  timerSeconds = 0;
  document.getElementById('activeTimer').textContent = '00:00:00';

  stopRestTimer();
  renderExercises('active');
  showScreen('screen-active');
  startWorkoutTimer();
}

function exitActiveWorkout() {
  clearInterval(timerInterval);
  timerInterval = null;
  timerSeconds = 0;
  timerState = 'stopped';
  stopRestTimer();
  renderMainMenu();
  showScreen('screen-menu');
}

function computeSet1RM(lbsVal, repsVal) {
  var w = parseFloat(lbsVal);
  var r = parseInt(repsVal, 10);
  if (!w || w <= 0 || !r || r <= 0) return null;
  if (r === 1) return Math.round(w);
  return Math.round(w / (1.0278 - (0.0278 * r)));
}

function evaluateSessionPRs() {
  if (!draftWorkout) return;
  var runningPRs = JSON.parse(JSON.stringify(baselinePRsForSession));

  draftWorkout.exercises.forEach(function(ex) {
    var key = normalizeExKey(ex.name);
    ex.sets.forEach(function(s) {
      s.isPR = false;
      if (!key || !s.done) return;

      var wt = parseFloat(s.lbs);
      var rp = parseInt(s.reps, 10);
      if (!wt || wt <= 0 || !rp || rp < 1) return;

      if (!runningPRs[key]) {
        runningPRs[key] = { maxWeight: 0, repsByWeight: {} };
      }

      var prevMaxWeight = runningPRs[key].maxWeight || 0;
      var wtKey = String(wt);
      var prevBestRepsAtWt = runningPRs[key].repsByWeight[wtKey] || 0;

      var beatMaxWeight = wt > prevMaxWeight && rp >= 1;
      var beatRepsAtWeight = prevBestRepsAtWt > 0 && rp > prevBestRepsAtWt;

      if (beatMaxWeight || beatRepsAtWeight) {
        s.isPR = true;
      }

      if (wt > prevMaxWeight) {
        runningPRs[key].maxWeight = wt;
      }
      if (rp > prevBestRepsAtWt) {
        runningPRs[key].repsByWeight[wtKey] = rp;
      }
    });
  });
}

function handleTimerButton() {
  unlockAudio();

  if (timerState === 'stopped' || timerState === 'paused') {
    startWorkoutTimer();
  } else if (timerState === 'running') {
    timerState = 'paused';
    clearInterval(timerInterval);
    timerInterval = null;
    updateLiveStatusUI('paused');
  }
}

function formatTime(totalSec) {
  var h = String(Math.floor(totalSec / 3600)).padStart(2, '0');
  var m = String(Math.floor((totalSec % 3600) / 60)).padStart(2, '0');
  var s = String(totalSec % 60).padStart(2, '0');
  return h + ':' + m + ':' + s;
}

function confirmFinishWorkout() {
  document.getElementById('finishModal').classList.remove('active');
  clearInterval(timerInterval);
  timerInterval = null;
  stopRestTimer();

  evaluateSessionPRs();

  var todayIso = getTodayIsoDate();
  if (timerSeconds > 0) {
    draftWorkout.lastDuration = formatTime(timerSeconds);
  }
  draftWorkout.lastCompletedIso = todayIso;

  draftWorkout.exercises.forEach(function(ex) {
    var key = normalizeExKey(ex.name);
    if (key && !prHistory[key]) {
      prHistory[key] = { maxWeight: 0, repsByWeight: {} };
    }

    var loggedSetsForSession = [];
    var hasAnyCheckedSet = ex.sets.some(function(s) { return Boolean(s.done); });

    ex.sets.forEach(function(s) {
      var wt = parseFloat(s.lbs);
      var rp = parseInt(s.reps, 10);
      var shouldRecord = hasAnyCheckedSet ? Boolean(s.done) : (wt > 0 && rp >= 1);

      if (key && wt > 0 && rp >= 1) {
        if (wt > prHistory[key].maxWeight) prHistory[key].maxWeight = wt;
        var wtKey = String(wt);
        if (!prHistory[key].repsByWeight[wtKey] || rp > prHistory[key].repsByWeight[wtKey]) {
          prHistory[key].repsByWeight[wtKey] = rp;
        }
        if (shouldRecord) {
          loggedSetsForSession.push({
            lbs: wt,
            reps: rp,
            est1RM: computeSet1RM(wt, rp) || Math.round(wt),
            isPR: Boolean(s.isPR)
          });
        }
      }

      delete s.done;
      delete s.isPR;
      delete s.prevLbs;
      delete s.prevReps;
    });

    if (key && loggedSetsForSession.length > 0) {
      if (!Array.isArray(exerciseSessionHistory[key])) {
        exerciseSessionHistory[key] = [];
      }
      var maxWt = 0;
      var max1RM = 0;
      var totalVol = 0;
      loggedSetsForSession.forEach(function(ls) {
        if (ls.lbs > maxWt) maxWt = ls.lbs;
        if (ls.est1RM > max1RM) max1RM = ls.est1RM;
        totalVol += (ls.lbs * ls.reps);
      });

      exerciseSessionHistory[key].unshift({
        id: String(Date.now()) + '-' + Math.random().toString(36).slice(2, 6),
        isoDay: todayIso,
        workoutName: draftWorkout.name || 'Workout',
        sets: loggedSetsForSession,
        maxWeight: maxWt,
        max1RM: max1RM,
        totalVolume: Math.round(totalVol)
      });
    }

    delete ex.noteOpen;
  });

  localStorage.setItem('user_pr_history', JSON.stringify(prHistory));
  saveExerciseHistoryToStorage();

  var idx = workouts.findIndex(function(w) { return String(w.id) === String(draftWorkout.id); });
  if (idx !== -1) {
    workouts[idx] = draftWorkout;
    saveWorkoutsToStorage();
  }

  renderMainMenu();
  showScreen('screen-menu');
}

// ==================== EXERCISE HISTORY MODAL ====================
function openExerciseHistoryModal(exIdx) {
  if (!draftWorkout || !draftWorkout.exercises[exIdx]) return;
  var ex = draftWorkout.exercises[exIdx];
  var rawName = (ex.name || '').trim() || 'Exercise';
  activeHistoryExName = rawName;
  activeHistoryExKey = normalizeExKey(rawName);
  activeHistoryMetric = '1rm';

  var titleEl = document.getElementById('exHistTitle');
  if (titleEl) {
    titleEl.textContent = 'Exercise History — ' + rawName;
  }

  document.querySelectorAll('#exHistMetricTabs .chart-tab').forEach(function(btn) {
    btn.classList.toggle('active', btn.getAttribute('data-hist-metric') === activeHistoryMetric);
  });

  renderExerciseHistoryModal();

  var modal = document.getElementById('exerciseHistoryModal');
  if (modal) {
    modal.classList.add('active');
    modal.style.display = 'flex';
  }
}

function closeExerciseHistoryModal() {
  var modal = document.getElementById('exerciseHistoryModal');
  if (modal) {
    modal.classList.remove('active');
    modal.style.display = 'none';
  }
}

function renderExerciseHistoryModal() {
  var sessions = (activeHistoryExKey && Array.isArray(exerciseSessionHistory[activeHistoryExKey]))
    ? exerciseSessionHistory[activeHistoryExKey]
    : [];

  var bestWtEl = document.getElementById('exHistBestWt');
  var best1rmEl = document.getElementById('exHistBest1rm');
  var totalSessionsEl = document.getElementById('exHistTotalSessions');
  var chartEl = document.getElementById('exHistChartContainer');
  var listEl = document.getElementById('exHistSessionsList');

  if (!bestWtEl || !best1rmEl || !totalSessionsEl || !chartEl || !listEl) return;

  var allTimeBestWt = 0;
  var allTimeBest1RM = 0;

  if (activeHistoryExKey && prHistory[activeHistoryExKey]) {
    allTimeBestWt = prHistory[activeHistoryExKey].maxWeight || 0;
    var rbw = prHistory[activeHistoryExKey].repsByWeight || {};
    Object.keys(rbw).forEach(function(wKey) {
      var est = computeSet1RM(parseFloat(wKey), rbw[wKey]);
      if (est && est > allTimeBest1RM) allTimeBest1RM = est;
    });
  }

  sessions.forEach(function(sess) {
    if (sess.maxWeight > allTimeBestWt) allTimeBestWt = sess.maxWeight;
    if (sess.max1RM > allTimeBest1RM) allTimeBest1RM = sess.max1RM;
  });

  bestWtEl.textContent = allTimeBestWt > 0 ? (allTimeBestWt + ' lbs') : '-- lbs';
  best1rmEl.textContent = allTimeBest1RM > 0 ? (allTimeBest1RM + ' lbs') : '-- lbs';
  totalSessionsEl.textContent = String(sessions.length);

  if (sessions.length === 0) {
    chartEl.innerHTML = '<div class="chart-empty-msg">Complete a workout with <strong>' + escapeHtml(activeHistoryExName) + '</strong> to track your progress graph.</div>';
    listEl.innerHTML = '<div style="text-align:center; color:var(--muted); padding:20px 12px; background:var(--surface); border-radius:12px; border:1px dashed var(--border); font-size:0.85rem;">No past sessions recorded for this exercise yet.</div>';
    return;
  }

  var chronological = sessions.slice().reverse();
  var points = chronological.map(function(sess) {
    var val = 0;
    if (activeHistoryMetric === '1rm') val = Number(sess.max1RM) || 0;
    else if (activeHistoryMetric === 'maxwt') val = Number(sess.maxWeight) || 0;
    else if (activeHistoryMetric === 'volume') val = Number(sess.totalVolume) || 0;
    return {
      label: formatCompactChartDate(sess.isoDay),
      val: val
    };
  }).filter(function(p) { return p.val > 0; });

  renderExerciseHistoryChart(chartEl, points);

  listEl.innerHTML = sessions.map(function(sess) {
    var dParts = formatHistorySessionDate(sess.isoDay);
    var setsHtml = (sess.sets || []).map(function(st) {
      var prSuffix = st.isPR ? ' (PR) <span class="pr-inline-tag">PR</span>' : '';
      return '<div class="ex-hist-set-line">' +
        escapeHtml(st.lbs) + ' lbs &times; ' + escapeHtml(st.reps) + ' rep' + (Number(st.reps) === 1 ? '' : 's') +
        prSuffix +
      '</div>';
    }).join('');

    return '<div class="ex-hist-session-card">' +
      '<div class="ex-hist-date-box">' +
        '<div class="ex-hist-date-month">' + escapeHtml(dParts.month) + '</div>' +
        '<div class="ex-hist-date-day">' + escapeHtml(dParts.day) + '</div>' +
      '</div>' +
      '<div class="ex-hist-sets-col">' + setsHtml + '</div>' +
    '</div>';
  }).join('');
}

function renderExerciseHistoryChart(container, points) {
  if (!points || points.length === 0) {
    container.innerHTML = '<div class="chart-empty-msg">No data available for this metric yet.</div>';
    return;
  }

  var w = 360;
  var h = 148;
  var padX = 26;
  var padTop = 34;
  var padBot = 24;

  if (points.length === 1) {
    var p0 = points[0];
    var cx = w / 2;
    var cy = h / 2 + 4;
    var pillTxt = p0.label + ': ' + p0.val + ' lbs';
    var pillW = Math.max(96, pillTxt.length * 6.6 + 16);
    var pillX = cx - pillW / 2;
    var pillY = cy - 32;

    container.innerHTML =
      '<svg viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none" style="width:100%; height:148px; display:block;">' +
        '<line x1="' + padX + '" y1="' + cy + '" x2="' + (w - padX) + '" y2="' + cy + '" stroke="rgba(59,130,246,0.28)" stroke-width="1.5" stroke-dasharray="4 4" />' +
        '<circle cx="' + cx + '" cy="' + cy + '" r="8" fill="rgba(59,130,246,0.25)" />' +
        '<circle cx="' + cx + '" cy="' + cy + '" r="4.5" fill="#60a5fa" stroke="#ffffff" stroke-width="1.5" />' +
        '<rect x="' + pillX.toFixed(1) + '" y="' + pillY.toFixed(1) + '" width="' + pillW.toFixed(1) + '" height="20" rx="6" fill="#212a3a" stroke="#3b82f6" stroke-width="1" />' +
        '<text x="' + cx + '" y="' + (pillY + 13.5).toFixed(1) + '" text-anchor="middle" fill="#f8fafc" font-size="10.5" font-weight="700">' + escapeHtml(pillTxt) + '</text>' +
        '<text x="' + cx + '" y="' + (h - 4) + '" text-anchor="middle" fill="#8b98ae" font-size="10">' + escapeHtml(p0.label) + '</text>' +
      '</svg>';
    return;
  }

  var vals = points.map(function(p) { return p.val; });
  var minVal = Math.min.apply(null, vals);
  var maxVal = Math.max.apply(null, vals);
  var span = maxVal - minVal;
  if (span === 0) span = 1;

  var coords = points.map(function(p, idx) {
    var x = padX + (idx / (points.length - 1)) * (w - padX * 2);
    var norm = (p.val - minVal) / span;
    var y = (h - padBot) - norm * (h - padTop - padBot);
    return { x: x, y: y, val: p.val, label: p.label };
  });

  var linePath = coords.map(function(c, i) {
    return (i === 0 ? 'M ' : 'L ') + c.x.toFixed(1) + ' ' + c.y.toFixed(1);
  }).join(' ');

  var areaPath = linePath +
    ' L ' + coords[coords.length - 1].x.toFixed(1) + ' ' + (h - padBot) +
    ' L ' + coords[0].x.toFixed(1) + ' ' + (h - padBot) + ' Z';

  var dotsHtml = coords.map(function(c, i) {
    var isLast = i === coords.length - 1;
    if (isLast) {
      var badgeText = c.label + ': ' + c.val + ' lbs';
      var boxW = Math.max(96, badgeText.length * 6.5 + 16);
      var boxX = Math.min(w - boxW - 4, Math.max(4, c.x - boxW + 12));
      var boxY = Math.max(3, c.y - 30);

      return '<circle cx="' + c.x.toFixed(1) + '" cy="' + c.y.toFixed(1) + '" r="8" fill="rgba(59,130,246,0.28)" />' +
             '<circle cx="' + c.x.toFixed(1) + '" cy="' + c.y.toFixed(1) + '" r="4.5" fill="#60a5fa" stroke="#ffffff" stroke-width="1.5" />' +
             '<rect x="' + boxX.toFixed(1) + '" y="' + boxY.toFixed(1) + '" width="' + boxW.toFixed(1) + '" height="20" rx="6" fill="#212a3a" stroke="#3b82f6" stroke-width="1" />' +
             '<text x="' + (boxX + boxW / 2).toFixed(1) + '" y="' + (boxY + 13.5).toFixed(1) + '" text-anchor="middle" fill="#f8fafc" font-size="10.5" font-weight="700">' + escapeHtml(badgeText) + '</text>';
    }
    return '<circle cx="' + c.x.toFixed(1) + '" cy="' + c.y.toFixed(1) + '" r="3.2" fill="#3b82f6" />';
  }).join('');

  var firstLabel = escapeHtml(coords[0].label);
  var midLabel = coords.length >= 3 ? escapeHtml(coords[Math.floor(coords.length / 2)].label) : '';
  var lastLabel = escapeHtml(coords[coords.length - 1].label);

  container.innerHTML =
    '<svg viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none" style="width:100%; height:148px; display:block;">' +
      '<defs>' +
        '<linearGradient id="exHistGrad" x1="0" y1="0" x2="0" y2="1">' +
          '<stop offset="0%" stop-color="#3b82f6" stop-opacity="0.42" />' +
          '<stop offset="100%" stop-color="#3b82f6" stop-opacity="0.0" />' +
        '</linearGradient>' +
      '</defs>' +
      '<path d="' + areaPath + '" fill="url(#exHistGrad)" />' +
      '<path d="' + linePath + '" fill="none" stroke="#3b82f6" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" />' +
      dotsHtml +
      '<text x="' + padX + '" y="' + (h - 4) + '" text-anchor="start" fill="#8b98ae" font-size="10">' + firstLabel + '</text>' +
      (midLabel ? '<text x="' + (w / 2) + '" y="' + (h - 4) + '" text-anchor="middle" fill="#8b98ae" font-size="10">' + midLabel + '</text>' : '') +
      '<text x="' + (w - padX) + '" y="' + (h - 4) + '" text-anchor="end" fill="#8b98ae" font-size="10">' + lastLabel + '</text>' +
    '</svg>';
}

// ==================== RENDER EXERCISES ====================
function getPreviousSummaryText(ex) {
  for (var i = 0; i < ex.sets.length; i++) {
    var s = ex.sets[i];
    if (s.prevLbs && parseFloat(s.prevLbs) > 0 && s.prevReps && parseInt(s.prevReps, 10) > 0) {
      return 'Previous: ' + s.prevLbs + ' LBS × ' + s.prevReps + ' reps';
    }
  }
  return 'Previous: No prior sets';
}

function getCurrentExerciseIndex() {
  if (!draftWorkout || !Array.isArray(draftWorkout.exercises)) return -1;
  for (var i = 0; i < draftWorkout.exercises.length; i++) {
    var sets = draftWorkout.exercises[i].sets || [];
    if (sets.length === 0 || sets.some(function(s) { return !s.done; })) {
      return i;
    }
  }
  return -1;
}

function renderExercises(mode) {
  if (mode === 'active') evaluateSessionPRs();

  var container = document.getElementById(
    mode === 'template' ? 'templateExercisesContainer' : 'activeExercisesContainer'
  );
  if (!container) return;
  var totalEx = draftWorkout.exercises.length;
  var currentExIdx = mode === 'active' ? getCurrentExerciseIndex() : -1;

  container.innerHTML = draftWorkout.exercises.map(function(ex, exIdx) {
    var isCurrent = (mode === 'active' && exIdx === currentExIdx);
    var currentRest = ex.restSec || 60;
    var restOptionsHtml = REST_OPTIONS.map(function(opt) {
      var sel = opt.sec === currentRest ? ' selected' : '';
      return '<option value="' + opt.sec + '"' + sel + '>Rest: ' + opt.label + '</option>';
    }).join('');

    var orderDisabled = totalEx < 2 ? ' disabled' : '';
    var orderBtnHtml =
      '<button type="button" class="sec sm order-ex-btn" data-action="open-order-modal" data-ex="' + exIdx + '" data-mode="' + mode + '"' + orderDisabled + '>' +
        ORDER_ICON_SVG + ' Order' +
      '</button>';

    var hasNote = Boolean(ex.note && ex.note.trim().length > 0);
    var noteActiveClass = hasNote ? ' has-note' : '';
    var noteToggleBtn = '<button type="button" class="sec sm' + noteActiveClass + '" data-action="toggle-note" data-ex="' + exIdx + '" data-mode="' + mode + '">Notes</button>';

    var removeBtn = '<button type="button" class="red sm ex-remove-btn" data-action="remove-ex" data-ex="' + exIdx + '" data-mode="' + mode + '">&#10005;</button>';

    var noteBoxHtml = ex.noteOpen
      ? '<div class="ex-note-wrap">' +
          '<textarea rows="2" placeholder="Exercise notes (seat height, grip, cues...)" data-field="ex-note" data-ex="' + exIdx + '">' + escapeHtml(ex.note || '') + '</textarea>' +
        '</div>'
      : '';

    var doneHeader = mode === 'active' ? '<th style="width:42px;"></th>' : '';
    var setCountLabel = ex.sets.length + ' set' + (ex.sets.length === 1 ? '' : 's');
    var currentBadgeHtml = '';

    var rowsHtml = ex.sets.map(function(s, setIdx) {
      var isPR = (mode === 'active' && s.isPR);
      var rowClass = (mode === 'active' && s.done) ? (isPR ? ' class="row-done row-pr"' : ' class="row-done"') : '';
      var est1RM = computeSet1RM(s.lbs, s.reps);
      var oneRmText = est1RM !== null ? String(est1RM) : '&mdash;';

      var setCellContent = isPR
        ? '<span class="pr-inline-tag">PR</span>'
        : (setIdx + 1);

      var doneCell = '';
      if (mode === 'active') {
        if (isPR) {
          doneCell = '<td><button type="button" class="check-box-btn is-pr" data-action="toggle-set" data-ex="' + exIdx + '" data-set="' + setIdx + '" title="Personal Record!">&#127942;</button></td>';
        } else {
          doneCell = '<td><button type="button" class="check-box-btn' + (s.done ? ' checked' : '') + '" data-action="toggle-set" data-ex="' + exIdx + '" data-set="' + setIdx + '">&#10003;</button></td>';
        }
      }

      return '<tr' + rowClass + ' id="setrow-' + exIdx + '-' + setIdx + '">' +
        '<td class="set-cell">' + setCellContent + '</td>' +
        '<td><div class="wt-input-wrap"><input type="number" inputmode="decimal" enterkeyhint="done" placeholder="0" value="' + escapeHtml(s.lbs) + '" data-field="lbs" data-ex="' + exIdx + '" data-set="' + setIdx + '" data-mode="' + mode + '" /></div></td>' +
        '<td><input type="number" inputmode="numeric" enterkeyhint="done" placeholder="0" value="' + escapeHtml(s.reps) + '" data-field="reps" data-ex="' + exIdx + '" data-set="' + setIdx + '" data-mode="' + mode + '" /></td>' +
        '<td><button type="button" class="orm-pill-btn" id="orm-' + exIdx + '-' + setIdx + '" data-action="calc" data-ex="' + exIdx + '" data-set="' + setIdx + '" data-mode="' + mode + '" title="View 1RM Percentages">' + oneRmText + '</button></td>' +
        doneCell +
      '</tr>';
    }).join('');

    var prevFooterHtml = mode === 'active'
      ? '<div class="ex-prev-footer">' + escapeHtml(getPreviousSummaryText(ex)) + '</div>'
      : '';

    var iconTileHtml = mode === 'active'
      ? '<button type="button" class="ex-icon-tile ex-icon-btn" data-action="open-ex-history" data-ex="' + exIdx + '" title="View Exercise Progress History" aria-label="View Exercise Progress History">' + DUMBBELL_SVG + '</button>'
      : '<div class="ex-icon-tile">' + DUMBBELL_SVG + '</div>';

    var cardClass = 'exercise-card' + (isCurrent ? ' is-current-ex' : '');

    return '<div class="' + cardClass + '" id="ex-card-' + mode + '-' + exIdx + '">' +
      '<div class="ex-header">' +
        iconTileHtml +
        '<div class="ex-title-block">' +
          '<div class="ex-name-row">' +
            '<input type="text" class="ex-name-input" placeholder="Exercise Name" value="' + escapeHtml(ex.name) + '" data-field="ex-name" data-ex="' + exIdx + '" data-mode="' + mode + '" />' +
            currentBadgeHtml +
          '</div>' +
          '<div class="ex-set-subtitle">' + setCountLabel + '</div>' +
        '</div>' +
        removeBtn +
      '</div>' +
      '<div class="ex-toolbar">' +
        noteToggleBtn +
        orderBtnHtml +
        '<select class="rest-select" data-field="rest-sec" data-ex="' + exIdx + '">' + restOptionsHtml + '</select>' +
      '</div>' +
      noteBoxHtml +
      '<table class="sets-table">' +
        '<thead><tr><th style="width:36px;">SET</th><th>LBS</th><th>REPS</th><th style="width:54px;">1RM</th>' + doneHeader + '</tr></thead>' +
        '<tbody>' + rowsHtml + '</tbody>' +
      '</table>' +
      prevFooterHtml +
      '<div class="set-actions">' +
        '<button type="button" class="sec sm" data-action="add-set" data-ex="' + exIdx + '" data-mode="' + mode + '">+ Add Set</button>' +
        '<button type="button" class="sec sm" data-action="remove-set" data-ex="' + exIdx + '" data-mode="' + mode + '">&minus; Remove Set</button>' +
      '</div>' +
    '</div>';
  }).join('');
}

function refreshSetMetricsInPlace(mode) {
  if (mode === 'active') evaluateSessionPRs();
  draftWorkout.exercises.forEach(function(ex, exIdx) {
    ex.sets.forEach(function(s, setIdx) {
      var ormBtn = document.getElementById('orm-' + exIdx + '-' + setIdx);
      if (ormBtn) {
        var est = computeSet1RM(s.lbs, s.reps);
        ormBtn.innerHTML = est !== null ? String(est) : '&mdash;';
      }
    });
  });
}

// ==================== 1RM CALCULATOR ====================
function openCalculator(exIdx, setIdx, fromMode) {
  var exercise = draftWorkout.exercises[exIdx];
  var set = exercise.sets[setIdx];
  var weight = parseFloat(set.lbs);
  var reps = parseInt(set.reps, 10);

  if (!weight || weight <= 0 || !reps || reps <= 0) {
    alert('Please enter both LBS and REPS on that row before tapping 1RM.');
    return;
  }

  previousScreen = fromMode === 'template' ? 'screen-template' : 'screen-active';
  returnTargetExId = 'ex-card-' + fromMode + '-' + exIdx;

  var oneRepMax = reps === 1
    ? weight
    : weight / (1.0278 - (0.0278 * reps));

  var tiers = [
    { pct: 100, targetReps: '1 Rep' },
    { pct: 95,  targetReps: '2 Reps' },
    { pct: 90,  targetReps: '4 Reps' },
    { pct: 85,  targetReps: '6 Reps' },
    { pct: 80,  targetReps: '8 Reps' },
    { pct: 75,  targetReps: '10 Reps' },
    { pct: 70,  targetReps: '12 Reps' }
  ];

  document.getElementById('calcHeaderInfo').textContent =
    (exercise.name || 'Exercise') + ' — Set ' + (setIdx + 1);
  document.getElementById('calcSubInfo').textContent =
    'Based on ' + weight + ' lbs × ' + reps + ' rep' + (reps === 1 ? '' : 's');

  document.getElementById('calcTableBody').innerHTML = tiers.map(function(tier) {
    var calcWeight = (oneRepMax * (tier.pct / 100)).toFixed(1);
    return '<tr>' +
      '<td>' + tier.pct + '%</td>' +
      '<td>' + calcWeight + ' lbs</td>' +
      '<td>' + tier.targetReps + '</td>' +
    '</tr>';
  }).join('');

  showScreen('screen-calculator');
}

// ==================== WORKOUT EVENT LISTENERS ====================
var reloadAppBtn = document.getElementById('reloadAppBtn');
if (reloadAppBtn) {
  reloadAppBtn.addEventListener('click', function() {
    window.location.reload();
  });
}

document.getElementById('navTabWorkouts').addEventListener('click', function() {
  renderMainMenu();
  showScreen('screen-menu');
});

document.getElementById('addWorkoutBtn').addEventListener('click', function() {
  openTemplateEditor(null);
});

document.getElementById('templateBackBtn').addEventListener('click', function() {
  showScreen('screen-menu');
});

document.getElementById('templateAddExBtn').addEventListener('click', function() {
  draftWorkout.exercises.push({ name: '', restSec: 60, note: '', noteOpen: false, sets: [{ lbs: '', reps: '' }] });
  renderExercises('template');
});

document.getElementById('activeAddExBtn').addEventListener('click', function() {
  draftWorkout.exercises.push({ name: '', restSec: 60, note: '', noteOpen: false, sets: [{ lbs: '', reps: '', done: false, isPR: false }] });
  renderExercises('active');
});

document.getElementById('templateSaveBtn').addEventListener('click', saveWorkoutTemplate);
document.getElementById('timerControlBtn').addEventListener('click', handleTimerButton);

document.getElementById('finishWorkoutBtn').addEventListener('click', function() {
  document.getElementById('finishModal').classList.add('active');
});

var activeBackBtn = document.getElementById('activeBackBtn');
if (activeBackBtn) {
  activeBackBtn.addEventListener('click', exitActiveWorkout);
}

document.getElementById('modalContinueBtn').addEventListener('click', function() {
  document.getElementById('finishModal').classList.remove('active');
});

document.getElementById('modalConfirmFinishBtn').addEventListener('click', confirmFinishWorkout);

document.getElementById('calcReturnBtn').addEventListener('click', function() {
  showScreen(previousScreen, returnTargetExId);
});

document.getElementById('skipRestBtn').addEventListener('click', stopRestTimer);

var closeExHistBtn = document.getElementById('closeExHistoryBtn');
if (closeExHistBtn) {
  closeExHistBtn.addEventListener('click', closeExerciseHistoryModal);
}

var exHistOverlay = document.getElementById('exerciseHistoryModal');
if (exHistOverlay) {
  exHistOverlay.addEventListener('click', function(e) {
    if (e.target === exHistOverlay) closeExerciseHistoryModal();
  });
}

document.addEventListener('click', function(e) {
  var histTab = e.target.closest('[data-hist-metric]');
  if (histTab) {
    var m = histTab.getAttribute('data-hist-metric');
    if (m) {
      activeHistoryMetric = m;
      document.querySelectorAll('#exHistMetricTabs .chart-tab').forEach(function(t) {
        t.classList.toggle('active', t === histTab);
      });
      renderExerciseHistoryModal();
    }
    return;
  }

  var actionEl = e.target.closest('[data-action]');
  if (!actionEl) {
    if (!e.target.closest('.dropdown')) closeAllDropdowns();
    return;
  }

  var action = actionEl.getAttribute('data-action');
  var id = actionEl.getAttribute('data-id');
  var idx = parseInt(actionEl.getAttribute('data-idx'), 10);
  var exIdx = parseInt(actionEl.getAttribute('data-ex'), 10);
  var setIdx = parseInt(actionEl.getAttribute('data-set'), 10);
  var mode = actionEl.getAttribute('data-mode');

  if (action === 'open-workout') {
    if (e.target.closest('.wc-actions')) return;
    openActiveWorkout(id, idx);
  } else if (action === 'open-ex-history') {
    openExerciseHistoryModal(exIdx);
  } else if (action === 'open-order-modal') {
    if (typeof window.openExerciseOrderModal === 'function') {
      window.openExerciseOrderModal(mode, exIdx);
    }
  } else if (action === 'move-workout-up') {
    e.stopPropagation();
    closeAllDropdowns();
    if (idx > 0) {
      var tempWUp = workouts[idx - 1];
      workouts[idx - 1] = workouts[idx];
      workouts[idx] = tempWUp;
      saveWorkoutsToStorage();
      renderMainMenu();
    }
  } else if (action === 'move-workout-down') {
    e.stopPropagation();
    closeAllDropdowns();
    if (idx < workouts.length - 1) {
      var tempWDown = workouts[idx + 1];
      workouts[idx + 1] = workouts[idx];
      workouts[idx] = tempWDown;
      saveWorkoutsToStorage();
      renderMainMenu();
    }
  } else if (action === 'toggle-dots') {
    e.stopPropagation();
    var drop = document.getElementById('drop-' + id);
    if (drop) {
      var isOpen = drop.style.display === 'block';
      closeAllDropdowns();
      drop.style.display = isOpen ? 'none' : 'block';
    }
  } else if (action === 'edit-workout') {
    openTemplateEditor(id, idx);
  } else if (action === 'delete-workout') {
    closeAllDropdowns();
    workouts = workouts.filter(function(w, i) {
      if (id) return String(w.id) !== String(id);
      return i !== idx;
    });
    saveWorkoutsToStorage();
    renderMainMenu();
  } else if (action === 'move-ex-up') {
    if (exIdx > 0) {
      var tempUp = draftWorkout.exercises[exIdx - 1];
      draftWorkout.exercises[exIdx - 1] = draftWorkout.exercises[exIdx];
      draftWorkout.exercises[exIdx] = tempUp;
      renderExercises(mode);
    }
  } else if (action === 'move-ex-down') {
    if (exIdx < draftWorkout.exercises.length - 1) {
      var tempDown = draftWorkout.exercises[exIdx + 1];
      draftWorkout.exercises[exIdx + 1] = draftWorkout.exercises[exIdx];
      draftWorkout.exercises[exIdx] = tempDown;
      renderExercises(mode);
    }
  } else if (action === 'toggle-note') {
    draftWorkout.exercises[exIdx].noteOpen = !draftWorkout.exercises[exIdx].noteOpen;
    renderExercises(mode);
  } else if (action === 'remove-ex') {
    if (mode === 'active') {
      var exTitle = draftWorkout.exercises[exIdx].name || 'this exercise';
      if (!confirm('Remove ' + exTitle + ' from this workout?')) return;
    }
    draftWorkout.exercises.splice(exIdx, 1);
    renderExercises(mode);
  } else if (action === 'add-set') {
    var sets = draftWorkout.exercises[exIdx].sets;
    var last = sets[sets.length - 1] || { lbs: '', reps: '' };
    sets.push({ lbs: last.lbs, reps: last.reps, done: false, isPR: false });
    renderExercises(mode);
  } else if (action === 'remove-set') {
    var sList = draftWorkout.exercises[exIdx].sets;
    if (sList.length > 1) {
      sList.pop();
      renderExercises(mode);
    }
  } else if (action === 'calc') {
    openCalculator(exIdx, setIdx, mode);
  } else if (action === 'toggle-set') {
    var targetSet = draftWorkout.exercises[exIdx].sets[setIdx];
    targetSet.done = !targetSet.done;
    renderExercises('active');
    if (targetSet.done) {
      if (targetSet.isPR) {
        playPRSound();
      }
      startRestTimer(draftWorkout.exercises[exIdx].restSec || 60);
    }
  }
});

document.addEventListener('input', function(e) {
  var field = e.target.getAttribute('data-field');
  if (!field) return;
  var exIdx = parseInt(e.target.getAttribute('data-ex'), 10);
  var setIdx = parseInt(e.target.getAttribute('data-set'), 10);
  var mode = e.target.getAttribute('data-mode');

  if (field === 'ex-name') {
    draftWorkout.exercises[exIdx].name = e.target.value;
    if (mode === 'active') refreshSetMetricsInPlace('active');
  } else if (field === 'ex-note') {
    draftWorkout.exercises[exIdx].note = e.target.value;
  } else if (field === 'lbs' || field === 'reps') {
    draftWorkout.exercises[exIdx].sets[setIdx][field] = e.target.value;
    refreshSetMetricsInPlace(mode);
  }
});

document.addEventListener('change', function(e) {
  var field = e.target.getAttribute('data-field');
  if (field === 'rest-sec') {
    var exIdx = parseInt(e.target.getAttribute('data-ex'), 10);
    draftWorkout.exercises[exIdx].restSec = parseInt(e.target.value, 10) || 60;
  }
});

// ==================== WEIGHT & REPS INPUT UX ====================
function selectAllNumericInput(el) {
  if (!el) return;
  try {
    el.select();
  } catch (err) {}
  try {
    if (typeof el.setSelectionRange === 'function') {
      el.setSelectionRange(0, String(el.value || '').length);
    }
  } catch (err) {}
}

document.addEventListener('focusin', function(e) {
  var field = e.target && e.target.getAttribute ? e.target.getAttribute('data-field') : null;
  if (field === 'lbs' || field === 'reps') {
    var inputEl = e.target;
    selectAllNumericInput(inputEl);
    setTimeout(function() {
      if (document.activeElement === inputEl) {
        selectAllNumericInput(inputEl);
      }
    }, 10);
  }
});

document.addEventListener('mouseup', function(e) {
  var field = e.target && e.target.getAttribute ? e.target.getAttribute('data-field') : null;
  if (field === 'lbs' || field === 'reps') {
    var inputEl = e.target;
    if (document.activeElement === inputEl && inputEl.selectionStart === inputEl.selectionEnd) {
      selectAllNumericInput(inputEl);
    }
  }
});

document.addEventListener('keydown', function(e) {
  var field = e.target && e.target.getAttribute ? e.target.getAttribute('data-field') : null;
  if (field === 'lbs' || field === 'reps') {
    if (e.key === 'Enter' || e.keyCode === 13) {
      e.preventDefault();
      e.target.blur();
    }
  }
});

document.addEventListener('keyup', function(e) {
  var field = e.target && e.target.getAttribute ? e.target.getAttribute('data-field') : null;
  if (field === 'lbs' || field === 'reps') {
    if (e.key === 'Enter' || e.keyCode === 13) {
      e.preventDefault();
      e.target.blur();
    }
  }
});

// ==================== INITIAL APP RENDER ====================
function initWorkoutsApp() {
  workouts = JSON.parse(localStorage.getItem('user_workouts') || '[]');
  prHistory = JSON.parse(localStorage.getItem('user_pr_history') || '{}');
  exerciseSessionHistory = JSON.parse(localStorage.getItem('user_exercise_history') || '{}');
  seedPRsAndHistoryFromExistingWorkouts();
  renderMainMenu();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initWorkoutsApp);
} else {
  initWorkoutsApp();
}
