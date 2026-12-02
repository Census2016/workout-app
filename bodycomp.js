(function() {
  var weightLogs = JSON.parse(localStorage.getItem('user_weight_logs') || '[]');
  var savedProfile = JSON.parse(localStorage.getItem('user_navy_profile') || '{"sex":"male","height":"","neck":"","waist":"","hip":""}');

  var currentMetric = 'weight'; // 'weight' | 'bf' | 'lbm'
  var currentRange = 'ALL';     // '1W' | '1M' | '3M' | 'ALL'
  var editingEntryId = null;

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

  // Enrich logs with bidirectional nearest-measured Lean Mass estimation for scale-only entries
  function getEnrichedLogs() {
    return weightLogs.map(function(entry, idx) {
      var hasMeasuredBf = (typeof entry.bf === 'number' && !isNaN(entry.bf));
      var hasMeasuredLbm = (typeof entry.lbmLbs === 'number' && !isNaN(entry.lbmLbs));

      if (hasMeasuredBf && hasMeasuredLbm) {
        return Object.assign({}, entry, {
          displayBf: entry.bf,
          displayLbm: entry.lbmLbs,
          isEstimated: false
        });
      }

      // Search nearest measured entry (older first, then newer)
      var nearestLbm = null;
      for (var d = 1; d < weightLogs.length; d++) {
        if (idx + d < weightLogs.length) {
          var older = weightLogs[idx + d];
          if (typeof older.lbmLbs === 'number' && !isNaN(older.lbmLbs)) {
            nearestLbm = older.lbmLbs;
            break;
          }
        }
        if (idx - d >= 0) {
          var newer = weightLogs[idx - d];
          if (typeof newer.lbmLbs === 'number' && !isNaN(newer.lbmLbs)) {
            nearestLbm = newer.lbmLbs;
            break;
          }
        }
      }

      if (nearestLbm !== null && entry.lbs > 0) {
        var estBf = ((entry.lbs - nearestLbm) / entry.lbs) * 100;
        if (estBf >= 2 && estBf <= 70) {
          return Object.assign({}, entry, {
            displayBf: Math.round(estBf * 10) / 10,
            displayLbm: Math.round(nearestLbm * 10) / 10,
            isEstimated: true
          });
        }
      }

      return Object.assign({}, entry, {
        displayBf: hasMeasuredBf ? entry.bf : null,
        displayLbm: hasMeasuredLbm ? entry.lbmLbs : null,
        isEstimated: false
      });
    });
  }

  function formatDelta(diff, unit) {
    if (diff === null || isNaN(diff)) return 'No change';
    var rounded = Math.round(diff * 10) / 10;
    if (rounded === 0) return '0.0' + unit + ' (vs Last)';
    return (rounded > 0 ? '+' : '') + rounded.toFixed(1) + unit + ' (vs Last)';
  }

  function renderSummaryCard() {
    var bfValEl = document.getElementById('statBfVal');
    var bfDeltaEl = document.getElementById('statBfDelta');
    var lbmValEl = document.getElementById('statLbmVal');
    var lbmDeltaEl = document.getElementById('statLbmDelta');
    var wtValEl = document.getElementById('statWtVal');
    var wtDeltaEl = document.getElementById('statWtDelta');

    if (!bfValEl || !lbmValEl || !wtValEl) return;

    var enriched = getEnrichedLogs();

    if (enriched.length === 0) {
      bfValEl.textContent = '--%';
      lbmValEl.textContent = '-- lbs';
      wtValEl.textContent = '-- lbs';
      if (bfDeltaEl) { bfDeltaEl.textContent = 'Baseline'; bfDeltaEl.className = 'stat-delta neutral'; }
      if (lbmDeltaEl) { lbmDeltaEl.textContent = 'Baseline'; lbmDeltaEl.className = 'stat-delta neutral'; }
      if (wtDeltaEl) { wtDeltaEl.textContent = 'Baseline'; wtDeltaEl.className = 'stat-delta neutral'; }
      return;
    }

    var latest = enriched[0];
    var prev = enriched.length > 1 ? enriched[1] : null;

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
    var bfEntries = enriched.filter(function(item) { return typeof item.displayBf === 'number' && !isNaN(item.displayBf); });
    if (bfEntries.length === 0) {
      bfValEl.textContent = '--%';
      if (bfDeltaEl) { bfDeltaEl.textContent = 'Need tape'; bfDeltaEl.className = 'stat-delta neutral'; }
    } else {
      var latestBf = bfEntries[0].displayBf;
      var prevBf = bfEntries.length > 1 ? bfEntries[1].displayBf : null;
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
    var lbmEntries = enriched.filter(function(item) { return typeof item.displayLbm === 'number' && !isNaN(item.displayLbm); });
    if (lbmEntries.length === 0) {
      lbmValEl.textContent = '-- lbs';
      if (lbmDeltaEl) { lbmDeltaEl.textContent = 'Need tape'; lbmDeltaEl.className = 'stat-delta neutral'; }
    } else {
      var latestLbm = lbmEntries[0].displayLbm;
      var prevLbm = lbmEntries.length > 1 ? lbmEntries[1].displayLbm : null;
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

  function parseEntryDate(entry) {
    if (entry.isoDay) {
      var parts = entry.isoDay.split('-');
      if (parts.length === 3) {
        return new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
      }
    }
    var parsed = new Date(entry.date);
    return isNaN(parsed.getTime()) ? new Date() : parsed;
  }

  function renderChart() {
    var container = document.getElementById('weightChartContainer');
    if (!container) return;

    // Sync active button states
    document.querySelectorAll('[data-chart-metric]').forEach(function(btn) {
      btn.classList.toggle('active', btn.getAttribute('data-chart-metric') === currentMetric);
    });
    document.querySelectorAll('[data-chart-range]').forEach(function(btn) {
      btn.classList.toggle('active', btn.getAttribute('data-chart-range') === currentRange);
    });

    var enriched = getEnrichedLogs().slice().reverse(); // chronological oldest -> newest

    // Filter by range
    if (currentRange !== 'ALL' && enriched.length > 0) {
      var days = currentRange === '1W' ? 7 : (currentRange === '1M' ? 30 : 90);
      var cutoff = new Date();
      cutoff.setDate(cutoff.getDate() - days);
      var filtered = enriched.filter(function(item) {
        return parseEntryDate(item) >= cutoff;
      });
      if (filtered.length > 0) enriched = filtered;
    }

    // Extract metric points
    var points = [];
    enriched.forEach(function(item) {
      var val = null;
      if (currentMetric === 'weight') val = item.lbs;
      else if (currentMetric === 'bf') val = item.displayBf;
      else if (currentMetric === 'lbm') val = item.displayLbm;

      if (typeof val === 'number' && !isNaN(val)) {
        points.push({ date: item.date, val: val });
      }
    });

    var unitSuffix = currentMetric === 'bf' ? '%' : ' lbs';

    if (points.length === 0) {
      container.innerHTML = '<div style="height:130px; display:flex; align-items:center; justify-content:center; color:var(--muted); font-size:0.85rem;">No data available for this metric yet.</div>';
      return;
    }

    var W = 340;
    var H = 130;
    var padX = 22;
    var padTop = 26;
    var padBottom = 26;
    var plotH = H - padTop - padBottom;

    if (points.length === 1) {
      var pt = points[0];
      var yMid = padTop + plotH * 0.5;
      var label = pt.val.toFixed(1) + unitSuffix;
      container.innerHTML =
        '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%; height:130px; overflow:visible;">' +
          '<line x1="' + padX + '" y1="' + yMid + '" x2="' + (W - padX) + '" y2="' + yMid + '" stroke="rgba(59,130,246,0.28)" stroke-width="2" stroke-dasharray="4 4" />' +
          '<circle cx="' + (W / 2) + '" cy="' + yMid + '" r="9" fill="rgba(59,130,246,0.22)" />' +
          '<circle cx="' + (W / 2) + '" cy="' + yMid + '" r="4.5" fill="#60a5fa" stroke="#ffffff" stroke-width="1.5" />' +
          '<text x="' + (W / 2) + '" y="' + (yMid - 14) + '" text-anchor="middle" fill="#f8fafc" font-size="11" font-weight="700">' + escapeHtml(label) + '</text>' +
          '<text x="' + (W / 2) + '" y="' + (H - 4) + '" text-anchor="middle" fill="#64748b" font-size="10">' + escapeHtml(pt.date) + '</text>' +
        '</svg>';
      return;
    }

    var vals = points.map(function(p) { return p.val; });
    var minVal = Math.min.apply(null, vals);
    var maxVal = Math.max.apply(null, vals);
    var span = maxVal - minVal;
    if (span < 0.2) {
      minVal -= 1;
      maxVal += 1;
      span = 2;
    }

    var coords = points.map(function(p, i) {
      var x = padX + (i / (points.length - 1)) * (W - padX * 2);
      var norm = (p.val - minVal) / span;
      var y = padTop + plotH - (norm * plotH);
      return { x: x, y: y, val: p.val, date: p.date };
    });

    var linePath = coords.map(function(c, idx) {
      return (idx === 0 ? 'M ' : 'L ') + c.x.toFixed(1) + ' ' + c.y.toFixed(1);
    }).join(' ');

    var areaPath = linePath +
      ' L ' + coords[coords.length - 1].x.toFixed(1) + ' ' + (H - padBottom) +
      ' L ' + coords[0].x.toFixed(1) + ' ' + (H - padBottom) + ' Z';

    var dotsHtml = coords.map(function(c, idx) {
      var isLast = idx === coords.length - 1;
      if (isLast) {
        return '<circle cx="' + c.x.toFixed(1) + '" cy="' + c.y.toFixed(1) + '" r="8" fill="rgba(59,130,246,0.28)" />' +
               '<circle cx="' + c.x.toFixed(1) + '" cy="' + c.y.toFixed(1) + '" r="4" fill="#60a5fa" stroke="#ffffff" stroke-width="1.5" />';
      }
      return '<circle cx="' + c.x.toFixed(1) + '" cy="' + c.y.toFixed(1) + '" r="3" fill="#3b82f6" />';
    }).join('');

    var lastCoord = coords[coords.length - 1];
    var firstCoord = coords[0];
    var latestLabel = lastCoord.val.toFixed(1) + unitSuffix;
    var labelX = Math.min(W - 34, Math.max(34, lastCoord.x));

    container.innerHTML =
      '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%; height:130px; overflow:visible;">' +
        '<defs>' +
          '<linearGradient id="bcAreaGrad" x1="0" y1="0" x2="0" y2="1">' +
            '<stop offset="0%" stop-color="#3b82f6" stop-opacity="0.38" />' +
            '<stop offset="100%" stop-color="#3b82f6" stop-opacity="0.0" />' +
          '</linearGradient>' +
        '</defs>' +
        '<path d="' + areaPath + '" fill="url(#bcAreaGrad)" />' +
        '<path d="' + linePath + '" fill="none" stroke="#4f8ff7" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />' +
        dotsHtml +
        '<text x="' + labelX.toFixed(1) + '" y="' + Math.max(12, lastCoord.y - 12).toFixed(1) + '" text-anchor="middle" fill="#f8fafc" font-size="11" font-weight="700">' + escapeHtml(latestLabel) + '</text>' +
        '<text x="' + firstCoord.x.toFixed(1) + '" y="' + (H - 4) + '" text-anchor="start" fill="#64748b" font-size="10">' + escapeHtml(firstCoord.date) + '</text>' +
        '<text x="' + lastCoord.x.toFixed(1) + '" y="' + (H - 4) + '" text-anchor="end" fill="#64748b" font-size="10">' + escapeHtml(lastCoord.date) + '</text>' +
      '</svg>';
  }

  function renderHistoryList() {
    var listEl = document.getElementById('weightHistoryList');
    if (!listEl) return;

    var enriched = getEnrichedLogs();
    if (enriched.length === 0) {
      listEl.innerHTML = '<div style="text-align:center; color:var(--muted); padding:28px 16px; background:var(--card); border-radius:14px; border:1px dashed var(--border);">No entries logged yet.<br/>Tap <strong>+ Log Check-In</strong> above to record your first weigh-in.</div>';
      return;
    }

    // 4 fixed-width columns: Date | Weight | BF % | Lean Mass
    listEl.innerHTML =
      '<div class="bc-history-header">' +
        '<div>Date</div>' +
        '<div>Weight</div>' +
        '<div>BF %</div>' +
        '<div>Lean Mass</div>' +
      '</div>' +
      enriched.map(function(entry) {
        var bfStr = (typeof entry.displayBf === 'number')
          ? (entry.displayBf.toFixed(1) + '%')
          : '--';
        var bfColor = entry.isEstimated ? 'var(--muted)' : 'var(--text)';
        var lbmStr = (typeof entry.displayLbm === 'number')
          ? (entry.displayLbm.toFixed(1) + ' lbs')
          : '--';

        return '<div class="bc-history-row" data-bc-edit-id="' + escapeHtml(entry.id) + '" role="button" tabindex="0">' +
          '<div class="bc-col-date">' + escapeHtml(entry.date) + '</div>' +
          '<div class="bc-col-wt">' +
            '<span class="bc-wt-main">' + entry.lbs.toFixed(1) + ' lbs</span>' +
            '<span class="bc-wt-sub">' + entry.kg.toFixed(1) + ' kg</span>' +
          '</div>' +
          '<div class="bc-col-bf" style="color:' + bfColor + ';">' + bfStr + '</div>' +
          '<div class="bc-col-lbm">' + lbmStr + '</div>' +
        '</div>';
      }).join('');
  }

  function renderWeightScreen() {
    weightLogs = JSON.parse(localStorage.getItem('user_weight_logs') || '[]');
    renderSummaryCard();
    renderChart();
    renderHistoryList();
  }

  // ==================== CHECK-IN DRAWER ====================
  function toggleHipVisibility(sexSelectId, hipWrapId, gridId) {
    var sexEl = document.getElementById(sexSelectId);
    var hipWrap = document.getElementById(hipWrapId);
    var grid = document.getElementById(gridId);
    if (!sexEl || !hipWrap || !grid) return;
    var isFemale = sexEl.value === 'female';
    hipWrap.style.display = isFemale ? 'block' : 'none';
    grid.style.gridTemplateColumns = isFemale ? '1fr 1fr 1fr' : '1fr 1fr';
  }

  function syncSexButtons(sexVal) {
    var sexEl = document.getElementById('navySex');
    if (sexEl) sexEl.value = sexVal;
    document.querySelectorAll('[data-sex-choice]').forEach(function(btn) {
      btn.classList.toggle('active', btn.getAttribute('data-sex-choice') === sexVal);
    });
    toggleHipVisibility('navySex', 'hipFieldWrap', 'circumferenceGrid');
    updateNavyLivePreview();
  }

  function loadNavyProfileInputs() {
    var sexVal = savedProfile.sex || 'male';
    var hEl = document.getElementById('navyHeight');
    var nEl = document.getElementById('navyNeck');
    var wEl = document.getElementById('navyWaist');
    var hpEl = document.getElementById('navyHip');
    if (hEl) hEl.value = savedProfile.height || '';
    if (nEl) nEl.value = savedProfile.neck || '';
    if (wEl) wEl.value = savedProfile.waist || '';
    if (hpEl) hpEl.value = savedProfile.hip || '';
    syncSexButtons(sexVal);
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

  // ==================== EDIT ENTRY MODAL ====================
  function openEditModal(entryId) {
    var entry = weightLogs.find(function(item) { return String(item.id) === String(entryId); });
    if (!entry) return;

    editingEntryId = entry.id;
    var modal = document.getElementById('editEntryModal');
    if (!modal) return;

    var m = entry.measurements || {};
    var sexVal = m.sex || savedProfile.sex || 'male';

    document.getElementById('editEntryDate').value = entry.isoDay || '';
    document.getElementById('editEntryLbs').value = entry.lbs || '';
    document.getElementById('editEntryKg').value = entry.kg || '';
    document.getElementById('editNavySex').value = sexVal;
    document.getElementById('editNavyHeight').value = m.height || '';
    document.getElementById('editNavyNeck').value = m.neck || '';
    document.getElementById('editNavyWaist').value = m.waist || '';
    document.getElementById('editNavyHip').value = m.hip || '';

    toggleHipVisibility('editNavySex', 'editHipFieldWrap', 'editCircumferenceGrid');
    modal.classList.add('active');
  }

  function closeEditModal() {
    editingEntryId = null;
    var modal = document.getElementById('editEntryModal');
    if (modal) modal.classList.remove('active');
  }

  function saveEditedEntry() {
    if (!editingEntryId) return;
    var idx = weightLogs.findIndex(function(item) { return String(item.id) === String(editingEntryId); });
    if (idx === -1) return;

    var lbsVal = parseFloat(document.getElementById('editEntryLbs').value);
    var kgVal = parseFloat(document.getElementById('editEntryKg').value);

    if ((!lbsVal || lbsVal <= 0) && (!kgVal || kgVal <= 0)) {
      alert('Please enter a valid weight in LBS or KG.');
      return;
    }

    var finalLbs = lbsVal > 0 ? Math.round(lbsVal * 10) / 10 : Math.round((kgVal * 2.20462) * 10) / 10;
    var finalKg = kgVal > 0 ? Math.round(kgVal * 10) / 10 : Math.round((lbsVal / 2.20462) * 10) / 10;

    var isoVal = document.getElementById('editEntryDate').value;
    var dateStr = weightLogs[idx].date;
    if (isoVal) {
      var parts = isoVal.split('-');
      if (parts.length === 3) {
        var dObj = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
        dateStr = dObj.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
      }
    }

    var sex = document.getElementById('editNavySex').value;
    var height = document.getElementById('editNavyHeight').value;
    var neck = document.getElementById('editNavyNeck').value;
    var waist = document.getElementById('editNavyWaist').value;
    var hip = document.getElementById('editNavyHip').value;

    var navy = calculateNavyMetrics(sex, height, neck, waist, hip, finalLbs);

    weightLogs[idx] = {
      id: weightLogs[idx].id,
      isoDay: isoVal || weightLogs[idx].isoDay,
      date: dateStr,
      lbs: finalLbs,
      kg: finalKg,
      bf: navy ? navy.bf : null,
      lbmLbs: navy ? navy.lbmLbs : null,
      lbmKg: navy ? navy.lbmKg : null,
      measurements: { sex: sex, height: height, neck: neck, waist: waist, hip: hip }
    };

    // Sort newest first by isoDay
    weightLogs.sort(function(a, b) {
      return String(b.isoDay || '').localeCompare(String(a.isoDay || ''));
    });

    localStorage.setItem('user_weight_logs', JSON.stringify(weightLogs));
    closeEditModal();
    renderWeightScreen();
  }

  function deleteEditedEntry() {
    if (!editingEntryId) return;
    weightLogs = weightLogs.filter(function(item) { return String(item.id) !== String(editingEntryId); });
    localStorage.setItem('user_weight_logs', JSON.stringify(weightLogs));
    closeEditModal();
    renderWeightScreen();
  }

  // ==================== BACKUP EXPORT / IMPORT ====================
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
    if (navWeight) navWeight.addEventListener('click', openWeightTab);

    var toggleBtn = document.getElementById('toggleCheckInBtn');
    if (toggleBtn) {
      toggleBtn.addEventListener('click', function() { toggleCheckInDrawer(); });
    }

    // Segmented sex buttons
    document.querySelectorAll('[data-sex-choice]').forEach(function(btn) {
      btn.addEventListener('click', function() {
        syncSexButtons(btn.getAttribute('data-sex-choice'));
      });
    });

    // Chart metric & range switchers
    document.addEventListener('click', function(e) {
      var metricBtn = e.target.closest('[data-chart-metric]');
      if (metricBtn) {
        currentMetric = metricBtn.getAttribute('data-chart-metric');
        renderChart();
        return;
      }

      var rangeBtn = e.target.closest('[data-chart-range]');
      if (rangeBtn) {
        currentRange = rangeBtn.getAttribute('data-chart-range');
        renderChart();
        return;
      }

      var editRow = e.target.closest('[data-bc-edit-id]');
      if (editRow) {
        openEditModal(editRow.getAttribute('data-bc-edit-id'));
        return;
      }
    });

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

    // Edit modal synced LBS/KG inputs & sex dropdown
    var editLbsEl = document.getElementById('editEntryLbs');
    var editKgEl = document.getElementById('editEntryKg');
    if (editLbsEl) {
      editLbsEl.addEventListener('input', function(e) {
        var val = parseFloat(e.target.value);
        if (editKgEl) editKgEl.value = (val && val > 0) ? (val / 2.20462).toFixed(1) : '';
      });
    }
    if (editKgEl) {
      editKgEl.addEventListener('input', function(e) {
        var val = parseFloat(e.target.value);
        if (editLbsEl) editLbsEl.value = (val && val > 0) ? (val * 2.20462).toFixed(1) : '';
      });
    }
    var editSexEl = document.getElementById('editNavySex');
    if (editSexEl) {
      editSexEl.addEventListener('change', function() {
        toggleHipVisibility('editNavySex', 'editHipFieldWrap', 'editCircumferenceGrid');
      });
    }

    var saveEditBtn = document.getElementById('saveEditEntryBtn');
    if (saveEditBtn) saveEditBtn.addEventListener('click', saveEditedEntry);

    var deleteEditBtn = document.getElementById('deleteEditEntryBtn');
    if (deleteEditBtn) deleteEditBtn.addEventListener('click', deleteEditedEntry);

    var cancelEditBtn = document.getElementById('cancelEditEntryBtn');
    if (cancelEditBtn) cancelEditBtn.addEventListener('click', closeEditModal);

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
