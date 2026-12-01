var workouts = JSON.parse(localStorage.getItem('user_workouts') || '[]');
var prHistory = JSON.parse(localStorage.getItem('user_pr_history') || '{}');
var weightLogs = JSON.parse(localStorage.getItem('user_weight_logs') || '[]');
var savedProfile = JSON.parse(localStorage.getItem('user_navy_profile') || '{"sex":"male","height":"","neck":"","waist":"","hip":""}');

var draftWorkout = null;
var editingWorkoutId = null;
var previousScreen = 'screen-menu';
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

function normalizeExKey(name) {
  return String(name || '').trim().toLowerCase();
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
      if (navigator.vibrate) navigator.vibrate([250, 100, 250]);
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

function showScreen(screenId) {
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
  window.scrollTo(0, 0);
}

function saveWorkoutsToStorage() {
  localStorage.setItem('user_workouts', JSON.stringify(workouts));
}

// ==================== EXPORT / IMPORT BACKUP ====================
function exportBackup() {
  var payload = {
    app: 'WorkoutTracker',
    version: 2,
    exportedAt: new Date().toISOString(),
    workouts: workouts,
    prHistory: prHistory,
    weightLogs: weightLogs,
    navyProfile: savedProfile
  };
  var jsonStr = JSON.stringify(payload, null, 2);
  var blob = new Blob([jsonStr], { type: 'application/json' });
  var url = URL.createObjectURL(blob);
  var a = document.createElement('a');
  var dateStamp = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = 'workout-backup-' + dateStamp + '.json';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function handleImportFile(event) {
  var file = event.target.files[0];
  if (!file) return;
  var reader = new FileReader();
  reader.onload = function(e) {
    try {
      var data = JSON.parse(e.target.result);
      if (!data || !Array.isArray(data.workouts)) {
        alert('Invalid backup file format.');
        return;
      }
      workouts = data.workouts;
      prHistory = data.prHistory || {};
      weightLogs = Array.isArray(data.weightLogs) ? data.weightLogs : [];
      if (data.navyProfile) {
        savedProfile = data.navyProfile;
        localStorage.setItem('user_navy_profile', JSON.stringify(savedProfile));
        loadNavyProfileInputs();
      }
      saveWorkoutsToStorage();
      localStorage.setItem('user_pr_history', JSON.stringify(prHistory));
      localStorage.setItem('user_weight_logs', JSON.stringify(weightLogs));
      seedPRsFromExistingWorkouts();
      renderMainMenu();
      renderWeightScreen();
      alert('Backup restored successfully!');
    } catch (err) {
      alert('Could not read the backup file.');
    }
    event.target.value = '';
  };
  reader.readAsText(file);
}

// ==================== U.S. NAVY BODY FAT & LEAN MASS ====================
function calculateNavyMetrics(sex, heightCm, neckCm, waistCm, hipCm, weightLbs) {
  var h = parseFloat(heightCm);
  var n = parseFloat(neckCm);
  var w = parseFloat(waistCm);
  var hp = parseFloat(hipCm);
  var wt = parseFloat(weightLbs);

  if (!h || h <= 0 || !n || n <= 0 || !w || w <= 0) return null;

  var bf = null;
  if (sex === 'female') {
    if (!hp || hp <= 0 || (w + hp - n) <= 0) return null;
    var denomF = 1.29579 - (0.35004 * Math.log10(w + hp - n)) + (0.22100 * Math.log10(h));
    if (denomF <= 0) return null;
    bf = (495 / denomF) - 450;
  } else {
    if ((w - n) <= 0) return null;
    var denomM = 1.0324 - (0.19077 * Math.log10(w - n)) + (0.15456 * Math.log10(h));
    if (denomM <= 0) return null;
    bf = (495 / denomM) - 450;
  }

  if (isNaN(bf) || bf < 2 || bf > 70) return null;

  var bfRounded = Math.round(bf * 10) / 10;
  var lbmLbs = (wt && wt > 0) ? Math.round((wt * (1 - bfRounded / 100)) * 10) / 10 : null;
  var lbmKg = lbmLbs !== null ? Math.round((lbmLbs / 2.20462) * 10) / 10 : null;

  return {
    bf: bfRounded,
    lbmLbs: lbmLbs,
    lbmKg: lbmKg
  };
}

function loadNavyProfileInputs() {
  document.getElementById('navySex').value = savedProfile.sex || 'male';
  document.getElementById('navyHeight').value = savedProfile.height || '';
  document.getElementById('navyNeck').value = savedProfile.neck || '';
  document.getElementById('navyWaist').value = savedProfile.waist || '';
  document.getElementById('navyHip').value = savedProfile.hip || '';
  toggleHipVisibility();
  updateNavyLivePreview();
}

function toggleHipVisibility() {
  var isFemale = document.getElementById('navySex').value === 'female';
  document.getElementById('hipFieldWrap').style.display = isFemale ? 'block' : 'none';
  document.getElementById('circumferenceGrid').style.gridTemplateColumns = isFemale ? '1fr 1fr 1fr' : '1fr 1fr';
}

function updateNavyLivePreview() {
  var sex = document.getElementById('navySex').value;
  var h = document.getElementById('navyHeight').value;
  var n = document.getElementById('navyNeck').value;
  var w = document.getElementById('navyWaist').value;
  var hp = document.getElementById('navyHip').value;
  var wtLbs = document.getElementById('inputWeightLbs').value;

  var res = calculateNavyMetrics(sex, h, n, w, hp, wtLbs);
  if (!res) {
    document.getElementById('previewBf').textContent = '-- %';
    document.getElementById('previewLbm').textContent = '-- lbs';
  } else {
    document.getElementById('previewBf').textContent = res.bf.toFixed(1) + '%';
    document.getElementById('previewLbm').textContent = res.lbmLbs !== null ? (res.lbmLbs.toFixed(1) + ' lbs') : '-- lbs';
  }
}

function renderWeightScreen() {
  renderBfChart();
  renderWeightTable();
}

function renderBfChart() {
  var container = document.getElementById('bfChartContainer');
  var bfEntries = weightLogs.filter(function(entry) {
    return typeof entry.bf === 'number' && !isNaN(entry.bf);
  });

  if (bfEntries.length === 0) {
    container.innerHTML = '<div style="text-align:center; color:var(--muted); padding:28px 10px; font-size:0.85rem;">Log your height, neck, waist, and weight below to plot your Body Fat % trend.</div>';
    return;
  }

  var chronological = bfEntries.slice().reverse();
  var width = 540;
  var height = 165;
  var padLeft = 38;
  var padRight = 18;
  var padTop = 18;
  var padBottom = 26;
  var plotW = width - padLeft - padRight;
  var plotH = height - padTop - padBottom;

  var values = chronological.map(function(d) { return d.bf; });
  var minVal = Math.min.apply(null, values);
  var maxVal = Math.max.apply(null, values);
  var span = maxVal - minVal;
  if (span < 1) {
    minVal = Math.max(0, minVal - 1);
    maxVal = maxVal + 1;
    span = maxVal - minVal;
  } else {
    minVal = Math.max(0, minVal - span * 0.15);
    maxVal = maxVal + span * 0.15;
    span = maxVal - minVal;
  }

  var points = chronological.map(function(d, idx) {
    var x = chronological.length === 1
      ? padLeft + plotW / 2
      : padLeft + (idx / (chronological.length - 1)) * plotW;
    var y = padTop + plotH - ((d.bf - minVal) / span) * plotH;
    return { x: x, y: y, label: d.date, val: d.bf };
  });

  var polyPoints = points.map(function(p) { return p.x.toFixed(1) + ',' + p.y.toFixed(1); }).join(' ');

  var circlesHtml = points.map(function(p) {
    return '<circle cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="4.5" fill="#10b981" stroke="#121212" stroke-width="1.5" />' +
      '<text x="' + p.x.toFixed(1) + '" y="' + (p.y - 8).toFixed(1) + '" fill="#f3f4f6" font-size="11" font-weight="700" text-anchor="middle">' + p.val.toFixed(1) + '%</text>';
  }).join('');

  var firstDate = chronological[0].date;
  var lastDate = chronological[chronological.length - 1].date;

  container.innerHTML =
    '<svg viewBox="0 0 ' + width + ' ' + height + '" style="width:100%; height:auto; display:block;">' +
      '<line x1="' + padLeft + '" y1="' + padTop + '" x2="' + (width - padRight) + '" y2="' + padTop + '" stroke="#2e2e2e" stroke-dasharray="3,3" />' +
      '<line x1="' + padLeft + '" y1="' + (padTop + plotH) + '" x2="' + (width - padRight) + '" y2="' + (padTop + plotH) + '" stroke="#383838" />' +
      '<text x="' + (padLeft - 6) + '" y="' + (padTop + 4) + '" fill="#9ca3af" font-size="11" text-anchor="end">' + maxVal.toFixed(1) + '%</text>' +
      '<text x="' + (padLeft - 6) + '" y="' + (padTop + plotH) + '" fill="#9ca3af" font-size="11" text-anchor="end">' + minVal.toFixed(1) + '%</text>' +
      (points.length > 1 ? '<polyline fill="none" stroke="#10b981" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" points="' + polyPoints + '" />' : '') +
      circlesHtml +
      '<text x="' + padLeft + '" y="' + (height - 5) + '" fill="#9ca3af" font-size="11" text-anchor="start">' + escapeHtml(firstDate) + '</text>' +
      (chronological.length > 1 ? '<text x="' + (width - padRight) + '" y="' + (height - 5) + '" fill="#9ca3af" font-size="11" text-anchor="end">' + escapeHtml(lastDate) + '</text>' : '') +
    '</svg>';
}

function renderWeightTable() {
  var tbody = document.getElementById('weightTableBody');
  if (weightLogs.length === 0) {
    tbody.innerHTML = '<tr><td colspan="5" style="color:var(--muted); padding:20px;">No entries logged yet.</td></tr>';
    return;
  }
  tbody.innerHTML = weightLogs.map(function(entry) {
    var bfText = (typeof entry.bf === 'number') ? (entry.bf.toFixed(1) + '%') : '--';
    var lbmText = (typeof entry.lbmLbs === 'number') ? (entry.lbmLbs.toFixed(1) + ' lbs') : '--';
    return '<tr>' +
      '<td style="font-weight:600; font-size:0.82rem;">' + escapeHtml(entry.date) + '</td>' +
      '<td>' + entry.lbs.toFixed(1) + ' lbs<br/><span style="color:var(--muted); font-size:0.75rem;">' + entry.kg.toFixed(1) + ' kg</span></td>' +
      '<td style="color:var(--green); font-weight:700;">' + bfText + '</td>' +
      '<td style="font-weight:600;">' + lbmText + '</td>' +
      '<td><button type="button" class="sec sm" data-action="delete-weight" data-id="' + entry.id + '">✕</button></td>' +
    '</tr>';
  }).join('');
}

function saveTodayWeight() {
  var lbsVal = parseFloat(document.getElementById('inputWeightLbs').value);
  var kgVal = parseFloat(document.getElementById('inputWeightKg').value);

  if ((!lbsVal || lbsVal <= 0) && (!kgVal || kgVal <= 0)) {
    alert('Please enter your weight in LBS or KG.');
    return;
  }

  var finalLbs = lbsVal > 0 ? Math.round(lbsVal * 10) / 10 : Math.round((kgVal * 2.20462) * 10) / 10;
  var finalKg = kgVal > 0 ? Math.round(kgVal * 10) / 10 : Math.round((lbsVal / 2.20462) * 10) / 10;

  var sex = document.getElementById('navySex').value;
  var height = document.getElementById('navyHeight').value;
  var neck = document.getElementById('navyNeck').value;
  var waist = document.getElementById('navyWaist').value;
  var hip = document.getElementById('navyHip').value;

  savedProfile = { sex: sex, height: height, neck: neck, waist: waist, hip: hip };
  localStorage.setItem('user_navy_profile', JSON.stringify(savedProfile));

  var navy = calculateNavyMetrics(sex, height, neck, waist, hip, finalLbs);

  var now = new Date();
  var dateStr = now.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  var isoDay = now.toISOString().slice(0, 10);

  var snapshot = {
    id: Date.now().toString(),
    isoDay: isoDay,
    date: dateStr,
    lbs: finalLbs,
    kg: finalKg,
    bf: navy ? navy.bf : null,
    lbmLbs: navy ? navy.lbmLbs : null,
    lbmKg: navy ? navy.lbmKg : null,
    measurements: { sex: sex, height: height, neck: neck, waist: waist, hip: hip }
  };

  var existingIdx = weightLogs.findIndex(function(item) { return item.isoDay === isoDay; });
  if (existingIdx !== -1) {
    weightLogs[existingIdx] = snapshot;
  } else {
    weightLogs.unshift(snapshot);
  }

  localStorage.setItem('user_weight_logs', JSON.stringify(weightLogs));
  document.getElementById('inputWeightLbs').value = '';
  document.getElementById('inputWeightKg').value = '';
  updateNavyLivePreview();
  renderWeightScreen();
}

// ==================== MAIN MENU ====================
function renderMainMenu() {
  var container = document.getElementById('workoutListContainer');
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
      if (!key) return;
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

// ==================== REORDER & RENDER EXERCISES ====================
function moveExercise(exIdx, direction, mode) {
  var targetIdx = exIdx + direction;
  if (targetIdx < 0 || targetIdx >= draftWorkout.exercises.length) return;
  var temp = draftWorkout.exercises[exIdx];
  draftWorkout.exercises[exIdx] = draftWorkout.exercises[targetIdx];
  draftWorkout.exercises[targetIdx] = temp;
  renderExercises(mode);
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

    var upDisabled = exIdx === 0 ? ' disabled style="opacity:0.35; padding:6px 8px;"' : ' style="padding:6px 8px;"';
    var downDisabled = exIdx === totalEx - 1 ? ' disabled style="opacity:0.35; padding:6px 8px;"' : ' style="padding:6px 8px;"';

    var moveBtnsHtml =
      '<div style="display:flex; gap:4px;">' +
        '<button type="button" class="sec sm"' + upDisabled + ' data-action="move-ex-up" data-ex="' + exIdx + '" data-mode="' + mode + '" title="Move Up">▲</button>' +
        '<button type="button" class="sec sm"' + downDisabled + ' data-action="move-ex-down" data-ex="' + exIdx + '" data-mode="' + mode + '" title="Move Down">▼</button>' +
      '</div>';

    var removeBtn = mode === 'template'
      ? '<button type="button" class="red sm" data-action="remove-ex" data-ex="' + exIdx + '" data-mode="' + mode + '">✕</button>'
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
        '<td style="width: 88px;"><button type="button" class="sec sm" style="width:100%;" data-action="calc" data-ex="' + exIdx + '" data-set="' + setIdx + '" data-mode="' + mode + '">Calculator</button></td>' +
        doneCell +
      '</tr>';
    }).join('');

    return '<div class="exercise-card">' +
      '<div class="ex-header" style="flex-wrap:wrap;">' +
        moveBtnsHtml +
        '<input type="text" class="ex-name-input" style="min-width:120px;" placeholder="Exercise Name" value="' + escapeHtml(ex.name) + '" data-field="ex-name" data-ex="' + exIdx + '" data-mode="' + mode + '" />' +
        '<select class="rest-select" data-field="rest-sec" data-ex="' + exIdx + '">' + restOptionsHtml + '</select>' +
        removeBtn +
      '</div>' +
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

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ==================== EVENT LISTENERS ====================
document.getElementById('navTabWorkouts').addEventListener('click', function() {
  renderMainMenu();
  showScreen('screen-menu');
});

document.getElementById('navTabWeight').addEventListener('click', function() {
  renderWeightScreen();
  showScreen('screen-weight');
});

document.getElementById('exportBackupBtn').addEventListener('click', exportBackup);
document.getElementById('importBackupBtn').addEventListener('click', function() {
  document.getElementById('importFileInput').click();
});
document.getElementById('importFileInput').addEventListener('change', handleImportFile);

document.getElementById('navySex').addEventListener('change', function() {
  toggleHipVisibility();
  updateNavyLivePreview();
});
document.getElementById('navyHeight').addEventListener('input', updateNavyLivePreview);
document.getElementById('navyNeck').addEventListener('input', updateNavyLivePreview);
document.getElementById('navyWaist').addEventListener('input', updateNavyLivePreview);
document.getElementById('navyHip').addEventListener('input', updateNavyLivePreview);

document.getElementById('inputWeightLbs').addEventListener('input', function(e) {
  var val = parseFloat(e.target.value);
  document.getElementById('inputWeightKg').value = (val && val > 0) ? (val / 2.20462).toFixed(1) : '';
  updateNavyLivePreview();
});

document.getElementById('inputWeightKg').addEventListener('input', function(e) {
  var val = parseFloat(e.target.value);
  document.getElementById('inputWeightLbs').value = (val && val > 0) ? (val * 2.20462).toFixed(1) : '';
  updateNavyLivePreview();
});

document.getElementById('saveWeightBtn').addEventListener('click', saveTodayWeight);

document.getElementById('addWorkoutBtn').addEventListener('click', function() {
  openTemplateEditor(null);
});

document.getElementById('templateBackBtn').addEventListener('click', function() {
  showScreen('screen-menu');
});

document.getElementById('templateAddExBtn').addEventListener('click', function() {
  draftWorkout.exercises.push({ name: '', restSec: 60, sets: [{ lbs: '', reps: '' }] });
  renderExercises('template');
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
  showScreen(previousScreen);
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
  } else if (action === 'delete-weight') {
    weightLogs = weightLogs.filter(function(item) { return item.id !== id; });
    localStorage.setItem('user_weight_logs', JSON.stringify(weightLogs));
    renderWeightScreen();
  } else if (action === 'move-ex-up') {
    moveExercise(exIdx, -1, mode);
  } else if (action === 'move-ex-down') {
    moveExercise(exIdx, 1, mode);
  } else if (action === 'remove-ex') {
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

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js');
}

seedPRsFromExistingWorkouts();
loadNavyProfileInputs();
renderMainMenu();
