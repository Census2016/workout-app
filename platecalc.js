(function() {
  var PLATES = [
    { weight: 45, label: '45', color: '#2563eb', textColor: '#ffffff', height: 96, width: 14 },
    { weight: 35, label: '35', color: '#eab308', textColor: '#111827', height: 86, width: 13 },
    { weight: 25, label: '25', color: '#16a34a', textColor: '#ffffff', height: 76, width: 12 },
    { weight: 10, label: '10', color: '#f8fafc', textColor: '#0f172a', height: 60, width: 10 },
    { weight: 5,  label: '5',  color: '#3b82f6', textColor: '#ffffff', height: 48, width: 9 },
    { weight: 2.5, label: '2.5', color: '#94a3b8', textColor: '#0f172a', height: 38, width: 8 }
  ];

  var BAR_OPTIONS = [
    { weight: 45, label: '45 lb' },
    { weight: 35, label: '35 lb' },
    { weight: 15, label: '15 lb' },
    { weight: 0,  label: '0 lb' }
  ];

  var selectedBarWeight = parseFloat(localStorage.getItem('elevate_bar_weight'));
  if (isNaN(selectedBarWeight)) selectedBarWeight = 45;

  function ensureModalExists() {
    var existing = document.getElementById('plateCalcModal');
    if (existing) {
      // Remove any stale markup from older index.html so IDs and structure are 100% guaranteed
      existing.parentNode.removeChild(existing);
    }

    var styleId = 'plateCalcDynamicStyles';
    if (!document.getElementById(styleId)) {
      var style = document.createElement('style');
      style.id = styleId;
      style.textContent =
        '#plateCalcModal { display:none; position:fixed; inset:0; background:rgba(0,0,0,0.76); z-index:90; align-items:center; justify-content:center; padding:16px; }' +
        '#plateCalcModal.active { display:flex; }' +
        '.pc-box { background:#1a212e; border:1px solid #283244; border-radius:18px; padding:20px; width:100%; max-width:420px; color:#f3f6fc; box-shadow:0 20px 45px rgba(0,0,0,0.65); }' +
        '.pc-header { display:flex; align-items:center; justify-content:space-between; margin-bottom:14px; }' +
        '.pc-header h3 { font-size:1.15rem; font-weight:800; margin:0; }' +
        '.pc-controls { display:grid; grid-template-columns:1fr 1.35fr; gap:10px; align-items:end; margin-bottom:14px; }' +
        '.pc-lbl { display:block; font-size:0.74rem; color:#8b98ae; font-weight:600; margin-bottom:5px; }' +
        '.pc-weight-wrap { display:flex; align-items:center; background:#141923; border:1px solid #283244; border-radius:10px; padding:0 10px; }' +
        '.pc-weight-wrap:focus-within { border-color:#3b82f6; }' +
        '#pcTargetInput { width:100%; background:transparent; border:none; color:#f3f6fc; font-size:1.15rem; font-weight:800; padding:9px 4px 9px 0; outline:none; }' +
        '.pc-unit { font-size:0.85rem; font-weight:700; color:#8b98ae; }' +
        '.pc-bar-seg { display:grid; grid-template-columns:repeat(4, 1fr); gap:4px; background:#141923; border:1px solid #283244; border-radius:10px; padding:4px; }' +
        '.pc-bar-btn { background:transparent; border:none; border-radius:7px; color:#8b98ae; font-size:0.78rem; font-weight:700; padding:7px 2px; cursor:pointer; }' +
        '.pc-bar-btn.active { background:#3b82f6; color:#ffffff; }' +
        '#pcGraphicBox { background:#141923; border:1px solid #283244; border-radius:14px; padding:10px 8px; margin-bottom:14px; min-height:132px; display:flex; align-items:center; justify-content:center; overflow:hidden; }' +
        '.pc-pills { display:flex; flex-direction:column; align-items:center; gap:8px; }' +
        '.pc-pill { background:#212a3a; border:1px solid #283244; border-radius:999px; padding:6px 16px; font-size:0.86rem; font-weight:700; color:#f3f6fc; text-align:center; }' +
        '.pc-pill-sub { font-size:0.82rem; color:#cbd5e1; }' +
        '.pc-warn { font-size:0.76rem; color:#f59e0b; text-align:center; margin-top:4px; }' +
        'td.set-cell { cursor:pointer; user-select:none; border-radius:8px; transition:background 0.15s, color 0.15s; }' +
        'td.set-cell:hover { background:rgba(59,130,246,0.16); color:#60a5fa; }';
      document.head.appendChild(style);
    }

    var barBtnsHtml = BAR_OPTIONS.map(function(b) {
      var activeCls = b.weight === selectedBarWeight ? ' active' : '';
      return '<button type="button" class="pc-bar-btn' + activeCls + '" data-pc-bar="' + b.weight + '">' + b.label + '</button>';
    }).join('');

    var modal = document.createElement('div');
    modal.id = 'plateCalcModal';
    modal.innerHTML =
      '<div class="pc-box" role="dialog" aria-modal="true" aria-labelledby="pcModalTitle">' +
        '<div class="pc-header">' +
          '<h3 id="pcModalTitle">Plate Calculator</h3>' +
          '<button type="button" class="sec sm" id="pcCloseBtn" aria-label="Close">&#10005;</button>' +
        '</div>' +
        '<div class="pc-controls">' +
          '<div>' +
            '<label class="pc-lbl" for="pcTargetInput">Target Weight</label>' +
            '<div class="pc-weight-wrap">' +
              '<input type="number" step="2.5" inputmode="decimal" id="pcTargetInput" placeholder="135" />' +
              '<span class="pc-unit">lbs</span>' +
            '</div>' +
          '</div>' +
          '<div>' +
            '<label class="pc-lbl">Barbell Weight</label>' +
            '<div class="pc-bar-seg" id="pcBarSeg">' + barBtnsHtml + '</div>' +
          '</div>' +
        '</div>' +
        '<div id="pcGraphicBox"></div>' +
        '<div class="pc-pills">' +
          '<div class="pc-pill" id="pcPerSideText">Per Side: Bar Only</div>' +
          '<div class="pc-pill pc-pill-sub" id="pcTotalText">Total: 45 lbs</div>' +
        '</div>' +
        '<div class="pc-warn" id="pcRemainderWarn" style="display:none;"></div>' +
      '</div>';

    document.body.appendChild(modal);

    document.getElementById('pcCloseBtn').addEventListener('click', closePlateCalculator);
    modal.addEventListener('click', function(e) {
      if (e.target === modal) closePlateCalculator();
    });

    var inputEl = document.getElementById('pcTargetInput');
    inputEl.addEventListener('input', function() {
      renderPlateCalculation(parseFloat(inputEl.value));
    });

    document.getElementById('pcBarSeg').addEventListener('click', function(e) {
      var btn = e.target.closest('[data-pc-bar]');
      if (!btn) return;
      selectedBarWeight = parseFloat(btn.getAttribute('data-pc-bar')) || 0;
      localStorage.setItem('elevate_bar_weight', String(selectedBarWeight));
      document.querySelectorAll('#pcBarSeg .pc-bar-btn').forEach(function(b) {
        b.classList.toggle('active', parseFloat(b.getAttribute('data-pc-bar')) === selectedBarWeight);
      });
      renderPlateCalculation(parseFloat(inputEl.value));
    });
  }

  function calculatePlatesPerSide(targetWeight, barWeight) {
    if (isNaN(targetWeight) || targetWeight <= barWeight) {
      return { plates: [], counts: [], loadedTotal: isNaN(targetWeight) ? barWeight : barWeight, remainderPerSide: 0 };
    }

    var perSide = (targetWeight - barWeight) / 2;
    var remaining = Math.round(perSide * 100) / 100;
    var plates = [];
    var counts = [];

    PLATES.forEach(function(p) {
      var count = Math.floor((remaining + 0.0001) / p.weight);
      if (count > 0) {
        counts.push({ plate: p, count: count });
        for (var i = 0; i < count; i++) {
          plates.push(p);
        }
        remaining = Math.round((remaining - count * p.weight) * 100) / 100;
      }
    });

    var actualPerSide = plates.reduce(function(sum, p) { return sum + p.weight; }, 0);
    var loadedTotal = barWeight + actualPerSide * 2;

    return {
      plates: plates,
      counts: counts,
      loadedTotal: loadedTotal,
      remainderPerSide: remaining
    };
  }

  function buildBarbellSvg(plates, barWeight) {
    var w = 340;
    var h = 114;
    var cy = h / 2;

    var shaftColor = '#94a3b8';
    var sleeveColor = '#cbd5e1';
    var collarColor = '#64748b';

    var svg = '<svg viewBox="0 0 ' + w + ' ' + h + '" style="width:100%; max-width:340px; height:114px; display:block;">';

    if (barWeight > 0) {
      // Main bar shaft (left side)
      svg += '<rect x="12" y="' + (cy - 4) + '" width="102" height="8" rx="2" fill="' + shaftColor + '" />';
      // Inner sleeve collar
      svg += '<rect x="114" y="' + (cy - 11) + '" width="10" height="22" rx="2" fill="' + collarColor + '" />';
      // Loading sleeve
      svg += '<rect x="124" y="' + (cy - 6) + '" width="196" height="12" rx="3" fill="' + sleeveColor + '" />';
    } else {
      // Machine / Sled loading pin (0 lb bar)
      svg += '<rect x="52" y="' + (cy - 14) + '" width="10" height="28" rx="2" fill="' + collarColor + '" />';
      svg += '<rect x="62" y="' + (cy - 6) + '" width="230" height="12" rx="3" fill="' + sleeveColor + '" />';
    }

    var startX = barWeight > 0 ? 127 : 65;
    var curX = startX;

    plates.forEach(function(p) {
      var pw = p.width;
      var ph = p.height;
      var py = cy - ph / 2;

      svg += '<rect x="' + curX + '" y="' + py + '" width="' + pw + '" height="' + ph + '" rx="3" fill="' + p.color + '" stroke="#0f172a" stroke-width="1.2" />';

      if (pw >= 10) {
        var fontSize = p.label.length > 2 ? 7.5 : 8.5;
        svg += '<text x="' + (curX + pw / 2) + '" y="' + (cy + 3) + '" text-anchor="middle" fill="' + p.textColor + '" font-size="' + fontSize + '" font-weight="800">' + p.label + '</text>';
      }
      curX += pw + 2;
    });

    // Spring collar clip after plates
    if (plates.length > 0 && curX + 12 < w - 8) {
      svg += '<rect x="' + (curX + 1) + '" y="' + (cy - 9) + '" width="8" height="18" rx="2" fill="#475569" stroke="#0f172a" stroke-width="1" />';
    }

    svg += '</svg>';
    return svg;
  }

  function renderPlateCalculation(targetWeight) {
    var graphicBox = document.getElementById('pcGraphicBox');
    var perSideEl = document.getElementById('pcPerSideText');
    var totalEl = document.getElementById('pcTotalText');
    var warnEl = document.getElementById('pcRemainderWarn');
    if (!graphicBox || !perSideEl || !totalEl) return;

    var bar = selectedBarWeight;
    var calc = calculatePlatesPerSide(targetWeight, bar);

    graphicBox.innerHTML = buildBarbellSvg(calc.plates, bar);

    if (calc.counts.length === 0) {
      perSideEl.textContent = bar > 0 ? 'Per Side: Bar Only' : 'Per Side: No Plates';
    } else {
      var summary = calc.counts.map(function(item) {
        return item.count + ' × ' + item.plate.label + ' lb';
      }).join(', ');
      perSideEl.textContent = 'Per Side: ' + summary;
    }

    totalEl.textContent = 'Total: ' + calc.loadedTotal + ' lbs';

    if (warnEl) {
      if (!isNaN(targetWeight) && targetWeight > 0 && targetWeight < bar) {
        warnEl.style.display = 'block';
        warnEl.textContent = 'Target weight is less than the ' + bar + ' lb bar.';
      } else if (calc.remainderPerSide > 0) {
        warnEl.style.display = 'block';
        warnEl.textContent = 'Closest loadable weight shown (' + (calc.remainderPerSide * 2) + ' lbs short of ' + targetWeight + ' lbs).';
      } else {
        warnEl.style.display = 'none';
      }
    }
  }

  function openPlateCalculator(initialWeight) {
    ensureModalExists();
    var modal = document.getElementById('plateCalcModal');
    var inputEl = document.getElementById('pcTargetInput');
    var wt = parseFloat(initialWeight);

    if (!isNaN(wt) && wt > 0) {
      inputEl.value = wt;
    } else {
      inputEl.value = selectedBarWeight > 0 ? selectedBarWeight : 45;
    }

    renderPlateCalculation(parseFloat(inputEl.value));
    modal.classList.add('active');
  }

  function closePlateCalculator() {
    var modal = document.getElementById('plateCalcModal');
    if (modal) modal.classList.remove('active');
  }

  function initPlateCalc() {
    ensureModalExists();

    document.addEventListener('click', function(e) {
      var setCell = e.target.closest('td.set-cell');
      if (!setCell) return;

      var row = setCell.closest('tr');
      var lbsInput = row ? row.querySelector('input[data-field="lbs"]') : null;
      var rowWeight = lbsInput ? parseFloat(lbsInput.value) : NaN;

      openPlateCalculator(rowWeight);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initPlateCalc);
  } else {
    initPlateCalc();
  }
})();
