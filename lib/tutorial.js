// First-time tutorial overlay (#tutorial-overlay). Shown once, between the
// title screen's Start button and the level-1 intro; dismissed by any
// click/tap/key, after which localStorage.tableTossinTutorialSeen = "true".
// startGameFromTitle() in lib/hamhuckin.js calls showIfFirstTime(onDone).
(function () {
  var SEEN_KEY = 'tableTossinTutorialSeen';
  var FADE_MS = 400;
  // Ignore input this soon after opening: trailing events of the Start
  // tap/click itself (e.g. emulated mouse events after a touch).
  var OPEN_GUARD_MS = 100;
  var DISMISS_EVENTS = ['keydown', 'mousedown', 'touchstart'];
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

    var shownAt = Date.now();
    var dismissed = false;
    // Listens on document (capture) so a tap/click/key anywhere dismisses,
    // and stops the event so it isn't also gameplay input (whacker pull,
    // launch sound).
    function dismiss(e) {
      if (dismissed || Date.now() - shownAt < OPEN_GUARD_MS) return;
      if (e.type === 'keydown' && (e.repeat || e.metaKey || e.ctrlKey || e.altKey)) return;
      if (e.type === 'mousedown' && e.button !== 0) return;
      // Links outside the canvas (e.g. GitHub) keep working without counting as a dismissal.
      if (e.target && e.target.closest && e.target.closest('a')) return;
      e.preventDefault();
      e.stopPropagation();
      dismissed = true;
      markSeen();
      DISMISS_EVENTS.forEach(function (type) {
        document.removeEventListener(type, dismiss, true);
      });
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
    DISMISS_EVENTS.forEach(function (type) {
      document.addEventListener(type, dismiss, { capture: true, passive: false });
    });
  }

  window.TutorialOverlay = { showIfFirstTime: showIfFirstTime, SEEN_KEY: SEEN_KEY };
})();
