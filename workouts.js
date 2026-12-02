// State & Storage
var workouts = JSON.parse(localStorage.getItem('user_workouts') || '[]');
var prHistory = JSON.parse(localStorage.getItem('user_pr_history') || '{}');

var draftWorkout = null;
var editingWorkoutId = null;
var previousScreen = 'screen-menu';
var returnTargetExId = null;
var baselinePRsForSession = {};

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

function getCategoryIcon(text) {
  var t = String(text || '').toLowerCase();
  if (/leg|squat|quad|glute|hamstring|calf|lunge|deadlift/.test(t)) return '🦵';
  if (/pull|back|row|bicep|curl|lat|chin/.test(t)) return '💪';
  if (/push|chest|bench|press|tricep|shoulder|fly|dip/.test(t)) return '🏋️';
  if (/core|ab|plank|crunch/.test(t)) return '🧘';
  if (/cardio|run|cycle|bike|hiit/.test(t)) return '🏃';
  return '⚡';
}

function calcEstimated1RM(lbs, reps) {
  var w = parseFloat(lbs);
  var r = parseInt(reps, 10);
  if (!w || w <= 0 || !r || r <= 0) return null;
  if (r === 1) return Math.round(w);
  return Math.round(w / (1.0278 - (0.0278 * r)));
}

function seedPRsFromExistingWorkouts() {
  var updated = false;
  workouts.forEach(function(w) {
    (w.exercises || []).forEach(function(ex) {
      var key = normalizeExKey(ex.name);
      if (!key) return;
      if (!prHistory[key]) {
        prHistory[key] = { maxWeight: 0, repsByWeight: {} };
      }
      (ex.sets || []).forEach(function(s) {
        var wt = parseFloat(s.lbs);
        var rp = parseInt(s.reps, 10);
        if (wt > 0 && rp >= 1) {
          if (wt > prHistory[key].maxWeight) {
            prHistory[key].maxWeight = wt;
            updated = true;
          }
          var wtKey = String(wt);
          if (!prHistory[key].repsByWeight[wtKey] || rp > prHistory[key].repsByWeight[wtKey]) {
            prHistory[key].repsByWeight[wtKey] = rp;
            updated = true;
          }
        }
      });
    });
  });
  if (updated) {
    localStorage.setItem('user_pr_history', JSON.stringify(prHistory));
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

function updateRestRing(fraction) {
  var ring = document.getElementById('restRingProgress');
  if (!ring) return;
  var circumference = 75.4;
  var offset = circumference * (1 - Math.max(0, Math.min(1, fraction)));
  ring.style.strokeDashoffset = offset.toFixed(2);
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
  if (nav) {
    if (screenId === 'screen-menu' || screenId === 'screen-weight') {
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
    container.innerHTML = '<div class="empty-state">No workouts saved yet.<br/>Tap <strong>+ Add Workout</strong> above to create your first routine.</div>';
    return;
  }

  container.innerHTML = workouts.map(function(w) {
    var exList = w.exercises || [];
    var plural = exList.length === 1 ? '' : 's';
    var mainIcon = getCategoryIcon(w.name);

    var totalReps = 0;
    exList.forEach(function(ex) {
      (ex.sets || []).forEach(function(s) {
        var r = parseInt(s.reps, 10);
        if (r > 0) totalReps += r;
      });
    });

    var badgeItems = exList.slice(0, 3).map(function(ex, idx) {
      return '<span class="mini-badge mb-' + (idx % 3) + '">' + getCategoryIcon(ex.name || w.name) + '</span>';
    }).join('');
    if (exList.length === 0) {
      badgeItems = '<span class="mini-badge mb-0">' + mainIcon + '</span>';
    }

    var lastInline = w.lastDuration ? ' &nbsp;|&nbsp; Last: ' + escapeHtml(w.lastDuration) : '';
    var lastPill = w.lastDuration
      ? '<span class="last-pill">Last ' + escapeHtml(w.lastDuration) + '</span>'
      : '<span class="last-pill muted">New</span>';

    return '<div class="workout-card">' +
      '<div class="wc-top">' +
        '<div class="wc-click-area" data-action="open-workout" data-id="' + w.id + '">' +
          '<div class="wc-icon-tile">' + mainIcon + '</div>' +
          '<div class="wc-info">' +
            '<h3 class="wc-title">' + escapeHtml(w.name) + '</h3>' +
            '<p class="wc-sub">' + exList.length + ' Exercise' + plural + lastInline + '</p>' +
          '</div>' +
        '</div>' +
        '<button type="button" class="dots-btn" data-action="toggle-dots" data-id="' + w.id + '" aria-label="Options">⋮</button>' +
      '</div>' +
      '<div class="wc-bottom" data-action="open-workout" data-id="' + w.id + '">' +
        '<div class="wc-meta-left">' +
          '<div class="mini-badges">' + badgeItems + '</div>' +
          '<span class="wc-routine-text">Routine · ' + totalReps + ' reps</span>' +
        '</div>' +
        lastPill +
      '</div>' +
      '<div id="drop-' + w.id + '" class="dropdown" style="display:none;">' +
        '<div data-action="edit-workout" data-id="' + w.id + '">Edit</div>' +
        '<div class="del" data-action="delete-workout" data-id="' + w.id + '">Delete</div>' +
      '</div>' +
    '</div>';
  }).join('');
}

function closeAllDropdowns() {
  document.querySelectorAll('.dropdown').forEach(function(d) { d.style.display = 'none'; });
}

// ==================== TEMPLATE EDITOR ====================
function openTemplateEditor(workoutId) {
  closeAllDropdowns();
  editingWorkoutId = workoutId;

  if (workoutId) {
    var found = workouts.find(function(w) { return w.id === workoutId; });
    draftWorkout = JSON.parse(JSON.stringify(found));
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
    var idx = workouts.findIndex(function(w) { return w.id === editingWorkoutId; });
    if (idx !== -1) workouts[idx] = draftWorkout;
  } else {
    workouts.push(draftWorkout);
  }

  saveWorkoutsToStorage();
  renderMainMenu();
  showScreen('screen-menu');
}

// ==================== ACTIVE WORKOUT & PR TROPHIES ====================
function updateLiveStatusUI() {
  var statusEl = document.getElementById('timerLiveStatus');
  if (!statusEl) return;
  if (timerState === 'running') {
    statusEl.className = 'live-status running';
    statusEl.innerHTML = '<span class="live-dot"></span> Live';
  } else if (timerState === 'paused') {
    statusEl.className = 'live-status paused';
    statusEl.innerHTML = '<span class="live-dot"></span> Paused';
  } else {
    statusEl.className = 'live-status';
    statusEl.innerHTML = '<span class="live-dot"></span> Ready';
  }
}

function openActiveWorkout(workoutId) {
  closeAllDropdowns();
  var found = workouts.find(function(w) { return w.id === workoutId; });
  if (!found) return;

  draftWorkout = JSON.parse(JSON.stringify(found));
  draftWorkout.exercises.forEach(function(ex) {
    if (!ex.restSec) ex.restSec = 60;
    if (typeof ex.note !== 'string') ex.note = '';
    ex.noteOpen = Boolean(ex.note && ex.note.trim().length > 0);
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
  timerState = 'stopped';
  document.getElementById('activeTimer').textContent = '00:00:00';
  var btn = document.getElementById('timerControlBtn');
  btn.textContent = '▶ Start';
  btn.className = 'primary-btn';
  updateLiveStatusUI();

  stopRestTimer();
  renderExercises('active');
  showScreen('screen-active');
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
  var btn = document.getElementById('timerControlBtn');

  if (timerState === 'stopped' || timerState === 'paused') {
    timerState = 'running';
    btn.textContent = '⏸ Pause';
    btn.className = 'pause-btn';
    updateLiveStatusUI();
    timerInterval = setInterval(function() {
      timerSeconds++;
      document.getElementById('activeTimer').textContent = formatTime(timerSeconds);
    }, 1000);
  } else if (timerState === 'running') {
    timerState = 'paused';
    clearInterval(timerInterval);
    timerInterval = null;
    btn.textContent = '▶ Resume';
    btn.className = 'primary-btn';
    updateLiveStatusUI();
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

  if (timerSeconds > 0) {
    draftWorkout.lastDuration = formatTime(timerSeconds);
  }

  draftWorkout.exercises.forEach(function(ex) {
    var key = normalizeExKey(ex.name);
    if (key && !prHistory[key]) {
      prHistory[key] = { maxWeight: 0, repsByWeight: {} };
    }
    ex.sets.forEach(function(s) {
      var wt = parseFloat(s.lbs);
      var rp = parseInt(s.reps, 10);
      if (key && wt > 0 && rp >= 1) {
        if (wt > prHistory[key].maxWeight) prHistory[key].maxWeight = wt;
        var wtKey = String(wt);
        if (!prHistory[key].repsByWeight[wtKey] || rp > prHistory[key].repsByWeight[wtKey]) {
          prHistory[key].repsByWeight[wtKey] = rp;
        }
      }
      delete s.done;
      delete s.isPR;
      delete s.prevLbs;
      delete s.prevReps;
    });
    delete ex.noteOpen;
  });

  localStorage.setItem('user_pr_history', JSON.stringify(prHistory));

  var idx = workouts.findIndex(function(w) { return w.id === draftWorkout.id; });
  if (idx !== -1) {
    workouts[idx] = draftWorkout;
    saveWorkoutsToStorage();
  }

  renderMainMenu();
  showScreen('screen-menu');
}

// ==================== RENDER EXERCISES ====================
function getPreviousSummaryText(ex) {
  if (!ex || !ex.sets || ex.sets.length === 0) return 'No prior sets';
  var best = null;
  ex.sets.forEach(function(s) {
    var w = parseFloat(s.prevLbs !== undefined ? s.prevLbs : s.lbs);
    var r = parseInt(s.prevReps !== undefined ? s.prevReps : s.reps, 10);
    if (w > 0 && r > 0) {
      if (!best || w > best.w || (w === best.w && r > best.r)) {
        best = { w: w, r: r };
      }
    }
  });
  return best ? (best.w + ' LBS × ' + best.r + ' reps') : 'No prior sets';
}

function renderExercises(mode) {
  if (mode === 'active') evaluateSessionPRs();

  var container = document.getElementById(
    mode === 'template' ? 'templateExercisesContainer' : 'activeExercisesContainer'
  );
  var totalEx = draftWorkout.exercises.length;

  container.innerHTML = draftWorkout.exercises.map(function(ex, exIdx) {
    var currentRest = ex.restSec || 60;
    var restOptionsHtml = REST_OPTIONS.map(function(opt) {
      var sel = opt.sec === currentRest ? ' selected' : '';
      return '<option value="' + opt.sec + '"' + sel + '>Rest: ' + opt.label + '</option>';
    }).join('');

    var upDisabled = exIdx === 0 ? ' disabled' : '';
    var downDisabled = exIdx === totalEx - 1 ? ' disabled' : '';

    var reorderHtml =
      '<button type="button" class="sec sm icon-sq" data-action="move-ex-up" data-ex="' + exIdx + '" data-mode="' + mode + '"' + upDisabled + '>▲</button>' +
      '<button type="button" class="sec sm icon-sq" data-action="move-ex-down" data-ex="' + exIdx + '" data-mode="' + mode + '"' + downDisabled + '>▼</button>';

    var hasNote = Boolean(ex.note && ex.note.trim().length > 0);
    var noteCls = hasNote ? 'sec sm note-btn has-note' : 'sec sm note-btn';
    var noteToggleBtn = '<button type="button" class="' + noteCls + '" data-action="toggle-note" data-ex="' + exIdx + '" data-mode="' + mode + '">Notes</button>';

    var removeBtn = '<button type="button" class="ex-del-btn" data-action="remove-ex" data-ex="' + exIdx + '" data-mode="' + mode + '" aria-label="Remove Exercise">✕</button>';

    var noteBoxHtml = ex.noteOpen
      ? '<div class="ex-note-wrap">' +
          '<textarea rows="2" placeholder="Exercise notes (seat height, grip, cues...)" data-field="ex-note" data-ex="' + exIdx + '">' + escapeHtml(ex.note || '') + '</textarea>' +
        '</div>'
      : '';

    var setCountLabel = ex.sets.length + (ex.sets.length === 1 ? ' set' : ' sets');
    var doneHeader = mode === 'active' ? '<th class="col-done"></th>' : '';

    var rowsHtml = ex.sets.map(function(s, setIdx) {
      var rowClasses = [];
      if (mode === 'active' && s.done) rowClasses.push('row-done');
      if (mode === 'active' && s.isPR) rowClasses.push('row-pr');
      var rowClassAttr = rowClasses.length ? ' class="' + rowClasses.join(' ') + '"' : '';

      var est1RM = calcEstimated1RM(s.lbs, s.reps);
      var rmLabel = est1RM !== null ? String(est1RM) : '—';

      var prTagHtml = (mode === 'active' && s.isPR) ? '<span class="pr-inline-tag">PR</span>' : '';

      var doneCell = '';
      if (mode === 'active') {
        if (s.done && s.isPR) {
          doneCell = '<td class="col-done"><button type="button" class="check-box-btn checked pr-trophy-btn" data-action="toggle-set" data-ex="' + exIdx + '" data-set="' + setIdx + '" title="Personal Record!">🏆<span class="pr-sub">PR</span></button></td>';
        } else {
          doneCell = '<td class="col-done"><button type="button" class="check-box-btn' + (s.done ? ' checked' : '') + '" data-action="toggle-set" data-ex="' + exIdx + '" data-set="' + setIdx + '">✓</button></td>';
        }
      }

      return '<tr' + rowClassAttr + '>' +
        '<td class="set-cell" id="setcell-' + exIdx + '-' + setIdx + '">' + (setIdx + 1) + '</td>' +
        '<td><div class="lbs-wrap">' +
          '<input type="number" inputmode="decimal" placeholder="0" value="' + escapeHtml(s.lbs) + '" data-field="lbs" data-ex="' + exIdx + '" data-set="' + setIdx + '" data-mode="' + mode + '" />' +
          prTagHtml +
        '</div></td>' +
        '<td><input type="number" inputmode="numeric" placeholder="0" value="' + escapeHtml(s.reps) + '" data-field="reps" data-ex="' + exIdx + '" data-set="' + setIdx + '" data-mode="' + mode + '" /></td>' +
        '<td class="col-1rm"><button type="button" class="rm-pill-btn" id="rmcell-' + exIdx + '-' + setIdx + '" data-action="calc" data-ex="' + exIdx + '" data-set="' + setIdx + '" data-mode="' + mode + '" title="Open 1RM Guidance">' + rmLabel + '</button></td>' +
        doneCell +
      '</tr>';
    }).join('');

    var prevFooterHtml = mode === 'active'
      ? '<div class="ex-prev-footer">Previous: <span>' + escapeHtml(getPreviousSummaryText(ex)) + '</span></div>'
      : '';

    return '<div class="exercise-card" id="ex-card-' + mode + '-' + exIdx + '">' +
      '<div class="ex-header">' +
        '<div class="ex-icon-box" id="exicon-' + mode + '-' + exIdx + '">' + getCategoryIcon(ex.name) + '</div>' +
        '<div class="ex-title-stack">' +
          '<input type="text" class="ex-name-input" placeholder="Exercise Name" value="' + escapeHtml(ex.name) + '" data-field="ex-name" data-ex="' + exIdx + '" data-mode="' + mode + '" />' +
          '<div class="ex-set-subtitle">' + setCountLabel + '</div>' +
        '</div>' +
        removeBtn +
      '</div>' +
      '<div class="ex-toolbar">' +
        reorderHtml +
        noteToggleBtn +
        '<select class="rest-select" data-field="rest-sec" data-ex="' + exIdx + '">' + restOptionsHtml + '</select>' +
      '</div>' +
      noteBoxHtml +
      '<table class="sets-table">' +
        '<thead><tr><th class="col-set">SET</th><th>LBS</th><th>REPS</th><th class="col-1rm">1RM</th>' + doneHeader + '</tr></thead>' +
        '<tbody>' + rowsHtml + '</tbody>' +
      '</table>' +
      prevFooterHtml +
      '<div class="set-actions">' +
        '<button type="button" class="sec sm" data-action="add-set" data-ex="' + exIdx + '" data-mode="' + mode + '">+ Add Set</button>' +
        '<button type="button" class="sec sm" data-action="remove-set" data-ex="' + exIdx + '" data-mode="' + mode + '">− Remove Set</button>' +
      '</div>' +
    '</div>';
  }).join('');
}

function refreshSetMetricsInPlace(mode) {
  if (mode === 'active') evaluateSessionPRs();
  draftWorkout.exercises.forEach(function(ex, exIdx) {
    var iconEl = document.getElementById('exicon-' + mode + '-' + exIdx);
    if (iconEl) iconEl.textContent = getCategoryIcon(ex.name);

    ex.sets.forEach(function(s, setIdx) {
      var rmBtn = document.getElementById('rmcell-' + exIdx + '-' + setIdx);
      if (rmBtn) {
        var est = calcEstimated1RM(s.lbs, s.reps);
        rmBtn.textContent = est !== null ? String(est) : '—';
      }
      if (mode === 'active') {
        var row = rmBtn ? rmBtn.closest('tr') : null;
        if (row) {
          row.classList.toggle('row-pr', Boolean(s.isPR));
          var lbsWrap = row.querySelector('.lbs-wrap');
          if (lbsWrap) {
            var existingTag = lbsWrap.querySelector('.pr-inline-tag');
            if (s.isPR && !existingTag) {
              var span = document.createElement('span');
              span.className = 'pr-inline-tag';
              span.textContent = 'PR';
              lbsWrap.appendChild(span);
            } else if (!s.isPR && existingTag) {
              existingTag.remove();
            }
          }
          var checkBtn = row.querySelector('.check-box-btn');
          if (checkBtn) {
            if (s.done && s.isPR) {
              checkBtn.className = 'check-box-btn checked pr-trophy-btn';
              checkBtn.innerHTML = '🏆<span class="pr-sub">PR</span>';
            } else {
              checkBtn.className = 'check-box-btn' + (s.done ? ' checked' : '');
              checkBtn.textContent = '✓';
            }
          }
        }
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
    alert('Please enter both LBS and REPS on that row before opening 1RM Guidance.');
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
    'Based on ' + weight + ' lbs × ' + reps + ' rep' + (reps === 1 ? '' : 's') + ' (Est. 1RM: ' + Math.round(oneRepMax) + ' lbs)';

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

document.getElementById('modalContinueBtn').addEventListener('click', function() {
  document.getElementById('finishModal').classList.remove('active');
});

document.getElementById('modalConfirmFinishBtn').addEventListener('click', confirmFinishWorkout);

document.getElementById('calcReturnBtn').addEventListener('click', function() {
  showScreen(previousScreen, returnTargetExId);
});

document.getElementById('skipRestBtn').addEventListener('click', stopRestTimer);

document.addEventListener('click', function(e) {
  var actionEl = e.target.closest('[data-action]');
  if (!actionEl) {
    if (!e.target.closest('.dropdown')) closeAllDropdowns();
    return;
  }

  var action = actionEl.getAttribute('data-action');
  var id = actionEl.getAttribute('data-id');
  var exIdx = parseInt(actionEl.getAttribute('data-ex'), 10);
  var setIdx = parseInt(actionEl.getAttribute('data-set'), 10);
  var mode = actionEl.getAttribute('data-mode');

  if (action === 'open-workout') {
    openActiveWorkout(id);
  } else if (action === 'toggle-dots') {
    e.stopPropagation();
    var drop = document.getElementById('drop-' + id);
    var isOpen = drop.style.display === 'block';
    closeAllDropdowns();
    drop.style.display = isOpen ? 'none' : 'block';
  } else if (action === 'edit-workout') {
    openTemplateEditor(id);
  } else if (action === 'delete-workout') {
    closeAllDropdowns();
    workouts = workouts.filter(function(w) { return w.id !== id; });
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
  var mode = e.target.getAttribute('data-mode') || 'active';

  if (field === 'ex-name') {
    draftWorkout.exercises[exIdx].name = e.target.value;
    refreshSetMetricsInPlace(mode);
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

// ==================== INITIAL APP RENDER ====================
function initWorkoutsApp() {
  workouts = JSON.parse(localStorage.getItem('user_workouts') || '[]');
  prHistory = JSON.parse(localStorage.getItem('user_pr_history') || '{}');
  seedPRsFromExistingWorkouts();
  renderMainMenu();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initWorkoutsApp);
} else {
  initWorkoutsApp();
}
