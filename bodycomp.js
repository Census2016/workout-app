(function() {
  var weightLogs = JSON.parse(localStorage.getItem('user_weight_logs') || '[]');
  var savedProfile = JSON.parse(localStorage.getItem('user_navy_profile') || '{"sex":"male","height":"","neck":"","waist":"","hip":""}');

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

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

  function toggleHipVisibility() {
    var sexEl = document.getElementById('navySex');
    var hipWrap = document.getElementById('hipFieldWrap');
    var gridEl = document.getElementById('circumferenceGrid');
    if (!sexEl || !hipWrap || !gridEl) return;
    var isFemale = sexEl.value === 'female';
    hipWrap.style.display = isFemale ? 'block' : 'none';
    gridEl.style.gridTemplateColumns = isFemale ? '1fr 1fr 1fr' : '1fr 1fr';
  }

  function updateNavyLivePreview() {
    var sex = document.getElementById('navySex').value;
    var h = document.getElementById('navyHeight').value;
    var n = document.getElementById('navyNeck').value;
    var w = document.getElementById('navyWaist').value;
    var hp = document.getElementById('navyHip').value;
    var wtLbs = document.getElementById('inputWeightLbs').value;

    var res = calculateNavyMetrics(sex, h, n, w, hp, wtLbs);
    var bfEl = document.getElementById('previewBf');
    var lbmEl = document.getElementById('previewLbm');
    if (!bfEl || !lbmEl) return;

    if (!res) {
      bfEl.textContent = '-- %';
      lbmEl.textContent = '-- lbs';
    } else {
      bfEl.textContent = res.bf.toFixed(1) + '%';
      lbmEl.textContent = res.lbmLbs !== null ? (res.lbmLbs.toFixed(1) + ' lbs') : '-- lbs';
    }
  }

  function loadNavyProfileInputs() {
    var sexEl = document.getElementById('navySex');
    if (!sexEl) return;
    sexEl.value = savedProfile.sex || 'male';
    document.getElementById('navyHeight').value = savedProfile.height || '';
    document.getElementById('navyNeck').value = savedProfile.neck || '';
    document.getElementById('navyWaist').value = savedProfile.waist || '';
    document.getElementById('navyHip').value = savedProfile.hip || '';
    toggleHipVisibility();
    updateNavyLivePreview();
  }

  function formatDelta(diff, suffix) {
    if (diff === null || isNaN(diff) || Math.abs(diff) < 0.05) {
      return '0.0' + suffix;
    }
    var sign = diff > 0 ? '+' : '';
    return sign + diff.toFixed(1) + suffix;
  }

  function applyDeltaClass(el, diff, lowerIsBetter) {
    if (!el) return;
    el.classList.remove('good', 'warn');
    if (diff === null || isNaN(diff) || Math.abs(diff) < 0.05) return;
    if (lowerIsBetter) {
      el.classList.add(diff < 0 ? 'good' : 'warn');
    } else {
      el.classList.add(diff > 0 ? 'good' : 'warn');
    }
  }

  function renderSummaryCard() {
    var bfValEl = document.getElementById('statCurrentBf');
    var bfDeltaEl = document.getElementById('statDeltaBf');
    var lbmValEl = document.getElementById('statCurrentLbm');
    var lbmDeltaEl = document.getElementById('statDeltaLbm');
    var wtValEl = document.getElementById('statCurrentWeight');
    var wtDeltaEl = document.getElementById('statDeltaWeight');
    if (!bfValEl) return;

    if (weightLogs.length === 0) {
      bfValEl.textContent = '--%';
      bfDeltaEl.textContent = 'No data';
      lbmValEl.textContent = '--';
      lbmDeltaEl.textContent = 'No data';
      wtValEl.textContent = '--';
      wtDeltaEl.textContent = 'No data';
      applyDeltaClass(bfDeltaEl, null, true);
      applyDeltaClass(lbmDeltaEl, null, false);
      applyDeltaClass(wtDeltaEl, null, true);
      return;
    }

    var latest = weightLogs[0];
    var oldest = weightLogs[weightLogs.length - 1];

    // Weight
    wtValEl.innerHTML = latest.lbs.toFixed(1) + '<small>lbs</small>';
    var wtDiff = weightLogs.length > 1 ? (latest.lbs - oldest.lbs) : null;
    wtDeltaEl.textContent = wtDiff !== null ? formatDelta(wtDiff, ' lbs') : 'Baseline';
    applyDeltaClass(wtDeltaEl, wtDiff, true);

    // Body Fat %
    var bfLogs = weightLogs.filter(function(item) {
      return typeof item.bf === 'number' && !isNaN(item.bf);
    });
    if (bfLogs.length > 0) {
      var latestBf = bfLogs[0].bf;
      var oldestBf = bfLogs[bfLogs.length - 1].bf;
      bfValEl.textContent = latestBf.toFixed(1) + '%';
      var bfDiff = bfLogs.length > 1 ? (latestBf - oldestBf) : null;
      bfDeltaEl.textContent = bfDiff !== null ? formatDelta(bfDiff, '%') : 'Baseline';
      applyDeltaClass(bfDeltaEl, bfDiff, true);
    } else {
      bfValEl.textContent = '--%';
      bfDeltaEl.textContent = 'Add tape';
      applyDeltaClass(bfDeltaEl, null, true);
    }

    // Lean Body Mass
    var lbmLogs = weightLogs.filter(function(item) {
      return typeof item.lbmLbs === 'number' && !isNaN(item.lbmLbs);
    });
    if (lbmLogs.length > 0) {
      var latestLbm = lbmLogs[0].lbmLbs;
      var oldestLbm = lbmLogs[lbmLogs.length - 1].lbmLbs;
      lbmValEl.innerHTML = latestLbm.toFixed(1) + '<small>lbs</small>';
      var lbmDiff = lbmLogs.length > 1 ? (latestLbm - oldestLbm) : null;
      lbmDeltaEl.textContent = lbmDiff !== null ? formatDelta(lbmDiff, ' lbs') : 'Baseline';
      applyDeltaClass(lbmDeltaEl, lbmDiff, false);
    } else {
      lbmValEl.textContent = '--';
      lbmDeltaEl.textContent = 'Add tape';
      applyDeltaClass(lbmDeltaEl, null, false);
    }
  }

  function renderWeightTable() {
    var tbody = document.getElementById('weightTableBody');
    if (!tbody) return;
    if (weightLogs.length === 0) {
      tbody.innerHTML = '<tr><td colspan="5" style="color:var(--muted); padding:22px;">No entries logged yet. Tap <strong>+ Log Today\'s Measurements</strong> above to start.</td></tr>';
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
        '<td><button type="button" class="sec sm" data-bc-action="delete-weight" data-id="' + entry.id + '">✕</button></td>' +
      '</tr>';
    }).join('');
  }

  function renderWeightScreen() {
    weightLogs = JSON.parse(localStorage.getItem('user_weight_logs') || '[]');
    savedProfile = JSON.parse(localStorage.getItem('user_navy_profile') || '{"sex":"male","height":"","neck":"","waist":"","hip":""}');
    renderSummaryCard();
    renderWeightTable();
  }

  function openWeightTab() {
    document.querySelectorAll('.screen').forEach(function(s) { s.classList.remove('active'); });
    var weightScreen = document.getElementById('screen-weight');
    if (weightScreen) weightScreen.classList.add('active');

    var nav = document.getElementById('bottomNav');
    if (nav) nav.classList.add('active');

    var wTab = document.getElementById('navTabWorkouts');
    var bTab = document.getElementById('navTabWeight');
    if (wTab) wTab.classList.remove('active');
    if (bTab) bTab.classList.add('active');

    loadNavyProfileInputs();
    renderWeightScreen();
    window.scrollTo(0, 0);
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

    var drawer = document.getElementById('logDrawer');
    var toggleBtn = document.getElementById('toggleLogDrawerBtn');
    if (drawer && toggleBtn) {
      drawer.classList.remove('open');
      toggleBtn.textContent = "+ Log Today's Measurements";
    }
  }

  function exportBackup() {
    var payload = {
      app: 'WorkoutTracker',
      version: 3,
      exportedAt: new Date().toISOString(),
      workouts: JSON.parse(localStorage.getItem('user_workouts') || '[]'),
      prHistory: JSON.parse(localStorage.getItem('user_pr_history') || '{}'),
      weightLogs: JSON.parse(localStorage.getItem('user_weight_logs') || '[]'),
      navyProfile: JSON.parse(localStorage.getItem('user_navy_profile') || '{"sex":"male","height":"","neck":"","waist":"","hip":""}')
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
        localStorage.setItem('user_workouts', JSON.stringify(data.workouts));
        localStorage.setItem('user_pr_history', JSON.stringify(data.prHistory || {}));
        weightLogs = Array.isArray(data.weightLogs) ? data.weightLogs : [];
        localStorage.setItem('user_weight_logs', JSON.stringify(weightLogs));
        if (data.navyProfile) {
          savedProfile = data.navyProfile;
          localStorage.setItem('user_navy_profile', JSON.stringify(savedProfile));
          loadNavyProfileInputs();
        }
        renderWeightScreen();
        alert('Backup restored successfully! Reloading app...');
        window.location.reload();
      } catch (err) {
        alert('Could not read the backup file.');
      }
      event.target.value = '';
    };
    reader.readAsText(file);
  }

  function initBodyComp() {
    var navWeight = document.getElementById('navTabWeight');
    if (navWeight) {
      navWeight.addEventListener('click', openWeightTab);
    }

    var toggleBtn = document.getElementById('toggleLogDrawerBtn');
    var drawer = document.getElementById('logDrawer');
    if (toggleBtn && drawer) {
      toggleBtn.addEventListener('click', function() {
        var isOpen = drawer.classList.toggle('open');
        toggleBtn.textContent = isOpen ? 'Hide Measurement Form' : "+ Log Today's Measurements";
      });
    }

    var exportBtn = document.getElementById('exportBackupBtn');
    if (exportBtn) exportBtn.addEventListener('click', exportBackup);

    var importBtn = document.getElementById('importBackupBtn');
    var importInput = document.getElementById('importFileInput');
    if (importBtn && importInput) {
      importBtn.addEventListener('click', function() { importInput.click(); });
      importInput.addEventListener('change', handleImportFile);
    }

    var sexEl = document.getElementById('navySex');
    if (sexEl) {
      sexEl.addEventListener('change', function() {
        toggleHipVisibility();
        updateNavyLivePreview();
      });
    }

    ['navyHeight', 'navyNeck', 'navyWaist', 'navyHip'].forEach(function(id) {
      var el = document.getElementById(id);
      if (el) el.addEventListener('input', updateNavyLivePreview);
    });

    var lbsInput = document.getElementById('inputWeightLbs');
    var kgInput = document.getElementById('inputWeightKg');
    if (lbsInput && kgInput) {
      lbsInput.addEventListener('input', function(e) {
        var val = parseFloat(e.target.value);
        kgInput.value = (val && val > 0) ? (val / 2.20462).toFixed(1) : '';
        updateNavyLivePreview();
      });
      kgInput.addEventListener('input', function(e) {
        var val = parseFloat(e.target.value);
        lbsInput.value = (val && val > 0) ? (val * 2.20462).toFixed(1) : '';
        updateNavyLivePreview();
      });
    }

    var saveBtn = document.getElementById('saveWeightBtn');
    if (saveBtn) saveBtn.addEventListener('click', saveTodayWeight);

    document.addEventListener('click', function(e) {
      var delBtn = e.target.closest('[data-bc-action="delete-weight"]');
      if (delBtn) {
        var id = delBtn.getAttribute('data-id');
        weightLogs = weightLogs.filter(function(item) { return item.id !== id; });
        localStorage.setItem('user_weight_logs', JSON.stringify(weightLogs));
        renderWeightScreen();
      }
    });

    loadNavyProfileInputs();
    renderWeightScreen();
  }

  window.renderWeightScreen = renderWeightScreen;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initBodyComp);
  } else {
    initBodyComp();
  }
})();
