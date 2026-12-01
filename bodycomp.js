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
    var grid = document.getElementById('circumferenceGrid');
    if (!sexEl || !hipWrap || !grid) return;
    var isFemale = sexEl.value === 'female';
    hipWrap.style.display = isFemale ? 'block' : 'none';
    grid.style.gridTemplateColumns = isFemale ? '1fr 1fr 1fr' : '1fr 1fr';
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
    var bfOut = document.getElementById('previewBf');
    var lbmOut = document.getElementById('previewLbm');
    if (!res) {
      if (bfOut) bfOut.textContent = '-- %';
      if (lbmOut) lbmOut.textContent = '-- lbs';
    } else {
      if (bfOut) bfOut.textContent = res.bf.toFixed(1) + '%';
      if (lbmOut) lbmOut.textContent = res.lbmLbs !== null ? (res.lbmLbs.toFixed(1) + ' lbs') : '-- lbs';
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

  function setDeltaBadge(el, diff, unit, lowerIsBetter) {
    if (!el) return;
    if (diff === null || isNaN(diff) || Math.abs(diff) < 0.05) {
      el.textContent = '0.0' + unit;
      el.className = 'stat-delta neutral';
      return;
    }
    var sign = diff > 0 ? '+' : '';
    el.textContent = sign + diff.toFixed(1) + unit;
    var isGood = lowerIsBetter ? (diff < 0) : (diff > 0);
    el.className = 'stat-delta ' + (isGood ? 'good' : 'warn');
  }

  function renderSummaryCard() {
    var latestBfEl = document.getElementById('statLatestBf');
    var latestLbmEl = document.getElementById('statLatestLbm');
    var latestWtEl = document.getElementById('statLatestWt');
    var deltaBfEl = document.getElementById('statDeltaBf');
    var deltaLbmEl = document.getElementById('statDeltaLbm');
    var deltaWtEl = document.getElementById('statDeltaWt');

    if (!latestBfEl) return;

    if (weightLogs.length === 0) {
      latestBfEl.textContent = '--%';
      latestLbmEl.textContent = '-- lbs';
      latestWtEl.textContent = '-- lbs';
      if (deltaBfEl) { deltaBfEl.textContent = '--'; deltaBfEl.className = 'stat-delta neutral'; }
      if (deltaLbmEl) { deltaLbmEl.textContent = '--'; deltaLbmEl.className = 'stat-delta neutral'; }
      if (deltaWtEl) { deltaWtEl.textContent = '--'; deltaWtEl.className = 'stat-delta neutral'; }
      return;
    }

    var latest = weightLogs[0];
    var oldest = weightLogs[weightLogs.length - 1];

    latestWtEl.textContent = latest.lbs.toFixed(1) + ' lbs';
    setDeltaBadge(deltaWtEl, latest.lbs - oldest.lbs, ' lbs', true);

    if (typeof latest.bf === 'number') {
      latestBfEl.textContent = latest.bf.toFixed(1) + '%';
      var oldestWithBf = null;
      for (var i = weightLogs.length - 1; i >= 0; i--) {
        if (typeof weightLogs[i].bf === 'number') {
          oldestWithBf = weightLogs[i];
          break;
        }
      }
      setDeltaBadge(deltaBfEl, oldestWithBf ? (latest.bf - oldestWithBf.bf) : 0, '%', true);
    } else {
      latestBfEl.textContent = '--%';
      deltaBfEl.textContent = '--';
      deltaBfEl.className = 'stat-delta neutral';
    }

    if (typeof latest.lbmLbs === 'number') {
      latestLbmEl.textContent = latest.lbmLbs.toFixed(1) + ' lbs';
      var oldestWithLbm = null;
      for (var j = weightLogs.length - 1; j >= 0; j--) {
        if (typeof weightLogs[j].lbmLbs === 'number') {
          oldestWithLbm = weightLogs[j];
          break;
        }
      }
      setDeltaBadge(deltaLbmEl, oldestWithLbm ? (latest.lbmLbs - oldestWithLbm.lbmLbs) : 0, ' lbs', false);
    } else {
      latestLbmEl.textContent = '-- lbs';
      deltaLbmEl.textContent = '--';
      deltaLbmEl.className = 'stat-delta neutral';
    }
  }

  function renderWeightTable() {
    var tbody = document.getElementById('weightTableBody');
    if (!tbody) return;
    if (weightLogs.length === 0) {
      tbody.innerHTML = '<tr><td colspan="5" style="color:var(--muted); padding:20px;">No entries logged yet. Tap <strong>+ Log Today\'s Measurements</strong> above to add your first check-in.</td></tr>';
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
        '<td><button type="button" class="sec sm" data-weight-action="delete" data-id="' + entry.id + '">✕</button></td>' +
      '</tr>';
    }).join('');
  }

  function renderWeightScreen() {
    weightLogs = JSON.parse(localStorage.getItem('user_weight_logs') || '[]');
    renderSummaryCard();
    renderWeightTable();
  }

  function toggleMeasurementDrawer(forceState) {
    var drawer = document.getElementById('measurementDrawer');
    var btn = document.getElementById('toggleDrawerBtn');
    if (!drawer || !btn) return;

    var isCurrentlyOpen = drawer.style.display === 'block' || drawer.classList.contains('open');
    var shouldOpen = typeof forceState === 'boolean' ? forceState : !isCurrentlyOpen;

    if (shouldOpen) {
      drawer.style.display = 'block';
      drawer.classList.add('open');
      btn.textContent = '− Hide Measurements';
    } else {
      drawer.style.display = 'none';
      drawer.classList.remove('open');
      btn.textContent = "+ Log Today's Measurements";
    }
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
    toggleMeasurementDrawer(false);
  }

  function exportBackup() {
    var payload = {
      app: 'WorkoutTracker',
      version: 3,
      exportedAt: new Date().toISOString(),
      workouts: JSON.parse(localStorage.getItem('user_workouts') || '[]'),
      prHistory: JSON.parse(localStorage.getItem('user_pr_history') || '{}'),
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
      navWeight.addEventListener('click', function() {
        document.querySelectorAll('.screen').forEach(function(s) { s.classList.remove('active'); });
        var weightScreen = document.getElementById('screen-weight');
        if (weightScreen) weightScreen.classList.add('active');
        var nav = document.getElementById('bottomNav');
        if (nav) nav.classList.add('active');
        var tabW = document.getElementById('navTabWorkouts');
        if (tabW) tabW.classList.remove('active');
        navWeight.classList.add('active');
        renderWeightScreen();
        window.scrollTo(0, 0);
      });
    }

    var toggleBtn = document.getElementById('toggleDrawerBtn');
    if (toggleBtn) {
      toggleBtn.addEventListener('click', function() {
        toggleMeasurementDrawer();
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

    var lbsInput = document.getElementById('inputWeightLbs');
    var kgInput = document.getElementById('inputWeightKg');
    if (lbsInput) {
      lbsInput.addEventListener('input', function(e) {
        var val = parseFloat(e.target.value);
        if (kgInput) kgInput.value = (val && val > 0) ? (val / 2.20462).toFixed(1) : '';
        updateNavyLivePreview();
      });
    }
    if (kgInput) {
      kgInput.addEventListener('input', function(e) {
        var val = parseFloat(e.target.value);
        if (lbsInput) lbsInput.value = (val && val > 0) ? (val * 2.20462).toFixed(1) : '';
        updateNavyLivePreview();
      });
    }

    var saveBtn = document.getElementById('saveWeightBtn');
    if (saveBtn) saveBtn.addEventListener('click', saveTodayWeight);

    var exportBtn = document.getElementById('exportBackupBtn');
    if (exportBtn) exportBtn.addEventListener('click', exportBackup);

    var importBtn = document.getElementById('importBackupBtn');
    var importFile = document.getElementById('importFileInput');
    if (importBtn && importFile) {
      importBtn.addEventListener('click', function() { importFile.click(); });
      importFile.addEventListener('change', handleImportFile);
    }

    document.addEventListener('click', function(e) {
      var delBtn = e.target.closest('[data-weight-action="delete"]');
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

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initBodyComp);
  } else {
    initBodyComp();
  }
})();
