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

var DUMBBELL_SVG = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 6.5v11"/><path d="M17.5 6.5v11"/><path d="M3 8.5v7"/><path d="M21 8.5v7"/><path d="M6.5 12h11"/></svg>';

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
  var backupBar = document.getElementById('backupUtilityBar');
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

  if (backupBar) {
    backupBar.style.display = (screenId === 'screen-menu') ? 'flex' : 'none';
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

// ==================== MAIN MENU & QUICK STATS ====================
function formatCompactDuration(durStr) {
  if (!durStr) return '--';
  var parts = String(durStr).split(':');
  if (parts.length !== 3) return durStr;
  var h = parseInt(parts[0], 10) || 0;
  var m = parseInt(parts[1], 10) || 0;
  var s = parseInt(parts[2], 10) || 0;
  if (h > 0) return h + 'h ' + m + 'm';
  if (m > 0) return m + 'm';
  return s + 's';
}

function updateMenuQuickStats() {
  var routinesEl = document.getElementById('statRoutinesCount');
  var prsEl = document.getElementById('statPRsCount');
  var lastEl = document.getElementById('statLastSession');

  if (routinesEl) {
    routinesEl.textContent = workouts.length;
  }

  if (prsEl) {
    var prCount = 0;
    Object.keys(prHistory).forEach(function(k) {
      var entry = prHistory[k];
      if (entry && entry.maxWeight > 0) {
        prCount += Object.keys(entry.repsByWeight || {}).length || 1;
      }
    });
    prsEl.textContent = prCount;
  }

  if (lastEl) {
    var latestDuration = null;
    for (var i = workouts.length - 1; i >= 0; i--) {
      if (workouts[i].lastDuration) {
        latestDuration = workouts[i].lastDuration;
        break;
      }
    }
    lastEl.textContent = latestDuration ? ('Last: ' + formatCompactDuration(latestDuration)) : 'Last: --';
  }
}

function renderMainMenu() {
  updateMenuQuickStats();

  var container = document.getElementById('workoutListContainer');
  if (!container) return;

  if (workouts.length === 0) {
    container.innerHTML = '<div style="text-align:center; color:var(--muted); padding:44px 16px; background:var(--card); border-radius:16px; border:1px dashed var(--border);">No workouts saved yet.<br/>Tap <strong>+ Add Workout</strong> above to create your first routine.</div>';
    return;
  }

  container.innerHTML = workouts.map(function(w) {
    var exList = w.exercises || [];
    var exCount = exList.length;
    var totalSets = exList.reduce(function(acc, ex) {
      return acc + ((ex.sets || []).length);
    }, 0);

    var exPlural = exCount === 1 ? 'Exercise' : 'Exercises';
    var setPlural = totalSets === 1 ? 'Set' : 'Sets';

    var namedExercises = exList
      .map(function(ex) { return (ex.name || '').trim(); })
      .filter(function(name) { return name.length > 0; });

    var chipsHtml = '';
    if (namedExercises.length === 0) {
      chipsHtml = '<span class="ex-chip muted">No exercises named</span>';
    } else {
      var visible = namedExercises.slice(0, 2);
      var remaining = namedExercises.length - visible.length;
      chipsHtml = visible.map(function(name) {
        return '<span class="ex-chip">' + escapeHtml(name) + '</span>';
      }).join('');
      if (remaining > 0) {
        chipsHtml += '<span class="ex-chip more">+' + remaining + ' more</span>';
      }
    }

    var durationBadge = w.lastDuration
      ? '<span class="last-time-pill">Last: ' + escapeHtml(w.lastDuration) + '</span>'
      : '<span class="last-time-pill is-new">New</span>';

    return '<div class="workout-card">' +
      '<div class="wc-top" data-action="open-workout" data-id="' + w.id + '">' +
        '<div class="wc-icon-tile">' + DUMBBELL_SVG + '</div>' +
        '<div class="wc-main">' +
          '<h3>' + escapeHtml(w.name) + '</h3>' +
          '<p>' + exCount + ' ' + exPlural + ' &middot; ' + totalSets + ' ' + setPlural + '</p>' +
        '</div>' +
        '<button type="button" class="dots-btn" data-action="toggle-dots" data-id="' + w.id + '" aria-label="Options">&#8942;</button>' +
      '</div>' +
      '<div class="wc-bottom" data-action="open-workout" data-id="' + w.id + '">' +
        '<div class="wc-chips">' + chipsHtml + '</div>' +
        durationBadge +
      '</div>' +
      '<div id="drop-' + w.id + '" class="dropdown" style="display:none;">' +
        '<div data-action="edit-workout" data-id="' + w.id + '">Edit Routine</div>' +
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
  btn.innerHTML = '&#9654; Start';
  btn.className = 'primary';

  stopRestTimer();
  renderExercises('active');
  showScreen('screen-active');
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
  var btn = document.getElementById('timerControlBtn');

  if (timerState === 'stopped' || timerState === 'paused') {
    timerState = 'running';
    btn.innerHTML = '&#10074;&#10074; Pause';
    btn.className = 'primary';
    updateLiveStatusUI('running');
    timerInterval = setInterval(function() {
      timerSeconds++;
      document.getElementById('activeTimer').textContent = formatTime(timerSeconds);
    }, 1000);
  } else if (timerState === 'running') {
    timerState = 'paused';
    clearInterval(timerInterval);
    timerInterval = null;
    btn.innerHTML = '&#9654; Resume';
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
  for (var i = 0; i < ex.sets.length; i++) {
    var s = ex.sets[i];
    if (s.prevLbs && parseFloat(s.prevLbs) > 0 && s.prevReps && parseInt(s.prevReps, 10) > 0) {
      return 'Previous: ' + s.prevLbs + ' LBS × ' + s.prevReps + ' reps';
    }
  }
  return 'Previous: No prior sets';
}

function renderExercises(mode) {
  if (mode === 'active') evaluateSessionPRs();

  var container = document.getElementById(
    mode === 'template' ? 'templateExercisesContainer' : 'activeExercisesContainer'
  );
  if (!container) return;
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
      '<button type="button" class="sec sm" data-action="move-ex-up" data-ex="' + exIdx + '" data-mode="' + mode + '"' + upDisabled + '>&#9650;</button>' +
      '<button type="button" class="sec sm" data-action="move-ex-down" data-ex="' + exIdx + '" data-mode="' + mode + '"' + downDisabled + '>&#9660;</button>';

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

    var rowsHtml = ex.sets.map(function(s, setIdx) {
      var isPR = (mode === 'active' && s.isPR);
      var rowClass = (mode === 'active' && s.done) ? (isPR ? ' class="row-done row-pr"' : ' class="row-done"') : '';
      var est1RM = computeSet1RM(s.lbs, s.reps);
      var oneRmText = est1RM !== null ? String(est1RM) : '&mdash;';

      var prTagHtml = isPR ? '<span class="pr-inline-tag">PR</span>' : '';

      var doneCell = '';
      if (mode === 'active') {
        if (isPR) {
          doneCell = '<td><button type="button" class="check-box-btn is-pr" data-action="toggle-set" data-ex="' + exIdx + '" data-set="' + setIdx + '" title="Personal Record!">&#127942;</button></td>';
        } else {
          doneCell = '<td><button type="button" class="check-box-btn' + (s.done ? ' checked' : '') + '" data-action="toggle-set" data-ex="' + exIdx + '" data-set="' + setIdx + '">&#10003;</button></td>';
        }
      }

      return '<tr' + rowClass + ' id="setrow-' + exIdx + '-' + setIdx + '">' +
        '<td class="set-cell">' + (setIdx + 1) + '</td>' +
        '<td><div class="wt-input-wrap"><input type="number" inputmode="decimal" placeholder="0" value="' + escapeHtml(s.lbs) + '" data-field="lbs" data-ex="' + exIdx + '" data-set="' + setIdx + '" data-mode="' + mode + '" />' + prTagHtml + '</div></td>' +
        '<td><input type="number" inputmode="numeric" placeholder="0" value="' + escapeHtml(s.reps) + '" data-field="reps" data-ex="' + exIdx + '" data-set="' + setIdx + '" data-mode="' + mode + '" /></td>' +
        '<td><button type="button" class="orm-pill-btn" id="orm-' + exIdx + '-' + setIdx + '" data-action="calc" data-ex="' + exIdx + '" data-set="' + setIdx + '" data-mode="' + mode + '" title="View 1RM Percentages">' + oneRmText + '</button></td>' +
        doneCell +
      '</tr>';
    }).join('');

    var prevFooterHtml = mode === 'active'
      ? '<div class="ex-prev-footer">' + escapeHtml(getPreviousSummaryText(ex)) + '</div>'
      : '';

    return '<div class="exercise-card" id="ex-card-' + mode + '-' + exIdx + '">' +
      '<div class="ex-header">' +
        '<div class="ex-icon-tile">' + DUMBBELL_SVG + '</div>' +
        '<div class="ex-title-block">' +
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
    if (e.target.closest('.dots-btn')) return;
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
