(function() {
  var SETTINGS_STORAGE_KEY = 'user_calorie_settings';

  // Calibrated kcal / kg / min factors (e.g. 0.0656 * 94.45 kg = ~6.2 kcal/min)
  var WORKOUT_STYLES = [
    { id: 'traditional', label: 'Traditional Lifting', kcalPerKgPerMin: 0.0656 },
    { id: 'circuit',     label: 'Heavy / Circuit Lifting', kcalPerKgPerMin: 0.0953 },
    { id: 'cardio',      label: 'Steady-State Cardio', kcalPerKgPerMin: 0.1165 },
    { id: 'hiit',        label: 'High-Intensity / HIIT', kcalPerKgPerMin: 0.1588 }
  ];

  function getSavedSettings() {
    try {
      var raw = JSON.parse(localStorage.getItem(SETTINGS_STORAGE_KEY) || '{}');
      return {
        styleId: raw.styleId || 'traditional',
        customBurnPerMin: (typeof raw.customBurnPerMin === 'number' && raw.customBurnPerMin > 0)
          ? raw.customBurnPerMin
          : null
      };
    } catch (e) {
      return { styleId: 'traditional', customBurnPerMin: null };
    }
  }

  function saveSettings(settings) {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  }

  function getStyleById(styleId) {
    return WORKOUT_STYLES.find(function(s) { return s.id === styleId; }) || WORKOUT_STYLES[0];
  }

  function getSuggestedBurnPerMin(styleId, weightKg) {
    var style = getStyleById(styleId);
    var wt = (weightKg && weightKg > 0) ? weightKg : 94.45;
    return Math.round((wt * style.kcalPerKgPerMin) * 10) / 10;
  }

  function injectStyles() {
    if (document.getElementById('elevateCalorieStyles')) return;
    var style = document.createElement('style');
    style.id = 'elevateCalorieStyles';
    style.textContent =
      '#dailyCalorieCard {' +
        'width: 100%;' +
        'box-sizing: border-box;' +
        'grid-column: 1 / -1;' +
        'background: var(--card);' +
        'border: 1px solid var(--border);' +
        'border-radius: 16px;' +
        'padding: 15px 18px;' +
        'margin: 12px 0;' +
        'display: flex;' +
        'align-items: center;' +
        'justify-content: space-between;' +
        'gap: 12px;' +
        'cursor: pointer;' +
        'transition: border-color 0.15s ease, transform 0.12s ease;' +
      '}' +
      '#dailyCalorieCard:hover { border-color: rgba(59, 130, 246, 0.55); }' +
      '#dailyCalorieCard:active { transform: scale(0.99); }' +
      '.dcc-left { display: flex; flex-direction: column; gap: 4px; min-width: 0; }' +
      '.dcc-title-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }' +
      '.dcc-label { font-size: 0.78rem; font-weight: 800; color: var(--muted); text-transform: uppercase; letter-spacing: 0.04em; }' +
      '.dcc-badge { font-size: 0.68rem; font-weight: 700; padding: 2px 8px; border-radius: 999px; background: rgba(16, 185, 129, 0.14); color: var(--green); border: 1px solid rgba(16, 185, 129, 0.3); }' +
      '.dcc-badge.rest { background: rgba(148, 163, 184, 0.12); color: var(--muted); border-color: var(--border); }' +
      '.dcc-sub { font-size: 0.8rem; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }' +
      '.dcc-right { text-align: right; flex-shrink: 0; }' +
      '.dcc-val { font-size: 1.5rem; font-weight: 900; color: var(--text); line-height: 1.1; font-variant-numeric: tabular-nums; }' +
      '.dcc-unit { font-size: 0.75rem; font-weight: 700; color: #60a5fa; }' +

      /* Maintenance Modal */
      '#calorieSettingsModal { display: none; position: fixed; inset: 0; background: rgba(0, 0, 0, 0.78); backdrop-filter: blur(4px); z-index: 96; align-items: center; justify-content: center; padding: 16px; }' +
      '#calorieSettingsModal.active { display: flex; }' +
      '.csm-box { background: var(--card); border: 1px solid var(--border); border-radius: 18px; padding: 20px; width: 100%; max-width: 420px; box-shadow: 0 20px 50px rgba(0, 0, 0, 0.72); }' +
      '.csm-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px; }' +
      '.csm-header h3 { font-size: 1.15rem; font-weight: 800; margin: 0; }' +
      '.csm-formula-card { background: var(--surface); border: 1px solid var(--border); border-radius: 12px; padding: 12px 14px; margin-bottom: 14px; }' +
      '.csm-formula-title { font-size: 0.75rem; font-weight: 800; color: #60a5fa; text-transform: uppercase; letter-spacing: 0.04em; margin-bottom: 4px; }' +
      '.csm-formula-desc { font-size: 0.8rem; color: var(--muted); line-height: 1.45; margin-bottom: 8px; }' +
      '.csm-breakdown { display: flex; justify-content: space-between; font-size: 0.8rem; font-weight: 700; color: var(--text); padding-top: 8px; border-top: 1px solid var(--border); font-variant-numeric: tabular-nums; }' +
      '.csm-field { margin-bottom: 12px; }' +
      '.csm-field label { display: block; font-size: 0.76rem; font-weight: 700; color: var(--muted); margin-bottom: 5px; }' +
      '.csm-field select, .csm-field input { width: 100%; box-sizing: border-box; }' +
      '.csm-hint { font-size: 0.74rem; color: var(--muted); margin-top: 5px; }' +
      '.csm-actions { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 16px; }';
    document.head.appendChild(style);
  }

  function getTodayIso() {
    var d = new Date();
    return d.getFullYear() + '-' +
      String(d.getMonth() + 1).padStart(2, '0') + '-' +
      String(d.getDate()).padStart(2, '0');
  }

  function parseDurationMinutes(hhmmss) {
    if (!hhmmss || typeof hhmmss !== 'string') return 0;
    var parts = hhmmss.split(':').map(Number);
    if (parts.length !== 3 || parts.some(isNaN)) return 0;
    return (parts[0] * 60) + parts[1] + (parts[2] / 60);
  }

  function getLatestBodyMetrics() {
    var logs = JSON.parse(localStorage.getItem('user_weight_logs') || '[]');
    if (!logs.length) return null;

    logs.sort(function(a, b) {
      return String(b.isoDay || '').localeCompare(String(a.isoDay || ''));
    });

    var latest = logs[0];
    var weightKg = Number(latest.kg) || (Number(latest.lbs) / 2.20462) || 0;
    if (!weightKg) return null;

    var lbmKg = null;
    if (typeof latest.lbmKg === 'number' && !isNaN(latest.lbmKg)) {
      lbmKg = latest.lbmKg;
    } else {
      var measured = logs.find(function(item) {
        return typeof item.lbmKg === 'number' && !isNaN(item.lbmKg);
      });
      if (measured) lbmKg = measured.lbmKg;
    }

    return { weightKg: weightKg, lbmKg: lbmKg };
  }

  function getTodayWorkoutMinutes() {
    var todayIso = getTodayIso();
    var workouts = JSON.parse(localStorage.getItem('user_workouts') || '[]');
    var exHistory = JSON.parse(localStorage.getItem('user_exercise_history') || '{}');

    var completedNames = {};
    Object.keys(exHistory).forEach(function(key) {
      var sessions = exHistory[key] || [];
      sessions.forEach(function(s) {
        if (s.isoDay === todayIso && s.workoutName) {
          completedNames[s.workoutName] = true;
        }
      });
    });

    var totalMins = 0;
    var workoutLabels = [];

    workouts.forEach(function(w) {
      if (w.lastCompletedIso === todayIso || completedNames[w.name]) {
        var mins = parseDurationMinutes(w.lastDuration);
        if (mins > 0) {
          totalMins += mins;
          workoutLabels.push(w.name);
        }
      }
    });

    return { minutes: totalMins, names: workoutLabels };
  }

  function computeMaintenanceSummary() {
    var metrics = getLatestBodyMetrics();
    if (!metrics || !metrics.lbmKg) return null;

    var settings = getSavedSettings();
    var style = getStyleById(settings.styleId);
    var suggestedBurn = getSuggestedBurnPerMin(style.id, metrics.weightKg);
    var activeBurnPerMin = settings.customBurnPerMin !== null ? settings.customBurnPerMin : suggestedBurn;

    var bmr = 370 + (21.6 * metrics.lbmKg);
    var sedTdee = Math.round(bmr * 1.2);
    var restingPerMin = bmr / 1440;

    var workout = getTodayWorkoutMinutes();
    var netGymCals = 0;

    if (workout.minutes > 0) {
      var netPerMin = Math.max(0, activeBurnPerMin - restingPerMin);
      netGymCals = Math.round(workout.minutes * netPerMin);
    }

    return {
      weightKg: metrics.weightKg,
      lbmKg: metrics.lbmKg,
      bmr: Math.round(bmr),
      sedTdee: sedTdee,
      workout: workout,
      netGymCals: netGymCals,
      totalMaintenance: sedTdee + netGymCals,
      style: style,
      suggestedBurn: suggestedBurn,
      activeBurnPerMin: activeBurnPerMin,
      isCustomBurn: settings.customBurnPerMin !== null
    };
  }

  function findSummaryGrid(screenWeight) {
    var wtEl = document.getElementById('statWtVal');
    var lbmEl = document.getElementById('statLbmVal');
    if (!wtEl || !lbmEl) return null;

    var node = wtEl.parentElement;
    while (node && node !== screenWeight) {
      if (node.contains(lbmEl)) {
        return node;
      }
      node = node.parentElement;
    }
    return null;
  }

  function mountCalorieCard(screenWeight, card) {
    var summaryGrid = findSummaryGrid(screenWeight);
    if (summaryGrid && summaryGrid.parentNode) {
      summaryGrid.insertAdjacentElement('afterend', card);
      return;
    }

    var chartContainer = document.getElementById('weightChartContainer');
    var chartCard = chartContainer ? chartContainer.parentElement : null;
    if (chartCard && chartCard.parentNode) {
      chartCard.parentNode.insertBefore(card, chartCard);
    } else {
      screenWeight.appendChild(card);
    }
  }

  function ensureSettingsModal() {
    if (document.getElementById('calorieSettingsModal')) return;

    var optionsHtml = WORKOUT_STYLES.map(function(s) {
      return '<option value="' + s.id + '">' + s.label + '</option>';
    }).join('');

    var modal = document.createElement('div');
    modal.id = 'calorieSettingsModal';
    modal.innerHTML =
      '<div class="csm-box" role="dialog" aria-modal="true" aria-labelledby="csmTitle">' +
        '<div class="csm-header">' +
          '<h3 id="csmTitle">Maintenance Formula</h3>' +
          '<button type="button" class="sec sm" id="csmCloseBtn" aria-label="Close">&#10005;</button>' +
        '</div>' +
        '<div class="csm-formula-card">' +
          '<div class="csm-formula-title">Katch-McArdle BMR + Sedentary (1.2&times;)</div>' +
          '<div class="csm-formula-desc">BMR = 370 + (21.6 &times; Lean Mass kg), multiplied by 1.2 for daily baseline activity, plus net workout burn above rest.</div>' +
          '<div class="csm-breakdown" id="csmBreakdownRow"></div>' +
        '</div>' +
        '<div class="csm-field">' +
          '<label for="csmStyleSelect">Workout Style</label>' +
          '<select id="csmStyleSelect">' + optionsHtml + '</select>' +
        '</div>' +
        '<div class="csm-field">' +
          '<label for="csmBurnInput">Burn per minute (kcal/min)</label>' +
          '<input type="number" step="0.1" min="0" inputmode="decimal" id="csmBurnInput" />' +
          '<div class="csm-hint" id="csmBurnHint"></div>' +
        '</div>' +
        '<div class="csm-actions">' +
          '<button type="button" class="sec" id="csmCancelBtn">Cancel</button>' +
          '<button type="button" class="green" id="csmSaveBtn">Save</button>' +
        '</div>' +
      '</div>';

    document.body.appendChild(modal);

    document.getElementById('csmCloseBtn').addEventListener('click', closeCalorieSettingsModal);
    document.getElementById('csmCancelBtn').addEventListener('click', closeCalorieSettingsModal);
    modal.addEventListener('click', function(e) {
      if (e.target === modal) closeCalorieSettingsModal();
    });

    var styleSelect = document.getElementById('csmStyleSelect');
    var burnInput = document.getElementById('csmBurnInput');

    styleSelect.addEventListener('change', function() {
      var metrics = getLatestBodyMetrics();
      var wtKg = metrics ? metrics.weightKg : 94.45;
      var suggested = getSuggestedBurnPerMin(styleSelect.value, wtKg);
      burnInput.value = suggested.toFixed(1);
      burnInput.placeholder = suggested.toFixed(1);
      updateModalHint(styleSelect.value, wtKg);
    });

    document.getElementById('csmSaveBtn').addEventListener('click', function() {
      var chosenStyle = styleSelect.value || 'traditional';
      var rawVal = burnInput.value.trim();
      var parsed = parseFloat(rawVal);

      // Revert to weight-scaled preset suggestion if left empty or invalid
      var customVal = (rawVal !== '' && !isNaN(parsed) && parsed > 0)
        ? Math.round(parsed * 10) / 10
        : null;

      saveSettings({
        styleId: chosenStyle,
        customBurnPerMin: customVal
      });

      closeCalorieSettingsModal();
      renderDailyCalorieCard();
    });
  }

  function updateModalHint(styleId, weightKg) {
    var hintEl = document.getElementById('csmBurnHint');
    if (!hintEl) return;
    var suggested = getSuggestedBurnPerMin(styleId, weightKg);
    var wtDisplay = weightKg ? (weightKg.toFixed(1) + ' kg') : 'default weight';
    hintEl.textContent = 'Suggested for ' + wtDisplay + ': ' + suggested.toFixed(1) + ' kcal/min. Leave empty to auto-scale.';
  }

  function openCalorieSettingsModal() {
    ensureSettingsModal();
    var summary = computeMaintenanceSummary();
    var settings = getSavedSettings();
    var wtKg = summary ? summary.weightKg : 94.45;
    var suggested = getSuggestedBurnPerMin(settings.styleId, wtKg);
    var activeBurn = settings.customBurnPerMin !== null ? settings.customBurnPerMin : suggested;

    var styleSelect = document.getElementById('csmStyleSelect');
    var burnInput = document.getElementById('csmBurnInput');
    var breakdownEl = document.getElementById('csmBreakdownRow');

    styleSelect.value = settings.styleId;
    burnInput.value = activeBurn.toFixed(1);
    burnInput.placeholder = suggested.toFixed(1);
    updateModalHint(settings.styleId, wtKg);

    if (summary && breakdownEl) {
      breakdownEl.innerHTML =
        '<span>LBM: ' + summary.lbmKg.toFixed(1) + ' kg</span>' +
        '<span>BMR: ' + summary.bmr.toLocaleString() + '</span>' +
        '<span>Base: ' + summary.sedTdee.toLocaleString() + ' kcal</span>';
    } else if (breakdownEl) {
      breakdownEl.innerHTML = '<span>Log weight &amp; tape measurements to see live numbers</span>';
    }

    document.getElementById('calorieSettingsModal').classList.add('active');
  }

  function closeCalorieSettingsModal() {
    var modal = document.getElementById('calorieSettingsModal');
    if (modal) modal.classList.remove('active');
  }

  function renderDailyCalorieCard() {
    injectStyles();
    var screenWeight = document.getElementById('screen-weight');
    if (!screenWeight) return;

    var card = document.getElementById('dailyCalorieCard');
    if (!card) {
      card = document.createElement('div');
      card.id = 'dailyCalorieCard';
      card.setAttribute('role', 'button');
      card.setAttribute('tabindex', '0');
      card.setAttribute('title', 'Tap to configure formula & burn rate');
      card.addEventListener('click', openCalorieSettingsModal);
      mountCalorieCard(screenWeight, card);
    }

    var summary = computeMaintenanceSummary();
    if (!summary) {
      card.innerHTML =
        '<div class="dcc-left">' +
          '<div class="dcc-title-row"><span class="dcc-label">Today's Maintenance</span></div>' +
          '<div class="dcc-sub">Log weight &amp; tape measurements to calculate Katch-McArdle TDEE</div>' +
        '</div>' +
        '<div class="dcc-right">' +
          '<div class="dcc-val">--</div>' +
          '<div class="dcc-unit">kcal</div>' +
        '</div>';
      return;
    }

    var badgeHtml = summary.netGymCals > 0
      ? '<span class="dcc-badge">+' + summary.netGymCals + ' workout</span>'
      : '<span class="dcc-badge rest">Rest / Baseline</span>';

    var subText = summary.netGymCals > 0
      ? 'Base ' + summary.sedTdee.toLocaleString() + ' + ' + Math.round(summary.workout.minutes) + 'm @ ' + summary.activeBurnPerMin.toFixed(1) + ' kcal/m'
      : 'Katch-McArdle BMR+Sed (' + summary.lbmKg.toFixed(1) + ' kg LBM)';

    card.innerHTML =
      '<div class="dcc-left">' +
        '<div class="dcc-title-row">' +
          '<span class="dcc-label">Today's Maintenance</span>' +
          badgeHtml +
        '</div>' +
        '<div class="dcc-sub">' + subText + '</div>' +
      '</div>' +
      '<div class="dcc-right">' +
        '<div class="dcc-val">' + summary.totalMaintenance.toLocaleString() + '</div>' +
        '<div class="dcc-unit">kcal / day</div>' +
      '</div>';
  }

  function initCalorieCard() {
    renderDailyCalorieCard();

    document.addEventListener('click', function(e) {
      if (e.target.closest('#navTabWeight, #saveWeightBtn, #editLogSaveBtn, #editLogDeleteBtn, #modalConfirmFinishBtn')) {
        setTimeout(renderDailyCalorieCard, 60);
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initCalorieCard);
  } else {
    initCalorieCard();
  }
})();
