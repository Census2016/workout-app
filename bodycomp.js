(function() {
  var weightLogs = JSON.parse(localStorage.getItem('user_weight_logs') || '[]');
  var savedProfile = JSON.parse(localStorage.getItem('user_navy_profile') || '{"sex":"male","height":"","neck":"","waist":"","hip":""}');

  var activeChartMetric = 'weight'; // 'weight' | 'bf' | 'lbm'
  var activeChartRange = 'ALL';     // '1W' | '1M' | '3M' | 'ALL'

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

  function getSelectedSex() {
    var hiddenInput = document.getElementById('navySex');
    if (hiddenInput) return hiddenInput.value || 'male';
    var activeBtn = document.querySelector('#sexToggleGroup .seg-btn.active');
    return activeBtn ? activeBtn.getAttribute('data-sex') : 'male';
  }

  function setSelectedSex(sexVal) {
    var normalized = sexVal === 'female' ? 'female' : 'male';
    var hiddenInput = document.getElementById('navySex');
    if (hiddenInput) hiddenInput.value = normalized;

    document.querySelectorAll('#sexToggleGroup .seg-btn').forEach(function(btn) {
      btn.classList.toggle('active', btn.getAttribute('data-sex') === normalized);
    });

    toggleHipVisibility();
    updateNavyLivePreview();
  }

  function toggleHipVisibility() {
    var hipWrap = document.getElementById('hipFieldWrap');
    var grid = document.getElementById('circumferenceGrid');
    if (!hipWrap || !grid) return;
    var isFemale = getSelectedSex() === 'female';
    hipWrap.style.display = isFemale ? 'block' : 'none';
    grid.style.gridTemplateColumns = isFemale ? '1fr 1fr 1fr' : '1fr 1fr';
  }

  function loadNavyProfileInputs() {
    setSelectedSex(savedProfile.sex || 'male');
    var hEl = document.getElementById('navyHeight');
    var nEl = document.getElementById('navyNeck');
    var wEl = document.getElementById('navyWaist');
    var hpEl = document.getElementById('navyHip');
    if (hEl) hEl.value = savedProfile.height || '';
    if (nEl) nEl.value = savedProfile.neck || '';
    if (wEl) wEl.value = savedProfile.waist || '';
    if (hpEl) hpEl.value = savedProfile.hip || '';
    toggleHipVisibility();
    updateNavyLivePreview();
  }

  function updateNavyLivePreview() {
    var previewBf = document.getElementById('previewBf');
    var previewLbm = document.getElementById('previewLbm');
    if (!previewBf || !previewLbm) return;

    var res = calculateNavyMetrics(
      getSelectedSex(),
      document.getElementById('navyHeight').value,
      document.getElementById('navyNeck').value,
      document.getElementById('navyWaist').value,
      document.getElementById('navyHip').value,
      document.getElementById('inputWeightLbs').value
    );

    if (!res) {
      previewBf.textContent = '--%';
      previewLbm.textContent = '-- lbs';
    } else {
      previewBf.textContent = res.bf.toFixed(1) + '%';
      previewLbm.textContent = res.lbmLbs !== null ? (res.lbmLbs.toFixed(1) + ' lbs') : '-- lbs';
    }
  }

  function formatDeltaVsLast(diff, unit) {
    if (diff === null || isNaN(diff)) return 'No change';
    var rounded = Math.round(diff * 10) / 10;
    if (rounded === 0) return '0.0' + unit + ' (vs Last)';
    return (rounded > 0 ? '+' : '') + rounded.toFixed(1) + unit + ' (vs Last)';
  }

  function getEnrichedLogs() {
    return weightLogs.map(function(entry, idx) {
      var isMeasured = typeof entry.bf === 'number' && !isNaN(entry.bf);
      var effectiveBf = isMeasured ? entry.bf : null;
      var effectiveLbm = (typeof entry.lbmLbs === 'number' && !isNaN(entry.lbmLbs)) ? entry.lbmLbs : null;

      if (!isMeasured) {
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
            effectiveBf = Math.round(estBf * 10) / 10;
            effectiveLbm = Math.round(prevLbm * 10) / 10;
          }
        }
      }

      return {
        raw: entry,
        id: entry.id,
        isoDay: entry.isoDay || '',
        date: entry.date,
        lbs: entry.lbs,
        kg: entry.kg,
        isMeasured: isMeasured,
        bf: effectiveBf,
        lbmLbs: effectiveLbm
      };
    });
  }

  function renderSummaryCards() {
    var bfValEl = document.getElementById('statBfVal');
    var bfDeltaEl = document.getElementById('statBfDelta');
    var lbmValEl = document.getElementById('statLbmVal');
    var lbmDeltaEl = document.getElementById('statLbmDelta');
    var wtValEl = document.getElementById('statWtVal');
    var wtDeltaEl = document.getElementById('statWtDelta');

    if (!bfValEl || !lbmValEl || !wtValEl) return;

    var enriched = getEnrichedLogs();

    if (enriched.length === 0) {
      wtValEl.textContent = '-- lbs';
      bfValEl.textContent = '--%';
      lbmValEl.textContent = '-- lbs';
      if (wtDeltaEl) { wtDeltaEl.textContent = 'No logs'; wtDeltaEl.className = 'bc-delta neutral'; }
      if (bfDeltaEl) { bfDeltaEl.textContent = 'No logs'; bfDeltaEl.className = 'bc-delta neutral'; }
      if (lbmDeltaEl) { lbmDeltaEl.textContent = 'No logs'; lbmDeltaEl.className = 'bc-delta neutral'; }
      return;
    }

    // Weight (compare latest vs previous entry)
    var latestWt = enriched[0].lbs;
    wtValEl.textContent = latestWt.toFixed(1) + ' lbs';
    if (wtDeltaEl) {
      if (enriched.length < 2) {
        wtDeltaEl.textContent = 'Baseline';
        wtDeltaEl.className = 'bc-delta neutral';
      } else {
        var wtDiff = latestWt - enriched[1].lbs;
        wtDeltaEl.textContent = formatDeltaVsLast(wtDiff, ' lbs');
        wtDeltaEl.className = 'bc-delta ' + (wtDiff <= 0 ? 'good' : 'warn');
      }
    }

    // Body Fat % (compare latest valid vs previous valid)
    var bfList = enriched.filter(function(item) { return typeof item.bf === 'number' && !isNaN(item.bf); });
    if (bfList.length === 0) {
      bfValEl.textContent = '--%';
      if (bfDeltaEl) { bfDeltaEl.textContent = 'Need tape'; bfDeltaEl.className = 'bc-delta neutral'; }
    } else {
      bfValEl.textContent = bfList[0].bf.toFixed(1) + '%';
      if (bfDeltaEl) {
        if (bfList.length < 2) {
          bfDeltaEl.textContent = 'Baseline';
          bfDeltaEl.className = 'bc-delta neutral';
        } else {
          var bfDiff = bfList[0].bf - bfList[1].bf;
          bfDeltaEl.textContent = formatDeltaVsLast(bfDiff, '%');
          bfDeltaEl.className = 'bc-delta ' + (bfDiff <= 0 ? 'good' : 'warn');
        }
      }
    }

    // Lean Mass (compare latest valid vs previous valid)
    var lbmList = enriched.filter(function(item) { return typeof item.lbmLbs === 'number' && !isNaN(item.lbmLbs); });
    if (lbmList.length === 0) {
      lbmValEl.textContent = '-- lbs';
      if (lbmDeltaEl) { lbmDeltaEl.textContent = 'Need tape'; lbmDeltaEl.className = 'bc-delta neutral'; }
    } else {
      lbmValEl.textContent = lbmList[0].lbmLbs.toFixed(1) + ' lbs';
      if (lbmDeltaEl) {
        if (lbmList.length < 2) {
          lbmDeltaEl.textContent = 'Baseline';
          lbmDeltaEl.className = 'bc-delta neutral';
        } else {
          var lbmDiff = lbmList[0].lbmLbs - lbmList[1].lbmLbs;
          lbmDeltaEl.textContent = formatDeltaVsLast(lbmDiff, ' lbs');
          lbmDeltaEl.className = 'bc-delta ' + (lbmDiff >= 0 ? 'good' : 'warn');
        }
      }
    }
  }

  function filterLogsByRange(chronologicalLogs, range) {
    if (range === 'ALL' || chronologicalLogs.length === 0) return chronologicalLogs;

    var daysMap = { '1W': 7, '1M': 30, '3M': 90 };
    var days = daysMap[range] || 3650;
    var cutoff = new Date();
    cutoff.setHours(0, 0, 0, 0);
    cutoff.setDate(cutoff.getDate() - days);

    var filtered = chronologicalLogs.filter(function(item) {
      if (item.isoDay) {
        var parts = item.isoDay.split('-');
        if (parts.length === 3) {
          var d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
          return d >= cutoff;
        }
      }
      var parsed = new Date(item.date);
      return !isNaN(parsed.getTime()) ? parsed >= cutoff : true;
    });

    return filtered.length > 0 ? filtered : chronologicalLogs.slice(-2);
  }

  function buildSmoothSvgPath(points) {
    if (points.length === 0) return '';
    if (points.length === 1) return 'M ' + points[0].x.toFixed(1) + ' ' + points[0].y.toFixed(1);

    var d = 'M ' + points[0].x.toFixed(1) + ' ' + points[0].y.toFixed(1);
    for (var i = 0; i < points.length - 1; i++) {
      var p0 = points[i === 0 ? i : i - 1];
      var p1 = points[i];
      var p2 = points[i + 1];
      var p3 = points[i + 2 < points.length ? i + 2 : i + 1];

      var cp1x = p1.x + (p2.x - p0.x) / 6;
      var cp1y = p1.y + (p2.y - p0.y) / 6;
      var cp2x = p2.x - (p3.x - p1.x) / 6;
      var cp2y = p2.y - (p3.y - p1.y) / 6;

      d += ' C ' + cp1x.toFixed(1) + ' ' + cp1y.toFixed(1) + ', ' + cp2x.toFixed(1) + ' ' + cp2y.toFixed(1) + ', ' + p2.x.toFixed(1) + ' ' + p2.y.toFixed(1);
    }
    return d;
  }

  function renderTrendChart() {
    var wrap = document.getElementById('bcChartWrap');
    if (!wrap) return;

    document.querySelectorAll('#chartMetricTabs .chart-tab').forEach(function(btn) {
      btn.classList.toggle('active', btn.getAttribute('data-metric') === activeChartMetric);
    });
    document.querySelectorAll('#chartRangeTabs .range-pill').forEach(function(btn) {
      btn.classList.toggle('active', btn.getAttribute('data-range') === activeChartRange);
    });

    var enriched = getEnrichedLogs().slice().reverse(); // oldest -> newest
    var scoped = filterLogsByRange(enriched, activeChartRange);

    var series = [];
    scoped.forEach(function(item) {
      var val = null;
      if (activeChartMetric === 'weight') val = item.lbs;
      else if (activeChartMetric === 'bf') val = item.bf;
      else if (activeChartMetric === 'lbm') val = item.lbmLbs;

      if (typeof val === 'number' && !isNaN(val)) {
        series.push({ date: item.date, val: val });
      }
    });

    if (series.length === 0) {
      var emptyMsg = activeChartMetric === 'weight'
        ? 'Log your first weigh-in to see your trend curve.'
        : 'Add neck & waist measurements in a check-in to unlock this trend.';
      wrap.innerHTML = '<div class="bc-chart-empty">' + emptyMsg + '</div>';
      return;
    }

    var W = 560;
    var H = 148;
    var padX = 24;
    var padTop = 24;
    var padBottom = 22;
    var plotW = W - padX * 2;
    var plotH = H - padTop - padBottom;

    var vals = series.map(function(s) { return s.val; });
    var minVal = Math.min.apply(null, vals);
    var maxVal = Math.max.apply(null, vals);
    var span = maxVal - minVal;
    if (span < 0.5) {
      minVal -= 1;
      maxVal += 1;
      span = maxVal - minVal;
    } else {
      minVal -= span * 0.15;
      maxVal += span * 0.15;
      span = maxVal - minVal;
    }

    var points = series.map(function(pt, idx) {
      var x = series.length === 1
        ? W / 2
        : padX + (idx / (series.length - 1)) * plotW;
      var normY = (pt.val - minVal) / span;
      var y = padTop + plotH - (normY * plotH);
      return { x: x, y: y, val: pt.val, date: pt.date };
    });

    var linePath = buildSmoothSvgPath(points);
    var areaPath = '';
    if (points.length > 1) {
      var firstPt = points[0];
      var lastPt = points[points.length - 1];
      areaPath = linePath + ' L ' + lastPt.x.toFixed(1) + ' ' + H + ' L ' + firstPt.x.toFixed(1) + ' ' + H + ' Z';
    }

    var unitSuffix = activeChartMetric === 'bf' ? '%' : ' lbs';

    var gridLines =
      '<line x1="' + padX + '" y1="' + padTop + '" x2="' + (W - padX) + '" y2="' + padTop + '" stroke="rgba(255,255,255,0.06)" stroke-dasharray="4 4" />' +
      '<line x1="' + padX + '" y1="' + (padTop + plotH / 2) + '" x2="' + (W - padX) + '" y2="' + (padTop + plotH / 2) + '" stroke="rgba(255,255,255,0.06)" stroke-dasharray="4 4" />' +
      '<line x1="' + padX + '" y1="' + (padTop + plotH) + '" x2="' + (W - padX) + '" y2="' + (padTop + plotH) + '" stroke="rgba(255,255,255,0.06)" stroke-dasharray="4 4" />';

    var dotsHtml = points.map(function(pt, idx) {
      var isLast = idx === points.length - 1;
      var glow = isLast
        ? '<circle cx="' + pt.x.toFixed(1) + '" cy="' + pt.y.toFixed(1) + '" r="10" fill="rgba(59,130,246,0.28)" />'
        : '';
      var r = isLast ? '4.8' : '3.6';
      var fill = isLast ? '#ffffff' : '#3b82f6';
      var stroke = isLast ? '#3b82f6' : '#0f172a';
      var label = isLast
        ? '<text x="' + pt.x.toFixed(1) + '" y="' + Math.max(13, pt.y - 11).toFixed(1) + '" text-anchor="middle" fill="#e2e8f0" font-size="11" font-weight="700">' + pt.val.toFixed(1) + unitSuffix + '</text>'
        : '';
      return glow +
        '<circle cx="' + pt.x.toFixed(1) + '" cy="' + pt.y.toFixed(1) + '" r="' + r + '" fill="' + fill + '" stroke="' + stroke + '" stroke-width="2">' +
          '<title>' + escapeHtml(pt.date) + ': ' + pt.val.toFixed(1) + unitSuffix + '</title>' +
        '</circle>' + label;
    }).join('');

    var svgHtml =
      '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" class="bc-trend-svg">' +
        '<defs>' +
          '<linearGradient id="bcAreaGrad" x1="0" y1="0" x2="0" y2="1">' +
            '<stop offset="0%" stop-color="#3b82f6" stop-opacity="0.34" />' +
            '<stop offset="100%" stop-color="#3b82f6" stop-opacity="0.0" />' +
          '</linearGradient>' +
        '</defs>' +
        gridLines +
        (areaPath ? '<path d="' + areaPath + '" fill="url(#bcAreaGrad)" />' : '') +
        (points.length > 1 ? '<path d="' + linePath + '" fill="none" stroke="#3b82f6" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" />' : '') +
        dotsHtml +
      '</svg>';

    wrap.innerHTML = svgHtml;
  }

  function formatShortDate(dateStr) {
    if (!dateStr) return '';
    var parts = dateStr.split(',');
    return parts[0].trim();
  }

  function renderHistoryList() {
    var listEl = document.getElementById('bcHistoryList');
    if (!listEl) return;

    var enriched = getEnrichedLogs();
    if (enriched.length === 0) {
      listEl.innerHTML = '<div class="bc-empty-history">No check-ins logged yet. Tap <strong>+ Log Check-In</strong> above to record your first entry.</div>';
      return;
    }

    var trashSvg = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>';

    listEl.innerHTML = enriched.map(function(item) {
      var shortDate = formatShortDate(item.date);
      var bfText = typeof item.bf === 'number' ? ('BF%: ' + item.bf.toFixed(1) + '%') : 'BF%: --';
      var leanText = typeof item.lbmLbs === 'number' ? ('Lean: ' + item.lbmLbs.toFixed(1) + ' lbs') : 'Lean: --';

      var badgeHtml = '';
      if (item.isMeasured) {
        badgeHtml = '<span class="bc-badge measured">Measured</span>';
      } else if (typeof item.bf === 'number') {
        badgeHtml = '<span class="bc-badge est">Est.</span>';
      } else {
        badgeHtml = '<span class="bc-badge scale">Scale</span>';
      }

      return '<div class="bc-history-row">' +
        '<div class="bc-hist-date">' + escapeHtml(shortDate) + '</div>' +
        '<div class="bc-hist-wt">Weight: <strong>' + item.lbs.toFixed(1) + '</strong> / ' + item.kg.toFixed(1) + ' kg</div>' +
        '<div class="bc-hist-comp">' +
          '<div>' + bfText + '</div>' +
          '<div class="bc-hist-lean">' + leanText + '</div>' +
        '</div>' +
        '<div class="bc-hist-actions">' +
          badgeHtml +
          '<button type="button" class="bc-del-btn" title="Delete Entry" data-bc-action="delete-weight" data-id="' + item.id + '">' + trashSvg + '</button>' +
        '</div>' +
      '</div>';
    }).join('');
  }

  function renderWeightScreen() {
    weightLogs = JSON.parse(localStorage.getItem('user_weight_logs') || '[]');
    renderSummaryCards();
    renderTrendChart();
    renderHistoryList();
  }

  function toggleCheckInDrawer(forceState) {
    var drawer = document.getElementById('checkInDrawer');
    var btn = document.getElementById('toggleCheckInBtn');
    if (!drawer || !btn) return;
    var shouldOpen = typeof forceState === 'boolean' ? forceState : (drawer.style.display === 'none' || drawer.style.display === '');
    drawer.style.display = shouldOpen ? 'block' : 'none';
    btn.textContent = shouldOpen ? '− Close Check-In' : '+ Log Check-In';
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

    var sex = getSelectedSex();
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
      version: 4,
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

    var sexGroup = document.getElementById('sexToggleGroup');
    if (sexGroup) {
      sexGroup.addEventListener('click', function(e) {
        var btn = e.target.closest('[data-sex]');
        if (!btn) return;
        setSelectedSex(btn.getAttribute('data-sex'));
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

    var metricTabs = document.getElementById('chartMetricTabs');
    if (metricTabs) {
      metricTabs.addEventListener('click', function(e) {
        var btn = e.target.closest('[data-metric]');
        if (!btn) return;
        activeChartMetric = btn.getAttribute('data-metric');
        renderTrendChart();
      });
    }

    var rangeTabs = document.getElementById('chartRangeTabs');
    if (rangeTabs) {
      rangeTabs.addEventListener('click', function(e) {
        var btn = e.target.closest('[data-range]');
        if (!btn) return;
        activeChartRange = btn.getAttribute('data-range');
        renderTrendChart();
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
