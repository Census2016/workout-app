// bodycomp.js - Body Composition & Check-In Logic (v28)

(function () {
  const STORAGE_KEY = 'bodyCompEntries_v1';
  const PROFILE_KEY = 'bodyCompProfile_v1';

  let chartMetric = 'weight'; // 'weight' | 'bf' | 'lbm'
  let chartRange = 'ALL';     // '1W' | '1M' | '3M' | 'ALL'
  let editingIndex = null;

  function loadEntries() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (e) {
      return [];
    }
  }

  function saveEntries(entries) {
    entries.sort((a, b) => new Date(b.date) - new Date(a.date));
    localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
  }

  function loadProfile() {
    try {
      const raw = localStorage.getItem(PROFILE_KEY);
      return raw ? JSON.parse(raw) : { sex: 'male', heightIn: 70 };
    } catch (e) {
      return { sex: 'male', heightIn: 70 };
    }
  }

  function saveProfile(profile) {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  }

  function lbsToKg(lbs) {
    return lbs * 0.45359237;
  }

  function kgToLbs(kg) {
    return kg / 0.45359237;
  }

  function calcNavyBF({ sex, heightIn, neckIn, waistIn, hipIn }) {
    if (!heightIn || !neckIn || !waistIn) return null;
    if (sex === 'female') {
      if (!hipIn) return null;
      const diff = waistIn + hipIn - neckIn;
      if (diff <= 0) return null;
      const bf = 163.205 * Math.log10(diff) - 97.684 * Math.log10(heightIn) - 78.387;
      return isFinite(bf) ? Math.max(2, Math.min(70, bf)) : null;
    } else {
      const diff = waistIn - neckIn;
      if (diff <= 0) return null;
      const bf = 86.010 * Math.log10(diff) - 70.041 * Math.log10(heightIn) + 36.76;
      return isFinite(bf) ? Math.max(2, Math.min(70, bf)) : null;
    }
  }

  function enrichEntries(entries) {
    // Sort ascending temporarily to find nearest measured LBM
    const asc = [...entries].map((item, origIdx) => ({ ...item, _origIdx: origIdx }))
      .sort((a, b) => new Date(a.date) - new Date(b.date));

    asc.forEach((item) => {
      if (item.bf != null && isFinite(item.bf)) {
        item.measured = true;
        item.effectiveBf = Number(item.bf);
        item.effectiveLbm = item.weightLbs * (1 - item.effectiveBf / 100);
      } else {
        item.measured = false;
        item.effectiveBf = null;
        item.effectiveLbm = null;
      }
    });

    // Bidirectional nearest measured LBM estimation for scale-only entries
    for (let i = 0; i < asc.length; i++) {
      if (!asc[i].measured) {
        let best = null;
        let bestDist = Infinity;
        const t = new Date(asc[i].date).getTime();
        for (let j = 0; j < asc.length; j++) {
          if (asc[j].measured && asc[j].effectiveLbm != null) {
            const dist = Math.abs(new Date(asc[j].date).getTime() - t);
            if (dist < bestDist) {
              bestDist = dist;
              best = asc[j];
            }
          }
        }
        if (best && asc[i].weightLbs > 0) {
          asc[i].effectiveLbm = best.effectiveLbm;
          const estBf = ((asc[i].weightLbs - best.effectiveLbm) / asc[i].weightLbs) * 100;
          asc[i].effectiveBf = Math.max(2, Math.min(70, estBf));
        }
      }
    }

    // Restore original descending order
    const byOrig = new Array(entries.length);
    asc.forEach((item) => {
      byOrig[item._origIdx] = item;
    });
    return byOrig;
  }

  function formatDisplayDate(dateStr) {
    if (!dateStr) return '';
    const parts = dateStr.split('-');
    if (parts.length !== 3) return dateStr;
    const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  }

  function ensureEditModal() {
    let modal = document.getElementById('editEntryModal');
    if (modal) return modal;

    modal = document.createElement('div');
    modal.id = 'editEntryModal';
    modal.style.cssText = [
      'display:none',
      'position:fixed',
      'inset:0',
      'background:rgba(5,9,17,0.82)',
      'backdrop-filter:blur(6px)',
      'z-index:9999',
      'align-items:center',
      'justify-content:center',
      'padding:16px'
    ].join(';');

    modal.innerHTML = `
      <div style="background:#131b2b;border:1px solid #243044;border-radius:18px;width:100%;max-width:420px;padding:20px;color:#f1f5f9;box-shadow:0 20px 50px rgba(0,0,0,0.6);">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:16px;">
          <h3 style="margin:0;font-size:18px;font-weight:700;">Edit Body Comp Entry</h3>
          <button type="button" id="closeEditModalX" style="background:#1e293b;color:#cbd5e1;border:1px solid #334155;border-radius:10px;width:32px;height:32px;cursor:pointer;font-size:16px;">✕</button>
        </div>

        <div style="display:grid;gap:12px;">
          <div>
            <label style="display:block;font-size:12px;color:#94a3b8;margin-bottom:4px;">Date</label>
            <input type="date" id="editEntryDate" style="width:100%;box-sizing:border-box;background:#0b111e;border:1px solid #293548;border-radius:10px;padding:10px 12px;color:#f8fafc;font-size:14px;">
          </div>

          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
            <div>
              <label style="display:block;font-size:12px;color:#94a3b8;margin-bottom:4px;">Weight (lbs)</label>
              <input type="number" step="0.1" id="editEntryLbs" style="width:100%;box-sizing:border-box;background:#0b111e;border:1px solid #293548;border-radius:10px;padding:10px 12px;color:#f8fafc;font-size:14px;">
            </div>
            <div>
              <label style="display:block;font-size:12px;color:#94a3b8;margin-bottom:4px;">Weight (kg)</label>
              <input type="number" step="0.1" id="editEntryKg" style="width:100%;box-sizing:border-box;background:#0b111e;border:1px solid #293548;border-radius:10px;padding:10px 12px;color:#f8fafc;font-size:14px;">
            </div>
          </div>

          <div style="border-top:1px solid #1e293b;padding-top:10px;margin-top:2px;">
            <div style="font-size:12px;font-weight:600;color:#94a3b8;margin-bottom:8px;">Optional Navy Tape Measurements (inches)</div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
              <div>
                <label style="display:block;font-size:11px;color:#64748b;margin-bottom:3px;">Height (in)</label>
                <input type="number" step="0.1" id="editEntryHeight" placeholder="70" style="width:100%;box-sizing:border-box;background:#0b111e;border:1px solid #293548;border-radius:10px;padding:8px 10px;color:#f8fafc;font-size:13px;">
              </div>
              <div>
                <label style="display:block;font-size:11px;color:#64748b;margin-bottom:3px;">Neck (in)</label>
                <input type="number" step="0.1" id="editEntryNeck" placeholder="Optional" style="width:100%;box-sizing:border-box;background:#0b111e;border:1px solid #293548;border-radius:10px;padding:8px 10px;color:#f8fafc;font-size:13px;">
              </div>
              <div>
                <label style="display:block;font-size:11px;color:#64748b;margin-bottom:3px;">Waist (in)</label>
                <input type="number" step="0.1" id="editEntryWaist" placeholder="Optional" style="width:100%;box-sizing:border-box;background:#0b111e;border:1px solid #293548;border-radius:10px;padding:8px 10px;color:#f8fafc;font-size:13px;">
              </div>
              <div>
                <label style="display:block;font-size:11px;color:#64748b;margin-bottom:3px;">Hip (in, females)</label>
                <input type="number" step="0.1" id="editEntryHip" placeholder="Optional" style="width:100%;box-sizing:border-box;background:#0b111e;border:1px solid #293548;border-radius:10px;padding:8px 10px;color:#f8fafc;font-size:13px;">
              </div>
            </div>
          </div>

          <div id="editEntryPreview" style="background:#0f172a;border:1px solid #1e293b;border-radius:10px;padding:9px 12px;font-size:12px;color:#93c5fd;">
            Scale-only entry (BF% auto-estimated from nearest tape measurement)
          </div>

          <div style="display:flex;gap:10px;margin-top:6px;">
            <button type="button" id="deleteEditEntryBtn" style="background:rgba(239,68,68,0.14);color:#f87171;border:1px solid rgba(239,68,68,0.35);border-radius:12px;padding:10px 14px;font-size:13px;font-weight:600;cursor:pointer;">Delete</button>
            <button type="button" id="cancelEditEntryBtn" style="flex:1;background:#1e293b;color:#cbd5e1;border:1px solid #334155;border-radius:12px;padding:10px 14px;font-size:13px;font-weight:600;cursor:pointer;">Cancel</button>
            <button type="button" id="saveEditEntryBtn" style="flex:1.4;background:#2563eb;color:#ffffff;border:none;border-radius:12px;padding:10px 14px;font-size:13px;font-weight:600;cursor:pointer;">Save Changes</button>
          </div>
        </div>
      </div>
    `;

    document.body.appendChild(modal);

    const lbsInput = modal.querySelector('#editEntryLbs');
    const kgInput = modal.querySelector('#editEntryKg');
    const hInput = modal.querySelector('#editEntryHeight');
    const nInput = modal.querySelector('#editEntryNeck');
    const wInput = modal.querySelector('#editEntryWaist');
    const hipInput = modal.querySelector('#editEntryHip');
    const previewEl = modal.querySelector('#editEntryPreview');

    function updateModalPreview() {
      const profile = loadProfile();
      const lbs = parseFloat(lbsInput.value);
      const heightIn = parseFloat(hInput.value) || profile.heightIn || 70;
      const neckIn = parseFloat(nInput.value);
      const waistIn = parseFloat(wInput.value);
      const hipIn = parseFloat(hipInput.value);
      const bf = calcNavyBF({ sex: profile.sex || 'male', heightIn, neckIn, waistIn, hipIn });
      if (bf != null && isFinite(lbs) && lbs > 0) {
        const lbm = lbs * (1 - bf / 100);
        previewEl.textContent = `Measured Navy BF%: ${bf.toFixed(1)}% · Lean Mass: ${lbm.toFixed(1)} lbs`;
      } else {
        previewEl.textContent = 'Scale-only entry (BF% & Lean Mass auto-estimated from nearest measured log)';
      }
    }

    lbsInput.addEventListener('input', () => {
      const v = parseFloat(lbsInput.value);
      if (isFinite(v)) kgInput.value = lbsToKg(v).toFixed(1);
      updateModalPreview();
    });

    kgInput.addEventListener('input', () => {
      const v = parseFloat(kgInput.value);
      if (isFinite(v)) lbsInput.value = kgToLbs(v).toFixed(1);
      updateModalPreview();
    });

    [hInput, nInput, wInput, hipInput].forEach((el) => el.addEventListener('input', updateModalPreview));

    const closeModal = () => {
      modal.style.display = 'none';
      editingIndex = null;
    };

    modal.querySelector('#closeEditModalX').addEventListener('click', closeModal);
    modal.querySelector('#cancelEditEntryBtn').addEventListener('click', closeModal);
    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeModal();
    });

    modal.querySelector('#deleteEditEntryBtn').addEventListener('click', () => {
      if (editingIndex == null) return;
      const entries = loadEntries();
      if (editingIndex >= 0 && editingIndex < entries.length) {
        entries.splice(editingIndex, 1);
        saveEntries(entries);
      }
      closeModal();
      renderBodyComp();
    });

    modal.querySelector('#saveEditEntryBtn').addEventListener('click', () => {
      if (editingIndex == null) return;
      const entries = loadEntries();
      if (editingIndex < 0 || editingIndex >= entries.length) return;

      const profile = loadProfile();
      const date = modal.querySelector('#editEntryDate').value || entries[editingIndex].date;
      const weightLbs = parseFloat(lbsInput.value);
      if (!isFinite(weightLbs) || weightLbs <= 0) return;

      const heightIn = parseFloat(hInput.value) || profile.heightIn || 70;
      const neckIn = parseFloat(nInput.value);
      const waistIn = parseFloat(wInput.value);
      const hipIn = parseFloat(hipInput.value);
      const bf = calcNavyBF({ sex: profile.sex || 'male', heightIn, neckIn, waistIn, hipIn });

      entries[editingIndex] = {
        ...entries[editingIndex],
        date,
        weightLbs: Number(weightLbs.toFixed(1)),
        heightIn: isFinite(heightIn) ? heightIn : undefined,
        neckIn: isFinite(neckIn) ? neckIn : undefined,
        waistIn: isFinite(waistIn) ? waistIn : undefined,
        hipIn: isFinite(hipIn) ? hipIn : undefined,
        bf: bf != null ? Number(bf.toFixed(1)) : null
      };

      saveEntries(entries);
      closeModal();
      renderBodyComp();
    });

    return modal;
  }

  window.openEditEntryModal = function (idx) {
    const entries = loadEntries();
    if (idx < 0 || idx >= entries.length) return;
    editingIndex = idx;
    const item = entries[idx];
    const profile = loadProfile();
    const modal = ensureEditModal();

    modal.querySelector('#editEntryDate').value = item.date || '';
    modal.querySelector('#editEntryLbs').value = item.weightLbs != null ? Number(item.weightLbs).toFixed(1) : '';
    modal.querySelector('#editEntryKg').value = item.weightLbs != null ? lbsToKg(Number(item.weightLbs)).toFixed(1) : '';
    modal.querySelector('#editEntryHeight').value = item.heightIn || profile.heightIn || '';
    modal.querySelector('#editEntryNeck').value = item.neckIn || '';
    modal.querySelector('#editEntryWaist').value = item.waistIn || '';
    modal.querySelector('#editEntryHip').value = item.hipIn || '';

    const previewEl = modal.querySelector('#editEntryPreview');
    if (item.bf != null) {
      const lbm = item.weightLbs * (1 - item.bf / 100);
      previewEl.textContent = `Measured Navy BF%: ${Number(item.bf).toFixed(1)}% · Lean Mass: ${lbm.toFixed(1)} lbs`;
    } else {
      previewEl.textContent = 'Scale-only entry (BF% & Lean Mass auto-estimated from nearest measured log)';
    }

    modal.style.display = 'flex';
  };

  function updateHeroCards(enriched) {
    const wVal = document.getElementById('heroWeightVal');
    const wDelta = document.getElementById('heroWeightDelta');
    const bfVal = document.getElementById('heroBfVal');
    const bfDelta = document.getElementById('heroBfDelta');
    const lbmVal = document.getElementById('heroLbmVal');
    const lbmDelta = document.getElementById('heroLbmDelta');

    if (!enriched.length) {
      if (wVal) wVal.textContent = '-- lbs';
      if (wDelta) { wDelta.textContent = 'No data'; wDelta.className = 'bc-delta neutral'; }
      if (bfVal) bfVal.textContent = '--%';
      if (bfDelta) { bfDelta.textContent = 'No data'; bfDelta.className = 'bc-delta neutral'; }
      if (lbmVal) lbmVal.textContent = '-- lbs';
      if (lbmDelta) { lbmDelta.textContent = 'No data'; lbmDelta.className = 'bc-delta neutral'; }
      return;
    }

    const latest = enriched[0];
    const prev = enriched.length > 1 ? enriched[1] : null;

    if (wVal) wVal.textContent = `${latest.weightLbs.toFixed(1)} lbs`;
    if (wDelta) {
      if (prev) {
        const diff = latest.weightLbs - prev.weightLbs;
        const sign = diff > 0 ? '+' : '';
        wDelta.textContent = `${sign}${diff.toFixed(1)} lbs (vs Last)`;
        wDelta.className = `bc-delta ${diff <= 0 ? 'good' : 'warn'}`;
      } else {
        wDelta.textContent = 'Baseline';
        wDelta.className = 'bc-delta neutral';
      }
    }

    if (bfVal) bfVal.textContent = latest.effectiveBf != null ? `${latest.effectiveBf.toFixed(1)}%` : '--%';
    if (bfDelta) {
      if (prev && latest.effectiveBf != null && prev.effectiveBf != null) {
        const diff = latest.effectiveBf - prev.effectiveBf;
        const sign = diff > 0 ? '+' : '';
        bfDelta.textContent = `${sign}${diff.toFixed(1)}% (vs Last)`;
        bfDelta.className = `bc-delta ${diff <= 0 ? 'good' : 'warn'}`;
      } else {
        bfDelta.textContent = 'Baseline';
        bfDelta.className = 'bc-delta neutral';
      }
    }

    if (lbmVal) lbmVal.textContent = latest.effectiveLbm != null ? `${latest.effectiveLbm.toFixed(1)} lbs` : '-- lbs';
    if (lbmDelta) {
      if (prev && latest.effectiveLbm != null && prev.effectiveLbm != null) {
        const diff = latest.effectiveLbm - prev.effectiveLbm;
        const sign = diff > 0 ? '+' : '';
        lbmDelta.textContent = `${sign}${diff.toFixed(1)} lbs (vs Last)`;
        lbmDelta.className = `bc-delta ${diff >= 0 ? 'good' : 'warn'}`;
      } else {
        lbmDelta.textContent = 'Baseline';
        lbmDelta.className = 'bc-delta neutral';
      }
    }
  }

  function renderChart(enriched) {
    const container = document.getElementById('weightChartContainer');
    if (!container) return;

    const now = Date.now();
    const cutoffDays = { '1W': 7, '1M': 30, '3M': 90, 'ALL': null }[chartRange];

    let points = [...enriched].reverse().filter((item) => {
      if (cutoffDays != null) {
        const ageDays = (now - new Date(item.date).getTime()) / (1000 * 60 * 60 * 24);
        if (ageDays > cutoffDays) return false;
      }
      if (chartMetric === 'weight') return item.weightLbs != null;
      if (chartMetric === 'bf') return item.effectiveBf != null;
      if (chartMetric === 'lbm') return item.effectiveLbm != null;
      return false;
    });

    if (!points.length) {
      container.innerHTML = `<div style="height:150px;display:flex;align-items:center;justify-content:center;color:#64748b;font-size:13px;">No entries in selected range</div>`;
      return;
    }

    const getVal = (p) => {
      if (chartMetric === 'bf') return p.effectiveBf;
      if (chartMetric === 'lbm') return p.effectiveLbm;
      return p.weightLbs;
    };

    const unit = chartMetric === 'bf' ? '%' : ' lbs';
    const W = 560;
    const H = 160;
    const padL = 36;
    const padR = 36;
    const padT = 30;
    const padB = 32;

    if (points.length === 1) {
      const val = getVal(points[0]);
      const cx = W / 2;
      const cy = H / 2;
      container.innerHTML = `
        <svg viewBox="0 0 ${W} ${H}" style="width:100%;height:160px;overflow:visible;">
          <line x1="${padL}" y1="${cy}" x2="${W - padR}" y2="${cy}" stroke="#273449" stroke-width="1.5" stroke-dasharray="4 4" />
          <circle cx="${cx}" cy="${cy}" r="9" fill="rgba(59,130,246,0.22)" />
          <circle cx="${cx}" cy="${cy}" r="4.5" fill="#ffffff" stroke="#3b82f6" stroke-width="2.5" />
          <text x="${cx}" y="${cy - 14}" text-anchor="middle" fill="#f8fafc" font-size="12" font-weight="700">${val.toFixed(1)}${unit}</text>
          <text x="${cx}" y="${H - 6}" text-anchor="middle" fill="#64748b" font-size="11">${formatDisplayDate(points[0].date)}</text>
        </svg>
      `;
      return;
    }

    const vals = points.map(getVal);
    let minV = Math.min(...vals);
    let maxV = Math.max(...vals);
    if (maxV - minV < 0.5) {
      minV -= 1;
      maxV += 1;
    } else {
      const pad = (maxV - minV) * 0.18;
      minV -= pad;
      maxV += pad;
    }

    const coords = points.map((p, idx) => {
      const x = padL + (idx / (points.length - 1)) * (W - padL - padR);
      const norm = (getVal(p) - minV) / (maxV - minV);
      const y = H - padB - norm * (H - padT - padB);
      return { x, y, val: getVal(p), date: p.date };
    });

    const linePath = coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ');
    const areaPath = `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${H - padB} L ${coords[0].x.toFixed(1)} ${H - padB} Z`;
    const last = coords[coords.length - 1];
    const first = coords[0];

    container.innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" style="width:100%;height:160px;overflow:visible;">
        <defs>
          <linearGradient id="bcAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#3b82f6" stop-opacity="0.38" />
            <stop offset="100%" stop-color="#3b82f6" stop-opacity="0.0" />
          </linearGradient>
        </defs>
        <path d="${areaPath}" fill="url(#bcAreaGrad)" />
        <path d="${linePath}" fill="none" stroke="#3b82f6" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />
        ${coords.map((c, i) => i === coords.length - 1 ? '' : `<circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="3.5" fill="#3b82f6" />`).join('')}
        <circle cx="${last.x.toFixed(1)}" cy="${last.y.toFixed(1)}" r="8" fill="rgba(59,130,246,0.28)" />
        <circle cx="${last.x.toFixed(1)}" cy="${last.y.toFixed(1)}" r="4.5" fill="#ffffff" stroke="#3b82f6" stroke-width="2.5" />
        <text x="${last.x.toFixed(1)}" y="${(last.y - 12).toFixed(1)}" text-anchor="end" fill="#f8fafc" font-size="12" font-weight="700">${last.val.toFixed(1)}${unit}</text>
        <text x="${first.x.toFixed(1)}" y="${H - 6}" text-anchor="start" fill="#64748b" font-size="11">${formatDisplayDate(first.date)}</text>
        <text x="${last.x.toFixed(1)}" y="${H - 6}" text-anchor="end" fill="#64748b" font-size="11">${formatDisplayDate(last.date)}</text>
      </svg>
    `;
  }

  function renderHistoryList(enriched) {
    const listEl = document.getElementById('weightHistoryList');
    if (!listEl) return;

    if (!enriched.length) {
      listEl.innerHTML = `<div style="background:#131b2b;border:1px solid #1e293b;border-radius:14px;padding:18px;text-align:center;color:#64748b;font-size:13px;">No check-ins logged yet. Tap "+ Log Check-In" above to record your first entry.</div>`;
      return;
    }

    // Remove any duplicate static header inside #weightHistoryList if present
    listEl.innerHTML = enriched.map((item, idx) => {
      const kg = lbsToKg(item.weightLbs).toFixed(1);
      const bfText = item.effectiveBf != null ? `${item.effectiveBf.toFixed(1)}%` : '--';
      const lbmText = item.effectiveLbm != null ? `${item.effectiveLbm.toFixed(1)} lbs` : '--';
      const estTag = !item.measured && item.effectiveBf != null ? ' <span style="font-size:10px;color:#64748b;">est</span>' : '';

      return `
        <div
          role="button"
          tabindex="0"
          data-entry-index="${idx}"
          onclick="window.openEditEntryModal(${idx})"
          onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();window.openEditEntryModal(${idx});}"
          style="display:grid;grid-template-columns:96px 1fr 72px 90px;align-items:center;gap:8px;background:#131b2b;border:1px solid #1f2b3e;border-radius:14px;padding:13px 14px;margin-bottom:8px;cursor:pointer;transition:border-color 0.15s,background 0.15s;"
          onmouseover="this.style.borderColor='#3b82f6';this.style.background='#172236';"
          onmouseout="this.style.borderColor='#1f2b3e';this.style.background='#131b2b';"
        >
          <div style="font-size:13px;font-weight:600;color:#e2e8f0;line-height:1.25;">${formatDisplayDate(item.date)}</div>
          <div style="font-size:13px;color:#f8fafc;font-weight:600;line-height:1.25;">
            ${item.weightLbs.toFixed(1)} lbs <span style="color:#94a3b8;font-weight:400;">/ ${kg} kg</span>
          </div>
          <div style="font-size:13px;font-weight:600;color:#f8fafc;text-align:right;">${bfText}${estTag}</div>
          <div style="font-size:13px;font-weight:600;color:#93c5fd;text-align:right;">${lbmText}</div>
        </div>
      `;
    }).join('');
  }

  function renderBodyComp() {
    const entries = loadEntries();
    const enriched = enrichEntries(entries);
    updateHeroCards(enriched);
    renderChart(enriched);
    renderHistoryList(enriched);
  }

  function wireControls() {
    // Chart metric toggles
    document.querySelectorAll('[data-chart-metric]').forEach((btn) => {
      btn.addEventListener('click', () => {
        chartMetric = btn.getAttribute('data-chart-metric') || 'weight';
        document.querySelectorAll('[data-chart-metric]').forEach((b) => {
          b.classList.toggle('active', b === btn);
        });
        renderChart(enrichEntries(loadEntries()));
      });
    });

    // Chart range toggles
    document.querySelectorAll('[data-chart-range]').forEach((btn) => {
      btn.addEventListener('click', () => {
        chartRange = btn.getAttribute('data-chart-range') || 'ALL';
        document.querySelectorAll('[data-chart-range]').forEach((b) => {
          b.classList.toggle('active', b === btn);
        });
        renderChart(enrichEntries(loadEntries()));
      });
    });

    // Check-in drawer toggle
    const toggleBtn = document.getElementById('toggleCheckInBtn');
    const drawer = document.getElementById('checkInDrawer');
    if (toggleBtn && drawer) {
      toggleBtn.addEventListener('click', () => {
        const isOpen = drawer.style.display === 'block';
        drawer.style.display = isOpen ? 'none' : 'block';
        if (!isOpen) {
          const dateEl = document.getElementById('bcDate');
          if (dateEl && !dateEl.value) {
            const now = new Date();
            const yyyy = now.getFullYear();
            const mm = String(now.getMonth() + 1).padStart(2, '0');
            const dd = String(now.getDate()).padStart(2, '0');
            dateEl.value = `${yyyy}-${mm}-${dd}`;
          }
          const profile = loadProfile();
          const hEl = document.getElementById('bcHeight');
          if (hEl && !hEl.value && profile.heightIn) hEl.value = profile.heightIn;
        }
      });
    }

    // Sex segmented buttons
    document.querySelectorAll('[data-bc-sex]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sex = btn.getAttribute('data-bc-sex');
        const profile = loadProfile();
        profile.sex = sex;
        saveProfile(profile);
        document.querySelectorAll('[data-bc-sex]').forEach((b) => b.classList.toggle('active', b === btn));
        const hipRow = document.getElementById('bcHipWrap');
        if (hipRow) hipRow.style.display = sex === 'female' ? 'block' : 'none';
        updateCheckInPreview();
      });
    });

    // Sync lbs <-> kg in check-in form
    const wLbsEl = document.getElementById('bcWeightLbs');
    const wKgEl = document.getElementById('bcWeightKg');
    if (wLbsEl && wKgEl) {
      wLbsEl.addEventListener('input', () => {
        const v = parseFloat(wLbsEl.value);
        if (isFinite(v)) wKgEl.value = lbsToKg(v).toFixed(1);
        updateCheckInPreview();
      });
      wKgEl.addEventListener('input', () => {
        const v = parseFloat(wKgEl.value);
        if (isFinite(v)) wLbsEl.value = kgToLbs(v).toFixed(1);
        updateCheckInPreview();
      });
    }

    ['bcHeight', 'bcNeck', 'bcWaist', 'bcHip'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.addEventListener('input', updateCheckInPreview);
    });

    function updateCheckInPreview() {
      const preview = document.getElementById('bcLivePreview');
      if (!preview) return;
      const profile = loadProfile();
      const lbs = parseFloat(document.getElementById('bcWeightLbs')?.value);
      const heightIn = parseFloat(document.getElementById('bcHeight')?.value) || profile.heightIn || 70;
      const neckIn = parseFloat(document.getElementById('bcNeck')?.value);
      const waistIn = parseFloat(document.getElementById('bcWaist')?.value);
      const hipIn = parseFloat(document.getElementById('bcHip')?.value);
      const bf = calcNavyBF({ sex: profile.sex || 'male', heightIn, neckIn, waistIn, hipIn });
      if (bf != null && isFinite(lbs) && lbs > 0) {
        const lbm = lbs * (1 - bf / 100);
        preview.textContent = `Estimated Body Fat: ${bf.toFixed(1)}% · Lean Mass: ${lbm.toFixed(1)} lbs`;
      } else {
        preview.textContent = 'Enter weight (and optional Navy tape measurements for BF%)';
      }
    }

    // Save Check-In
    const saveBtn = document.getElementById('saveCheckInBtn');
    if (saveBtn) {
      saveBtn.addEventListener('click', () => {
        const profile = loadProfile();
        const dateEl = document.getElementById('bcDate');
        const lbs = parseFloat(document.getElementById('bcWeightLbs')?.value);
        if (!isFinite(lbs) || lbs <= 0) return;

        const heightIn = parseFloat(document.getElementById('bcHeight')?.value) || profile.heightIn || 70;
        const neckIn = parseFloat(document.getElementById('bcNeck')?.value);
        const waistIn = parseFloat(document.getElementById('bcWaist')?.value);
        const hipIn = parseFloat(document.getElementById('bcHip')?.value);

        if (isFinite(heightIn) && heightIn > 0) {
          profile.heightIn = heightIn;
          saveProfile(profile);
        }

        const bf = calcNavyBF({ sex: profile.sex || 'male', heightIn, neckIn, waistIn, hipIn });

        const now = new Date();
        const defaultDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

        const entries = loadEntries();
        entries.unshift({
          date: (dateEl && dateEl.value) ? dateEl.value : defaultDate,
          weightLbs: Number(lbs.toFixed(1)),
          heightIn: isFinite(heightIn) ? heightIn : undefined,
          neckIn: isFinite(neckIn) ? neckIn : undefined,
          waistIn: isFinite(waistIn) ? waistIn : undefined,
          hipIn: isFinite(hipIn) ? hipIn : undefined,
          bf: bf != null ? Number(bf.toFixed(1)) : null
        });

        saveEntries(entries);

        // Clear optional fields and collapse drawer
        ['bcWeightLbs', 'bcWeightKg', 'bcNeck', 'bcWaist', 'bcHip'].forEach((id) => {
          const el = document.getElementById(id);
          if (el) el.value = '';
        });
        if (drawer) drawer.style.display = 'none';

        renderBodyComp();
      });
    }
  }

  window.renderBodyComp = renderBodyComp;

  document.addEventListener('DOMContentLoaded', () => {
    wireControls();
    renderBodyComp();
  });
})();
