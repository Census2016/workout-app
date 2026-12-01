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
    var notes = [523.25, 659.25, 783.99, 1046.50]; // C5 - E5 - G5 - C6 fanfare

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
  restSecondsLeft = parseInt(seconds, 10) || 60;
  updateRestBannerDisplay();
  document.getElementById('restBanner').classList.add('active');

  restInterval = setInterval(function() {
    restSecondsLeft--;
    if (restSecondsLeft <= 0) {
      clearInterval(restInterval);
      restInterval = null;
      document.getElementById('restCountdownDisplay').textContent = '00:00';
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
  document.getElementById('restCountdownDisplay').textContent = m + ':' + s;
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
    container.innerHTML = '<div style="text-align:center; color:var(--muted); padding:40px 16px; background:var(--card); border-radius:12px; border:1px dashed var(--border);">No workouts saved yet.<br/>Tap <strong>+ Add Workout</strong> above to create your first routine.</div>';
    return;
  }

  container.innerHTML = workouts.map(function(w) {
    var plural = w.exercises.length === 1 ? '' : 's';
    var lastBadge = w.lastDuration
      ? '<span class="last-time-badge">Last: ' + escapeHtml(w.lastDuration) + '</span>'
      : '';

    return '<div class="workout-card">' +
      '<div class="workout-title-area" data-action="open-workout" data-id="' + w.id + '">' +
        '<div class="workout-title-row">' +
          '<h3>' + escapeHtml(w.name) + '</h3>' +
          lastBadge +
        '</div>' +
        '<p>' + w.exercises.length + ' Exercise' + plural + '</p>' +
      '</div>' +
      '<button type="button" class="dots-btn" data-action="toggle-dots" data-id="' + w.id + '">⋮</button>' +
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
  btn.textContent = 'Start Workout';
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
      // Only award and display PR trophies once the set is checked Done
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
    btn.textContent = 'Pause Workout';
    btn.className = 'amber';
    timerInterval = setInterval(function() {
      timerSeconds++;
      document.getElementById('activeTimer').textContent = formatTime(timerSeconds);
    }, 1000);
  } else if (timerState === 'running') {
    timerState = 'paused';
    clearInterval(timerInterval);
    timerInterval = null;
    btn.textContent = 'Resume Workout';
    btn.className = 'green';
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

// ==================== RENDER EXERCISES (Reorder, Notes, Mid-Workout Add/Remove) ====================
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

    var upDisabled = exIdx === 0 ? ' disabled style="opacity:0.35;padding:6px 8px;"' : ' style="padding:6px 8px;"';
    var downDisabled = exIdx === totalEx - 1 ? ' disabled style="opacity:0.35;padding:6px 8px;"' : ' style="padding:6px 8px;"';

    var reorderHtml =
      '<button type="button" class="sec sm" data-action="move-ex-up" data-ex="' + exIdx + '" data-mode="' + mode + '"' + upDisabled + '>▲</button>' +
      '<button type="button" class="sec sm" data-action="move-ex-down" data-ex="' + exIdx + '" data-mode="' + mode + '"' + downDisabled + '>▼</button>';

    var hasNote = Boolean(ex.note && ex.note.trim().length > 0);
    var noteBtnStyle = hasNote
      ? 'padding:6px 8px; border-color:var(--accent); color:var(--accent);'
      : 'padding:6px 8px;';
    var noteToggleBtn = '<button type="button" class="sec sm" style="' + noteBtnStyle + '" data-action="toggle-note" data-ex="' + exIdx + '" data-mode="' + mode + '">Notes</button>';

    var removeBtn = '<button type="button" class="red sm" data-action="remove-ex" data-ex="' + exIdx + '" data-mode="' + mode + '">✕</button>';

    var noteBoxHtml = ex.noteOpen
      ? '<div style="margin-bottom:10px;">' +
          '<textarea rows="2" placeholder="Exercise notes (seat height, grip, cues...)" data-field="ex-note" data-ex="' + exIdx + '" style="width:100%; background:var(--surface); border:1px solid var(--border); color:var(--text); padding:8px; border-radius:8px; font-size:0.88rem; resize:vertical;">' + escapeHtml(ex.note || '') + '</textarea>' +
        '</div>'
      : '';

    var doneHeader = mode === 'active' ? '<th>Done</th>' : '';

    var rowsHtml = ex.sets.map(function(s, setIdx) {
      var rowClass = (mode === 'active' && s.done) ? ' class="row-done"' : '';
      var trophyHtml = (mode === 'active' && s.isPR) ? '<span class="pr-trophy" title="Personal Record!">🏆</span>' : '';
      var doneCell = mode === 'active'
        ? '<td><button type="button" class="check-box-btn' + (s.done ? ' checked' : '') + '" data-action="toggle-set" data-ex="' + exIdx + '" data-set="' + setIdx + '">✓</button></td>'
        : '';

      return '<tr' + rowClass + '>' +
        '<td class="set-cell" id="setcell-' + exIdx + '-' + setIdx + '">' + trophyHtml + (setIdx + 1) + '</td>' +
        '<td><input type="number" inputmode="decimal" placeholder="0" value="' + escapeHtml(s.lbs) + '" data-field="lbs" data-ex="' + exIdx + '" data-set="' + setIdx + '" data-mode="' + mode + '" /></td>' +
        '<td><input type="number" inputmode="numeric" placeholder="0" value="' + escapeHtml(s.reps) + '" data-field="reps" data-ex="' + exIdx + '" data-set="' + setIdx + '" data-mode="' + mode + '" /></td>' +
        '<td style="width: 84px;"><button type="button" class="sec sm" style="width:100%;" data-action="calc" data-ex="' + exIdx + '" data-set="' + setIdx + '" data-mode="' + mode + '">Calculator</button></td>' +
        doneCell +
      '</tr>';
    }).join('');

    return '<div class="exercise-card" id="ex-card-' + mode + '-' + exIdx + '">' +
      '<div class="ex-header" style="margin-bottom:8px;">' +
        '<input type="text" class="ex-name-input" placeholder="Exercise Name" value="' + escapeHtml(ex.name) + '" data-field="ex-name" data-ex="' + exIdx + '" data-mode="' + mode + '" />' +
        removeBtn +
      '</div>' +
      '<div style="display:flex; gap:6px; align-items:center; margin-bottom:10px; flex-wrap:wrap;">' +
        reorderHtml +
        noteToggleBtn +
        '<select class="rest-select" style="margin-left:auto;" data-field="rest-sec" data-ex="' + exIdx + '">' + restOptionsHtml + '</select>' +
      '</div>' +
      noteBoxHtml +
      '<table>' +
        '<thead><tr><th>SET</th><th>LBS</th><th>REPS</th><th></th>' + doneHeader + '</tr></thead>' +
        '<tbody>' + rowsHtml + '</tbody>' +
      '</table>' +
      '<div class="set-actions">' +
        '<button type="button" class="sec sm" data-action="add-set" data-ex="' + exIdx + '" data-mode="' + mode + '">+ Add Set</button>' +
        '<button type="button" class="sec sm" data-action="remove-set" data-ex="' + exIdx + '" data-mode="' + mode + '">- Remove Set</button>' +
      '</div>' +
    '</div>';
  }).join('');
}

function refreshSetTrophiesInPlace() {
  evaluateSessionPRs();
  draftWorkout.exercises.forEach(function(ex, exIdx) {
    ex.sets.forEach(function(s, setIdx) {
      var cell = document.getElementById('setcell-' + exIdx + '-' + setIdx);
      if (cell) {
        var trophyHtml = s.isPR ? '<span class="pr-trophy" title="Personal Record!">🏆</span>' : '';
        cell.innerHTML = trophyHtml + (setIdx + 1);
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
    alert('Please enter both LBS and REPS on that row before clicking Calculator.');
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
    if (mode === 'active') refreshSetTrophiesInPlace();
  } else if (field === 'ex-note') {
    draftWorkout.exercises[exIdx].note = e.target.value;
  } else if (field === 'lbs' || field === 'reps') {
    draftWorkout.exercises[exIdx].sets[setIdx][field] = e.target.value;
    if (mode === 'active') refreshSetTrophiesInPlace();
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
