(function() {
  var dragState = null;

  function injectStyles() {
    if (document.getElementById('elevateWorkoutUxStyles')) return;
    var style = document.createElement('style');
    style.id = 'elevateWorkoutUxStyles';
    style.textContent =
      '/* Active / Current Exercise Highlight */' +
      '.exercise-card.is-current-exercise {' +
      '  border-color: #3b82f6;' +
      '  background: linear-gradient(180deg, rgba(59, 130, 246, 0.09) 0%, var(--card) 100%);' +
      '  box-shadow: 0 0 0 1px rgba(59, 130, 246, 0.45), 0 10px 28px rgba(59, 130, 246, 0.16);' +
      '  transition: border-color 0.2s ease, box-shadow 0.2s ease;' +
      '}' +
      '.ex-title-line {' +
      '  display: flex;' +
      '  align-items: center;' +
      '  gap: 8px;' +
      '  min-width: 0;' +
      '}' +
      '.ex-title-line .ex-name-input {' +
      '  flex: 1;' +
      '  min-width: 0;' +
      '}' +
      '.current-ex-badge {' +
      '  display: inline-flex;' +
      '  align-items: center;' +
      '  padding: 2px 8px;' +
      '  border-radius: 999px;' +
      '  background: rgba(59, 130, 246, 0.18);' +
      '  border: 1px solid rgba(59, 130, 246, 0.48);' +
      '  color: #60a5fa;' +
      '  font-size: 0.65rem;' +
      '  font-weight: 800;' +
      '  letter-spacing: 0.06em;' +
      '  text-transform: uppercase;' +
      '  flex-shrink: 0;' +
      '}' +
      '/* Order Button */' +
      '.ex-order-btn {' +
      '  display: inline-flex;' +
      '  align-items: center;' +
      '  gap: 5px;' +
      '}' +
      '/* Reorder Exercises Modal */' +
      '#reorderExercisesModal {' +
      '  display: none;' +
      '  position: fixed;' +
      '  inset: 0;' +
      '  background: rgba(0, 0, 0, 0.76);' +
      '  backdrop-filter: blur(4px);' +
      '  z-index: 95;' +
      '  align-items: center;' +
      '  justify-content: center;' +
      '  padding: 16px;' +
      '}' +
      '#reorderExercisesModal.active {' +
      '  display: flex;' +
      '}' +
      '.ro-modal-box {' +
      '  background: var(--card);' +
      '  border: 1px solid var(--border);' +
      '  border-radius: 18px;' +
      '  padding: 20px;' +
      '  width: 100%;' +
      '  max-width: 420px;' +
      '  max-height: 85vh;' +
      '  display: flex;' +
      '  flex-direction: column;' +
      '  box-shadow: 0 20px 50px rgba(0, 0, 0, 0.65);' +
      '}' +
      '.ro-header {' +
      '  display: flex;' +
      '  align-items: center;' +
      '  justify-content: space-between;' +
      '  margin-bottom: 6px;' +
      '}' +
      '.ro-header h3 {' +
      '  font-size: 1.15rem;' +
      '  font-weight: 800;' +
      '  margin: 0;' +
      '}' +
      '.ro-hint {' +
      '  font-size: 0.8rem;' +
      '  color: var(--muted);' +
      '  margin-bottom: 14px;' +
      '}' +
      '.ro-list {' +
      '  position: relative;' +
      '  overflow-y: auto;' +
      '  padding: 4px 2px;' +
      '  display: flex;' +
      '  flex-direction: column;' +
      '  gap: 10px;' +
      '  user-select: none;' +
      '  -webkit-user-select: none;' +
      '}' +
      '.ro-item {' +
      '  background: var(--surface);' +
      '  border: 1px solid var(--border);' +
      '  border-radius: 12px;' +
      '  padding: 13px 14px;' +
      '  display: flex;' +
      '  align-items: center;' +
      '  gap: 12px;' +
      '  cursor: grab;' +
      '  touch-action: none;' +
      '  transition: background 0.15s, border-color 0.15s, opacity 0.15s;' +
      '}' +
      '.ro-item:active {' +
      '  cursor: grabbing;' +
      '}' +
      '.ro-item.is-dragging-source {' +
      '  opacity: 0.32;' +
      '  border-style: dashed;' +
      '}' +
      '.ro-grip {' +
      '  color: var(--muted);' +
      '  display: flex;' +
      '  align-items: center;' +
      '  flex-shrink: 0;' +
      '}' +
      '.ro-item-name {' +
      '  font-size: 0.96rem;' +
      '  font-weight: 700;' +
      '  color: var(--text);' +
      '  flex: 1;' +
      '  white-space: nowrap;' +
      '  overflow: hidden;' +
      '  text-overflow: ellipsis;' +
      '}' +
      '.ro-item-sets {' +
      '  font-size: 0.76rem;' +
      '  color: var(--muted);' +
      '  flex-shrink: 0;' +
      '}' +
      '.ro-floating-clone {' +
      '  position: fixed;' +
      '  z-index: 120;' +
      '  pointer-events: none;' +
      '  background: var(--card-elevated);' +
      '  border: 1.5px solid #3b82f6;' +
      '  border-radius: 12px;' +
      '  padding: 13px 14px;' +
      '  display: flex;' +
      '  align-items: center;' +
      '  gap: 12px;' +
      '  box-shadow: 0 14px 34px rgba(0, 0, 0, 0.7), 0 0 16px rgba(59, 130, 246, 0.35);' +
      '  transform: scale(1.02);' +
      '}' +
      '.ro-drop-indicator {' +
      '  position: fixed;' +
      '  height: 3px;' +
      '  background: #38bdf8;' +
      '  border-radius: 999px;' +
      '  box-shadow: 0 0 10px #38bdf8, 0 0 4px #ffffff;' +
      '  z-index: 115;' +
      '  pointer-events: none;' +
      '  display: none;' +
      '}' +
      '.ro-drop-indicator::before, .ro-drop-indicator::after {' +
      '  content: "";' +
      '  position: absolute;' +
      '  top: 50%;' +
      '  width: 9px;' +
      '  height: 9px;' +
      '  border-radius: 50%;' +
      '  background: #38bdf8;' +
      '  box-shadow: 0 0 8px #38bdf8;' +
      '  transform: translateY(-50%);' +
      '}' +
      '.ro-drop-indicator::before { left: -4px; }' +
      '.ro-drop-indicator::after { right: -4px; }';
    document.head.appendChild(style);
  }

  function ensureReorderModal() {
    if (document.getElementById('reorderExercisesModal')) return;
    var modal = document.createElement('div');
    modal.id = 'reorderExercisesModal';
    modal.setAttribute('data-mode', 'active');
    modal.innerHTML =
      '<div class="ro-modal-box" role="dialog" aria-modal="true" aria-labelledby="roModalTitle">' +
        '<div class="ro-header">' +
          '<h3 id="roModalTitle">Reorder Exercises</h3>' +
          '<button type="button" class="sec sm" id="roCloseBtn" aria-label="Close">&#10005;</button>' +
        '</div>' +
        '<div class="ro-hint">Press, hold, and drag an exercise up or down to reorder.</div>' +
        '<div class="ro-list" id="roExerciseList"></div>' +
        '<div style="margin-top:16px;">' +
          '<button type="button" id="roDoneBtn" style="width:100%;">Done</button>' +
        '</div>' +
      '</div>';
    document.body.appendChild(modal);

    var indicator = document.createElement('div');
    indicator.id = 'roDropIndicator';
    indicator.className = 'ro-drop-indicator';
    document.body.appendChild(indicator);

    document.getElementById('roCloseBtn').addEventListener('click', closeReorderModal);
    document.getElementById('roDoneBtn').addEventListener('click', closeReorderModal);
    modal.addEventListener('click', function(e) {
      if (e.target === modal) closeReorderModal();
    });
  }

  function getGripSvg() {
    return '<svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">' +
      '<circle cx="5.5" cy="3.5" r="1.3"/><circle cx="10.5" cy="3.5" r="1.3"/>' +
      '<circle cx="5.5" cy="8" r="1.3"/><circle cx="10.5" cy="8" r="1.3"/>' +
      '<circle cx="5.5" cy="12.5" r="1.3"/><circle cx="10.5" cy="12.5" r="1.3"/>' +
    '</svg>';
  }

  function getCurrentExerciseIndex() {
    if (!window.draftWorkout || !Array.isArray(window.draftWorkout.exercises)) return -1;
    var exList = window.draftWorkout.exercises;
    for (var i = 0; i < exList.length; i++) {
      var sets = exList[i].sets || [];
      if (sets.length === 0) return i;
      var hasIncomplete = sets.some(function(s) { return !s.done; });
      if (hasIncomplete) return i;
    }
    return -1;
  }

  function applyActiveWorkoutEnhancements() {
    var activeContainer = document.getElementById('activeExercisesContainer');
    var currentIdx = getCurrentExerciseIndex();

    if (activeContainer) {
      var activeCards = activeContainer.querySelectorAll('.exercise-card');
      activeCards.forEach(function(card, idx) {
        var isCurrent = idx === currentIdx;
        card.classList.toggle('is-current-exercise', isCurrent);

        var titleBlock = card.querySelector('.ex-title-block');
        var nameInput = card.querySelector('.ex-name-input');
        if (titleBlock && nameInput) {
          var titleLine = titleBlock.querySelector('.ex-title-line');
          if (!titleLine) {
            titleLine = document.createElement('div');
            titleLine.className = 'ex-title-line';
            titleBlock.insertBefore(titleLine, nameInput);
            titleLine.appendChild(nameInput);
          }
          var existingBadge = titleLine.querySelector('.current-ex-badge');
          if (isCurrent && !existingBadge) {
            var badge = document.createElement('span');
            badge.className = 'current-ex-badge';
            badge.textContent = 'CURRENT';
            titleLine.appendChild(badge);
          } else if (!isCurrent && existingBadge) {
            existingBadge.remove();
          }
        }
      });
    }

    ['active', 'template'].forEach(function(mode) {
      var containerId = mode === 'active' ? 'activeExercisesContainer' : 'templateExercisesContainer';
      var container = document.getElementById(containerId);
      if (!container) return;

      container.querySelectorAll('.ex-toolbar').forEach(function(toolbar) {
        var upBtn = toolbar.querySelector('[data-action="move-ex-up"]');
        var downBtn = toolbar.querySelector('[data-action="move-ex-down"]');
        if (downBtn) downBtn.remove();

        var existingOrderBtn = toolbar.querySelector('[data-action="open-order-modal"]');
        if (!existingOrderBtn) {
          var orderBtn = document.createElement('button');
          orderBtn.type = 'button';
          orderBtn.className = 'sec sm ex-order-btn';
          orderBtn.setAttribute('data-action', 'open-order-modal');
          orderBtn.setAttribute('data-mode', mode);
          orderBtn.innerHTML = getGripSvg() + '<span>Order</span>';

          if (upBtn) {
            toolbar.replaceChild(orderBtn, upBtn);
          } else {
            toolbar.insertBefore(orderBtn, toolbar.firstChild);
          }
        } else if (upBtn) {
          upBtn.remove();
        }
      });
    });
  }

  function renderReorderList() {
    var listEl = document.getElementById('roExerciseList');
    if (!listEl || !window.draftWorkout) return;

    var exercises = window.draftWorkout.exercises || [];
    if (exercises.length === 0) {
      listEl.innerHTML = '<div style="text-align:center; color:var(--muted); padding:20px;">No exercises to reorder.</div>';
      return;
    }

    listEl.innerHTML = exercises.map(function(ex, idx) {
      var title = (ex.name && ex.name.trim()) ? ex.name.trim() : ('Exercise ' + (idx + 1));
      var setCount = (ex.sets || []).length;
      return '<div class="ro-item" data-ro-idx="' + idx + '">' +
        '<span class="ro-grip">' + getGripSvg() + '</span>' +
        '<span class="ro-item-name">' + escapeText(title) + '</span>' +
        '<span class="ro-item-sets">' + setCount + ' set' + (setCount === 1 ? '' : 's') + '</span>' +
      '</div>';
    }).join('');
  }

  function escapeText(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function openReorderModal(mode) {
    ensureReorderModal();
    var modal = document.getElementById('reorderExercisesModal');
    modal.setAttribute('data-mode', mode || 'active');
    renderReorderList();
    modal.classList.add('active');
  }

  function closeReorderModal() {
    cleanupDrag();
    var modal = document.getElementById('reorderExercisesModal');
    if (modal) {
      modal.classList.remove('active');
      var mode = modal.getAttribute('data-mode') || 'active';
      if (typeof window.renderExercises === 'function') {
        window.renderExercises(mode);
      }
    }
  }

  function cleanupDrag() {
    if (!dragState) return;
    if (dragState.holdTimer) clearTimeout(dragState.holdTimer);
    if (dragState.cloneEl && dragState.cloneEl.parentNode) {
      dragState.cloneEl.parentNode.removeChild(dragState.cloneEl);
    }
    if (dragState.sourceEl) {
      dragState.sourceEl.classList.remove('is-dragging-source');
    }
    var indicator = document.getElementById('roDropIndicator');
    if (indicator) indicator.style.display = 'none';
    dragState = null;
  }

  function beginDrag(itemEl, clientX, clientY) {
    var rect = itemEl.getBoundingClientRect();
    var clone = itemEl.cloneNode(true);
    clone.classList.add('ro-floating-clone');
    clone.style.width = rect.width + 'px';
    clone.style.left = rect.left + 'px';
    clone.style.top = rect.top + 'px';
    document.body.appendChild(clone);

    itemEl.classList.add('is-dragging-source');

    dragState.active = true;
    dragState.cloneEl = clone;
    dragState.offsetY = clientY - rect.top;
    dragState.itemLeft = rect.left;
    dragState.itemWidth = rect.width;
    dragState.targetIndex = dragState.fromIndex;

    if (navigator.vibrate) {
      try { navigator.vibrate(25); } catch (e) {}
    }

    updateDragPosition(clientY);
  }

  function updateDragPosition(clientY) {
    if (!dragState || !dragState.active) return;

    var newTop = clientY - dragState.offsetY;
    dragState.cloneEl.style.top = newTop + 'px';

    var listEl = document.getElementById('roExerciseList');
    var indicator = document.getElementById('roDropIndicator');
    if (!listEl || !indicator) return;

    var items = Array.prototype.slice.call(listEl.querySelectorAll('.ro-item'));
    if (items.length === 0) return;

    var insertSlot = items.length;
    var lineY = items[items.length - 1].getBoundingClientRect().bottom + 5;

    for (var i = 0; i < items.length; i++) {
      var r = items[i].getBoundingClientRect();
      var midY = r.top + r.height / 2;
      if (clientY < midY) {
        insertSlot = i;
        lineY = r.top - 5;
        break;
      }
    }

    dragState.insertSlot = insertSlot;
    indicator.style.display = 'block';
    indicator.style.left = dragState.itemLeft + 'px';
    indicator.style.width = dragState.itemWidth + 'px';
    indicator.style.top = lineY + 'px';
  }

  function commitDragReorder() {
    if (!dragState || !dragState.active || !window.draftWorkout) {
      cleanupDrag();
      return;
    }

    var fromIdx = dragState.fromIndex;
    var slot = dragState.insertSlot;
    var exercises = window.draftWorkout.exercises;

    if (typeof slot === 'number' && slot !== fromIdx && slot !== fromIdx + 1) {
      var movedItem = exercises.splice(fromIdx, 1)[0];
      var destIdx = slot > fromIdx ? slot - 1 : slot;
      exercises.splice(destIdx, 0, movedItem);
    }

    cleanupDrag();
    renderReorderList();

    var modal = document.getElementById('reorderExercisesModal');
    var mode = modal ? (modal.getAttribute('data-mode') || 'active') : 'active';
    if (typeof window.renderExercises === 'function') {
      window.renderExercises(mode);
    }
  }

  function bindPointerEvents() {
    document.addEventListener('pointerdown', function(e) {
      var itemEl = e.target.closest('#roExerciseList .ro-item');
      if (!itemEl) return;

      var fromIdx = parseInt(itemEl.getAttribute('data-ro-idx'), 10);
      if (isNaN(fromIdx)) return;

      cleanupDrag();

      var startX = e.clientX;
      var startY = e.clientY;

      dragState = {
        pointerId: e.pointerId,
        sourceEl: itemEl,
        fromIndex: fromIdx,
        startX: startX,
        startY: startY,
        active: false,
        holdTimer: setTimeout(function() {
          if (dragState && !dragState.active) {
            beginDrag(itemEl, startX, startY);
          }
        }, 160)
      };
    });

    document.addEventListener('pointermove', function(e) {
      if (!dragState || e.pointerId !== dragState.pointerId) return;

      if (!dragState.active) {
        var dist = Math.hypot(e.clientX - dragState.startX, e.clientY - dragState.startY);
        if (dist > 6) {
          clearTimeout(dragState.holdTimer);
          beginDrag(dragState.sourceEl, e.clientX, e.clientY);
        }
        return;
      }

      e.preventDefault();
      updateDragPosition(e.clientY);
    }, { passive: false });

    document.addEventListener('pointerup', function(e) {
      if (!dragState || e.pointerId !== dragState.pointerId) return;
      if (dragState.active) {
        commitDragReorder();
      } else {
        cleanupDrag();
      }
    });

    document.addEventListener('pointercancel', function(e) {
      if (!dragState || e.pointerId !== dragState.pointerId) return;
      cleanupDrag();
    });

    document.addEventListener('click', function(e) {
      var orderBtn = e.target.closest('[data-action="open-order-modal"]');
      if (orderBtn) {
        e.stopPropagation();
        var mode = orderBtn.getAttribute('data-mode') || 'active';
        openReorderModal(mode);
      }
    });
  }

  function wrapRenderExercises() {
    if (typeof window.renderExercises !== 'function' || window.renderExercises.__uxWrapped) return;
    var originalRender = window.renderExercises;
    window.renderExercises = function(mode) {
      var result = originalRender.apply(this, arguments);
      applyActiveWorkoutEnhancements();
      return result;
    };
    window.renderExercises.__uxWrapped = true;
  }

  function initWorkoutUxEnhancements() {
    injectStyles();
    ensureReorderModal();
    bindPointerEvents();
    wrapRenderExercises();
    applyActiveWorkoutEnhancements();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initWorkoutUxEnhancements);
  } else {
    initWorkoutUxEnhancements();
  }
})();
