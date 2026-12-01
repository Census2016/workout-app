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

  function renderBfChart() {
    var container = document.getElementById('bfChartContainer');
    if (!container) return;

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
    if (!tbody) return;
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

  function renderWeightScreen() {
    renderBfChart();
    renderWeightTable();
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

  function exportBackup() {
    var currentWorkouts = JSON.parse(localStorage.getItem('user_workouts') || '[]');
    var currentPRs = JSON.parse(localStorage.getItem('user_pr_history') || '{}');
    var payload = {
      app: 'WorkoutTracker',
      version: 2,
      exportedAt: new Date().toISOString(),
      workouts: currentWorkouts,
      prHistory: currentPRs,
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
    var file = event.target.files && event.target.files[0];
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
        alert('Backup restored successfully! Reloading app...');
        window.location.reload();
      } catch (err) {
        alert('Could not read the backup file.');
      }
      event.target.value = '';
    };
    reader.readAsText(file);
  }

  function switchToWeightTab() {
    document.querySelectorAll('.screen').forEach(function(s) { s.classList.remove('active'); });
    var weightScreen = document.getElementById('screen-weight');
    if (weightScreen) weightScreen.classList.add('active');

    var nav = document.getElementById('bottomNav');
    if (nav) nav.classList.add('active');

    var tabW = document.getElementById('navTabWorkouts');
    var tabB = document.getElementById('navTabWeight');
    if (tabW) tabW.classList.remove('active');
    if (tabB) tabB.classList.add('active');

    renderWeightScreen();
    window.scrollTo(0, 0);
  }

  function initBodyComp() {
    var navTabWeight = document.getElementById('navTabWeight');
    if (navTabWeight) {
      navTabWeight.addEventListener('click', switchToWeightTab);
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
    if (saveBtn) saveBtn.addEventListener('click', saveTodayWeight);

    document.addEventListener('click', function(e) {
      var delBtn = e.target.closest('[data-action="delete-weight"]');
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
