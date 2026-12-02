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

function getCategoryIcon(text) {
  var t = normalizeExKey(text);
  if (t.includes('bench') || t.includes('push') || t.includes('chest') || t.includes('fly') || t.includes('press') || t.includes('dip')) {
    return '🏋️';
  }
  if (t.includes('pull') || t.includes('back') || t.includes('row') || t.includes('lat') || t.includes('curl') || t.includes('bicep') || t.includes('chin')) {
    return '💪';
  }
  if (t.includes('leg') || t.includes('squat') || t.includes('quad') || t.includes('glute') || t.includes('calf') || t.includes('lunge') || t.includes('deadlift') || t.includes('hamstring')) {
    return '🦵';
  }
  if (t.includes('run') || t.includes('cardio') || t.includes('bike') || t.includes('cycle') || t.includes('hiit') || t.includes('core') || t.includes('ab')) {
    return '🏃';
  }
  return '⚡';
}

function saveWorkoutsToStorage() {
  localStorage.setItem('user_workouts', JSON.stringify(workouts));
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

function calculateOneRepMax(weight, reps) {
  var w = parseFloat(weight);
  var r = parseInt(reps, 10);
  if (!w || w <= 0 || !r || r <= 0) return null;
  if (r === 1) return Math.round(w);
  var est = w / (1.0278 - (0.0278 * r));
  return est > 0 ? Math.round(est) : null;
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
  document.getElementById('restBanner').classList.add('active');

  restInterval = setInterval(function() {
    restSecondsLeft--;
    if (restSecondsLeft <= 0) {
      clearInterval(restInterval);
      restInterval = null;
      restSecondsLeft = 0;
      updateRestBannerDisplay();
      playDingSound();
      if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
      setTimeout(function() {
        document.getElementById('restBanner').classList.remove('active');
      }, 1500);
    } else {
      updateRestBannerDisplay();
    }
  }, 1000);
}

function stopRestTimer() {
  clearInterval(restInterval);
  restInterval = null;
  document.getElementById('restBanner').classList.remove('active');
}

function updateRestBannerDisplay() {
  var m = String(Math.floor(restSecondsLeft / 60)).padStart(2, '0');
  var s = String(restSecondsLeft % 60).padStart(2, '0');
  var disp = document.getElementById('restCountdownDisplay');
  if (disp) disp.textContent = m + ':' + s;

  var ring = document.getElementById('restRingCircle');
  if (ring && restTotalSeconds > 0) {
    var circumference = 100.53;
    var ratio = Math.max(0, Math.min(1, restSecondsLeft / restTotalSeconds));
    ring.style.strokeDashoffset = (circumference * (1 - ratio)).toFixed(2);
  }
}

// ==================== LIVE STATUS UI ====================
function updateLiveStatusUI(state) {
  var row = document.getElementById('liveStatusRow');
  var txt = document.getElementById('liveStatusText');
  if (!row || !txt) return;

  if (state === 'running') {
    row.classList.add('is-live');
    txt.textContent = 'Live';
  } else if (state === 'paused') {
    row.classList.remove('is-live');
    txt.textContent = 'Paused';
  } else {
    row.classList.remove('is-live');
    txt.textContent = 'Ready';
  }
}

// ==================== NAVIGATION ====================
function showScreen(screenId, focusElementId) {
  document.querySelectorAll('.screen').forEach(function(s) { s.classList.remove('active'); });
  document.getElementById(screenId).classList.add('active');

  var nav = document.getElementById('bottomNav');
  if (screenId === 'screen-menu' || screenId === 'screen-weight') {
    nav.classList.add('active');
    document.getElementById('navTabWorkouts').classList.toggle('active', screenId === 'screen-menu');
    document.getElementById('navTabWeight').classList.toggle('active', screenId === 'screen-weight');
  } else {
    nav.classList.remove('active');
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
    container.innerHTML = '<div style="text-align:center; color:var(--muted); padding:40px 16px; background:var(--card); border-radius:16px; border:1px dashed var(--border);">No workouts saved yet.<br/>Tap <strong>+ Add Workout</strong> above to create your first routine.</div>';
    return;
  }

  container.innerHTML = workouts.map(function(w) {
    var exCount = (w.exercises || []).length;
    var plural = exCount === 1 ? '' : 's';
    var mainIcon = getCategoryIcon(w.name);

    var totalReps = 0;
    (w.exercises || []).forEach(function(ex) {
      (ex.sets || []).forEach(function(s) {
        var r = parseInt(s.reps, 10);
        if (r > 0) totalReps += r;
      });
    });

    var badgeItems = (w.exercises || []).slice(0, 3).map(function(ex) {
      return '<span class="wc-mini-badge">' + getCategoryIcon(ex.name) + '</span>';
    }).join('');
    if (!badgeItems) {
      badgeItems = '<span class="wc-mini-badge">' + mainIcon + '</span>';
    }

    var lastPill = w.lastDuration
      ? '<span class="wc-last-pill">Last: ' + escapeHtml(w.lastDuration) + '</span>'
      : '<span class="wc-last-pill is-new">New</span>';

    var subText = w.lastDuration
      ? (exCount + ' Exercise' + plural + ' | Last: ' + escapeHtml(w.lastDuration))
      : (exCount + ' Exercise' + plural);

    return '<div class="workout-card">' +
      '<div class="wc-top">' +
        '<div class="wc-icon-tile" data-action="open-workout" data-id="' + w.id + '">' + mainIcon + '</div>' +
        '<div class="wc-title-block" data-action="open-workout" data-id="' + w.id + '">' +
          '<h3>' + escapeHtml(w.name) + '</h3>' +
          '<p>' + subText + '</p>' +
        '</div>' +
        '<button type="button" class="dots-btn" data-action="toggle-dots" data-id="' + w.id + '">⋮</button>' +
      '</div>' +
      '<div class="wc-bottom" data-action="open-workout" data-id="' + w.id + '">' +
        '<div class="wc-badges">' + badgeItems + '</div>' +
        '<span class="wc-routine-meta">Routine &middot; ' + totalReps + ' reps</span>' +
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
  updateLiveStatusUI('stopped');
  var btn = document.getElementById('timerControlBtn');
  btn.textContent = '▶ Start';
  btn.className = '';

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
    btn.textContent = '❚❚ Pause';
    btn.className = '';
    updateLiveStatusUI('running');
    timerInterval = setInterval(function() {
      timerSeconds++;
      document.getElementById('activeTimer').textContent = formatTime(timerSeconds);
    }, 1000);
  } else if (timerState === 'running') {
    timerState = 'paused';
    clearInterval(timerInterval);
    timerInterval = null;
    btn.textContent = '▶ Resume';
    btn.className = 'green';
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
  var bestSet = null;
  (ex.sets || []).forEach(function(s) {
    var w = parseFloat(s.prevLbs || s.lbs);
    var r = parseInt(s.prevReps || s.reps, 10);
    if (w > 0 && r > 0) {
      if (!bestSet || w > bestSet.w || (w === bestSet.w && r > bestSet.r)) {
        bestSet = { w: w, r: r };
      }
    }
  });
  if (!bestSet) return 'Previous: <span>No prior sets</span>';
  return 'Previous: <span>' + bestSet.w + ' LBS &times; ' + bestSet.r + ' rep' + (bestSet.r === 1 ? '' : 's') + '</span>';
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

    var exIcon = getCategoryIcon(ex.name);
    var setCount = ex.sets.length;
    var setSubtitle = setCount + ' set' + (setCount === 1 ? '' : 's');

    var upDisabled = exIdx === 0 ? ' disabled style="opacity:0.35;padding:6px 9px;"' : ' style="padding:6px 9px;"';
    var downDisabled = exIdx === totalEx - 1 ? ' disabled style="opacity:0.35;padding:6px 9px;"' : ' style="padding:6px 9px;"';

    var reorderHtml =
      '<button type="button" class="sec sm" data-action="move-ex-up" data-ex="' + exIdx + '" data-mode="' + mode + '"' + upDisabled + '>▲</button>' +
      '<button type="button" class="sec sm" data-action="move-ex-down" data-ex="' + exIdx + '" data-mode="' + mode + '"' + downDisabled + '>▼</button>';

    var hasNote = Boolean(ex.note && ex.note.trim().length > 0);
    var noteBtnStyle = hasNote
      ? 'padding:6px 10px; border-color:var(--accent); color:var(--accent);'
      : 'padding:6px 10px;';
    var noteToggleBtn = '<button type="button" class="sec sm" style="' + noteBtnStyle + '" data-action="toggle-note" data-ex="' + exIdx + '" data-mode="' + mode + '">Notes</button>';

    var removeBtn = '<button type="button" class="red sm ex-remove-btn" title="Remove Exercise" data-action="remove-ex" data-ex="' + exIdx + '" data-mode="' + mode + '">✕</button>';

    var noteBoxHtml = ex.noteOpen
      ? '<div style="margin-bottom:10px;">' +
          '<textarea rows="2" placeholder="Exercise notes (seat height, grip, cues...)" data-field="ex-note" data-ex="' + exIdx + '" style="width:100%; background:var(--surface); border:1px solid var(--border); color:var(--text); padding:8px 10px; border-radius:10px; font-size:0.88rem; resize:vertical;">' + escapeHtml(ex.note || '') + '</textarea>' +
        '</div>'
      : '';

    var doneHeader = mode === 'active' ? '<th style="width:44px;"></th>' : '';

    var rowsHtml = ex.sets.map(function(s, setIdx) {
      var isPR = mode === 'active' && s.isPR;
      var rowClass = '';
      if (mode === 'active') {
        if (isPR) rowClass = ' class="row-pr"';
        else if (s.done) rowClass = ' class="row-done"';
      }

      var est1RM = calculateOneRepMax(s.lbs, s.reps);
      var oneRmText = est1RM ? String(est1RM) : '—';

      var prInlineTag = isPR ? '<span class="pr-inline-tag">PR</span>' : '';

      var doneCell = '';
      if (mode === 'active') {
        if (isPR) {
          doneCell = '<td><button type="button" class="check-box-btn is-pr" title="Personal Record!" data-action="toggle-set" data-ex="' + exIdx + '" data-set="' + setIdx + '"><span class="pr-crown">🏆</span><span class="pr-label">PR</span></button></td>';
        } else {
          doneCell = '<td><button type="button" class="check-box-btn' + (s.done ? ' checked' : '') + '" data-action="toggle-set" data-ex="' + exIdx + '" data-set="' + setIdx + '">✓</button></td>';
        }
      }

      return '<tr' + rowClass + '>' +
        '<td class="set-cell" id="setcell-' + exIdx + '-' + setIdx + '">' + (setIdx + 1) + '</td>' +
        '<td><div class="wt-cell-wrap"><input type="number" inputmode="decimal" placeholder="0" value="' + escapeHtml(s.lbs) + '" data-field="lbs" data-ex="' + exIdx + '" data-set="' + setIdx + '" data-mode="' + mode + '" />' + prInlineTag + '</div></td>' +
        '<td><input type="number" inputmode="numeric" placeholder="0" value="' + escapeHtml(s.reps) + '" data-field="reps" data-ex="' + exIdx + '" data-set="' + setIdx + '" data-mode="' + mode + '" /></td>' +
        '<td><button type="button" class="one-rm-btn" id="onerm-' + exIdx + '-' + setIdx + '" title="Open 1RM Percentage Table" data-action="calc" data-ex="' + exIdx + '" data-set="' + setIdx + '" data-mode="' + mode + '">' + oneRmText + '</button></td>' +
        doneCell +
      '</tr>';
    }).join('');

    var previousFooterHtml = mode === 'active'
      ? '<div class="ex-previous-bar">' + getPreviousSummaryText(ex) + '</div>'
      : '';

    return '<div class="exercise-card" id="ex-card-' + mode + '-' + exIdx + '">' +
      '<div class="ex-header">' +
        '<div class="ex-icon-tile" id="exicon-' + exIdx + '">' + exIcon + '</div>' +
        '<div class="ex-title-wrap">' +
          '<input type="text" class="ex-name-input" placeholder="Exercise Name" value="' + escapeHtml(ex.name) + '" data-field="ex-name" data-ex="' + exIdx + '" data-mode="' + mode + '" />' +
          '<div class="ex-set-subtitle">' + setSubtitle + '</div>' +
        '</div>' +
        removeBtn +
      '</div>' +
      '<div class="ex-controls-row">' +
        reorderHtml +
        noteToggleBtn +
        '<select class="rest-select" data-field="rest-sec" data-ex="' + exIdx + '">' + restOptionsHtml + '</select>' +
      '</div>' +
      noteBoxHtml +
      '<table>' +
        '<thead><tr><th style="width:38px;">SET</th><th>LBS</th><th>REPS</th><th style="width:58px;">1RM</th>' + doneHeader + '</tr></thead>' +
        '<tbody>' + rowsHtml + '</tbody>' +
      '</table>' +
      previousFooterHtml +
      '<div class="set-actions">' +
        '<button type="button" class="sec sm" data-action="add-set" data-ex="' + exIdx + '" data-mode="' + mode + '">+ Add Set</button>' +
        '<button type="button" class="sec sm" data-action="remove-set" data-ex="' + exIdx + '" data-mode="' + mode + '">- Remove Set</button>' +
      '</div>' +
    '</div>';
  }).join('');
}

function refreshSetMetricsInPlace(mode) {
  if (mode === 'active') evaluateSessionPRs();
  draftWorkout.exercises.forEach(function(ex, exIdx) {
    var iconEl = document.getElementById('exicon-' + exIdx);
    if (iconEl) iconEl.textContent = getCategoryIcon(ex.name);

    ex.sets.forEach(function(s, setIdx) {
      var oneRmBtn = document.getElementById('onerm-' + exIdx + '-' + setIdx);
      if (oneRmBtn) {
        var est = calculateOneRepMax(s.lbs, s.reps);
        oneRmBtn.textContent = est ? String(est) : '—';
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
  var mode = e.target.getAttribute('data-mode');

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
