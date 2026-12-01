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

  function updateNavyLivePreview() {
    var sexEl = document.getElementById('navySex');
    var previewBf = document.getElementById('previewBf');
    var previewLbm = document.getElementById('previewLbm');
    if (!sexEl || !previewBf || !previewLbm) return;

    var res = calculateNavyMetrics(
      sexEl.value,
      document.getElementById('navyHeight').value,
      document.getElementById('navyNeck').value,
      document.getElementById('navyWaist').value,
      document.getElementById('navyHip').value,
      document.getElementById('inputWeightLbs').value
    );

    if (!res) {
      previewBf.textContent = '-- %';
      previewLbm.textContent = '-- lbs';
    } else {
      previewBf.textContent = res.bf.toFixed(1) + '%';
      previewLbm.textContent = res.lbmLbs !== null ? (res.lbmLbs.toFixed(1) + ' lbs') : '-- lbs';
    }
  }

  function formatDelta(diff, unit) {
    if (diff === null || isNaN(diff)) return 'No change';
    var rounded = Math.round(diff * 10) / 10;
    if (rounded === 0) return '0.0' + unit;
    return (rounded > 0 ? '+' : '') + rounded.toFixed(1) + unit;
  }

  function renderSummaryCard() {
    var bfValEl = document.getElementById('statBfVal');
    var bfDeltaEl = document.getElementById('statBfDelta');
    var lbmValEl = document.getElementById('statLbmVal');
    var lbmDeltaEl = document.getElementById('statLbmDelta');
    var wtValEl = document.getElementById('statWtVal');
    var wtDeltaEl = document.getElementById('statWtDelta');

    if (!bfValEl || !lbmValEl || !wtValEl) return;

    if (weightLogs.length === 0) {
      bfValEl.textContent = '--%';
      lbmValEl.textContent = '-- lbs';
      wtValEl.textContent = '-- lbs';
      if (bfDeltaEl) { bfDeltaEl.textContent = 'Start'; bfDeltaEl.className = 'stat-delta neutral'; }
      if (lbmDeltaEl) { lbmDeltaEl.textContent = 'Start'; lbmDeltaEl.className = 'stat-delta neutral'; }
      if (wtDeltaEl) { wtDeltaEl.textContent = 'Start'; wtDeltaEl.className = 'stat-delta neutral'; }
      return;
    }

    var latest = weightLogs[0];
    var oldest = weightLogs[weightLogs.length - 1];

    // Weight
    wtValEl.textContent = latest.lbs.toFixed(1) + ' lbs';
    if (wtDeltaEl) {
      if (weightLogs.length === 1) {
        wtDeltaEl.textContent = 'Baseline';
        wtDeltaEl.className = 'stat-delta neutral';
      } else {
        var wtDiff = latest.lbs - oldest.lbs;
        wtDeltaEl.textContent = formatDelta(wtDiff, ' lbs');
        wtDeltaEl.className = 'stat-delta ' + (wtDiff <= 0 ? 'good' : 'warn');
      }
    }

    // Body Fat %
    var bfEntries = weightLogs.filter(function(item) { return typeof item.bf === 'number' && !isNaN(item.bf); });
    if (bfEntries.length === 0) {
      bfValEl.textContent = '--%';
      if (bfDeltaEl) { bfDeltaEl.textContent = 'Need tape'; bfDeltaEl.className = 'stat-delta neutral'; }
    } else {
      var latestBf = bfEntries[0].bf;
      var oldestBf = bfEntries[bfEntries.length - 1].bf;
      bfValEl.textContent = latestBf.toFixed(1) + '%';
      if (bfDeltaEl) {
        if (bfEntries.length === 1) {
          bfDeltaEl.textContent = 'Baseline';
          bfDeltaEl.className = 'stat-delta neutral';
        } else {
          var bfDiff = latestBf - oldestBf;
          bfDeltaEl.textContent = formatDelta(bfDiff, '%');
          bfDeltaEl.className = 'stat-delta ' + (bfDiff <= 0 ? 'good' : 'warn');
        }
      }
    }

    // Lean Mass
    var lbmEntries = weightLogs.filter(function(item) { return typeof item.lbmLbs === 'number' && !isNaN(item.lbmLbs); });
    if (lbmEntries.length === 0) {
      lbmValEl.textContent = '-- lbs';
      if (lbmDeltaEl) { lbmDeltaEl.textContent = 'Need tape'; lbmDeltaEl.className = 'stat-delta neutral'; }
    } else {
      var latestLbm = lbmEntries[0].lbmLbs;
      var oldestLbm = lbmEntries[lbmEntries.length - 1].lbmLbs;
      lbmValEl.textContent = latestLbm.toFixed(1) + ' lbs';
      if (lbmDeltaEl) {
        if (lbmEntries.length === 1) {
          lbmDeltaEl.textContent = 'Baseline';
          lbmDeltaEl.className = 'stat-delta neutral';
        } else {
          var lbmDiff = latestLbm - oldestLbm;
          lbmDeltaEl.textContent = formatDelta(lbmDiff, ' lbs');
          lbmDeltaEl.className = 'stat-delta ' + (lbmDiff >= 0 ? 'good' : 'warn');
        }
      }
    }
  }

  function renderWeightTable() {
    var tbody = document.getElementById('weightTableBody');
    if (!tbody) return;
    if (weightLogs.length === 0) {
      tbody.innerHTML = '<tr><td colspan="5" style="color:var(--muted); padding:20px;">No entries logged yet.</td></tr>';
      return;
    }

    tbody.innerHTML = weightLogs.map(function(entry, idx) {
      var bfCellHtml = '';
      if (typeof entry.bf === 'number' && !isNaN(entry.bf)) {
        bfCellHtml = '<td style="color:var(--green); font-weight:700;">' + entry.bf.toFixed(1) + '%</td>';
      } else {
        var prevLbm = null;
        for (var j = idx + 1; j < weightLogs.length; j++) {
          if (typeof weightLogs[j].lbmLbs === 'number' && !isNaN(weightLogs[j].lbmLbs)) {
            prevLbm = weightLogs[j].lbmLbs;
            break;
          }
        }

        if (prevLbm !== null && entry.lbs > 0) {
          var estBf = ((entry.lbs - prevLbm) / entry.lbs) * 100;
          if (estBf >= 2 && estBf <= 70) {
            bfCellHtml = '<td style="color:#9ca3af; font-style:italic;" title="Estimated from previous Lean Mass">' + estBf.toFixed(1) + '%</td>';
          } else {
            bfCellHtml = '<td></td>';
          }
        } else {
          bfCellHtml = '<td></td>';
        }
      }

      var lbmText = (typeof entry.lbmLbs === 'number') ? (entry.lbmLbs.toFixed(1) + ' lbs') : '--';
      return '<tr>' +
        '<td style="font-weight:600; font-size:0.82rem;">' + escapeHtml(entry.date) + '</td>' +
        '<td>' + entry.lbs.toFixed(1) + ' lbs<br/><span style="color:var(--muted); font-size:0.75rem;">' + entry.kg.toFixed(1) + ' kg</span></td>' +
        bfCellHtml +
        '<td style="font-weight:600;">' + lbmText + '</td>' +
        '<td><button type="button" class="sec sm" data-bc-action="delete-weight" data-id="' + entry.id + '">✕</button></td>' +
      '</tr>';
    }).join('');
  }

  function renderWeightScreen() {
    weightLogs = JSON.parse(localStorage.getItem('user_weight_logs') || '[]');
    renderSummaryCard();
    renderWeightTable();
  }

  function toggleCheckInDrawer(forceState) {
    var drawer = document.getElementById('checkInDrawer');
    var btn = document.getElementById('toggleCheckInBtn');
    if (!drawer || !btn) return;
    var shouldOpen = typeof forceState === 'boolean' ? forceState : (drawer.style.display === 'none' || drawer.style.display === '');
    drawer.style.display = shouldOpen ? 'block' : 'none';
    btn.textContent = shouldOpen ? '− Hide Measurements' : '+ Log Today\'s Measurements';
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

    savedProfile = { sex: sex, height: height, neck: neck, waist: waist, hip: hip };
    localStorage.setItem('user_navy_profile', JSON.stringify(savedProfile));

    var navy = calculateNavyMetrics(sex, height, neck, waist, hip, finalLbs);

    var now = new Date();
    var dateStr = now.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
    var isoDay = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');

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
        alert('Backup restored! Reloading app...');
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
    var tabWorkouts = document.getElementById('navTabWorkouts');
    var tabWeight = document.getElementById('navTabWeight');
    if (tabWorkouts) tabWorkouts.classList.remove('active');
    if (tabWeight) tabWeight.classList.add('active');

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
    if (lbsEl) {
      lbsEl.addEventListener('input', function(e) {
        var val = parseFloat(e.target.value);
        if (kgEl) kgEl.value = (val && val > 0) ? (val / 2.20462).toFixed(1) : '';
        updateNavyLivePreview();
      });
    }
    if (kgEl) {
      kgEl.addEventListener('input', function(e) {
        var val = parseFloat(e.target.value);
        if (lbsEl) lbsEl.value = (val && val > 0) ? (val * 2.20462).toFixed(1) : '';
        updateNavyLivePreview();
      });
    }

    var saveBtn = document.getElementById('saveWeightBtn');
    if (saveBtn) {
      saveBtn.addEventListener('click', saveTodayWeight);
    }

    var exportBtn = document.getElementById('exportBackupBtn');
    if (exportBtn) {
      exportBtn.addEventListener('click', exportBackup);
    }

    var importBtn = document.getElementById('importBackupBtn');
    var importInput = document.getElementById('importFileInput');
    if (importBtn && importInput) {
      importBtn.addEventListener('click', function() { importInput.click(); });
      importInput.addEventListener('change', handleImportFile);
    }

    document.addEventListener('click', function(e) {
      var btn = e.target.closest('[data-bc-action="delete-weight"]');
      if (!btn) return;
      var id = btn.getAttribute('data-id');
      weightLogs = weightLogs.filter(function(item) { return item.id !== id; });
      localStorage.setItem('user_weight_logs', JSON.stringify(weightLogs));
      renderWeightScreen();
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
