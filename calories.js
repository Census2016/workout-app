(function() {
  var KCAL_PER_KG_PER_MIN = 0.0656; // ~6.2 kcal/min at 94.45 kg (~4.5 METs lifting)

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
      '}' +
      '.dcc-left { display: flex; flex-direction: column; gap: 4px; min-width: 0; }' +
      '.dcc-title-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }' +
      '.dcc-label { font-size: 0.78rem; font-weight: 800; color: var(--muted); text-transform: uppercase; letter-spacing: 0.04em; }' +
      '.dcc-badge { font-size: 0.68rem; font-weight: 700; padding: 2px 8px; border-radius: 999px; background: rgba(16, 185, 129, 0.14); color: var(--green); border: 1px solid rgba(16, 185, 129, 0.3); }' +
      '.dcc-badge.rest { background: rgba(148, 163, 184, 0.12); color: var(--muted); border-color: var(--border); }' +
      '.dcc-sub { font-size: 0.8rem; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }' +
      '.dcc-right { text-align: right; flex-shrink: 0; }' +
      '.dcc-val { font-size: 1.5rem; font-weight: 900; color: var(--text); line-height: 1.1; font-variant-numeric: tabular-nums; }' +
      '.dcc-unit { font-size: 0.75rem; font-weight: 700; color: #60a5fa; }';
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

  function findSummaryGrid(screenWeight) {
    var wtEl = document.getElementById('statWtVal');
    var lbmEl = document.getElementById('statLbmVal');
    if (!wtEl || !lbmEl) return null;

    // Walk up from statWtVal until we reach the common ancestor holding all 3 stat cards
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

    // Fallback: place directly above the chart card wrapper
    var chartContainer = document.getElementById('weightChartContainer');
    var chartCard = chartContainer ? chartContainer.parentElement : null;
    if (chartCard && chartCard.parentNode) {
      chartCard.parentNode.insertBefore(card, chartCard);
    } else {
      screenWeight.appendChild(card);
    }
  }

  function renderDailyCalorieCard() {
    injectStyles();
    var screenWeight = document.getElementById('screen-weight');
    if (!screenWeight) return;

    var card = document.getElementById('dailyCalorieCard');
    if (!card) {
      card = document.createElement('div');
      card.id = 'dailyCalorieCard';
      mountCalorieCard(screenWeight, card);
    }

    var metrics = getLatestBodyMetrics();
    if (!metrics || !metrics.lbmKg) {
      card.innerHTML =
        '<div class="dcc-left">' +
          '<div class="dcc-title-row"><span class="dcc-label">Today\'s Maintenance</span></div>' +
          '<div class="dcc-sub">Log weight &amp; tape measurements to calculate Katch-McArdle TDEE</div>' +
        '</div>' +
        '<div class="dcc-right">' +
          '<div class="dcc-val">--</div>' +
          '<div class="dcc-unit">kcal</div>' +
        '</div>';
      return;
    }

    var bmr = 370 + (21.6 * metrics.lbmKg);
    var sedTdee = Math.round(bmr * 1.2);
    var restingPerMin = bmr / 1440;

    var workout = getTodayWorkoutMinutes();
    var netGymCals = 0;

    if (workout.minutes > 0) {
      var grossPerMin = metrics.weightKg * KCAL_PER_KG_PER_MIN;
      var netPerMin = Math.max(0, grossPerMin - restingPerMin);
      netGymCals = Math.round(workout.minutes * netPerMin);
    }

    var totalMaintenance = sedTdee + netGymCals;
    var badgeHtml = netGymCals > 0
      ? '<span class="dcc-badge">+' + netGymCals + ' workout</span>'
      : '<span class="dcc-badge rest">Rest / Baseline</span>';

    var subText = netGymCals > 0
      ? 'Base ' + sedTdee.toLocaleString() + ' + ' + Math.round(workout.minutes) + 'm lifting (' + workout.names.join(', ') + ')'
      : 'Katch-McArdle BMR+Sed (' + metrics.lbmKg.toFixed(1) + ' kg LBM)';

    card.innerHTML =
      '<div class="dcc-left">' +
        '<div class="dcc-title-row">' +
          '<span class="dcc-label">Today\'s Maintenance</span>' +
          badgeHtml +
        '</div>' +
        '<div class="dcc-sub">' + subText + '</div>' +
      '</div>' +
      '<div class="dcc-right">' +
        '<div class="dcc-val">' + totalMaintenance.toLocaleString() + '</div>' +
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
