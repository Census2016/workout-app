(function() {
  function getWeightLogs() {
    return JSON.parse(localStorage.getItem('user_weight_logs') || '[]');
  }

  function saveWeightLogs(logs) {
    localStorage.setItem('user_weight_logs', JSON.stringify(logs));
  }

  function getNavyProfile() {
    return JSON.parse(localStorage.getItem('user_navy_profile') || '{"sex":"male","height":"","neck":"","waist":"","hip":""}');
  }

  function saveNavyProfile(profile) {
    localStorage.setItem('user_navy_profile', JSON.stringify(profile));
  }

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
    var grid = document.getElementById('circumferenceGrid');
    if (!sexEl || !hipWrap || !grid) return;

    var isFemale = sexEl.value === 'female';
    hipWrap.style.display = isFemale ? 'block' : 'none';
    grid.style.gridTemplateColumns = isFemale ? '1fr 1fr 1fr' : '1fr 1fr';
  }

  function loadNavyProfileInputs() {
    var profile = getNavyProfile();
    var sexEl = document.getElementById('navySex');
    if (!sexEl) return;

    sexEl.value = profile.sex || 'male';
    document.getElementById('navyHeight').value = profile.height || '';
    document.getElementById('navyNeck').value = profile.neck || '';
    document.getElementById('navyWaist').value = profile.waist || '';
    document.getElementById('navyHip').value = profile.hip || '';
    toggleHipVisibility();
    updateNavyLivePreview();
  }

  function updateNavyLivePreview() {
    var sexEl = document.getElementById('navySex');
    if (!sexEl) return;

    var res = calculateNavyMetrics(
      sexEl.value,
      document.getElementById('navyHeight').value,
      document.getElementById('navyNeck').value,
      document.getElementById('navyWaist').value,
      document.getElementById('navyHip').value,
      document.getElementById('inputWeightLbs').value
    );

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

  function formatDelta(val, unit, invertGood) {
    if (val === null || isNaN(val) || Math.abs(val) < 0.05) {
      return { text: '0.0' + unit, cls: 'delta-neutral' };
    }
    var sign = val > 0 ? '+' : '';
    var isGood = invertGood ? (val < 0) : (val > 0);
    return {
      text: sign + val.toFixed(1) + unit,
      cls: isGood ? 'delta-good' : 'delta-bad'
    };
  }

  function renderSummaryCard() {
    var logs = getWeightLogs();
    var bfValEl = document.getElementById('sumBfVal');
    var bfDeltaEl = document.getElementById('sumBfDelta');
    var lbmValEl = document.getElementById('sumLbmVal');
    var lbmDeltaEl = document.getElementById('sumLbmDelta');
    var wtValEl = document.getElementById('sumWtVal');
    var wtDeltaEl = document.getElementById('sumWtDelta');

    if (!bfValEl || !lbmValEl || !wtValEl) return;

    if (logs.length === 0) {
      bfValEl.textContent = '-- %';
      bfDeltaEl.textContent = 'No data';
      bfDeltaEl.className = 'summary-delta delta-neutral';

      lbmValEl.textContent = '-- lbs';
      lbmDeltaEl.textContent = 'No data';
      lbmDeltaEl.className = 'summary-delta delta-neutral';

      wtValEl.textContent = '-- lbs';
      wtDeltaEl.textContent = 'No data';
      wtDeltaEl.className = 'summary-delta delta-neutral';
      return;
    }

    var latest = logs[0];
    var earliest = logs[logs.length - 1];

    // Weight
    wtValEl.textContent = latest.lbs.toFixed(1) + ' lbs';
    var wtDiff = logs.length > 1 ? (latest.lbs - earliest.lbs) : 0;
    var wtBadge = formatDelta(wtDiff, ' lbs', true);
    wtDeltaEl.textContent = wtBadge.text;
    wtDeltaEl.className = 'summary-delta ' + wtBadge.cls;

    // Body Fat %
    var bfLogs = logs.filter(function(item) { return typeof item.bf === 'number' && !isNaN(item.bf); });
    if (bfLogs.length > 0) {
      var latestBf = bfLogs[0].bf;
      var earliestBf = bfLogs[bfLogs.length - 1].bf;
      bfValEl.textContent = latestBf.toFixed(1) + '%';
      var bfDiff = bfLogs.length > 1 ? (latestBf - earliestBf) : 0;
      var bfBadge = formatDelta(bfDiff, '%', true);
      bfDeltaEl.textContent = bfBadge.text;
      bfDeltaEl.className = 'summary-delta ' + bfBadge.cls;
    } else {
      bfValEl.textContent = '-- %';
      bfDeltaEl.textContent = 'Add tape';
      bfDeltaEl.className = 'summary-delta delta-neutral';
    }

    // Lean Body Mass
    var lbmLogs = logs.filter(function(item) { return typeof item.lbmLbs === 'number' && !isNaN(item.lbmLbs); });
    if (lbmLogs.length > 0) {
      var latestLbm = lbmLogs[0].lbmLbs;
      var earliestLbm = lbmLogs[lbmLogs.length - 1].lbmLbs;
      lbmValEl.textContent = latestLbm.toFixed(1) + ' lbs';
      var lbmDiff = lbmLogs.length > 1 ? (latestLbm - earliestLbm) : 0;
      var lbmBadge = formatDelta(lbmDiff, ' lbs', false);
      lbmDeltaEl.textContent = lbmBadge.text;
      lbmDeltaEl.className = 'summary-delta ' + lbmBadge.cls;
    } else {
      lbmValEl.textContent = '-- lbs';
      lbmDeltaEl.textContent = 'Add tape';
      lbmDeltaEl.className = 'summary-delta delta-neutral';
    }
  }

  function renderWeightTable() {
    var tbody = document.getElementById('weightTableBody');
    if (!tbody) return;

    var logs = getWeightLogs();
    if (logs.length === 0) {
      tbody.innerHTML = '<tr><td colspan="5" style="color:var(--muted); padding:20px;">No entries logged yet. Tap <strong>+ Log Today\'s Measurements</strong> above to start.</td></tr>';
      return;
    }

    tbody.innerHTML = logs.map(function(entry) {
      var bfText = (typeof entry.bf === 'number' && !isNaN(entry.bf)) ? (entry.bf.toFixed(1) + '%') : '--';
      var lbmText = (typeof entry.lbmLbs === 'number' && !isNaN(entry.lbmLbs)) ? (entry.lbmLbs.toFixed(1) + ' lbs') : '--';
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
    renderSummaryCard();
    renderWeightTable();
  }

  function toggleCheckInDrawer(forceState) {
    var drawer = document.getElementById('checkInDrawer');
    var btn = document.getElementById('toggleCheckInBtn');
    if (!drawer || !btn) return;

    var isCurrentlyOpen = drawer.style.display === 'block';
    var nextOpen = typeof forceState === 'boolean' ? forceState : !isCurrentlyOpen;

    drawer.style.display = nextOpen ? 'block' : 'none';
    btn.textContent = nextOpen ? '− Hide Measurements' : "+ Log Today's Measurements";
  }

  function saveTodayWeight() {
    var lbsInput = document.getElementById('inputWeightLbs');
    var kgInput = document.getElementById('inputWeightKg');
    var lbsVal = parseFloat(lbsInput.value);
    var kgVal = parseFloat(kgInput.value);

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

    saveNavyProfile({ sex: sex, height: height, neck: neck, waist: waist, hip: hip });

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

    var logs = getWeightLogs();
    var existingIdx = logs.findIndex(function(item) { return item.isoDay === isoDay; });
    if (existingIdx !== -1) {
      logs[existingIdx] = snapshot;
    } else {
      logs.unshift(snapshot);
    }

    saveWeightLogs(logs);
    lbsInput.value = '';
    kgInput.value = '';
    updateNavyLivePreview();
    renderWeightScreen();
    toggleCheckInDrawer(false);
  }

  function exportBackup() {
    var payload = {
      app: 'WorkoutTracker',
      version: 3,
      exportedAt: new Date().toISOString(),
      workouts: JSON.parse(localStorage.getItem('user_workouts') || '[]'),
      prHistory: JSON.parse(localStorage.getItem('user_pr_history') || '{}'),
      weightLogs: getWeightLogs(),
      navyProfile: getNavyProfile()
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
        saveWeightLogs(Array.isArray(data.weightLogs) ? data.weightLogs : []);
        if (data.navyProfile) {
          saveNavyProfile(data.navyProfile);
        }
        alert('Backup restored successfully! Reloading app...');
        window.location.reload();
      } catch (err) {
        alert('Could not read the backup file.');
      }
      event.target.value = '';
    };
    reader.readAsText(file);
  }

  function openWeightTab() {
    document.querySelectorAll('.screen').forEach(function(s) { s.classList.remove('active'); });
    var weightScreen = document.getElementById('screen-weight');
    if (weightScreen) weightScreen.classList.add('active');

    var nav = document.getElementById('bottomNav');
    if (nav) nav.classList.add('active');

    var tabW = document.getElementById('navTabWorkouts');
    var tabB = document.getElementById('navTabWeight');
    if (tabW) tabW.classList.remove('active');
    if (tabB) tabB.classList.add('active');

    loadNavyProfileInputs();
    renderWeightScreen();
    window.scrollTo(0, 0);
  }

  function initBodyComp() {
    var navWeight = document.getElementById('navTabWeight');
    if (navWeight) {
      navWeight.addEventListener('click', openWeightTab);
    }

    var toggleBtn = document.getElementById('toggleCheckInBtn');
    if (toggleBtn) {
      toggleBtn.addEventListener('click', function() {
        toggleCheckInDrawer();
      });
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

    var lbsEl = document.getElementById('inputWeightLbs');
    var kgEl = document.getElementById('inputWeightKg');
    if (lbsEl && kgEl) {
      lbsEl.addEventListener('input', function(e) {
        var val = parseFloat(e.target.value);
        kgEl.value = (val && val > 0) ? (val / 2.20462).toFixed(1) : '';
        updateNavyLivePreview();
      });
      kgEl.addEventListener('input', function(e) {
        var val = parseFloat(e.target.value);
        lbsEl.value = (val && val > 0) ? (val * 2.20462).toFixed(1) : '';
        updateNavyLivePreview();
      });
    }

    var saveBtn = document.getElementById('saveWeightBtn');
    if (saveBtn) {
      saveBtn.addEventListener('click', saveTodayWeight);
    }

    var expBtn = document.getElementById('exportBackupBtn');
    if (expBtn) expBtn.addEventListener('click', exportBackup);

    var impBtn = document.getElementById('importBackupBtn');
    var impInput = document.getElementById('importFileInput');
    if (impBtn && impInput) {
      impBtn.addEventListener('click', function() { impInput.click(); });
      impInput.addEventListener('change', handleImportFile);
    }

    document.addEventListener('click', function(e) {
      var delBtn = e.target.closest('[data-bc-action="delete-weight"]');
      if (delBtn) {
        var id = delBtn.getAttribute('data-id');
        var updated = getWeightLogs().filter(function(item) { return item.id !== id; });
        saveWeightLogs(updated);
        renderWeightScreen();
      }
    });

    loadNavyProfileInputs();
    renderWeightScreen();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initBodyComp);
  } else {
    initBodyComp();
  }
})();
