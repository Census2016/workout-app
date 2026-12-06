(function() {
  var CUSTOM_STORAGE_KEY = 'user_custom_exercises';
  var customExercises = JSON.parse(localStorage.getItem(CUSTOM_STORAGE_KEY) || '[]');
  var activeCategory = 'All';
  var searchQuery = '';
  var targetMode = 'active';
  var createFormOpen = false;
  var swapTargetExIdx = null;
  var editingExIdx = null;
  var editingExMode = 'active';
  var addedInCurrentVisit = {};

  var CATEGORIES = ['All', 'Custom', 'Chest', 'Back', 'Legs', 'Shoulders', 'Arms', 'Core'];

  var BUILTIN_EXERCISES = [
    { name: 'Barbell Bench Press', category: 'Chest', defaultRest: 120 },
    { name: 'Incline Dumbbell Press', category: 'Chest', defaultRest: 90 },
    { name: 'Cable Fly', category: 'Chest', defaultRest: 60 },
    { name: 'Dips', category: 'Chest', defaultRest: 90 },
    { name: 'Push-Ups', category: 'Chest', defaultRest: 60 },
    { name: 'Pull-Ups', category: 'Back', defaultRest: 90 },
    { name: 'Lat Pulldown', category: 'Back', defaultRest: 90 },
    { name: 'Barbell Row', category: 'Back', defaultRest: 120 },
    { name: 'Seated Cable Row', category: 'Back', defaultRest: 90 },
    { name: 'Deadlift', category: 'Back', defaultRest: 180 },
    { name: 'Face Pulls', category: 'Back', defaultRest: 60 },
    { name: 'Barbell Back Squat', category: 'Legs', defaultRest: 180 },
    { name: 'Romanian Deadlift', category: 'Legs', defaultRest: 120 },
    { name: 'Leg Press', category: 'Legs', defaultRest: 120 },
    { name: 'Bulgarian Split Squat', category: 'Legs', defaultRest: 90 },
    { name: 'Leg Extension', category: 'Legs', defaultRest: 60 },
    { name: 'Lying Leg Curl', category: 'Legs', defaultRest: 60 },
    { name: 'Standing Calf Raise', category: 'Legs', defaultRest: 60 },
    { name: 'Overhead Barbell Press', category: 'Shoulders', defaultRest: 120 },
    { name: 'Dumbbell Shoulder Press', category: 'Shoulders', defaultRest: 90 },
    { name: 'Lateral Raise', category: 'Shoulders', defaultRest: 60 },
    { name: 'Rear Delt Fly', category: 'Shoulders', defaultRest: 60 },
    { name: 'Barbell Bicep Curl', category: 'Arms', defaultRest: 60 },
    { name: 'Incline Dumbbell Curl', category: 'Arms', defaultRest: 60 },
    { name: 'Hammer Curl', category: 'Arms', defaultRest: 60 },
    { name: 'Cable Tricep Pushdown', category: 'Arms', defaultRest: 60 },
    { name: 'Overhead Tricep Extension', category: 'Arms', defaultRest: 60 },
    { name: 'Skull Crushers', category: 'Arms', defaultRest: 90 },
    { name: 'Hanging Leg Raise', category: 'Core', defaultRest: 60 },
    { name: 'Cable Crunch', category: 'Core', defaultRest: 60 },
    { name: 'Plank', category: 'Core', defaultRest: 60 }
  ];

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function normalizeKey(name) {
    return String(name || '').trim().toLowerCase();
  }

  function isBuiltinName(name) {
    var key = normalizeKey(name);
    if (!key) return false;
    return BUILTIN_EXERCISES.some(function(b) {
      return normalizeKey(b.name) === key;
    });
  }

  function guessCategory(name) {
    var n = normalizeKey(name);
    if (/bench|chest|pec|fly|push-?up|dip/.test(n)) return 'Chest';
    if (/row|pull-?up|chin-?up|lat|deadlift|back|shrug/.test(n)) return 'Back';
    if (/squat|leg|lunge|calf|calves|rdl|romanian|hamstring|quad|glute|hip thrust/.test(n)) return 'Legs';
    if (/shoulder|ohp|overhead|lateral|delt|arnold|upright/.test(n)) return 'Shoulders';
    if (/curl|tricep|bicep|pushdown|skull|extension|preacher/.test(n)) return 'Arms';
    if (/ab|core|crunch|plank|sit-?up|leg raise|woodchop/.test(n)) return 'Core';
    return 'Custom';
  }

  function saveCustomExercises() {
    localStorage.setItem(CUSTOM_STORAGE_KEY, JSON.stringify(customExercises));
  }

  function syncExistingWorkoutsIntoCustom() {
    customExercises = JSON.parse(localStorage.getItem(CUSTOM_STORAGE_KEY) || '[]');
    var changed = false;

    // Clean out any built-in exercises that previously got auto-tagged as custom
    var filtered = customExercises.filter(function(item) {
      return item && item.name && !isBuiltinName(item.name);
    });
    if (filtered.length !== customExercises.length) {
      customExercises = filtered;
      changed = true;
    }

    var existingMap = {};
    customExercises.forEach(function(item) {
      existingMap[normalizeKey(item.name)] = true;
    });

    var savedWorkouts = JSON.parse(localStorage.getItem('user_workouts') || '[]');
    savedWorkouts.forEach(function(w) {
      (w.exercises || []).forEach(function(ex) {
        var rawName = String(ex.name || '').trim();
        var key = normalizeKey(rawName);
        if (rawName && !isBuiltinName(rawName) && !existingMap[key]) {
          existingMap[key] = true;
          customExercises.push({
            id: 'cust-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
            name: rawName,
            category: guessCategory(rawName),
            defaultRest: parseInt(ex.restSec, 10) || 60,
            isCustom: true
          });
          changed = true;
        }
      });
    });

    var savedHistory = JSON.parse(localStorage.getItem('user_exercise_history') || '{}');
    Object.keys(savedHistory).forEach(function(key) {
      if (key && !isBuiltinName(key) && !existingMap[key]) {
        var display = key.replace(/\b\w/g, function(ch) { return ch.toUpperCase(); });
        existingMap[key] = true;
        customExercises.push({
          id: 'cust-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
          name: display,
          category: guessCategory(display),
          defaultRest: 60,
          isCustom: true
        });
        changed = true;
      }
    });

    if (changed) {
      saveCustomExercises();
    }
  }

  function injectStyles() {
    if (document.getElementById('elevateLibraryStyles')) return;
    var style = document.createElement('style');
    style.id = 'elevateLibraryStyles';
    style.textContent =
      '#exerciseLibraryModal { display:none; position:fixed; inset:0; background:rgba(0,0,0,0.78); backdrop-filter:blur(4px); z-index:95; align-items:flex-start; justify-content:center; padding:calc(env(safe-area-inset-top, 0px) + 12px) 14px 14px; overflow-y:auto; }' +
      '#exerciseLibraryModal.active { display:flex; }' +
      '.lib-box { background:var(--card); border:1px solid var(--border); border-radius:18px; padding:18px; width:100%; max-width:440px; max-height:85vh; display:flex; flex-direction:column; box-shadow:0 20px 50px rgba(0,0,0,0.7); }' +
      '.lib-header { display:flex; align-items:center; justify-content:space-between; margin-bottom:12px; }' +
      '.lib-header h3 { font-size:1.18rem; font-weight:800; margin:0; }' +
      '.lib-search-wrap { position:relative; margin-bottom:10px; }' +
      '.lib-search-wrap input { width:100%; padding-left:34px; background:var(--surface); border:1px solid var(--border); border-radius:11px; font-size:0.92rem; }' +
      '.lib-search-icon { position:absolute; left:11px; top:50%; transform:translateY(-50%); color:var(--muted); pointer-events:none; }' +
      '.lib-cats { display:flex; gap:6px; overflow-x:auto; padding-bottom:6px; margin-bottom:10px; scrollbar-width:none; }' +
      '.lib-cats::-webkit-scrollbar { display:none; }' +
      '.lib-cat-pill { background:var(--surface); border:1px solid var(--border); color:var(--muted); border-radius:999px; padding:5px 12px; font-size:0.78rem; font-weight:700; white-space:nowrap; flex-shrink:0; }' +
      '.lib-cat-pill.active { background:var(--accent); border-color:var(--accent); color:#fff; }' +
      '.lib-top-actions { display:grid; grid-template-columns:1fr auto; gap:8px; margin-bottom:12px; }' +
      '.lib-create-card { background:var(--surface); border:1px solid var(--border); border-radius:14px; padding:12px; margin-bottom:12px; display:none; }' +
      '.lib-create-card.open { display:block; }' +
      '.lib-create-grid { display:grid; grid-template-columns:1fr 1fr; gap:8px; margin:8px 0 10px; }' +
      '.lib-list { flex:1; overflow-y:auto; display:flex; flex-direction:column; gap:8px; padding-right:2px; }' +
      '.lib-item { background:var(--surface); border:1px solid var(--border); border-radius:13px; padding:11px 12px; display:flex; align-items:center; gap:11px; cursor:pointer; transition:border-color 0.15s, background 0.15s; }' +
      '.lib-item:hover { border-color:var(--accent); background:var(--card-elevated); }' +
      '.lib-item.is-added-visit { cursor:default; }' +
      '.lib-item.is-added-visit:hover { border-color:var(--border); background:var(--surface); }' +
      '.lib-item-icon { width:36px; height:36px; border-radius:10px; background:rgba(59,130,246,0.12); border:1px solid rgba(59,130,246,0.25); color:var(--accent); display:flex; align-items:center; justify-content:center; flex-shrink:0; }' +
      '.lib-item-main { flex:1; min-width:0; }' +
      '.lib-item-title { font-size:0.94rem; font-weight:700; color:var(--text); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; margin-bottom:3px; }' +
      '.lib-item-meta { display:flex; align-items:center; gap:6px; }' +
      '.lib-tag { font-size:0.68rem; font-weight:700; padding:2px 7px; border-radius:6px; background:var(--card-elevated); color:var(--muted); border:1px solid var(--border); }' +
      '.lib-tag.custom { background:rgba(16,185,129,0.12); color:var(--green); border-color:rgba(16,185,129,0.35); }' +
      '.lib-add-btn { width:34px; height:34px; padding:0; border-radius:10px; font-size:1.15rem; font-weight:800; flex-shrink:0; }' +
      '.lib-add-btn.added { background:var(--green); color:#052e16; pointer-events:none; }' +
      '.lib-del-btn { background:transparent; color:var(--muted); padding:6px 8px; font-size:0.82rem; border-radius:8px; }' +
      '.ex-name-input { cursor:pointer; }' +
      '#editExerciseModal { display:none; position:fixed; inset:0; background:rgba(0,0,0,0.78); backdrop-filter:blur(4px); z-index:98; align-items:flex-start; justify-content:center; padding:calc(env(safe-area-inset-top, 0px) + 12px) 16px 16px; overflow-y:auto; }' +
      '#editExerciseModal.active { display:flex; }' +
      '.edex-box { background:var(--card); border:1px solid var(--border); border-radius:18px; padding:18px 20px; width:100%; max-width:420px; box-shadow:0 20px 50px rgba(0,0,0,0.75); }' +
      '.edex-header { display:flex; align-items:center; justify-content:space-between; margin-bottom:12px; }' +
      '.edex-header h3 { font-size:1.15rem; font-weight:800; margin:0; }' +
      '.edex-grid { display:grid; grid-template-columns:1fr 1fr; gap:10px; margin:10px 0 12px; }' +
      '.edex-check-row { display:flex; align-items:center; gap:9px; background:var(--surface); border:1px solid var(--border); border-radius:10px; padding:9px 12px; margin-bottom:12px; font-size:0.83rem; color:var(--text); cursor:pointer; }' +
      '.edex-check-row input[type="checkbox"] { width:16px; height:16px; accent-color:var(--accent); margin:0; padding:0; }' +
      '.edex-actions { display:grid; grid-template-columns:1fr 1fr; gap:10px; margin-top:6px; }';
    document.head.appendChild(style);
  }

  function ensureModalExists() {
    injectStyles();

    if (!document.getElementById('exerciseLibraryModal')) {
      var modal = document.createElement('div');
      modal.id = 'exerciseLibraryModal';
      modal.innerHTML =
        '<div class="lib-box" role="dialog" aria-modal="true" aria-labelledby="libModalTitle">' +
          '<div class="lib-header">' +
            '<h3 id="libModalTitle">Exercise Library</h3>' +
            '<button type="button" class="green sm" id="libCloseBtn">Done</button>' +
          '</div>' +
          '<div class="lib-search-wrap">' +
            '<span class="lib-search-icon">&#128269;</span>' +
            '<input type="text" id="libSearchInput" placeholder="Search exercises..." autocomplete="off" />' +
          '</div>' +
          '<div class="lib-cats" id="libCategoryBar"></div>' +
          '<div class="lib-top-actions">' +
            '<button type="button" id="libToggleCreateBtn">+ Create Custom Exercise</button>' +
            '<button type="button" class="sec" id="libAddBlankBtn" title="Add empty exercise row">+ Blank</button>' +
          '</div>' +
          '<div class="lib-create-card" id="libCreateForm">' +
            '<label class="field-label">Exercise Name</label>' +
            '<input type="text" id="libNewName" placeholder="e.g., Cable Lateral Raise" style="width:100%;" />' +
            '<div class="lib-create-grid">' +
              '<div>' +
                '<label class="field-label">Muscle Group</label>' +
                '<select id="libNewCat" style="width:100%;">' +
                  '<option value="Custom">Custom</option>' +
                  '<option value="Chest">Chest</option>' +
                  '<option value="Back">Back</option>' +
                  '<option value="Legs">Legs</option>' +
                  '<option value="Shoulders">Shoulders</option>' +
                  '<option value="Arms">Arms</option>' +
                  '<option value="Core">Core</option>' +
                '</select>' +
              '</div>' +
              '<div>' +
                '<label class="field-label">Default Rest</label>' +
                '<select id="libNewRest" style="width:100%;">' +
                  '<option value="45">45s</option>' +
                  '<option value="60" selected>60s</option>' +
                  '<option value="90">90s</option>' +
                  '<option value="120">2m</option>' +
                  '<option value="180">3m</option>' +
                '</select>' +
              '</div>' +
            '</div>' +
            '<button type="button" class="green" id="libSaveCustomBtn" style="width:100%;">Save &amp; Add to Workout</button>' +
          '</div>' +
          '<div class="lib-list" id="libExerciseList"></div>' +
        '</div>';

      document.body.appendChild(modal);

      document.getElementById('libCloseBtn').addEventListener('click', closeLibraryModal);
      modal.addEventListener('click', function(e) {
        if (e.target === modal) closeLibraryModal();
      });

      document.getElementById('libSearchInput').addEventListener('input', function(e) {
        searchQuery = e.target.value.trim().toLowerCase();
        renderLibraryList();
      });

      document.getElementById('libToggleCreateBtn').addEventListener('click', function() {
        createFormOpen = !createFormOpen;
        var form = document.getElementById('libCreateForm');
        form.classList.toggle('open', createFormOpen);
        if (createFormOpen) {
          var nameInput = document.getElementById('libNewName');
          nameInput.value = document.getElementById('libSearchInput').value.trim();
          nameInput.focus();
        }
      });

      document.getElementById('libSaveCustomBtn').addEventListener('click', handleCreateCustomExercise);

      document.getElementById('libAddBlankBtn').addEventListener('click', function() {
        applySelectedExercise('', 60);
        closeLibraryModal();
      });
    }

    if (!document.getElementById('editExerciseModal')) {
      var editModal = document.createElement('div');
      editModal.id = 'editExerciseModal';
      editModal.innerHTML =
        '<div class="edex-box" role="dialog" aria-modal="true" aria-labelledby="edexTitle">' +
          '<div class="edex-header">' +
            '<h3 id="edexTitle">Edit Exercise</h3>' +
            '<button type="button" class="sec sm" id="edexCloseBtn" aria-label="Close">&#10005;</button>' +
          '</div>' +
          '<div>' +
            '<label class="field-label" for="edexNameInput">Exercise Name</label>' +
            '<input type="text" id="edexNameInput" placeholder="Exercise Name" style="width:100%; font-weight:700;" />' +
          '</div>' +
          '<div class="edex-grid">' +
            '<div>' +
              '<label class="field-label" for="edexCatSelect">Muscle Group</label>' +
              '<select id="edexCatSelect" style="width:100%;">' +
                '<option value="Custom">Custom</option>' +
                '<option value="Chest">Chest</option>' +
                '<option value="Back">Back</option>' +
                '<option value="Legs">Legs</option>' +
                '<option value="Shoulders">Shoulders</option>' +
                '<option value="Arms">Arms</option>' +
                '<option value="Core">Core</option>' +
              '</select>' +
            '</div>' +
            '<div>' +
              '<label class="field-label" for="edexRestSelect">Default Rest</label>' +
              '<select id="edexRestSelect" style="width:100%;">' +
                '<option value="15">15s</option>' +
                '<option value="30">30s</option>' +
                '<option value="45">45s</option>' +
                '<option value="60">60s</option>' +
                '<option value="90">90s</option>' +
                '<option value="120">2m</option>' +
                '<option value="150">2m 30s</option>' +
                '<option value="180">3m</option>' +
                '<option value="240">4m</option>' +
                '<option value="300">5m</option>' +
              '</select>' +
            '</div>' +
          '</div>' +
          '<label class="edex-check-row" id="edexSyncHistoryWrap">' +
            '<input type="checkbox" id="edexSyncHistoryCheck" checked />' +
            '<span>Transfer existing PRs &amp; session history to new name</span>' +
          '</label>' +
          '<div class="edex-actions">' +
            '<button type="button" class="sec" id="edexSwapBtn">Swap from Library</button>' +
            '<button type="button" class="green" id="edexSaveBtn">Save Changes</button>' +
          '</div>' +
        '</div>';

      document.body.appendChild(editModal);

      document.getElementById('edexCloseBtn').addEventListener('click', closeEditExerciseModal);
      editModal.addEventListener('click', function(e) {
        if (e.target === editModal) closeEditExerciseModal();
      });

      document.getElementById('edexSaveBtn').addEventListener('click', saveEditedExerciseModal);
      document.getElementById('edexNameInput').addEventListener('keydown', function(e) {
        if (e.key === 'Enter') {
          e.preventDefault();
          saveEditedExerciseModal();
        }
      });

      document.getElementById('edexSwapBtn').addEventListener('click', function() {
        var idx = editingExIdx;
        var mode = editingExMode;
        closeEditExerciseModal();
        openLibraryModal(mode, idx);
      });
    }
  }

  function openEditExerciseModal(mode, exIdx) {
    if (typeof draftWorkout === 'undefined' || !draftWorkout || !draftWorkout.exercises[exIdx]) return;
    syncExistingWorkoutsIntoCustom();
    ensureModalExists();

    editingExMode = mode || 'active';
    editingExIdx = exIdx;
    var ex = draftWorkout.exercises[exIdx];
    var currentName = String(ex.name || '').trim();
    var currentKey = normalizeKey(currentName);

    var nameInput = document.getElementById('edexNameInput');
    var catSelect = document.getElementById('edexCatSelect');
    var restSelect = document.getElementById('edexRestSelect');
    var syncWrap = document.getElementById('edexSyncHistoryWrap');
    var syncCheck = document.getElementById('edexSyncHistoryCheck');

    nameInput.value = currentName;

    var matchedLib = getCombinedLibraryItems().find(function(item) {
      return normalizeKey(item.name) === currentKey;
    });
    catSelect.value = matchedLib ? matchedLib.category : guessCategory(currentName);
    restSelect.value = String(ex.restSec || 60);

    var hasHistory = Boolean(
      currentKey &&
      ((typeof prHistory !== 'undefined' && prHistory[currentKey]) ||
       (typeof exerciseSessionHistory !== 'undefined' && exerciseSessionHistory[currentKey]))
    );
    syncWrap.style.display = hasHistory ? 'flex' : 'none';
    syncCheck.checked = true;

    var modal = document.getElementById('editExerciseModal');
    modal.classList.add('active');
    setTimeout(function() {
      nameInput.focus();
      nameInput.select();
    }, 30);
  }

  function closeEditExerciseModal() {
    var modal = document.getElementById('editExerciseModal');
    if (modal) modal.classList.remove('active');
  }

  function migrateHistoryAndLibraryName(oldName, newName, newCategory, newRest, shouldMigrateHistory) {
    var oldKey = normalizeKey(oldName);
    var newKey = normalizeKey(newName);
    if (!newKey) return;

    var nameChanged = oldKey !== newKey;
    var existingIdx = customExercises.findIndex(function(c) {
      return (oldKey && normalizeKey(c.name) === oldKey) || normalizeKey(c.name) === newKey;
    });

    if (isBuiltinName(newName)) {
      // If renamed to a built-in exercise name, remove any old custom entry rather than tagging built-in as custom
      if (existingIdx !== -1) {
        customExercises.splice(existingIdx, 1);
        saveCustomExercises();
      }
    } else if (nameChanged || existingIdx !== -1) {
      if (existingIdx !== -1) {
        customExercises[existingIdx].name = newName;
        customExercises[existingIdx].category = newCategory || customExercises[existingIdx].category || 'Custom';
        customExercises[existingIdx].defaultRest = newRest || customExercises[existingIdx].defaultRest || 60;
        customExercises[existingIdx].isCustom = true;
      } else {
        customExercises.unshift({
          id: 'cust-' + Date.now(),
          name: newName,
          category: newCategory || 'Custom',
          defaultRest: newRest || 60,
          isCustom: true
        });
      }
      saveCustomExercises();
    }

    if (shouldMigrateHistory && oldKey && oldKey !== newKey) {
      if (typeof prHistory !== 'undefined' && prHistory[oldKey] && !prHistory[newKey]) {
        prHistory[newKey] = prHistory[oldKey];
        delete prHistory[oldKey];
        localStorage.setItem('user_pr_history', JSON.stringify(prHistory));
      }
      if (typeof baselinePRsForSession !== 'undefined' && baselinePRsForSession[oldKey] && !baselinePRsForSession[newKey]) {
        baselinePRsForSession[newKey] = baselinePRsForSession[oldKey];
        delete baselinePRsForSession[oldKey];
      }
      if (typeof exerciseSessionHistory !== 'undefined' && exerciseSessionHistory[oldKey] && !exerciseSessionHistory[newKey]) {
        exerciseSessionHistory[newKey] = exerciseSessionHistory[oldKey];
        delete exerciseSessionHistory[oldKey];
        localStorage.setItem('user_exercise_history', JSON.stringify(exerciseSessionHistory));
      }
    }
  }

  function saveEditedExerciseModal() {
    if (typeof draftWorkout === 'undefined' || !draftWorkout || editingExIdx === null || !draftWorkout.exercises[editingExIdx]) {
      closeEditExerciseModal();
      return;
    }

    var nameInput = document.getElementById('edexNameInput');
    var catSelect = document.getElementById('edexCatSelect');
    var restSelect = document.getElementById('edexRestSelect');
    var syncCheck = document.getElementById('edexSyncHistoryCheck');

    var newName = nameInput.value.trim();
    if (!newName) {
      alert('Please enter an exercise name.');
      return;
    }

    var ex = draftWorkout.exercises[editingExIdx];
    var oldName = String(ex.name || '').trim();
    var newRest = parseInt(restSelect.value, 10) || 60;
    var newCategory = catSelect.value || 'Custom';

    ex.name = newName;
    ex.restSec = newRest;

    migrateHistoryAndLibraryName(oldName, newName, newCategory, newRest, Boolean(syncCheck && syncCheck.checked));

    closeEditExerciseModal();
    if (typeof renderExercises === 'function') {
      renderExercises(editingExMode);
    }
  }

  function renderCategoryPills() {
    var bar = document.getElementById('libCategoryBar');
    if (!bar) return;
    bar.innerHTML = CATEGORIES.map(function(cat) {
      var cls = cat === activeCategory ? ' active' : '';
      return '<button type="button" class="lib-cat-pill' + cls + '" data-lib-cat="' + cat + '">' + cat + '</button>';
    }).join('');

    bar.querySelectorAll('[data-lib-cat]').forEach(function(btn) {
      btn.addEventListener('click', function() {
        activeCategory = btn.getAttribute('data-lib-cat');
        renderCategoryPills();
        renderLibraryList();
      });
    });
  }

  function getCombinedLibraryItems() {
    var seen = {};
    var combined = [];

    customExercises.forEach(function(c) {
      var key = normalizeKey(c.name);
      if (!key || seen[key] || isBuiltinName(c.name)) return;
      seen[key] = true;
      combined.push({
        id: c.id,
        name: c.name,
        category: c.category || 'Custom',
        defaultRest: c.defaultRest || 60,
        isCustom: true
      });
    });

    BUILTIN_EXERCISES.forEach(function(b) {
      var key = normalizeKey(b.name);
      if (seen[key]) return;
      seen[key] = true;
      combined.push({
        id: null,
        name: b.name,
        category: b.category,
        defaultRest: b.defaultRest || 60,
        isCustom: false
      });
    });

    return combined;
  }

  function getLastLoggedSetsForExercise(exName) {
    var key = normalizeKey(exName);
    var hist = JSON.parse(localStorage.getItem('user_exercise_history') || '{}');
    if (hist[key] && Array.isArray(hist[key]) && hist[key].length > 0) {
      var latestSets = hist[key][0].sets || [];
      if (latestSets.length > 0) {
        return latestSets.map(function(s) {
          return {
            lbs: s.lbs || '',
            reps: s.reps || '',
            prevLbs: s.lbs || '',
            prevReps: s.reps || '',
            done: false,
            isPR: false
          };
        });
      }
    }
    return [{ lbs: '', reps: '', prevLbs: '', prevReps: '', done: false, isPR: false }];
  }

  function applySelectedExercise(name, defaultRest) {
    if (typeof draftWorkout === 'undefined' || !draftWorkout) return;
    var restVal = parseInt(defaultRest, 10) || 60;

    if (swapTargetExIdx !== null && draftWorkout.exercises[swapTargetExIdx]) {
      var existingEx = draftWorkout.exercises[swapTargetExIdx];
      existingEx.name = name;
      existingEx.restSec = restVal;
      if (name) {
        existingEx.sets = getLastLoggedSetsForExercise(name);
      }
      swapTargetExIdx = null;
    } else {
      var sets = name ? getLastLoggedSetsForExercise(name) : [{ lbs: '', reps: '', done: false, isPR: false }];
      draftWorkout.exercises.push({
        name: name,
        restSec: restVal,
        note: '',
        noteOpen: false,
        sets: sets
      });
    }

    if (typeof renderExercises === 'function') {
      renderExercises(targetMode);
    }
  }

  function handleCreateCustomExercise() {
    var nameEl = document.getElementById('libNewName');
    var catEl = document.getElementById('libNewCat');
    var restEl = document.getElementById('libNewRest');

    var rawName = nameEl.value.trim();
    if (!rawName) {
      alert('Please enter an exercise name.');
      return;
    }

    var key = normalizeKey(rawName);
    var defaultRest = parseInt(restEl.value, 10) || 60;

    if (!isBuiltinName(rawName)) {
      var existingIdx = customExercises.findIndex(function(c) { return normalizeKey(c.name) === key; });
      var entry = {
        id: existingIdx !== -1 ? customExercises[existingIdx].id : ('cust-' + Date.now()),
        name: rawName,
        category: catEl.value || 'Custom',
        defaultRest: defaultRest,
        isCustom: true
      };

      if (existingIdx !== -1) {
        customExercises[existingIdx] = entry;
      } else {
        customExercises.unshift(entry);
      }
      saveCustomExercises();
    }

    applySelectedExercise(rawName, defaultRest);
    nameEl.value = '';
    createFormOpen = false;
    document.getElementById('libCreateForm').classList.remove('open');
    closeLibraryModal();
  }

  function renderLibraryList() {
    var listEl = document.getElementById('libExerciseList');
    if (!listEl) return;

    var items = getCombinedLibraryItems().filter(function(item) {
      var matchesSearch = !searchQuery || normalizeKey(item.name).indexOf(searchQuery) !== -1 || normalizeKey(item.category).indexOf(searchQuery) !== -1;
      if (!matchesSearch) return false;
      if (activeCategory === 'All') return true;
      if (activeCategory === 'Custom') return item.isCustom;
      return item.category === activeCategory;
    });

    if (items.length === 0) {
      listEl.innerHTML =
        '<div style="text-align:center; color:var(--muted); padding:28px 14px; background:var(--surface); border-radius:14px; border:1px dashed var(--border);">' +
          'No matching exercises found.<br/>Tap <strong>+ Create Custom Exercise</strong> above to add it.' +
        '</div>';
      return;
    }

    var dumbbellSvg = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 6.5v11"/><path d="M17.5 6.5v11"/><path d="M3 8.5v7"/><path d="M21 8.5v7"/><path d="M6.5 12h11"/></svg>';

    listEl.innerHTML = items.map(function(item, idx) {
      var key = normalizeKey(item.name);
      var addedThisVisit = Boolean(addedInCurrentVisit[key]);
      var customBadge = item.isCustom ? '<span class="lib-tag custom">Custom</span>' : '';
      var catBadge = item.category !== 'Custom' ? '<span class="lib-tag">' + escapeHtml(item.category) + '</span>' : '';
      var delBtn = item.isCustom
        ? '<button type="button" class="lib-del-btn" data-lib-del="' + escapeHtml(item.id) + '" title="Delete from Custom Library">&#10005;</button>'
        : '';

      return '<div class="lib-item' + (addedThisVisit ? ' is-added-visit' : '') + '" data-lib-idx="' + idx + '">' +
        '<div class="lib-item-icon">' + dumbbellSvg + '</div>' +
        '<div class="lib-item-main">' +
          '<div class="lib-item-title">' + escapeHtml(item.name) + '</div>' +
          '<div class="lib-item-meta">' + customBadge + catBadge + '</div>' +
        '</div>' +
        delBtn +
        '<button type="button" class="lib-add-btn' + (addedThisVisit ? ' added' : '') + '" data-lib-add="' + idx + '"' + (addedThisVisit ? ' disabled' : '') + '>' +
          (addedThisVisit ? '&#10003;' : '+') +
        '</button>' +
      '</div>';
    }).join('');

    listEl.querySelectorAll('.lib-item').forEach(function(row) {
      row.addEventListener('click', function(e) {
        var delBtn = e.target.closest('[data-lib-del]');
        if (delBtn) {
          e.stopPropagation();
          var delId = delBtn.getAttribute('data-lib-del');
          customExercises = customExercises.filter(function(c) { return String(c.id) !== String(delId); });
          saveCustomExercises();
          renderLibraryList();
          return;
        }

        var idx = parseInt(row.getAttribute('data-lib-idx'), 10);
        var chosen = items[idx];
        if (!chosen) return;

        var key = normalizeKey(chosen.name);
        if (addedInCurrentVisit[key]) return;

        var wasSwapping = swapTargetExIdx !== null;
        applySelectedExercise(chosen.name, chosen.defaultRest);
        if (wasSwapping) {
          closeLibraryModal();
        } else {
          addedInCurrentVisit[key] = true;
          renderLibraryList();
        }
      });
    });
  }

  function openLibraryModal(mode, replaceExIdx) {
    syncExistingWorkoutsIntoCustom();
    ensureModalExists();
    targetMode = mode || 'active';
    swapTargetExIdx = (typeof replaceExIdx === 'number' && !isNaN(replaceExIdx)) ? replaceExIdx : null;
    searchQuery = '';
    createFormOpen = false;
    addedInCurrentVisit = {};

    var titleEl = document.getElementById('libModalTitle');
    if (titleEl) {
      titleEl.textContent = swapTargetExIdx !== null ? 'Swap Exercise' : 'Exercise Library';
    }

    var searchInput = document.getElementById('libSearchInput');
    if (searchInput) searchInput.value = '';
    var createForm = document.getElementById('libCreateForm');
    if (createForm) createForm.classList.remove('open');

    renderCategoryPills();
    renderLibraryList();

    var modal = document.getElementById('exerciseLibraryModal');
    modal.classList.add('active');
  }

  function closeLibraryModal() {
    swapTargetExIdx = null;
    addedInCurrentVisit = {};
    var modal = document.getElementById('exerciseLibraryModal');
    if (modal) modal.classList.remove('active');
  }

  function interceptAddExerciseButtons() {
    var templateAddBtn = document.getElementById('templateAddExBtn');
    if (templateAddBtn) {
      var cloneT = templateAddBtn.cloneNode(true);
      templateAddBtn.parentNode.replaceChild(cloneT, templateAddBtn);
      cloneT.addEventListener('click', function() {
        openLibraryModal('template', null);
      });
    }

    var activeAddBtn = document.getElementById('activeAddExBtn');
    if (activeAddBtn) {
      var cloneA = activeAddBtn.cloneNode(true);
      activeAddBtn.parentNode.replaceChild(cloneA, activeAddBtn);
      cloneA.addEventListener('click', function() {
        openLibraryModal('active', null);
      });
    }
  }

  function interceptExerciseNameTaps() {
    document.addEventListener('click', function(e) {
      var nameInput = e.target.closest('input.ex-name-input[data-field="ex-name"]');
      if (!nameInput) return;

      e.preventDefault();
      e.stopPropagation();
      nameInput.blur();

      var exIdx = parseInt(nameInput.getAttribute('data-ex'), 10);
      var mode = nameInput.getAttribute('data-mode') || 'active';
      if (!isNaN(exIdx)) {
        openEditExerciseModal(mode, exIdx);
      }
    }, true);
  }

  function initExerciseLibrary() {
    syncExistingWorkoutsIntoCustom();
    ensureModalExists();
    interceptAddExerciseButtons();
    interceptExerciseNameTaps();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initExerciseLibrary);
  } else {
    initExerciseLibrary();
  }
})();
