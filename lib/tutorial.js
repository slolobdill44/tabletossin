// First-time tutorial overlay (#tutorial-overlay). Shown once, between the
// title screen's Start button and the level-1 intro; dismissed by any
// click/tap/key, after which localStorage.tableTossinTutorialSeen = "true".
// startGameFromTitle() in lib/hamhuckin.js calls showIfFirstTime(onDone).
(function () {
  var SEEN_KEY = 'tableTossinTutorialSeen';
  var FADE_MS = 400;
  var seenThisPage = false; // fallback when localStorage is unavailable

  function hasSeen() {
    try {
      if (window.localStorage.getItem(SEEN_KEY) === 'true') return true;
    } catch (e) {}
    return seenThisPage;
  }

  function markSeen() {
    seenThisPage = true;
    try { window.localStorage.setItem(SEEN_KEY, 'true'); } catch (e) {}
  }

  // Calls onDone right away if the tutorial was already seen; otherwise shows
  // the overlay and calls onDone once it's dismissed.
  function showIfFirstTime(onDone) {
    var overlay = document.getElementById('tutorial-overlay');
    if (!overlay || hasSeen()) {
      onDone();
      return;
    }

    var dismissed = false;
    function blockTouchStart(e) {
      e.preventDefault();
      e.stopPropagation();
    }
    function dismiss(e) {
      if (dismissed) return;
      if (e && e.type === 'keydown' && (e.repeat || e.metaKey || e.ctrlKey || e.altKey)) return;
      if (e) {
        e.preventDefault();
        // Keep the tap away from the canvas wrapper's whacker touch handlers.
        if (e.type === 'touchend') e.stopPropagation();
      }
      dismissed = true;
      markSeen();
      overlay.removeEventListener('click', dismiss);
      overlay.removeEventListener('touchstart', blockTouchStart);
      overlay.removeEventListener('touchend', dismiss);
      document.removeEventListener('keydown', dismiss, true);
      overlay.classList.add('fading');
      overlay.classList.remove('active');
      setTimeout(function () {
        overlay.classList.remove('fading');
        overlay.setAttribute('aria-hidden', 'true');
      }, FADE_MS);
      // The level-1 intro starts under the fading overlay so the hand-off is
      // seamless.
      onDone();
    }

    overlay.setAttribute('aria-hidden', 'false');
    overlay.classList.remove('fading');
    overlay.classList.add('active');
    overlay.focus();
    overlay.addEventListener('click', dismiss);
    // Touch taps are handled here and stopped so the canvas wrapper doesn't
    // treat them as a whacker pull/launch.
    overlay.addEventListener('touchstart', blockTouchStart, { passive: false });
    overlay.addEventListener('touchend', dismiss, { passive: false });
    // Capture phase so the dismissing key isn't also seen as gameplay input.
    // Deferred a tick so the Start click/tap's own events can't dismiss it.
    setTimeout(function () {
      if (!dismissed) document.addEventListener('keydown', dismiss, true);
    }, 0);
  }

  window.TutorialOverlay = { showIfFirstTime: showIfFirstTime, SEEN_KEY: SEEN_KEY };
})();
