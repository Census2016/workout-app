(function() {
  var BAR_STORAGE_KEY = 'elevate_plate_bar_wt';
  var barWeight = parseFloat(localStorage.getItem(BAR_STORAGE_KEY));
  if (isNaN(barWeight)) barWeight = 45;

  var PLATE_SPECS = [
    { wt: 45,  color: '#3b82f6', border: '#60a5fa', h: 112, w: 18, text: '#ffffff' },
    { wt: 35,  color: '#eab308', border: '#fde047', h: 98,  w: 16, text: '#090d16' },
    { wt: 25,  color: '#10b981', border: '#34d399', h: 86,  w: 15, text: '#052e16' },
    { wt: 10,  color: '#e2e8f0', border: '#ffffff', h: 68,  w: 12, text: '#0f172a' },
    { wt: 5,   color: '#ef4444', border: '#f87171', h: 56,  w: 11, text: '#ffffff' },
    { wt: 2.5, color: '#64748b', border: '#94a3b8', h: 46,  w: 10, text: '#ffffff' }
  ];

  function computePlates(targetTotal, barWt) {
    var total = parseFloat(targetTotal);
    if (isNaN(total) || total <= 0) {
      return { plates: [], perSide: 0, achievedTotal: barWt, remainder: 0, underBar: false };
    }
    if (total <= barWt) {
      return { plates: [], perSide: 0, achievedTotal: barWt, remainder: 0, underBar: total < barWt };
    }

    var perSide = (total - barWt) / 2;
    var remaining = Math.round(perSide * 100) / 100;
    var loaded = [];

    PLATE_SPECS.forEach(function(spec) {
      while (remaining + 0.001 >= spec.wt) {
        loaded.push(spec);
        remaining = Math.round((remaining - spec.wt) * 100) / 100;
      }
    });

    var loadedPerSide = loaded.reduce(function(sum, p) { return sum + p.wt; }, 0);
    var achievedTotal = barWt + (loadedPerSide * 2);

    return {
      plates: loaded,
      perSide: loadedPerSide,
      achievedTotal: achievedTotal,
      remainder: remaining,
      underBar: false
    };
  }

  function renderBarbellGraphic(result) {
    var svgW = 340;
    var svgH = 140;
    var cy = svgH / 2;

    var shaftHtml =
      '<rect x="10" y="' + (cy - 6) + '" width="82" height="12" rx="2" fill="#64748b" />' +
      '<rect x="92" y="' + (cy - 11) + '" width="12" height="22" rx="3" fill="#94a3b8" />' +
      '<rect x="104" y="' + (cy - 8) + '" width="222" height="16" rx="3" fill="#cbd5e1" />';

    var cursorX = 108;
    var platesHtml = result.plates.map(function(p) {
      var y = cy - (p.h / 2);
      var rect =
        '<rect x="' + cursorX + '" y="' + y + '" width="' + p.w + '" height="' + p.h + '" rx="3.5" fill="' + p.color + '" stroke="' + p.border + '" stroke-width="1.2" />';
      var label = '';
      if (p.w >= 12) {
        var lblStr = p.wt === 2.5 ? '2.5' : String(p.wt);
        label = '<text x="' + (cursorX + p.w / 2) + '" y="' + (cy + 3.5) + '" text-anchor="middle" fill="' + p.text + '" font-size="8.5" font-weight="800">' + lblStr + '</text>';
      }
      cursorX += p.w + 2;
      return rect + label;
    }).join('');

    var collarHtml = '';
    if (result.plates.length > 0 && cursorX < 312) {
      collarHtml =
        '<rect x="' + (cursorX + 2) + '" y="' + (cy - 14) + '" width="10" height="28" rx="2" fill="#475569" stroke="#94a3b8" stroke-width="1" />';
    }

    return '<svg viewBox="0 0 ' + svgW + ' ' + svgH + '" style="width:100%; max-width:340px; height:140px; display:block; margin:0 auto;">' +
      shaftHtml + platesHtml + collarHtml +
    '</svg>';
  }

  function updatePlateModalUI() {
    var inputEl = document.getElementById('plateTargetInput');
    var graphicEl = document.getElementById('plateGraphicContainer');
    var perSideEl = document.getElementById('platePerSideSummary');
    var totalEl = document.getElementById('plateTotalSummary');
    if (!inputEl || !graphicEl || !perSideEl || !totalEl) return;

    document.querySelectorAll('[data-bar-wt]').forEach(function(btn) {
      var w = parseFloat(btn.getAttribute('data-bar-wt'));
      btn.classList.toggle('active', w === barWeight);
    });

    var targetVal = parseFloat(inputEl.value);
    var res = computePlates(targetVal, barWeight);

    graphicEl.innerHTML = renderBarbellGraphic(res);

    if (!targetVal || targetVal <= 0) {
      perSideEl.textContent = 'Enter a target weight above';
      totalEl.textContent = 'Bar: ' + barWeight + ' lbs';
      return;
    }

    if (res.underBar) {
      perSideEl.textContent = 'Target is lighter than the ' + barWeight + ' lb bar';
      totalEl.textContent = 'Bar Only: ' + barWeight + ' lbs';
      return;
    }

    if (res.plates.length === 0) {
      perSideEl.textContent = 'Per Side: Empty Bar (0 lbs)';
    } else {
      var counts = [];
      res.plates.forEach(function(p) {
        var last = counts[counts.length - 1];
        if (last && last.wt === p.wt) {
          last.count++;
        } else {
          counts.push({ wt: p.wt, count: 1 });
        }
      });
      var breakdown = counts.map(function(c) {
        return c.count + ' × ' + c.wt + ' lb';
      }).join('  +  ');
      perSideEl.textContent = 'Per Side: ' + breakdown;
    }

    var totalLine = 'Loaded Total: ' + res.achievedTotal + ' lbs';
    if (res.remainder > 0) {
      totalLine += '  (' + (res.remainder * 2) + ' lb unachievable with standard plates)';
    }
    totalEl.textContent = totalLine;
  }

  function openPlateCalculator(initialWeight, exerciseName, setNumber) {
    var modal = document.getElementById('plateCalcModal');
    var inputEl = document.getElementById('plateTargetInput');
    var subEl = document.getElementById('plateCalcSub');
    if (!modal || !inputEl) return;

    if (subEl) {
      var label = (exerciseName && exerciseName.trim()) ? exerciseName.trim() : 'Barbell Load';
      subEl.textContent = setNumber ? (label + ' — Set ' + setNumber) : label;
    }

    var parsed = parseFloat(initialWeight);
    inputEl.value = (!isNaN(parsed) && parsed > 0) ? parsed : '';

    updatePlateModalUI();
    modal.classList.add('active');
    modal.style.display = 'flex';
  }

  function closePlateCalculator() {
    var modal = document.getElementById('plateCalcModal');
    if (modal) {
      modal.classList.remove('active');
      modal.style.display = 'none';
    }
  }

  function initPlateCalculator() {
    document.addEventListener('click', function(e) {
      var setCell = e.target.closest('table.sets-table td.set-cell');
      if (setCell) {
        var row = setCell.closest('tr');
        var lbsInput = row ? row.querySelector('input[data-field="lbs"]') : null;
        var card = setCell.closest('.exercise-card');
        var nameInput = card ? card.querySelector('input[data-field="ex-name"]') : null;
        var setIdxAttr = lbsInput ? lbsInput.getAttribute('data-set') : null;
        var setNum = setIdxAttr !== null ? (parseInt(setIdxAttr, 10) + 1) : null;

        openPlateCalculator(
          lbsInput ? lbsInput.value : '',
          nameInput ? nameInput.value : '',
          setNum
        );
        return;
      }

      var barBtn = e.target.closest('[data-bar-wt]');
      if (barBtn) {
        barWeight = parseFloat(barBtn.getAttribute('data-bar-wt')) || 0;
        localStorage.setItem(BAR_STORAGE_KEY, String(barWeight));
        updatePlateModalUI();
        return;
      }

      if (e.target.closest('#closePlateCalcBtn')) {
        closePlateCalculator();
        return;
      }

      var overlay = document.getElementById('plateCalcModal');
      if (overlay && e.target === overlay) {
        closePlateCalculator();
      }
    });

    var targetInput = document.getElementById('plateTargetInput');
    if (targetInput) {
      targetInput.addEventListener('input', updatePlateModalUI);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initPlateCalculator);
  } else {
    initPlateCalculator();
  }
})();
