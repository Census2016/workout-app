(function() {
  var weightLogs = JSON.parse(localStorage.getItem('user_weight_logs') || '[]');
  var savedProfile = JSON.parse(localStorage.getItem('user_navy_profile') || '{"sex":"male","height":"","neck":"","waist":"","hip":""}');
  var activeMetric = 'weight';
  var activeRange = 'ALL';
  var editingLogId = null;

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

  function formatDisplayDate(isoDay) {
    if (!isoDay) return '';
    var parts = String(isoDay).split('-');
    if (parts.length !== 3) return isoDay;
    var d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
    if (isNaN(d.getTime())) return isoDay;
    return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  }

  function sortLogsDescending() {
    weightLogs.sort(function(a, b) {
      var da = a.isoDay || '';
      var db = b.isoDay || '';
      if (da !== db) return db.localeCompare(da);
      return String(b.id || '').localeCompare(String(a.id || ''));
    });
  }

  function enrichLogsWithEstimates(logs) {
    var measuredIndices = [];
    logs.forEach(function(item, idx) {
      if (typeof item.bf === 'number' && !isNaN(item.bf) && typeof item.lbmLbs === 'number' && !isNaN(item.lbmLbs)) {
        measuredIndices.push(idx);
      }
    });

    return logs.map(function(entry, idx) {
      var isMeasured = typeof entry.bf === 'number' && !isNaN(entry.bf);
      if (isMeasured) {
        return {
          entry: entry,
          isMeasured: true,
          displayBf: entry.bf,
          displayLbmLbs: typeof entry.lbmLbs === 'number' ? entry.lbmLbs : null
        };
      }

      var nearestLbm = null;
      var bestDist = Infinity;
      measuredIndices.forEach(function(mIdx) {
        var dist = Math.abs(mIdx - idx);
        if (dist < bestDist) {
          bestDist = dist;
          nearestLbm = logs[mIdx].lbmLbs;
        }
      });

      var estBf = null;
      if (nearestLbm !== null && entry.lbs > 0) {
        var calc = ((entry.lbs - nearestLbm) / entry.lbs) * 100;
        if (calc >= 2 && calc <= 70) {
          estBf = Math.round(calc * 10) / 10;
        }
      }

      return {
        entry: entry,
        isMeasured: false,
        displayBf: estBf,
        displayLbmLbs: estBf !== null ? Math.round(nearestLbm * 10) / 10 : null
      };
    });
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

  function syncSexSegmentButtons(sexVal) {
    var buttons = document.querySelectorAll('#sexSegment .seg-btn, [data-sex]');
    buttons.forEach(function(btn) {
      btn.classList.toggle('active', btn.getAttribute('data-sex') === sexVal);
    });
  }

  function loadNavyProfileInputs() {
    var sexEl = document.getElementById('navySex');
    if (!sexEl) return;
    var sexVal = savedProfile.sex || 'male';
    sexEl.value = sexVal;
    syncSexSegmentButtons(sexVal);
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
    var prev = weightLogs.length > 1 ? weightLogs[1] : null;

    wtValEl.textContent = latest.lbs.toFixed(1) + ' lbs';
    if (wtDeltaEl) {
      if (!prev) {
        wtDeltaEl.textContent = 'Baseline';
        wtDeltaEl.className = 'stat-delta neutral';
      } else {
        var wtDiff = latest.lbs - prev.lbs;
        wtDeltaEl.textContent = formatDelta(wtDiff, ' lbs') + ' (vs Last)';
        wtDeltaEl.className = 'stat-delta ' + (wtDiff <= 0 ? 'good' : 'warn');
      }
    }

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
          bfDeltaEl.textContent = formatDelta(bfDiff, '%') + ' (vs Last)';
          bfDeltaEl.className = 'stat-delta ' + (bfDiff <= 0 ? 'good' : 'warn');
        }
      }
    }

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
          lbmDeltaEl.textContent = formatDelta(lbmDiff, ' lbs') + ' (vs Last)';
          lbmDeltaEl.className = 'stat-delta ' + (lbmDiff >= 0 ? 'good' : 'warn');
        }
      }
    }
  }

  function filterLogsByRange(logs) {
    if (activeRange === 'ALL' || activeRange === 'all' || logs.length === 0) return logs.slice();
    var days = (activeRange === '1W' || activeRange === '7') ? 7 : ((activeRange === '1M' || activeRange === '30') ? 30 : 90);
    var cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - days);
    var cutoffIso = cutoff.getFullYear() + '-' + String(cutoff.getMonth() + 1).padStart(2, '0') + '-' + String(cutoff.getDate()).padStart(2, '0');
    var filtered = logs.filter(function(item) {
      return !item.isoDay || item.isoDay >= cutoffIso;
    });
    return filtered.length > 0 ? filtered : logs.slice();
  }

  function renderTrendChart() {
    var container = document.getElementById('weightChartContainer');
    if (!container) return;

    var enriched = enrichLogsWithEstimates(weightLogs);
    var scoped = filterLogsByRange(enriched.map(function(e) {
      return Object.assign({}, e.entry, { _bf: e.displayBf, _lbm: e.displayLbmLbs });
    }));

    var points = scoped.slice().reverse().map(function(item) {
      var val = null;
      if (activeMetric === 'weight') val = item.lbs;
      else if (activeMetric === 'bf') val = item._bf;
      else if (activeMetric === 'lbm') val = item._lbm;
      return { date: item.date, val: val };
    }).filter(function(p) { return typeof p.val === 'number' && !isNaN(p.val); });

    if (points.length === 0) {
      container.innerHTML = '<div class="chart-empty-msg">Log a measurement to view your ' +
        (activeMetric === 'weight' ? 'weight' : (activeMetric === 'bf' ? 'body fat %' : 'lean mass')) +
        ' trend.</div>';
      return;
    }

    var unit = activeMetric === 'bf' ? '%' : ' lbs';
    var w = 360;
    var h = 135;
    var padX = 24;
    var padTop = 26;
    var padBot = 24;

    if (points.length === 1) {
      var p0 = points[0];
      var cx = w / 2;
      var cy = h / 2;
      container.innerHTML =
        '<svg viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none" style="width:100%; height:135px; display:block;">' +
          '<line x1="' + padX + '" y1="' + cy + '" x2="' + (w - padX) + '" y2="' + cy + '" stroke="rgba(59,130,246,0.25)" stroke-width="1.5" stroke-dasharray="4 4" />' +
          '<circle cx="' + cx + '" cy="' + cy + '" r="8" fill="rgba(59,130,246,0.22)" />' +
          '<circle cx="' + cx + '" cy="' + cy + '" r="4.5" fill="#60a5fa" stroke="#ffffff" stroke-width="1.5" />' +
          '<text x="' + cx + '" y="' + (cy - 14) + '" text-anchor="middle" fill="#f8fafc" font-size="11" font-weight="700">' + p0.val.toFixed(1) + unit + '</text>' +
          '<text x="' + cx + '" y="' + (h - 4) + '" text-anchor="middle" fill="#64748b" font-size="10">' + escapeHtml(p0.date) + '</text>' +
        '</svg>';
      return;
    }

    var vals = points.map(function(p) { return p.val; });
    var minVal = Math.min.apply(null, vals);
    var maxVal = Math.max.apply(null, vals);
    var span = maxVal - minVal;
    if (span === 0) span = 1;

    var coords = points.map(function(p, idx) {
      var x = padX + (idx / (points.length - 1)) * (w - padX * 2);
      var norm = (p.val - minVal) / span;
      var y = (h - padBot) - norm * (h - padTop - padBot);
      return { x: x, y: y, val: p.val, date: p.date };
    });

    var linePath = coords.map(function(c, i) {
      return (i === 0 ? 'M ' : 'L ') + c.x.toFixed(1) + ' ' + c.y.toFixed(1);
    }).join(' ');

    var areaPath = linePath +
      ' L ' + coords[coords.length - 1].x.toFixed(1) + ' ' + (h - padBot) +
      ' L ' + coords[0].x.toFixed(1) + ' ' + (h - padBot) + ' Z';

    var dotsHtml = coords.map(function(c, i) {
      var isLast = i === coords.length - 1;
      if (isLast) {
        return '<circle cx="' + c.x.toFixed(1) + '" cy="' + c.y.toFixed(1) + '" r="8" fill="rgba(59,130,246,0.25)" />' +
               '<circle cx="' + c.x.toFixed(1) + '" cy="' + c.y.toFixed(1) + '" r="4.5" fill="#60a5fa" stroke="#ffffff" stroke-width="1.5" />' +
               '<text x="' + Math.min(w - 30, Math.max(30, c.x)).toFixed(1) + '" y="' + Math.max(13, c.y - 11).toFixed(1) + '" text-anchor="middle" fill="#f8fafc" font-size="10.5" font-weight="700">' + c.val.toFixed(1) + unit + '</text>';
      }
      return '<circle cx="' + c.x.toFixed(1) + '" cy="' + c.y.toFixed(1) + '" r="3" fill="#3b82f6" />';
    }).join('');

    var firstDate = escapeHtml(coords[0].date);
    var lastDate = escapeHtml(coords[coords.length - 1].date);

    container.innerHTML =
      '<svg viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none" style="width:100%; height:135px; display:block;">' +
        '<defs>' +
          '<linearGradient id="bcChartGrad" x1="0" y1="0" x2="0" y2="1">' +
            '<stop offset="0%" stop-color="#3b82f6" stop-opacity="0.38" />' +
            '<stop offset="100%" stop-color="#3b82f6" stop-opacity="0.0" />' +
          '</linearGradient>' +
        '</defs>' +
        '<path d="' + areaPath + '" fill="url(#bcChartGrad)" />' +
        '<path d="' + linePath + '" fill="none" stroke="#3b82f6" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" />' +
        dotsHtml +
        '<text x="' + padX + '" y="' + (h - 4) + '" text-anchor="start" fill="#64748b" font-size="10">' + firstDate + '</text>' +
        '<text x="' + (w - padX) + '" y="' + (h - 4) + '" text-anchor="end" fill="#64748b" font-size="10">' + lastDate + '</text>' +
      '</svg>';
  }

  function renderWeightHistoryList() {
    var listEl = document.getElementById('weightHistoryList');
    if (!listEl) return;

    if (weightLogs.length === 0) {
      listEl.innerHTML = '<div style="text-align:center; color:var(--muted); padding:24px 16px; background:var(--card); border-radius:14px; border:1px dashed var(--border);">No entries logged yet.<br/>Tap <strong>+ Log Check-In</strong> above to record your first weigh-in.</div>';
      return;
    }

    var enriched = enrichLogsWithEstimates(weightLogs);

    listEl.innerHTML = enriched.map(function(item) {
      var entry = item.entry;
      var bfText = item.displayBf !== null ? (item.displayBf.toFixed(1) + '%') : '--';
      var lbmLbsText = item.displayLbmLbs !== null ? (item.displayLbmLbs.toFixed(1) + ' lbs') : '--';
      var lbmKgText = item.displayLbmLbs !== null ? ((item.displayLbmLbs / 2.20462).toFixed(1) + ' kg') : '';

      return '<div class="history-row-card" data-bc-action="edit-weight" data-id="' + escapeHtml(entry.id) + '" role="button" tabindex="0" title="Tap to edit entry">' +
        '<div class="hr-date">' + escapeHtml(entry.date) + '</div>' +
        '<div class="hr-weight">' +
          entry.lbs.toFixed(1) + ' lbs' +
          '<span>' + entry.kg.toFixed(1) + ' kg</span>' +
        '</div>' +
        '<div class="hr-bf">' + bfText + '</div>' +
        '<div class="hr-lbm">' +
          '<div>' +
            lbmLbsText +
            (lbmKgText ? '<span>' + lbmKgText + '</span>' : '') +
          '</div>' +
          '<span class="edit-row-icon" aria-hidden="true">&#9998;</span>' +
        '</div>' +
      '</div>';
    }).join('');
  }

  function renderWeightScreen() {
    weightLogs = JSON.parse(localStorage.getItem('user_weight_logs') || '[]');
    sortLogsDescending();
    renderSummaryCard();
    renderTrendChart();
    renderWeightHistoryList();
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
    var isoDay = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
    var dateStr = formatDisplayDate(isoDay);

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
      snapshot.id = weightLogs[existingIdx].id;
      weightLogs[existingIdx] = snapshot;
    } else {
      weightLogs.unshift(snapshot);
    }

    sortLogsDescending();
    localStorage.setItem('user_weight_logs', JSON.stringify(weightLogs));
    lbsInput.value = '';
    kgInput.value = '';
    updateNavyLivePreview();
    renderWeightScreen();
    toggleCheckInDrawer(false);
  }

  // ==================== EDIT LOG MODAL ====================
  function syncEditSexButtons(sexVal) {
    document.querySelectorAll('#editSexSegment .seg-btn, [data-edit-sex]').forEach(function(btn) {
      var val = btn.getAttribute('data-edit-sex') || btn.getAttribute('data-sex');
      btn.classList.toggle('active', val === sexVal);
    });
  }

  function toggleEditHipVisibility() {
    var sexEl = document.getElementById('editLogSex');
    var hipWrap = document.getElementById('editHipFieldWrap');
    var grid = document.getElementById('editCircumferenceGrid');
    if (!sexEl || !hipWrap) return;
    var isFemale = sexEl.value === 'female';
    hipWrap.style.display = isFemale ? 'block' : 'none';
    if (grid) {
      grid.style.gridTemplateColumns = isFemale ? '1fr 1fr 1fr' : '1fr 1fr';
    }
  }

  function updateEditLivePreview() {
    var sexEl = document.getElementById('editLogSex');
    var prevEl = document.getElementById('editLogPreview');
    if (!sexEl || !prevEl) return;

    var res = calculateNavyMetrics(
      sexEl.value,
      document.getElementById('editLogHeight').value,
      document.getElementById('editLogNeck').value,
      document.getElementById('editLogWaist').value,
      document.getElementById('editLogHip').value,
      document.getElementById('editLogLbs').value
    );

    if (!res) {
      prevEl.textContent = 'Scale-only weigh-in (Est. BF% & Lean Mass)';
    } else {
      prevEl.textContent = 'Measured: ' + res.bf.toFixed(1) + '% BF · ' + (res.lbmLbs !== null ? res.lbmLbs.toFixed(1) + ' lbs Lean' : '');
    }
  }

  function openEditLogModal(id) {
    var found = weightLogs.find(function(item) { return String(item.id) === String(id); });
    if (!found) return;
    editingLogId = found.id;

    var m = found.measurements || {};
    var sex = m.sex || savedProfile.sex || 'male';
    document.getElementById('editLogDate').value = found.isoDay || '';
    document.getElementById('editLogLbs').value = found.lbs || '';
    document.getElementById('editLogKg').value = found.kg || '';
    document.getElementById('editLogSex').value = sex;
    document.getElementById('editLogHeight').value = m.height || '';
    document.getElementById('editLogNeck').value = m.neck || '';
    document.getElementById('editLogWaist').value = m.waist || '';
    document.getElementById('editLogHip').value = m.hip || '';

    syncEditSexButtons(sex);
    toggleEditHipVisibility();
    updateEditLivePreview();

    var modal = document.getElementById('editWeightModal');
    if (modal) {
      modal.classList.add('active');
      modal.style.display = 'flex';
    }
  }

  function closeEditLogModal() {
    editingLogId = null;
    var modal = document.getElementById('editWeightModal');
    if (modal) {
      modal.classList.remove('active');
      modal.style.display = 'none';
    }
  }

  function saveEditedLogEntry() {
    if (!editingLogId) return;
    var idx = weightLogs.findIndex(function(item) { return String(item.id) === String(editingLogId); });
    if (idx === -1) {
      closeEditLogModal();
      return;
    }

    var lbsVal = parseFloat(document.getElementById('editLogLbs').value);
    var kgVal = parseFloat(document.getElementById('editLogKg').value);
    if ((!lbsVal || lbsVal <= 0) && (!kgVal || kgVal <= 0)) {
      alert('Please enter a valid weight in LBS or KG.');
      return;
    }

    var finalLbs = lbsVal > 0 ? Math.round(lbsVal * 10) / 10 : Math.round((kgVal * 2.20462) * 10) / 10;
    var finalKg = kgVal > 0 ? Math.round(kgVal * 10) / 10 : Math.round((lbsVal / 2.20462) * 10) / 10;

    var isoDay = document.getElementById('editLogDate').value || weightLogs[idx].isoDay;
    var dateStr = formatDisplayDate(isoDay);

    var sex = document.getElementById('editLogSex').value;
    var height = document.getElementById('editLogHeight').value;
    var neck = document.getElementById('editLogNeck').value;
    var waist = document.getElementById('editLogWaist').value;
    var hip = document.getElementById('editLogHip').value;

    var navy = calculateNavyMetrics(sex, height, neck, waist, hip, finalLbs);

    weightLogs[idx] = {
      id: weightLogs[idx].id,
      isoDay: isoDay,
      date: dateStr,
      lbs: finalLbs,
      kg: finalKg,
      bf: navy ? navy.bf : null,
      lbmLbs: navy ? navy.lbmLbs : null,
      lbmKg: navy ? navy.lbmKg : null,
      measurements: { sex: sex, height: height, neck: neck, waist: waist, hip: hip }
    };

    sortLogsDescending();
    localStorage.setItem('user_weight_logs', JSON.stringify(weightLogs));
    closeEditLogModal();
    renderWeightScreen();
  }

  function deleteEditedLogEntry() {
    if (!editingLogId) return;
    if (!confirm('Delete this weigh-in entry?')) return;
    weightLogs = weightLogs.filter(function(item) { return String(item.id) !== String(editingLogId); });
    localStorage.setItem('user_weight_logs', JSON.stringify(weightLogs));
    closeEditLogModal();
    renderWeightScreen();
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
        sortLogsDescending();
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
    var backupBar = document.getElementById('backupUtilityBar');
    if (backupBar) backupBar.style.display = 'none';
    var tabWorkouts = document.getElementById('navTabWorkouts');
    var tabWeight = document.getElementById('navTabWeight');
    if (tabWorkouts) tabWorkouts.classList.remove('active');
    if (tabWeight) tabWeight.classList.add('active');

    renderWeightScreen();
    window.scrollTo(0, 0);
  }

  function initBodyComp() {
    var navWeight = document.getElementById('navTabWeight');
    if (navWeight) navWeight.addEventListener('click', openWeightTab);

    var toggleBtn = document.getElementById('toggleCheckInBtn');
    if (toggleBtn) toggleBtn.addEventListener('click', function() { toggleCheckInDrawer(); });

    var sexEl = document.getElementById('navySex');
    if (sexEl) {
      sexEl.addEventListener('change', function() {
        syncSexSegmentButtons(sexEl.value);
        toggleHipVisibility();
        updateNavyLivePreview();
      });
    }

    var segContainer = document.getElementById('sexSegment');
    if (segContainer) {
      segContainer.addEventListener('click', function(e) {
        var btn = e.target.closest('.seg-btn');
        if (!btn) return;
        var val = btn.getAttribute('data-sex');
        if (sexEl) sexEl.value = val;
        syncSexSegmentButtons(val);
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

    var editLbsEl = document.getElementById('editLogLbs');
    var editKgEl = document.getElementById('editLogKg');
    if (editLbsEl) {
      editLbsEl.addEventListener('input', function(e) {
        var val = parseFloat(e.target.value);
        if (editKgEl) editKgEl.value = (val && val > 0) ? (val / 2.20462).toFixed(1) : '';
        updateEditLivePreview();
      });
    }
    if (editKgEl) {
      editKgEl.addEventListener('input', function(e) {
        var val = parseFloat(e.target.value);
        if (editLbsEl) editLbsEl.value = (val && val > 0) ? (val * 2.20462).toFixed(1) : '';
        updateEditLivePreview();
      });
    }

    var editSexEl = document.getElementById('editLogSex');
    if (editSexEl) {
      editSexEl.addEventListener('change', function() {
        syncEditSexButtons(editSexEl.value);
        toggleEditHipVisibility();
        updateEditLivePreview();
      });
    }

    var editSegContainer = document.getElementById('editSexSegment');
    if (editSegContainer) {
      editSegContainer.addEventListener('click', function(e) {
        var btn = e.target.closest('.seg-btn');
        if (!btn) return;
        var val = btn.getAttribute('data-edit-sex') || btn.getAttribute('data-sex');
        if (editSexEl) editSexEl.value = val;
        syncEditSexButtons(val);
        toggleEditHipVisibility();
        updateEditLivePreview();
      });
    }

    ['editLogHeight', 'editLogNeck', 'editLogWaist', 'editLogHip'].forEach(function(id) {
      var el = document.getElementById(id);
      if (el) el.addEventListener('input', updateEditLivePreview);
    });

    var editCancelBtn = document.getElementById('editLogCancelBtn');
    if (editCancelBtn) editCancelBtn.addEventListener('click', closeEditLogModal);

    var editSaveBtn = document.getElementById('editLogSaveBtn');
    if (editSaveBtn) editSaveBtn.addEventListener('click', saveEditedLogEntry);

    var editDeleteBtn = document.getElementById('editLogDeleteBtn');
    if (editDeleteBtn) editDeleteBtn.addEventListener('click', deleteEditedLogEntry);

    var editModalOverlay = document.getElementById('editWeightModal');
    if (editModalOverlay) {
      editModalOverlay.addEventListener('click', function(e) {
        if (e.target === editModalOverlay) closeEditLogModal();
      });
    }

    document.addEventListener('click', function(e) {
      var metricTab = e.target.closest('[data-metric], [data-chart-metric], .chart-tab');
      if (metricTab) {
        var metric = metricTab.getAttribute('data-metric') || metricTab.getAttribute('data-chart-metric');
        if (!metric) {
          var txt = metricTab.textContent.trim().toLowerCase();
          if (txt.indexOf('weight') !== -1) metric = 'weight';
          else if (txt.indexOf('fat') !== -1 || txt.indexOf('bf') !== -1) metric = 'bf';
          else if (txt.indexOf('lean') !== -1) metric = 'lbm';
        }
        if (metric) {
          activeMetric = metric;
          var parent = metricTab.parentElement;
          if (parent) {
            parent.querySelectorAll('[data-metric], [data-chart-metric], .chart-tab').forEach(function(t) {
              t.classList.toggle('active', t === metricTab);
            });
          }
          renderTrendChart();
        }
        return;
      }

      var rangeTab = e.target.closest('[data-range], [data-chart-range], .range-tab');
      if (rangeTab) {
        var range = rangeTab.getAttribute('data-range') || rangeTab.getAttribute('data-chart-range');
        if (range) {
          activeRange = range;
          var rParent = rangeTab.parentElement;
          if (rParent) {
            rParent.querySelectorAll('[data-range], [data-chart-range], .range-tab').forEach(function(t) {
              t.classList.toggle('active', t === rangeTab);
            });
          }
          renderTrendChart();
        }
        return;
      }

      var row = e.target.closest('[data-bc-action="edit-weight"]');
      if (row) {
        var id = row.getAttribute('data-id');
        openEditLogModal(id);
      }
    });

    var saveBtn = document.getElementById('saveWeightBtn');
    if (saveBtn) saveBtn.addEventListener('click', saveTodayWeight);

    var exportBtn = document.getElementById('exportBackupBtn');
    if (exportBtn) exportBtn.addEventListener('click', exportBackup);

    var importBtn = document.getElementById('importBackupBtn');
    var importInput = document.getElementById('importFileInput');
    if (importBtn && importInput) {
      importBtn.addEventListener('click', function() { importInput.click(); });
      importInput.addEventListener('change', handleImportFile);
    }

    loadNavyProfileInputs();
    renderWeightScreen();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initBodyComp);
  } else {
    initBodyComp();
  }
})();
