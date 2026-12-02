(function() {
  var weightLogs = JSON.parse(localStorage.getItem('user_weight_logs') || '[]');
  var savedProfile = JSON.parse(localStorage.getItem('user_navy_profile') || '{"sex":"male","height":"","neck":"","waist":"","hip":""}');
  var activeChartMetric = 'weight';
  var activeChartRange = 'ALL';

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

  function setSexSelection(sexVal) {
    var sexInput = document.getElementById('navySex');
    if (sexInput) sexInput.value = sexVal;

    document.querySelectorAll('.seg-btn[data-sex]').forEach(function(btn) {
      btn.classList.toggle('active', btn.getAttribute('data-sex') === sexVal);
    });

    var hipWrap = document.getElementById('hipFieldWrap');
    var grid = document.getElementById('circumferenceGrid');
    var isFemale = sexVal === 'female';
    if (hipWrap) hipWrap.style.display = isFemale ? 'block' : 'none';
    if (grid) grid.style.gridTemplateColumns = isFemale ? '1fr 1fr 1fr' : '1fr 1fr';
  }

  function loadNavyProfileInputs() {
    var sexVal = savedProfile.sex || 'male';
    setSexSelection(sexVal);
    var hEl = document.getElementById('navyHeight');
    var nEl = document.getElementById('navyNeck');
    var wEl = document.getElementById('navyWaist');
    var hpEl = document.getElementById('navyHip');
    if (hEl) hEl.value = savedProfile.height || '';
    if (nEl) nEl.value = savedProfile.neck || '';
    if (wEl) wEl.value = savedProfile.waist || '';
    if (hpEl) hpEl.value = savedProfile.hip || '';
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
    if (rounded === 0) return '0.0' + unit + ' (vs Last)';
    return (rounded > 0 ? '+' : '') + rounded.toFixed(1) + unit + ' (vs Last)';
  }

  function getComputedSeries() {
    // Chronological order (oldest -> newest)
    var chrono = weightLogs.slice().reverse();
    var lastKnownLbm = null;

    return chrono.map(function(entry) {
      var isMeasured = typeof entry.bf === 'number' && !isNaN(entry.bf);
      var bfVal = null;
      var lbmVal = null;

      if (isMeasured) {
        bfVal = entry.bf;
        lbmVal = typeof entry.lbmLbs === 'number' ? entry.lbmLbs : Math.round((entry.lbs * (1 - bfVal / 100)) * 10) / 10;
        lastKnownLbm = lbmVal;
      } else if (lastKnownLbm !== null && entry.lbs > 0) {
        var estBf = ((entry.lbs - lastKnownLbm) / entry.lbs) * 100;
        if (estBf >= 2 && estBf <= 70) {
          bfVal = Math.round(estBf * 10) / 10;
          lbmVal = lastKnownLbm;
        }
      }

      var shortDate = entry.date || '';
      if (shortDate.indexOf(',') !== -1) {
        shortDate = shortDate.split(',')[0];
      }

      return {
        id: entry.id,
        isoDay: entry.isoDay || '',
        date: entry.date || '',
        shortDate: shortDate,
        lbs: entry.lbs,
        kg: entry.kg,
        bf: bfVal,
        lbm: lbmVal,
        isMeasured: isMeasured
      };
    });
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
    var prev = weightLogs.length > 1 ? weightLogs[1] : null;

    // Weight
    wtValEl.textContent = latest.lbs.toFixed(1) + ' lbs';
    if (wtDeltaEl) {
      if (!prev) {
        wtDeltaEl.textContent = 'Baseline';
        wtDeltaEl.className = 'stat-delta neutral';
      } else {
        var wtDiff = latest.lbs - prev.lbs;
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
      var prevBf = bfEntries.length > 1 ? bfEntries[1].bf : null;
      bfValEl.textContent = latestBf.toFixed(1) + '%';
      if (bfDeltaEl) {
        if (prevBf === null) {
          bfDeltaEl.textContent = 'Baseline';
          bfDeltaEl.className = 'stat-delta neutral';
        } else {
          var bfDiff = latestBf - prevBf;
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
      var prevLbm = lbmEntries.length > 1 ? lbmEntries[1].lbmLbs : null;
      lbmValEl.textContent = latestLbm.toFixed(1) + ' lbs';
      if (lbmDeltaEl) {
        if (prevLbm === null) {
          lbmDeltaEl.textContent = 'Baseline';
          lbmDeltaEl.className = 'stat-delta neutral';
        } else {
          var lbmDiff = latestLbm - prevLbm;
          lbmDeltaEl.textContent = formatDelta(lbmDiff, ' lbs');
          lbmDeltaEl.className = 'stat-delta ' + (lbmDiff >= 0 ? 'good' : 'warn');
        }
      }
    }
  }

  function renderTrendChart() {
    var container = document.getElementById('weightChartContainer');
    if (!container) return;

    var series = getComputedSeries();
    if (activeChartRange !== 'ALL' && series.length > 0) {
      var daysMap = { '1W': 7, '1M': 30, '3M': 90 };
      var cutoffDays = daysMap[activeChartRange] || 9999;
      var now = new Date();
      var filtered = series.filter(function(pt) {
        if (!pt.isoDay) return true;
        var d = new Date(pt.isoDay + 'T00:00:00');
        var diffDays = (now - d) / (1000 * 60 * 60 * 24);
        return diffDays <= cutoffDays;
      });
      if (filtered.length > 0) series = filtered;
    }

    var points = series.map(function(pt) {
      var val = null;
      if (activeChartMetric === 'weight') val = pt.lbs;
      else if (activeChartMetric === 'bf') val = pt.bf;
      else if (activeChartMetric === 'lbm') val = pt.lbm;
      return { date: pt.shortDate, value: val };
    }).filter(function(pt) { return typeof pt.value === 'number' && !isNaN(pt.value); });

    if (points.length === 0) {
      container.innerHTML = '<div style="height:120px; display:flex; align-items:center; justify-content:center; color:var(--muted); font-size:0.85rem;">Log measurements to view trend graph</div>';
      return;
    }

    var unitSuffix = activeChartMetric === 'bf' ? '%' : ' lbs';
    var W = 360;
    var H = 126;
    var padX = 24;
    var padTop = 22;
    var padBottom = 22;

    if (points.length === 1) {
      var single = points[0];
      var midY = Math.round(H / 2);
      container.innerHTML =
        '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%; height:126px; overflow:visible;">' +
          '<defs>' +
            '<linearGradient id="bcAreaGrad" x1="0" y1="0" x2="0" y2="1">' +
              '<stop offset="0%" stop-color="#3b82f6" stop-opacity="0.32"/>' +
              '<stop offset="100%" stop-color="#3b82f6" stop-opacity="0.0"/>' +
            '</linearGradient>' +
          '</defs>' +
          '<polygon points="' + padX + ',' + midY + ' ' + (W - padX) + ',' + midY + ' ' + (W - padX) + ',' + (H - padBottom) + ' ' + padX + ',' + (H - padBottom) + '" fill="url(#bcAreaGrad)" />' +
          '<line x1="' + padX + '" y1="' + midY + '" x2="' + (W - padX) + '" y2="' + midY + '" stroke="#3b82f6" stroke-width="2" stroke-dasharray="4 4" opacity="0.65" />' +
          '<circle cx="' + (W / 2) + '" cy="' + midY + '" r="8" fill="#3b82f6" opacity="0.25" />' +
          '<circle cx="' + (W / 2) + '" cy="' + midY + '" r="4.5" fill="#ffffff" stroke="#3b82f6" stroke-width="2.5" />' +
          '<text x="' + (W / 2) + '" y="' + (midY - 12) + '" text-anchor="middle" fill="#f8fafc" font-size="11" font-weight="700">' + single.value.toFixed(1) + unitSuffix + ' (Baseline)</text>' +
          '<text x="' + (W / 2) + '" y="' + (H - 4) + '" text-anchor="middle" fill="#94a3b8" font-size="10">' + escapeHtml(single.date) + '</text>' +
        '</svg>';
      return;
    }

    var values = points.map(function(p) { return p.value; });
    var minVal = Math.min.apply(null, values);
    var maxVal = Math.max.apply(null, values);
    var span = maxVal - minVal;
    if (span === 0) {
      minVal -= 1;
      maxVal += 1;
      span = 2;
    } else {
      minVal -= span * 0.15;
      maxVal += span * 0.15;
      span = maxVal - minVal;
    }

    var coords = points.map(function(p, i) {
      var x = padX + (i / (points.length - 1)) * (W - padX * 2);
      var norm = (p.value - minVal) / span;
      var y = (H - padBottom) - norm * (H - padTop - padBottom);
      return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, value: p.value, date: p.date };
    });

    var linePath = coords.map(function(c, i) {
      return (i === 0 ? 'M ' : 'L ') + c.x + ' ' + c.y;
    }).join(' ');

    var areaPath = linePath +
      ' L ' + coords[coords.length - 1].x + ' ' + (H - padBottom) +
      ' L ' + coords[0].x + ' ' + (H - padBottom) + ' Z';

    var dotsHtml = coords.map(function(c, i) {
      var isLast = i === coords.length - 1;
      var glow = isLast ? '<circle cx="' + c.x + '" cy="' + c.y + '" r="8" fill="#3b82f6" opacity="0.3" />' : '';
      var fill = isLast ? '#ffffff' : '#3b82f6';
      var stroke = isLast ? '#3b82f6' : '#0f172a';
      var r = isLast ? 4.5 : 3.5;
      return glow + '<circle cx="' + c.x + '" cy="' + c.y + '" r="' + r + '" fill="' + fill + '" stroke="' + stroke + '" stroke-width="2" />';
    }).join('');

    var firstPt = coords[0];
    var lastPt = coords[coords.length - 1];

    container.innerHTML =
      '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%; height:126px; overflow:visible;">' +
        '<defs>' +
          '<linearGradient id="bcAreaGrad" x1="0" y1="0" x2="0" y2="1">' +
            '<stop offset="0%" stop-color="#3b82f6" stop-opacity="0.35"/>' +
            '<stop offset="100%" stop-color="#3b82f6" stop-opacity="0.0"/>' +
          '</linearGradient>' +
        '</defs>' +
        '<line x1="' + padX + '" y1="' + (H - padBottom) + '" x2="' + (W - padX) + '" y2="' + (H - padBottom) + '" stroke="#1e293b" stroke-width="1" />' +
        '<path d="' + areaPath + '" fill="url(#bcAreaGrad)" />' +
        '<path d="' + linePath + '" fill="none" stroke="#3b82f6" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" />' +
        dotsHtml +
        '<text x="' + firstPt.x + '" y="' + (H - 5) + '" text-anchor="start" fill="#94a3b8" font-size="10">' + escapeHtml(firstPt.date) + '</text>' +
        '<text x="' + lastPt.x + '" y="' + (H - 5) + '" text-anchor="end" fill="#94a3b8" font-size="10">' + escapeHtml(lastPt.date) + '</text>' +
        '<text x="' + lastPt.x + '" y="' + Math.max(12, lastPt.y - 10) + '" text-anchor="end" fill="#f8fafc" font-size="11" font-weight="700">' + lastPt.value.toFixed(1) + unitSuffix + '</text>' +
      '</svg>';
  }

  function renderHistoryList() {
    var listEl = document.getElementById('weightHistoryList') || document.getElementById('weightTableBody');
    if (!listEl) return;

    if (weightLogs.length === 0) {
      listEl.innerHTML = '<div style="text-align:center; color:var(--muted); padding:24px 16px; background:var(--card); border-radius:12px; border:1px dashed var(--border);">No entries logged yet. Tap <strong>+ Log Check-In</strong> above to record your first weigh-in.</div>';
      return;
    }

    var computedNewestFirst = getComputedSeries().reverse();

    listEl.innerHTML = computedNewestFirst.map(function(entry) {
      var bfDisplay = entry.bf !== null ? (entry.bf.toFixed(1) + '%') : '--';
      var lbmDisplay = entry.lbm !== null ? (entry.lbm.toFixed(1) + ' lbs') : '--';
      var badgeHtml = entry.isMeasured
        ? '<span class="hist-badge measured">Measured</span>'
        : '<span class="hist-badge est">Est.</span>';

      return '<div class="history-row-card">' +
        '<div class="hist-date">' + escapeHtml(entry.shortDate || entry.date) + '</div>' +
        '<div class="hist-wt">Weight: <strong>' + entry.lbs.toFixed(1) + '</strong> / ' + entry.kg.toFixed(1) + ' kg</div>' +
        '<div class="hist-comp">' +
          '<div>BF%: <strong>' + bfDisplay + '</strong></div>' +
          '<div style="color:var(--muted); font-size:0.78rem;">Lean: ' + lbmDisplay + '</div>' +
        '</div>' +
        '<div class="hist-actions">' +
          badgeHtml +
          '<button type="button" class="hist-del-btn" title="Delete Entry" data-bc-action="delete-weight" data-id="' + entry.id + '">🗑</button>' +
        '</div>' +
      '</div>';
    }).join('');
  }

  function renderWeightScreen() {
    weightLogs = JSON.parse(localStorage.getItem('user_weight_logs') || '[]');
    renderSummaryCard();
    renderTrendChart();
    renderHistoryList();
  }

  function toggleCheckInDrawer(forceState) {
    var drawer = document.getElementById('checkInDrawer');
    var btn = document.getElementById('toggleCheckInBtn');
    if (!drawer || !btn) return;
    var shouldOpen = typeof forceState === 'boolean' ? forceState : (drawer.style.display === 'none' || drawer.style.display === '');
    drawer.style.display = shouldOpen ? 'block' : 'none';
    btn.textContent = shouldOpen ? '− Hide Check-In' : '+ Log Check-In';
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
      var sexBtn = e.target.closest('.seg-btn[data-sex]');
      if (sexBtn) {
        setSexSelection(sexBtn.getAttribute('data-sex'));
        updateNavyLivePreview();
        return;
      }

      var metricTab = e.target.closest('[data-chart-metric]');
      if (metricTab) {
        activeChartMetric = metricTab.getAttribute('data-chart-metric');
        document.querySelectorAll('[data-chart-metric]').forEach(function(el) {
          el.classList.toggle('active', el.getAttribute('data-chart-metric') === activeChartMetric);
        });
        renderTrendChart();
        return;
      }

      var rangeTab = e.target.closest('[data-chart-range]');
      if (rangeTab) {
        activeChartRange = rangeTab.getAttribute('data-chart-range');
        document.querySelectorAll('[data-chart-range]').forEach(function(el) {
          el.classList.toggle('active', el.getAttribute('data-chart-range') === activeChartRange);
        });
        renderTrendChart();
        return;
      }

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

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initBodyComp);
  } else {
    initBodyComp();
  }
})();
