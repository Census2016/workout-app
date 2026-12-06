(function() {
  var randSuffix = Math.random().toString(36).slice(2, 7);

  function isWeightOrRepInput(el) {
    if (!el || el.tagName !== 'INPUT') return false;
    var f = el.getAttribute('data-field');
    return f === 'lbs' || f === 'reps';
  }

  function isolateInForm(input) {
    if (!input || !input.parentNode) return;
    if (input.parentNode.tagName === 'FORM' && input.parentNode.classList.contains('elv-ime-form')) {
      return;
    }
    var form = document.createElement('form');
    form.className = 'elv-ime-form';
    form.setAttribute('action', 'javascript:void(0);');
    form.setAttribute('autocomplete', 'off');
    form.style.margin = '0';
    form.style.padding = '0';
    form.style.width = '100%';
    form.style.display = 'flex';
    form.style.alignItems = 'center';

    input.parentNode.insertBefore(form, input);
    form.appendChild(input);

    form.addEventListener('submit', function(e) {
      e.preventDefault();
      dismissKeyboard(input);
    });
  }

  function lockOtherInputs(activeEl) {
    document.querySelectorAll('input, select, textarea').forEach(function(el) {
      if (el !== activeEl) {
        if (!el.hasAttribute('data-orig-tabindex')) {
          el.setAttribute('data-orig-tabindex', el.getAttribute('tabindex') || '');
        }
        el.setAttribute('tabindex', '-1');
      }
    });
  }

  function unlockOtherInputs() {
    document.querySelectorAll('[data-orig-tabindex]').forEach(function(el) {
      var orig = el.getAttribute('data-orig-tabindex');
      el.removeAttribute('data-orig-tabindex');
      if (orig === '') {
        el.removeAttribute('tabindex');
      } else {
        el.setAttribute('tabindex', orig);
      }
    });
  }

  function dismissKeyboard(input) {
    unlockOtherInputs();
    if (input) input.blur();
    if (document.activeElement && typeof document.activeElement.blur === 'function') {
      document.activeElement.blur();
    }
    if (window.AndroidImeHelper && typeof window.AndroidImeHelper.hideKeyboard === 'function') {
      window.AndroidImeHelper.hideKeyboard();
    }
  }

  function hardenInput(input) {
    if (!input || input.dataset.elvFixed === '1') return;
    input.dataset.elvFixed = '1';

    input.setAttribute('autocomplete', 'one-time-code');
    input.setAttribute('autocorrect', 'off');
    input.setAttribute('autocapitalize', 'off');
    input.setAttribute('spellcheck', 'false');
    input.setAttribute('data-lpignore', 'true');
    input.setAttribute('data-form-type', 'other');
    input.setAttribute('name', 'nf_' + randSuffix + '_' + Math.random().toString(36).slice(2, 6));

    if (isWeightOrRepInput(input)) {
      input.setAttribute('enterkeyhint', 'done');
      isolateInForm(input);
    }
  }

  function scanAllInputs() {
    document.querySelectorAll('input').forEach(hardenInput);
  }

  document.addEventListener('contextmenu', function(e) {
    if (isWeightOrRepInput(e.target)) {
      e.preventDefault();
    }
  }, true);

  document.addEventListener('focusin', function(e) {
    var el = e.target;
    if (!el || el.tagName !== 'INPUT') return;
    hardenInput(el);

    if (isWeightOrRepInput(el)) {
      lockOtherInputs(el);
      var currentVal = el.value;
      if (currentVal !== '') {
        el.dataset.prevVal = currentVal;
        el.dataset.origPlaceholder = el.getAttribute('placeholder') || '0';
        el.setAttribute('placeholder', currentVal);
        el.value = '';
      }
    }
  }, true);

  document.addEventListener('focusout', function(e) {
    var el = e.target;
    if (isWeightOrRepInput(el)) {
      if (el.value === '' && el.dataset.prevVal !== undefined) {
        el.value = el.dataset.prevVal;
        el.dispatchEvent(new Event('input', { bubbles: true }));
      }
      if (el.dataset.origPlaceholder !== undefined) {
        el.setAttribute('placeholder', el.dataset.origPlaceholder);
        delete el.dataset.origPlaceholder;
      }
      delete el.dataset.prevVal;
      unlockOtherInputs();
    }
  }, true);

  document.addEventListener('keydown', function(e) {
    var el = e.target;
    if (!isWeightOrRepInput(el)) return;
    if (e.key === 'Enter' || e.keyCode === 13 || e.key === 'Tab' || e.keyCode === 9) {
      e.preventDefault();
      e.stopPropagation();
      dismissKeyboard(el);
    }
  }, true);

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', scanAllInputs);
  } else {
    scanAllInputs();
  }

  var observer = new MutationObserver(scanAllInputs);
  observer.observe(document.documentElement, { childList: true, subtree: true });
})();
