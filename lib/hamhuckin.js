import { LEVELS, THROWABLES } from '../src/levelData.js';

// Debug toggle: widens the table to make landing easy so the bonus-shot
// mechanic and game-over flow can be exercised quickly. Set back to false
// before committing.
var CHEAT_MODE = false;
var TABLE_CENTER_X = 750;
var TABLETOP_WIDTH = CHEAT_MODE ? 700 : 532;
const MUTE_STATE_KEY = "tableTossinMuted";

/**
 * Gameplay constants (source of truth). api/scores.js depends on the shared
 * ones, so keep them in sync (see docs/constants.md).
 * - GAME_SPEED: master speed multiplier (1 = real time); client only, below.
 * - SHOTS_PER_LEVEL: tosses per level; defined in lib/constants.js (shared).
 * - BONUS_THRESHOLD: scoring objects needed at round end to enter bonus mode;
 *   client only, in gameStart().
 * - BONUS_DELAY_MS: time between bonus shots; defined in lib/constants.js (shared).
 * - ZOOM_START_Y: stack-top world y at which the bonus zoom-out begins;
 *   client only, in gameStart().
 * - ZOOM_MAX: maximum bonus camera zoom-out factor; client only, in gameStart().
 */

// Main gameplay speed multiplier. 1 = real time, 2 = the classic shipped
// feel (the engine has always been double-stepped per frame), higher =
// faster; fractional values like 2.5 work. Values below 1 are not supported
// (the runner always simulates 1x on its own). Physics AND whacker-pull
// pacing scale with this — the game loop runs once per engine step — but
// wall-clock timers (bonus shot timer, settle waits, screen transitions)
// do not.
var GAME_SPEED = 1.6;  // See docs/constants.md

// True unless the most recent /api/scores load failed.
var leaderboardOnline = true;
function isLeaderboardOnline() {
  return leaderboardOnline;
}

// Shows or clears the "(offline)" label on every .leaderboard-title in `doc`.
// Never adds a second label: an existing one is reused or removed.
function setLeaderboardOffline(offline, doc) {
  leaderboardOnline = !offline;
  var titles = doc.querySelectorAll('.leaderboard-title');
  for (var i = 0; i < titles.length; i++) {
    var title = titles[i];
    var label = title.querySelector('.leaderboard-offline-label');
    if (!isLeaderboardOnline() && !label) {
      label = doc.createElement('span');
      label.className = 'leaderboard-offline-label';
      label.setAttribute('aria-live', 'polite');
      label.textContent = '(offline)';
      title.appendChild(label);
    } else if (isLeaderboardOnline() && label) {
      title.removeChild(label);
    }
  }
}

// Fetches the leaderboard from the API; on failure resolves with `fallback`
// (the localStorage entries) and marks the leaderboard views offline.
function fetchLeaderboardEntries(fetchFn, url, fallback, doc) {
  return fetchFn(url)
    .then(function(r) {
      if (!r.ok) throw new Error('scores ' + r.status);
      return r.json();
    })
    .then(function(data) {
      setLeaderboardOffline(false, doc);
      return data.entries || [];
    })
    .catch(function() {
      setLeaderboardOffline(true, doc);
      return fallback;
    });
}

// Bonus-end trigger, kept pure so test/bonus-end.test.js can exercise it
// without the DOM. A non-static piece tagged `_countedInBonus` (on the table
// when the bonus began) that falls through the 530-602 band at velocity.y > 1
// inside the table column ends the bonus; floor debris outside the column
// never does. A `_bonusShot` (fired during the bonus) that misses the table
// ends it at any x, since it can only reach the floor by falling through the
// band at speed. Being in flight, or landing on the table (y < 490), never
// matches.
function isBonusFall(h) {
  if (h.isStatic || !(h.velocity.y > 1) ||
      !(h.position.y > 530 && h.position.y < 602)) return false;
  if (h._bonusShot) return true;
  return !!h._countedInBonus &&
    h.position.x >= TABLE_CENTER_X - TABLETOP_WIDTH / 2 &&
    h.position.x <= TABLE_CENTER_X + TABLETOP_WIDTH / 2;
}

// A bonus-fired shot that fell past the table without ever landing on it.
// Reuses the `_bonusShot` tag; position alone decides (below y 560), so a
// jittery velocity can't dodge the trigger. `_countedInBonus` pieces keep
// isBonusFall's path.
function detectMissedBonusShot(hammo) {
  return !!hammo._bonusShot && !hammo._countedInBonus && !hammo.isStatic &&
    hammo.position.y > 560;
}

// A bonus shot that is not tagged `_countedInBonus` once it settles has missed
// the scoring column: it never landed on the table. Non-bonus bodies never do.
function isBonusMiss(hammo) {
  return !!hammo._bonusShot && !hammo._countedInBonus;
}

// A bonus shot that has left the launch area (nothing on the whacker can
// match), settled at speed < 2 (same threshold as `areAllHammosDone()`), and
// is outside `scoreBounds` (`insideBounds` is the caller's isInsideScoreBounds
// result) has missed the table, so the bonus ends.
function isSettledBonusMiss(h, insideBounds) {
  return !!h._bonusShot && !h._countedInBonus && !h.isStatic &&
    (h.position.x > 400 || h.position.y > 500) &&
    h.speed < 2 && !insideBounds;
}

// Best score per player for display: one entry per normalized name (uppercase,
// as api/scores.js stores it), highest score wins, sorted descending and capped
// at `limit`. Keeps the original entry objects (the "You" highlight compares by
// reference); on a tie `highlightEntry` wins, else the earlier entry stays.
function bestScoreEntries(entries, limit, highlightEntry) {
  var best = {};
  var order = [];
  for (var i = 0; i < entries.length; i++) {
    var e = entries[i];
    var key = String(e.name).toUpperCase();
    var cur = best[key];
    if (!cur) {
      best[key] = e;
      order.push(key);
    } else if (e.score > cur.score || (e.score === cur.score && e === highlightEntry)) {
      best[key] = e;
    }
  }
  var out = order.map(function(k) { return best[k]; });
  out.sort(function(a, b) { return b.score - a.score; });
  return out.slice(0, limit);
}

// computeComboStreak(events) -> number
// events: array of { type: 'score' | 'miss', timestamp } in toss order
// (oldest first). Returns the streak after the last event: +1 per 'score',
// reset to 0 on 'miss'. Pure: reads only its argument, never mutates it, and
// touches no DOM or globals.
function computeComboStreak(events) {
  var streak = 0;
  for (var i = 0; i < events.length; i++) {
    streak = events[i].type === 'score' ? streak + 1 : 0;
  }
  return streak;
}

function gameStart() {
  var LEG_INSET = 45;  // distance from tabletop edge to leg center
  // Shared with api/scores.js via lib/constants.js (the source of truth).
  var SHOTS_PER_LEVEL = HAMHUCKIN_CONSTANTS.SHOTS_PER_LEVEL;  // See docs/constants.md
  // Scoring objects that must be on the table when the tosses run out to
  // enter bonus mode (no longer requires a perfect round).
  var BONUS_THRESHOLD = 5;  // See docs/constants.md
  // X the settle assist eases a freshly spawned hammo toward — every
  // throwable ends up resting at the same spot on the whacker.
  var HAMMO_REST_X = 225;
  // Attachment guard: the furthest a hammo may sit along the blade (from its
  // centre) while the pull is held. It keeps the hammo on the blade during
  // long pulls so it is not counted as a toss before release. The blade is
  // 190 long, so the tip is at 95.
  var HAMMO_MAX_BLADE_U = 50;

  var Engine = Matter.Engine,
    Render = Matter.Render,
    Runner = Matter.Runner,
    World = Matter.World,
    Bodies = Matter.Bodies,
    Constraint = Matter.Constraint,
    Events = Matter.Events;

  var engine = Engine.create();

  // Keep the canvas background transparent so the diner artwork (and the
  // flat freeze color) can live on sibling DOM elements behind the canvas.
  // That decouples backdrop swapping from Matter's internal render plumbing.
  var render = Render.create({
    element: document.body,
    engine: engine,
    options: {
      width: 1050,
      wireframes: CHEAT_MODE ? true : false,
      background: 'transparent'
    }
  });

  var runner = Runner.create();
    Runner.run(runner, engine);
  // Pause/resume (P key or the HUD pause button). While true the Runner and
  // Render loops are stopped and every wall-clock timer is frozen.
  var gamePaused = false;

  // Step the engine extra times per frame so physics runs at GAME_SPEED x
  // wall-clock. The extra simulated time is chunked into steps no larger
  // than the runner's own delta, so integration accuracy is the same at any
  // speed (one big 3x step would behave differently from three 1x steps).
  // Everything is based on runner.delta — not a fixed 16.67ms — so the feel
  // is identical across refresh rates: on iOS (rAF at 30fps) the runner
  // simulates 33ms and the extra steps match it, where a fixed-size step
  // would run at ~75% speed.
  // The freeze gate (`fallingHammo !== null`) skips the extra steps during
  // the bonus-end zoom, complementing the Runner.stop call there.
  Events.on(runner, 'afterUpdate', function() {
    if (fallingHammo !== null || gamePaused) return;
    var extra = runner.delta * (GAME_SPEED - 1);
    while (extra > 0.001) {
      var step = Math.min(extra, runner.delta);
      Engine.update(engine, step);
      extra -= step;
    }
  });

  // Bonus-mode camera zoom. When the settled stack's top climbs above
  // ZOOM_START_Y, the render bounds expand — anchored at the floor and
  // horizontally centered — so the whole stack stays in frame. The diner
  // backdrop is a DOM sibling of the (transparent) canvas, so it gets a
  // matching CSS transform to stay in register with the world.
  var BASE_VIEW_W = render.options.width;
  var BASE_VIEW_H = render.options.height;
  var ZOOM_START_Y = 130;  // stack-top world y at which zoom-out begins. See docs/constants.md
  var ZOOM_MAX = 2.2;  // See docs/constants.md
  var zoomLevel = 1;
  var bgDinerEl = document.querySelector('.canvas-bg-diner');

  function applyZoom(z) {
    zoomLevel = z;
    if (z === 1) {
      render.options.hasBounds = false;
      render.bounds.min.x = 0;
      render.bounds.min.y = 0;
      render.bounds.max.x = BASE_VIEW_W;
      render.bounds.max.y = BASE_VIEW_H;
      bgDinerEl.style.transform = '';
      return;
    }
    var viewW = BASE_VIEW_W * z;
    var viewH = BASE_VIEW_H * z;
    render.options.hasBounds = true;
    render.bounds.min.x = BASE_VIEW_W / 2 - viewW / 2;
    render.bounds.max.x = BASE_VIEW_W / 2 + viewW / 2;
    render.bounds.min.y = BASE_VIEW_H - viewH;  // keep the floor anchored
    render.bounds.max.y = BASE_VIEW_H;
    bgDinerEl.style.transformOrigin = '0 0';
    bgDinerEl.style.transform =
      'scale(' + (1 / z) + ') translate(' +
      (-render.bounds.min.x) + 'px, ' + (-render.bounds.min.y) + 'px)';
  }

  // Matter 0.11.1 resets the canvas transform before firing 'afterRender',
  // so custom overlay drawing must re-apply the view transform itself to
  // draw in world coordinates while zoomed.
  function startViewTransform(ctx) {
    ctx.save();
    if (!render.options.hasBounds) return;
    var bw = render.bounds.max.x - render.bounds.min.x;
    var bh = render.bounds.max.y - render.bounds.min.y;
    ctx.scale(BASE_VIEW_W / bw, BASE_VIEW_H / bh);
    ctx.translate(-render.bounds.min.x, -render.bounds.min.y);
  }
  function endViewTransform(ctx) {
    ctx.restore();
  }

  // Throwable registry, defined in src/levelData.js.
  const throwables = THROWABLES;

  var selectedThrowable = throwables.burger;

  function spawnHammo() {
    var t = selectedThrowable;
    var opts = {
      angle: 0,
      density: t.density,
      friction: t.friction,
      restitution: t.restitution,
      render: { sprite: { texture: t.sprite } }
    };
    if (t.vertices) {
      var body = Bodies.fromVertices(210, 20, [t.vertices], opts);
      // Matter draws the sprite per sub-part when a concave part of a body exists.
      // Suppress that and draw the sprite once at the parent below.
      if (body.parts.length > 1) {
        body.customSprite = t.sprite;
        for (var i = 1; i < body.parts.length; i++) {
          body.parts[i].render.visible = false;
        }
      }
      return body;
    }
    if (t.chamfer) {
      opts.chamfer = { radius: t.chamfer };
    }
    return Bodies.rectangle(210, 20, t.width, t.height, opts);
  }

  var spriteCache = {};
  function getSpriteImg(src) {
    if (!spriteCache[src]) {
      var img = new Image();
      img.src = src;
      spriteCache[src] = img;
    }
    return spriteCache[src];
  }

  // Warm the browser cache for all gameplay art while the player sits on the
  // title screen, so the first toss (and level transitions) don't show
  // sprite pop-in on slow connections. Matter loads its own textures, but
  // they hit the HTTP cache these primed.
  (function preloadArt() {
    var urls = ['assets/spatula.png', 'assets/tabletop.png', 'assets/tableleg.png'];
    for (var key in throwables) {
      if (throwables[key].sprite) urls.push(throwables[key].sprite);
    }
    for (var i = 0; i < urls.length; i++) {
      getSpriteImg(urls[i]);
    }
  })();

  var titleScreen = document.getElementById('title-screen');
  var shotsText = document.getElementsByClassName('shots-text');
  var scoreText = document.getElementsByClassName('score-text');
  var levelProgress = document.querySelector('.hud-level-progress');
  // Keeps the small tosses plate under the center sign in step with the tosses-left value.
  (function() {
    var value = document.querySelector('.hud-tosses-left-value');
    var plateText = document.querySelector('.hud-toss-plate-text');
    if (!value || !plateText || typeof MutationObserver === 'undefined') return;
    function sync() {
      var n = parseInt(value.textContent, 10);
      if (isNaN(n)) return;
      plateText.textContent = n + (n === 1 ? ' Toss' : ' Tosses');
    }
    new MutationObserver(sync).observe(value, { childList: true, characterData: true, subtree: true });
    sync();
  })();
  var levelProgressValue = document.querySelector('.hud-level-progress-value');

  function celebrateBonus() {
    var bonusEl = shotsText[0].querySelector('.bonus-text');
    if (!bonusEl) return;
    // Reduced motion: skip the rainbow/spark animation and its animationend cleanup.
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var bonusLabel = bonusEl.querySelector('.bonus-label');
    bonusEl.classList.remove('celebrate');
    // Force reflow so re-adding the class restarts the keyframes.
    void bonusEl.offsetWidth;
    bonusEl.classList.add('celebrate');

    // Strip .celebrate once the label animation ends so the static green
    // color rule re-asserts — otherwise the gradient/transparent fill stays.
    if (bonusLabel) {
      var onLabelDone = function(e) {
        if (e.animationName !== 'bonusRainbow') return;
        bonusEl.classList.remove('celebrate');
        bonusLabel.removeEventListener('animationend', onLabelDone);
      };
      bonusLabel.addEventListener('animationend', onLabelDone);
    }

    for (var i = 0; i < 10; i++) {
      var spark = document.createElement('span');
      spark.className = 'spark';
      var angle = (Math.PI * 2 * i) / 10 + Math.random() * 0.3;
      var dist = 60 + Math.random() * 40;
      spark.style.setProperty('--dx', Math.cos(angle) * dist + 'px');
      spark.style.setProperty('--dy', Math.sin(angle) * dist + 'px');
      bonusEl.appendChild(spark);
      spark.addEventListener('animationend', function() { this.remove(); });
    }
  }

  // Apply a throwable's whacker tuning to the live state. Right now this only
  // touches `whackerRestAnchor.y`, but it's the single place where per-throwable
  // (and later, per-level) tuning is wired into the runtime — add new tuned
  // fields here so future levels can override them without other plumbing.
  function applyThrowableTuning(t) {
    if (typeof t.restAnchorY === 'number') {
      whackerRestAnchor.y = t.restAnchorY;
    }
  }

  // Linear progression of levels, defined in src/levelData.js. Adding a level
  // is one entry there plus a matching `throwables` entry.
  const levels = LEVELS;
  var currentLevel = 0;
  var totalScore = 0;

  // Cumulative all-time total high score shown in the HUD. Storage access is
  // wrapped in try/catch since localStorage can be unavailable.
  var TOTAL_HIGH_SCORE_KEY = 'tableTossinTotalHighScore';
  var totalHighScore = (function() {
    try {
      return parseInt(window.localStorage.getItem(TOTAL_HIGH_SCORE_KEY), 10) || 0;
    } catch (e) {
      return 0;
    }
  })();
  function saveTotalHighScore() {
    try {
      window.localStorage.setItem(TOTAL_HIGH_SCORE_KEY, String(totalHighScore));
    } catch (e) { /* in-memory only */ }
  }
  function renderHudHighScore() {
    var best = Math.max(totalHighScore, window.sessionHighScore || 0);
    var els = document.querySelectorAll('.hud-high-score-value');
    for (var i = 0; i < els.length; i++) els[i].textContent = best;
    var live = document.querySelectorAll('.hud-high-score-live');
    for (var j = 0; j < live.length; j++) live[j].textContent = window.sessionHighScore || 0;
  }
  function updateTotalHighScore() {
    if (totalScore <= totalHighScore) return;
    totalHighScore = totalScore;
    saveTotalHighScore();
    renderHudHighScore();
  }
  renderHudHighScore();
  var prevBeforeUnload = window.onbeforeunload;
  window.onbeforeunload = function(e) {
    saveTotalHighScore();
    if (typeof prevBeforeUnload === 'function') return prevBeforeUnload.call(this, e);
  };

  // Per-object score tracking for the game-complete breakdown. `runScores`
  // holds this run's level scores keyed by throwableKey; `bestScores` is the
  // all-time best per object, persisted to localStorage when available (falls
  // back to in-memory only, e.g. in private browsing).
  var BEST_SCORES_KEY = 'tableTossinBestScores';
  var runScores = {};
  var bestScores = (function() {
    try {
      return JSON.parse(window.localStorage.getItem(BEST_SCORES_KEY)) || {};
    } catch (e) {
      return {};
    }
  })();
  function recordLevelScore(levelIdx, score) {
    var key = levels[levelIdx].throwableKey;
    runScores[key] = score;
    if (!(key in bestScores) || score > bestScores[key]) {
      bestScores[key] = score;
      try {
        window.localStorage.setItem(BEST_SCORES_KEY, JSON.stringify(bestScores));
      } catch (e) {
        // localStorage unavailable — best scores live for this page load only.
      }
    }
  }

  // Bonus-end state. When a hammo crosses below the table top in bonus mode:
  //   1. Stop the Runner, draw red circle, swap render background to flat color,
  //      hide HUD so the bonus-end text is easy to read against the scene.
  //   2. After 500ms: show the bonus-end overlay text.
  //   3. Wait for user input (click/tap/spacebar) to advance to next level.
  var fallingHammo = null;
  var canvasWrapper = document.getElementById('canvas-wrapper');

  // Sr-only live region announcing bonus mode start/end. Created once at init.
  var bonusAnnouncement = document.querySelector('.hud-bonus-announcement');
  if (!bonusAnnouncement) {
    bonusAnnouncement = document.createElement('div');
    bonusAnnouncement.className = 'hud-bonus-announcement visually-hidden';
    bonusAnnouncement.setAttribute('role', 'status');
    bonusAnnouncement.setAttribute('aria-live', 'polite');
    document.body.appendChild(bonusAnnouncement);
  }
  function announceBonus(text) {
    bonusAnnouncement.textContent = text;
  }

  // True at boot until the title-screen click starts level 1, and again on
  // game-complete-restart. While true the engine tick early-returns.
  var pickingNew = true;

  // Bumped by every quit/restart so timers queued by the abandoned run
  // (level intro, round/bonus end overlays) can tell they're stale.
  var runEpoch = 0;

  // Level-intro splash: full-screen overlay that animates in, holds, then
  // fades out — calls onDone after the fade completes.
  var levelIntroElement    = document.getElementById('level-intro');
  var levelIntroTitle      = levelIntroElement.querySelector('.level-intro-title');
  var levelIntroLabel      = levelIntroElement.querySelector('.level-intro-label');
  var levelIntroImg        = levelIntroElement.querySelector('.level-intro-img');
  var levelIntroLastScore  = levelIntroElement.querySelector('.level-intro-last-score');
  var levelIntroScore      = levelIntroElement.querySelector('.level-intro-score');
  // `preReveal` runs while the overlay is still fully opaque, just before the
  // fade starts. That's where the caller should clear/spawn for the next level,
  // so the new state is already in place by the time the overlay fades out
  // (no flash of the previous level under a fading overlay).
  function showLevelIntro(levelIdx, scoreLine, preReveal, lastLevelScore) {
    AudioManager.quiet(0.5);
    AudioManager.play('level');
    var L = levels[levelIdx];
    levelIntroTitle.innerText = L.name;
    levelIntroLabel.innerText = L.label;
    levelIntroImg.src = L.img;
    levelIntroImg.alt = L.label;
    levelIntroImg.style.display = '';
    // Between-level feedback: last level's score and the running total.
    // Level-1 intro (no scores yet) shows 0 for both.
    levelIntroLastScore.innerText =
      'Level score: ' + ((typeof lastLevelScore === 'number' && isFinite(lastLevelScore)) ? lastLevelScore : 0);
    levelIntroScore.innerText = scoreLine || 'Total Score: 0';
    levelIntroElement.classList.remove('fading');
    // Force reflow so re-adding .active restarts the staggered text-reveal
    // keyframes (matches the celebrateBonus pattern).
    void levelIntroElement.offsetWidth;
    levelIntroElement.classList.add('active');
    var epoch = runEpoch;
    setTimeout(function() {
      if (epoch !== runEpoch) return;
      if (preReveal) preReveal();
      levelIntroElement.classList.add('fading');
      setTimeout(function() {
        if (epoch !== runEpoch) return;
        levelIntroElement.classList.remove('active');
        levelIntroElement.classList.remove('fading');
      }, 500);
    }, 1800);
  }

  // Bonus-ended splash: reuses the level-intro overlay with swapped content.
  // Hides the image slot. Calls onDone after the fade completes.
  // Bonus-ended splash: separate overlay element from level-intro so they can
  // layer cleanly. Stays fully visible until `hideOnDone` is called from the
  // caller (it has no auto-fade) — that way the next-level intro can fade in
  // underneath while this splash is still covering, and the splash fades out
  // after the level-intro has taken over.
  var bonusEndElement = document.getElementById('bonus-end-screen');
  var bonusEndScoreEl = bonusEndElement.querySelector('.bonus-end-score');
  var bonusEndTotalEl = bonusEndElement.querySelector('.bonus-end-total');
  var roundEndElement = document.getElementById('round-end-screen');
  var roundEndScoreEl = roundEndElement.querySelector('.bonus-end-score');
  var roundEndTotalEl = roundEndElement.querySelector('.bonus-end-total');

  // True while the bonus-end overlay is up and waiting for the user to advance.
  // Used by the input handlers below to know whether a click/tap/space should
  // advance to the next level instead of doing its normal action.
  var awaitingBonusEndContinue = false;

  // Synthesized audio (Web Audio, no audio files): one-shot SFX, a wind-up
  // whine that follows the pull. Everything
  // routes through a master gain, and every state change uses gain ramps so
  // nothing starts or stops with a click. The context is created/resumed
  // lazily on a user gesture; any failure is swallowed so the game still runs
  // without audio.
  var AudioManager = (function() {
    var ctx = null;
    var master = null;
    var noiseBuf = null;
    var wind = null;    // { osc, filter, gain } while the wind-up whine exists
    var muted = false;
    var scoreTallyPlaying = false; // guard: ignore calls until the last note ends
    var comboArg = 1;              // streak read by the combo sounds (set by playCombo)
    var MUTE_KEY = 'tableTossinMute'; // stores audioEnabled: 'true' / 'false'
    var MASTER_LEVEL = 0.9;
    try { muted = localStorage.getItem(MUTE_KEY) === 'false'; } catch (e) {}

    function unlock() {
      try {
        if (!ctx) {
          var AC = window.AudioContext || window.webkitAudioContext;
          if (!AC) return null;
          ctx = new AC();
          master = ctx.createGain();
          master.gain.value = muted ? 0 : MASTER_LEVEL;
          master.connect(ctx.destination);
        }
        if (ctx.state === 'suspended') ctx.resume();
      } catch (e) { ctx = null; master = null; }
      return ctx;
    }
    // Smoothly move a gain param to `v` over `secs` (never a hard jump).
    function ramp(param, v, secs) {
      var t = ctx.currentTime;
      param.cancelScheduledValues(t);
      param.setValueAtTime(param.value, t);
      param.linearRampToValueAtTime(v, t + secs);
    }
    function getNoise() {
      if (!noiseBuf) {
        noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
        var d = noiseBuf.getChannelData(0);
        var last = 0;
        for (var i = 0; i < d.length; i++) {
          last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; // brown-ish
          d[i] = last * 3.5;
        }
      }
      return noiseBuf;
    }
    // Oscillator sweeping f0 -> f1 under a soft attack/decay gain envelope.
    function tone(type, f0, f1, dur, vol, delay) {
      var t = ctx.currentTime + (delay || 0);
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(f0, t);
      osc.frequency.exponentialRampToValueAtTime(f1, t + dur);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(vol, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(gain);
      gain.connect(master);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    }
    // Filtered noise burst (whoosh) with a soft attack and decay.
    function noise(dur, vol, f0, f1, type) {
      var t = ctx.currentTime;
      var src = ctx.createBufferSource();
      var filter = ctx.createBiquadFilter();
      var gain = ctx.createGain();
      src.buffer = getNoise();
      filter.type = type || 'bandpass';
      filter.frequency.setValueAtTime(f0, t);
      filter.frequency.exponentialRampToValueAtTime(f1, t + dur);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(vol, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(master);
      src.start(t);
      src.stop(t + dur + 0.02);
    }
    // Launch thwack: a short pitch-dropping body plus a noise click, ~90 ms
    // total. Every node is stopped and disconnected once it ends.
    function thwack() {
      var t = ctx.currentTime;
      var osc = ctx.createOscillator();
      var oscGain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(240, t);
      osc.frequency.exponentialRampToValueAtTime(70, t + 0.09);
      oscGain.gain.setValueAtTime(0.0001, t);
      oscGain.gain.exponentialRampToValueAtTime(0.5, t + 0.005);
      oscGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
      osc.connect(oscGain);
      oscGain.connect(master);
      osc.onended = function() { osc.disconnect(); oscGain.disconnect(); };
      osc.start(t);
      osc.stop(t + 0.1);

      var src = ctx.createBufferSource();
      var filter = ctx.createBiquadFilter();
      var nGain = ctx.createGain();
      src.buffer = getNoise();
      filter.type = 'highpass';
      filter.frequency.value = 1200;
      nGain.gain.setValueAtTime(0.0001, t);
      nGain.gain.exponentialRampToValueAtTime(0.35, t + 0.003);
      nGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.04);
      src.connect(filter);
      filter.connect(nGain);
      nGain.connect(master);
      src.onended = function() { src.disconnect(); filter.disconnect(); nGain.disconnect(); };
      src.start(t);
      src.stop(t + 0.05);
    }
    var sounds = {
      thwack: thwack,
      launch: function() { noise(0.22, 0.6, 3000, 300, 'lowpass'); },
      pop: function() { tone('sine', 1200, 1500, 0.18, 0.2); },
      boom: function() { tone('sine', 90, 40, 0.5, 0.4); },
      land: function() { tone('sine', 660, 660, 0.14, 0.22); tone('sine', 880, 880, 0.3, 0.2, 0.09); },
      miss: function() { tone('triangle', 330, 110, 0.5, 0.22); tone('sine', 220, 70, 0.55, 0.12, 0.1); },
      // Bonus fanfare: ascending C4-E4-G4-C5 arpeggio.
      bonusFanfare: function() {
        tone('triangle', 261.63, 261.63, 0.22, 0.18);
        tone('triangle', 329.63, 329.63, 0.22, 0.18, 0.09);
        tone('triangle', 392.00, 392.00, 0.22, 0.18, 0.18);
        tone('triangle', 523.25, 523.25, 0.4, 0.18, 0.27);
      },
      // Bonus fall sting: dissonant descending C4-B3-Bb3.
      bonusFallSting: function() {
        tone('sawtooth', 261.63, 261.63, 0.22, 0.12);
        tone('sawtooth', 246.94, 246.94, 0.22, 0.12, 0.14);
        tone('sawtooth', 233.08, 233.08, 0.5, 0.12, 0.28);
      },
      // Level complete: bright square run G4-C5-E5 into a held C major chord.
      levelComplete: function() {
        tone('square', 392.00, 392.00, 0.14, 0.07);
        tone('square', 523.25, 523.25, 0.14, 0.07, 0.12);
        tone('square', 659.25, 659.25, 0.14, 0.07, 0.24);
        tone('sine', 783.99, 783.99, 0.7, 0.2, 0.36);
        tone('sine', 523.25, 523.25, 0.7, 0.14, 0.36);
        tone('sine', 659.25, 659.25, 0.7, 0.14, 0.36);
      },
      // Score ding: tiny two-partial bell, higher and shorter than 'pop'.
      ding: function() { tone('sine', 1976, 1976, 0.12, 0.08); tone('sine', 2960, 2960, 0.08, 0.04); },
      // Score tally chime: ~300ms ascending C5-E5-G5 arpeggio, one at a time.
      scoreTally: function() {
        if (scoreTallyPlaying) return;
        scoreTallyPlaying = true;
        tone('triangle', 523.25, 523.25, 0.1, 0.16);
        tone('triangle', 659.25, 659.25, 0.1, 0.16, 0.1);
        tone('triangle', 783.99, 783.99, 0.1, 0.16, 0.2);
        setTimeout(function() { scoreTallyPlaying = false; }, 300);
      },
      // Combo chime: two quick sine notes whose pitch climbs a semitone per streak step.
      comboChime: function() {
        var f = 523.25 * Math.pow(2, Math.min(Math.max(comboArg - 2, 0), 12) / 12);
        tone('sine', f, f, 0.1, 0.14);
        tone('sine', f * 1.5, f * 1.5, 0.16, 0.12, 0.07);
      },
      // Miss: short low thud with a dull noise whoosh, under 0.5 s.
      missThud: function() {
        tone('sine', 140, 45, 0.3, 0.4);
        noise(0.25, 0.25, 500, 120, 'lowpass');
      },
      // Combo break: short bass thud that sags in pitch and decays.
      comboBreak: function() {
        tone('sine', 110, 55, 0.28, 0.4);
        tone('triangle', 82, 41, 0.2, 0.15);
      },
      // Landing thud: low sine with a fast attack and short decay, pitch +/-10%.
      thud: function() {
        var f = 90 * (0.9 + Math.random() * 0.2);
        var t = ctx.currentTime;
        var osc = ctx.createOscillator();
        var gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f, t);
        osc.frequency.exponentialRampToValueAtTime(f * 0.6, t + 0.2);
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.exponentialRampToValueAtTime(0.5, t + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
        osc.connect(gain);
        gain.connect(master);
        osc.onended = function() { osc.disconnect(); gain.disconnect(); };
        osc.start(t);
        osc.stop(t + 0.25);
      },
      // Table slide: ~50 ms white-noise burst from a generated buffer, played
      // when a toss first touches the table (just before any bounce sound).
      slide: function() {
        var t = ctx.currentTime;
        var len = Math.floor(ctx.sampleRate * 0.05);
        var buf = ctx.createBuffer(1, len, ctx.sampleRate);
        var d = buf.getChannelData(0);
        for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
        var src = ctx.createBufferSource();
        var gain = ctx.createGain();
        src.buffer = buf;
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.exponentialRampToValueAtTime(0.18, t + 0.005);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
        src.connect(gain);
        gain.connect(master);
        src.onended = function() { src.disconnect(); gain.disconnect(); };
        src.start(t);
        src.stop(t + 0.06);
      },
      level: function() { tone('sine', 587, 587, 0.2, 0.16); tone('sine', 880, 880, 0.4, 0.16, 0.12); }
    };

    // Wind-up whine: pitch/brightness rise with pull progress (0..1).
    function windUp() {
      if (muted || wind || !unlock()) return;
      var osc = ctx.createOscillator();
      var filter = ctx.createBiquadFilter();
      var gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.value = 110;
      filter.type = 'lowpass';
      filter.frequency.value = 400;
      gain.gain.value = 0.0001;
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(master);
      osc.start();
      wind = { osc: osc, filter: filter, gain: gain };
      ramp(gain.gain, 0.06, 0.12);
    }
    function windProgress(p) {
      if (!wind || !ctx) return;
      var t = ctx.currentTime;
      wind.osc.frequency.setTargetAtTime(110 + 220 * p, t, 0.05);
      wind.filter.frequency.setTargetAtTime(400 + 1800 * p, t, 0.05);
    }
    function windDown() {
      if (!wind || !ctx) return;
      var w = wind;
      wind = null;
      ramp(w.gain.gain, 0.0001, 0.08);
      w.osc.stop(ctx.currentTime + 0.12);
    }
    function safe(fn) {
      return function() { try { return fn.apply(null, arguments); } catch (e) {} };
    }
    var safeWindDown = safe(windDown);
    return {
      unlock: unlock,
      isMuted: function() { return muted; },
      setMuted: function(m) {
        muted = !!m;
        try { localStorage.setItem(MUTE_KEY, muted ? 'false' : 'true'); } catch (e) {}
        try { if (ctx && master) ramp(master.gain, muted ? 0 : MASTER_LEVEL, 0.15); } catch (e) {}
        if (muted) safeWindDown();
      },
      play: function(name) {
        if (muted || !sounds[name]) return;
        try { if (unlock()) sounds[name](); } catch (e) {}
      },
      windUp: safe(windUp),
      windProgress: safe(windProgress),
      windDown: safeWindDown,
      // Release: the whine fades out as the launch whoosh swells in.
      release: function() {
        safeWindDown();
        this.play('launch');
        this.playLaunchSound();
      },
      // Goes through the same mute check as play(); no nodes when muted.
      playLaunchSound: function() { this.play('thwack'); },
      playScoreTallySound: function() { this.play('scoreTally'); },
      // Same mute check as play(); broke=true plays the break thud.
      playCombo: function(streak, broke) {
        comboArg = streak;
        this.play(broke ? 'comboBreak' : 'comboChime');
      },
      // Fade everything out (game over, level intro, bonus end, game complete).
      quiet: function(secs) {
        safeWindDown();
      }
    };
  })();

  function playBonusFanfare() {
    if (AudioManager.isMuted()) return;
    AudioManager.play('bonusFanfare');
  }
  function playBonusFallSting() {
    if (AudioManager.isMuted()) return;
    AudioManager.play('bonusFallSting');
  }

  var muteBtn = document.querySelector('#hud .mute-btn');
  function renderMuteBtn() {
    var m = AudioManager.isMuted();
    muteBtn.classList.toggle('is-muted', m);
    muteBtn.setAttribute('role', 'button');
    muteBtn.setAttribute('aria-label', m ? 'Unmute' : 'Mute');
    muteBtn.setAttribute('aria-pressed', m ? 'true' : 'false');
  }
  if (muteBtn) {
    // Restore the saved mute preference (default unmuted; storage may be blocked).
    var storedMuted = false;
    try { storedMuted = JSON.parse(localStorage.getItem(MUTE_STATE_KEY)) === true; } catch (e) {}
    AudioManager.setMuted(storedMuted);
    muteBtn.classList.toggle('muted', storedMuted);
    renderMuteBtn();
    // Keep the click away from the game's pull input; touchend only stops
    // propagation (no preventDefault) so the click still synthesizes.
    ['touchstart', 'touchend', 'mousedown', 'mouseup'].forEach(function(ev) {
      muteBtn.addEventListener(ev, function(e) { e.stopPropagation(); });
    });
    muteBtn.addEventListener('click', function(e) {
      e.stopPropagation();
      toggleMute();
      muteBtn.blur(); // so Space doesn't re-toggle it
    });
  }
  function toggleMute() {
    AudioManager.setMuted(!AudioManager.isMuted());
    try { localStorage.setItem(MUTE_STATE_KEY, JSON.stringify(AudioManager.isMuted())); } catch (e) {}
    muteBtn.classList.toggle('muted', AudioManager.isMuted());
    AudioManager.unlock();
    renderMuteBtn();
  }
  // Any first gesture unlocks audio (autoplay policy).
  ['pointerdown', 'keydown', 'touchend'].forEach(function(ev) {
    document.addEventListener(ev, function() { AudioManager.unlock(); }, { once: true });
  });

  // M toggles mute during normal play (same path as the button). Never
  // preventDefault: Space and the press-any-key overlay handler are untouched.
  document.addEventListener('keydown', function(e) {
    if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.target && e.target.tagName === 'INPUT') return;
    if (!/^m$/i.test(e.key || '') || !muteBtn) return;
    if (gameOver || pickingNew || awaitingRoundEndContinue || awaitingBonusEndContinue ||
        gamePaused || levelIntroElement.classList.contains('active')) return;
    toggleMute();
  });

  // Called the moment a falling hammo is detected. Shows the bonus-end
  // overlay immediately (with the zoom happening behind it), and waits for
  // the user to click/tap/press space anywhere on the screen to advance.
  function playScoreTallySound() { AudioManager.playScoreTallySound(); }

  // Synth cues. They share AudioManager's context and mute state, and never
  // throw. Not wired to events: the launch thwack and the +1 pop/ding already
  // play at those points, so calling these would double up.
  function playBlip(type, freq, dur, peak, attack) {
    if (AudioManager.isMuted()) return;
    try {
      var ctx = AudioManager.unlock();
      if (!ctx) return;
      if (ctx.state === 'suspended') ctx.resume();
      var t = ctx.currentTime;
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.type = type;
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(peak, t + attack);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + dur);
    } catch (e) {}
  }
  function playTossSound() { playBlip('square', 120, 0.06, 0.12, 0.005); }
  function playLandSound() { playBlip('sine', 440, 0.12, 0.15, 0.02); }
  function startBonusEndSequence(fh) {
    announceBonus('Bonus mode ended');
    playScoreTallySound();
    updateRemainingTossesLive();
    AudioManager.quiet(0.6);
    AudioManager.play('boom');
    playBonusFallSting();
    Runner.stop(runner);
    canvasWrapper.classList.add('frozen');
    // Hide HUD overlays. These have inline display:block set by startLevel, so
    // CSS rules can't override them — clear them imperatively and restore in
    // advanceFromBonusEnd.
    shotsText[0].style.display = 'none';
    scoreText[0].style.display = 'none';
    // Drop the bonus class so the banner re-animates on the next bonus.
    shotsText[0].classList.remove('bonus');
    // The diner backdrop and the flat freeze color are sibling DOM elements
    // behind the (transparent) canvas. .frozen toggles which is visible via
    // CSS — no Matter render-state fighting required.
    Render.world(render);  // one final render so the red circle is drawn

    // Lock in the level score immediately (calcScore on this frame catches
    // any borderline-settled hammos correctly).
    var liveScore = calcScore();
    gameOver = true;
    levelProgress.classList.add('hidden');
    scoreNumberText[0].innerText = totalScore + liveScore;
    scoreNumberText[1].innerText = totalScore + liveScore;
    updateHudScore(liveScore);
    hideBonusTimer();
    bonusEndPendingScore = liveScore;
    recordLevelScore(currentLevel, liveScore);

    var epoch = runEpoch;
    setTimeout(function() {
      if (epoch !== runEpoch) return;
      bonusEndScoreEl.innerText = 'Level score: ' + liveScore;
      bonusEndTotalEl.innerText = 'Total Score: ' + (totalScore + liveScore);
      void bonusEndElement.offsetWidth;
      bonusEndElement.classList.add('active');
      awaitingBonusEndContinue = true;
    }, 500);
  }

  // Called when the user clicks/taps/presses space while the bonus-end overlay
  // is up. Cleans up the zoom, clears the world, hides the overlay, and starts
  // the next-level intro (or game-complete if this was the last level).
  var bonusEndPendingScore = 0;
  function advanceFromBonusEnd() {
    if (!awaitingBonusEndContinue) return;
    awaitingBonusEndContinue = false;
    var liveScore = bonusEndPendingScore;

    // Hide the overlay snap-cut (no fade — user picked instant transition).
    bonusEndElement.classList.remove('active');

    fallingHammo = null;
    canvasWrapper.classList.remove('frozen');
    applyZoom(1);
    // Restore HUD overlays — startLevel will re-set display:block on the next
    // level start, but the level-intro animates over the canvas first so we
    // hide them rather than restore now to avoid a flash.
    shotsText[0].style.display = 'none';
    scoreText[0].style.display = 'none';

    // Wipe the world and resume the Runner so the next-level intro's preReveal
    // can spawn fresh state.
    World.clear(engine.world, false);
    hammos = [];
    Runner.run(runner, engine);

    totalScore += liveScore;
    updateHighScore();
    updateTotalHighScore();
    pickingNew = true;

    if (currentLevel < levels.length - 1) {
      showLevelIntro(
        currentLevel + 1,
        'Total Score: ' + totalScore,
        function() { startLevel(currentLevel + 1); },
        liveScore
      );
    } else {
      showGameComplete();
    }
  }

  // Round-end (non-bonus) overlay. Shown when a level ends without entering
  // bonus mode. Same content shape as the bonus-end overlay but fully opaque,
  // so it covers the play field instead of leaving objects visible. Like the
  // bonus-end overlay, it waits for user input to advance.
  var awaitingRoundEndContinue = false;
  var roundEndPendingScore = 0;
  function startRoundEndSequence(levelScore) {
    playScoreTallySound();
    roundEndPendingScore = levelScore;
    AudioManager.play('levelComplete');
    roundEndScoreEl.innerText = 'Level ' + (currentLevel + 1) + ': ' + levelScore + '/' + SHOTS_PER_LEVEL;
    roundEndTotalEl.innerText = 'Total Score: ' + (totalScore + levelScore);
    void roundEndElement.offsetWidth;
    roundEndElement.classList.add('active');
    awaitingRoundEndContinue = true;
  }
  
  function advanceFromRoundEnd() {
    if (!awaitingRoundEndContinue) return;
    awaitingRoundEndContinue = false;
    var liveScore = roundEndPendingScore;
    roundEndElement.classList.remove('active');

    // Same post-advance plumbing as advanceFromBonusEnd, minus the freeze
    // cleanup (this path never froze the runner).
    shotsText[0].style.display = 'none';
    scoreText[0].style.display = 'none';
    World.clear(engine.world, false);
    hammos = [];

    totalScore += liveScore;
    updateHighScore();
    updateTotalHighScore();
    pickingNew = true;

    if (currentLevel < levels.length - 1) {
      showLevelIntro(
        currentLevel + 1,
        'Total Score: ' + totalScore,
        function() { startLevel(currentLevel + 1); },
        liveScore
      );
    } else {
      showGameComplete();
    }
  }

  // Global input listeners. Any of the two end-of-round overlays advance on
  // click/tap/keypress. Spacebar is no longer required — any key works.
  function advancePending() {
    if (awaitingBonusEndContinue) advanceFromBonusEnd();
    else if (awaitingRoundEndContinue) advanceFromRoundEnd();
  }
  bonusEndElement.addEventListener('click', advancePending);
  bonusEndElement.addEventListener('touchend', function(e) {
    e.preventDefault();
    advancePending();
  }, { passive: false });
  roundEndElement.addEventListener('click', advancePending);
  roundEndElement.addEventListener('touchend', function(e) {
    e.preventDefault();
    advancePending();
  }, { passive: false });
  document.addEventListener('keydown', function(e) {
    if (e.repeat) return;
    // Let browser shortcuts (cmd/ctrl/alt combos) through untouched.
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    // Typing in the leaderboard name field (its own keydown handler also
    // stops propagation — this is a backstop).
    if (e.target && e.target.tagName === 'INPUT') return;
    // R / Q are the restart / quit shortcuts, handled separately.
    if (/^[rq]$/i.test(e.key || '')) return;
    if (awaitingBonusEndContinue || awaitingRoundEndContinue) {
      // Swallow the key so the spacebar doesn't ALSO trigger a whacker
      // pullback when the next level begins.
      e.preventDefault();
      advancePending();
    }
    // The game-complete screen has no key handling: it's driven by the
    // Play Again / Main Menu buttons.
  });

  // ---- Pause / resume ----
  var pauseBtn = document.querySelector('#hud .hud-pause-btn');
  var pauseOverlay = document.getElementById('pause-overlay');
  var pausedAt = 0;

  // Pausing is ignored on the title screen, game over, level intros and the
  // overlay-continue screens (all of which already own the Runner/input).
  function canPause() {
    return !gameOver && !pickingNew && fallingHammo === null &&
      !awaitingBonusEndContinue && !awaitingRoundEndContinue &&
      !levelIntroElement.classList.contains('active');
  }
  function renderPauseUi() {
    if (pauseBtn) {
      pauseBtn.classList.toggle('is-paused', gamePaused);
      pauseBtn.setAttribute('role', 'button');
      pauseBtn.setAttribute('aria-label', gamePaused ? 'Resume game' : 'Pause game');
    }
    if (pauseOverlay) pauseOverlay.classList.toggle('active', gamePaused);
    canvasWrapper.classList.toggle('paused', gamePaused);
  }
  // Push every wall-clock timestamp forward so the paused time isn't counted.
  function shiftTimers(ms) {
    if (lastShotTime !== null) lastShotTime += ms;
    if (stuckTimerStart !== null) stuckTimerStart += ms;
    if (comboPulseStart !== null) comboPulseStart += ms;
    if (powerMeterLastDraw !== null) powerMeterLastDraw += ms;
    if (powerMeterPullStart !== null) powerMeterPullStart += ms;
    scorePops.forEach(function(p) { p.born += ms; });
    comboEvents.forEach(function(ev) { ev.timestamp += ms; });
    hammos.forEach(function(h) { if (h._comboAt) h._comboAt += ms; });
  }
  function restartLoops() {
    Runner.stop(runner);
    Runner.run(runner, engine);
    Render.stop(render);
    Render.run(render);
  }
  function pauseGame() {
    if (gamePaused || !canPause()) return;
    gamePaused = true;
    pausedAt = Date.now();
    Runner.stop(runner);
    Render.stop(render);
    renderPauseUi();
  }
  function resumeGame() {
    if (!gamePaused) return;
    gamePaused = false;
    shiftTimers(Date.now() - pausedAt);
    renderPauseUi();
    // Same runner, same world: nothing is respawned or reset.
    restartLoops();
  }
  // Drop the paused state without shifting timers (the run is being abandoned).
  function clearPause() {
    if (!gamePaused) return;
    gamePaused = false;
    renderPauseUi();
    restartLoops();
  }
  function togglePause() {
    if (gamePaused) resumeGame(); else pauseGame();
  }
  if (pauseBtn) {
    renderPauseUi();
    // Keep the press away from the game's pull input (see the mute button).
    ['touchstart', 'touchend', 'mousedown', 'mouseup'].forEach(function(ev) {
      pauseBtn.addEventListener(ev, function(e) { e.stopPropagation(); });
    });
    pauseBtn.addEventListener('click', function(e) {
      e.stopPropagation();
      togglePause();
      pauseBtn.blur(); // so Space doesn't re-toggle it
    });
  }
  if (pauseOverlay) {
    pauseOverlay.addEventListener('click', function(e) {
      e.stopPropagation();
      resumeGame();
    });
    pauseOverlay.addEventListener('touchend', function(e) {
      e.preventDefault();
      resumeGame();
    }, { passive: false });
  }
  // Capture phase, so a resuming key never reaches the other key handlers
  // (Space must not also wind the whacker).
  document.addEventListener('keydown', function(e) {
    if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.target && e.target.tagName === 'INPUT') return;
    if (gamePaused) {
      // R / Q restart / quit; those handlers clear the pause themselves.
      if (/^[rq]$/i.test(e.key || '')) return;
      // On the focused pause button, Enter/Space is the button's own click.
      if (e.target === pauseBtn && (e.key === 'Enter' || e.key === ' ')) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      resumeGame();
    } else if (/^p$/i.test(e.key || '')) {
      pauseGame();
    }
  }, true);

  // Set up level N's state and drop the player into it. Same reset shape as
  // the game-over restart handlers, plus the per-throwable tuning seam.
  function startLevel(idx) {
    currentLevel = idx;
    var L = levels[idx];
    selectedThrowable = throwables[L.throwableKey];
    applyThrowableTuning(selectedThrowable);

    World.clear(engine.world, false);
    applyZoom(1);
    scorePops = [];
    comboStreak = 0;
    comboEvents = [];
    comboPulseStart = null;
    comboAnnounce();
    shotCount = SHOTS_PER_LEVEL;
    shotCountText[0].innerText = shotCount;
    updateRemainingTossesLive(shotCount);
    shotsText[0].classList.remove('bonus');
    gameOver = false;
    levelProgressValue.textContent = 'Level ' + (idx + 1) + ' / ' + levels.length;
    levelProgress.classList.remove('hidden');
    lastShotTime = null;
    stuckTimerStart = null;
    bonusPeakOnScreen = null;
    hideBonusTimer();

    // HUD shows the running total across all levels.
    scoreNumberText[0].innerText = totalScore;
    scoreNumberText[1].innerText = totalScore;
    updateHudScore(0);

    hammo = spawnHammo();
    hammos = [hammo];
    World.add(engine.world, [whacker, whackerPivot, whackerReturn, hammo, landingPad, floor]);
    pullHeld = false;
    AudioManager.windDown();
    whackerReturnAnchor.x = whackerRestAnchor.x;
    whackerReturnAnchor.y = whackerRestAnchor.y;
    whackerPullProgress = 0;
    powerMeterFill = 0;
    setPowerPercent(0, false);

    titleScreen.style.display = 'none';
    shotsText[0].style.display = 'block';
    scoreText[0].style.display = 'block';
    pickingNew = false;
  }

  // Round-end (non-bonus) path. For non-final levels this routes through the
  // round-end overlay, which waits for the player to press a key / tap before
  // continuing (the overlay owns the totalScore update and next-level route).
  // The FINAL level skips the round summary and goes straight to the
  // game-complete screen.
  function endLevel(thisLevelScore) {
    updateRemainingTossesLive();
    pickingNew = true;  // freeze the engine tick during the transition
    recordLevelScore(currentLevel, thisLevelScore);
    var isLastLevel = currentLevel >= levels.length - 1;
    var epoch = runEpoch;
    setTimeout(function() {
      if (epoch !== runEpoch) return;
      if (!isLastLevel) {
        startRoundEndSequence(thisLevelScore);
        return;
      }
      // Same post-level plumbing the round-end overlay would have done.
      totalScore += thisLevelScore;
      updateHighScore();
      updateTotalHighScore();
      shotsText[0].style.display = 'none';
      scoreText[0].style.display = 'none';
      World.clear(engine.world, false);
      hammos = [];
      showGameComplete();
    }, 800);
  }

  // Rewrite the ending-screen DOM in place for the final splash. Reuses the
  // existing restart click/touchend handlers attached to #ending-screen.
  function showGameComplete() {
    levelProgress.classList.add('hidden');
    AudioManager.quiet(1);
    document.querySelector('.game-over-text').innerText = 'Game Complete!';
    document.querySelector('.ending-score-text').innerHTML =
      'Your final score was: <div class="score-number">' + totalScore + '</div>';

    // Per-object breakdown: this run's score and the all-time best for each
    // throwable, one card per level.
    var cards = '';
    for (var i = 0; i < levels.length; i++) {
      var L = levels[i];
      var run = (L.throwableKey in runScores) ? runScores[L.throwableKey] : 0;
      var best = (L.throwableKey in bestScores) ? bestScores[L.throwableKey] : 0;
      cards +=
        '<div class="breakdown-card">' +
          '<img class="breakdown-img" src="' + L.img + '" alt="' + L.label + '">' +
          '<div class="breakdown-object">' + L.label + '</div>' +
          '<div class="breakdown-run">' + run + '</div>' +
          '<div class="breakdown-best">Best: ' + best + '</div>' +
        '</div>';
    }
    document.querySelector('.ending-breakdown').innerHTML = cards;

    highScoreText[0].innerText = window.sessionHighScore;
    // Leaderboard is disabled for now (server backend only works locally) —
    // see the commented-out "Leaderboard" block below.
    // setUpLeaderboardPanel();
    gameOverScreen.style.display = 'flex';
  }

  // Start-game button on the title artwork: hide the title, run the level-1
  // intro, then start. The title is hidden immediately so it doesn't sit
  // visible underneath during the intro animation.
  function startGameFromTitle() {
    titleScreen.style.display = 'none';
    // requestSessionToken();  // leaderboard disabled — see block below
    showLevelIntro(0, 'Total Score: 0', function() { startLevel(0); }, 0);
  }
  var startGameBtn = document.getElementById('start-game-btn');
  startGameBtn.addEventListener('click', startGameFromTitle);
  startGameBtn.addEventListener('touchend', function(e) {
    e.preventDefault();
    startGameFromTitle();
  }, { passive: false });

  // The pad's friction is high on purpose: Matter resolves a contact's
  // friction as min(bodyA, bodyB), so with the old default (0.1) the table
  // capped every landing at 0.1 no matter what the object had. At 1.0 the
  // pair is always governed by the object's own stackFriction.
  var tableTop = Matter.Bodies.rectangle(TABLE_CENTER_X, 500, TABLETOP_WIDTH, 33, {
                        friction: 1,
                        chamfer: { radius: [20, 20, 20, 20] },
                        render: { sprite: { texture: 'assets/tabletop.png', xScale: 1.5, yScale: 0.75}, lineWidth: 0 }
                    });
  var leftLeg = Matter.Bodies.rectangle(TABLE_CENTER_X - TABLETOP_WIDTH / 2 + LEG_INSET, 572, 20, 110, {
                        friction: 1,
                        render: { sprite: { texture: 'assets/tableleg.png'}, lineWidth: 0 }
                    });
  var rightLeg = Matter.Bodies.rectangle(TABLE_CENTER_X + TABLETOP_WIDTH / 2 - LEG_INSET, 572, 20, 130, {
                        friction: 1,
                        render: { sprite: { texture: 'assets/tableleg.png'}, lineWidth: 0 }
                    });
  var landingPad = Matter.Body.create({
                        parts: [tableTop, leftLeg, rightLeg],
                        isStatic: true
                    });

  // Invisible static floor just below the table so objects that fall off the
  // side rest instead of dropping away. Never added to hammos[], so it is
  // invisible to scoring and to the bonus fall bands.
  var TABLE_TOP_Y = 500;
  var TABLE_HEIGHT = 33;
  // Floor spans the full 1050px canvas width (x = 0..1050); it was 810 wide
  // (x = -5..805), so objects rolling off the right edge vanished.
  var floor = Matter.Bodies.rectangle(525, TABLE_TOP_Y + TABLE_HEIGHT + 5, 1050, 40, {
                        label: 'floor',
                        isStatic: true,
                        friction: 1,
                        render: { visible: false }
                    });
  floor.name = 'floor';
  // Objects touching the floor come to rest.
  function settleOnFloor(e) {
    e.pairs.forEach(function(pair) {
      var other = pair.bodyA === floor ? pair.bodyB : (pair.bodyB === floor ? pair.bodyA : null);
      if (!other || other.isStatic) return;
      var body = other.parent || other;
      Matter.Body.setVelocity(body, { x: 0, y: 0 });
      Matter.Body.setAngularVelocity(body, 0);
    });
  }
  Matter.Events.on(engine, 'collisionStart', settleOnFloor);
  // First contact between a thrown object and the tabletop plays the slide
  // noise once per body (flagged so later bounces and rests stay quiet).
  Matter.Events.on(engine, 'collisionStart', function(e) {
    e.pairs.forEach(function(pair) {
      var other = pair.bodyA === tableTop ? pair.bodyB : (pair.bodyB === tableTop ? pair.bodyA : null);
      if (!other || other.isStatic) return;
      var body = other.parent || other;
      if (body._tableTouched || hammos.indexOf(body) === -1) return;
      body._tableTouched = true;
      AudioManager.play('slide');
    });
  });
  Matter.Events.on(engine, 'collisionActive', settleOnFloor);

  var whacker = Matter.Bodies.rectangle(200, 380, 190, 40, {
                        render: {
                          sprite: {
                            texture: 'assets/spatula.png',
                            xScale: 1.2,
                            yScale: 1.2,
                            yOffset: 0.12,
                            xOffset: 0.14
                          },
                          lineWidth: 0
                        }
                    });

  var whackerAnchor = { x: 125, y: 385 };
  var whackerPivot = Constraint.create({
    pointA: whackerAnchor,
    bodyB: whacker,
    pointB: { x: -75, y: 5 },
    stiffness: 1
  });
  // Whacker is driven by a single damped spring: at rest the anchor sits at
  // whackerRestAnchor; while input is held the anchor lerps toward
  // whackerPulledAnchor. No constraints get added/removed at runtime.
  var whackerRestAnchor = { x: 325, y: 324 };
  var whackerPulledAnchor = { x: 120, y: 490 };
  var whackerReturnAnchor = { x: whackerRestAnchor.x, y: whackerRestAnchor.y };
  var whackerReturn = Constraint.create({
    pointA: whackerReturnAnchor,
    bodyB: whacker,
    pointB: { x: 75, y: 5 },
    stiffness: 0.15,
    damping: 0.02,
    length: 0,
    render: {
      lineWidth: 0.01,
      strokeStyle: '#dfa417'
    }
  });

  var hammo = spawnHammo();
  var hammos = [hammo];

  World.add(engine.world, [
    whacker,
    whackerPivot,
    whackerReturn,
    landingPad,
    floor
  ]);

  var pullHeld = false;
  // 0 at whackerRestAnchor, 1 at whackerPulledAnchor; updated by the game loop.
  var whackerPullProgress = 0;

  // Haptic feedback on toss release; only called when a held pull is cleared.
  function vibrateOnRelease() {
    try {
      if ('vibrate' in navigator) navigator.vibrate(30);
    } catch (e) {}
  }


  Render.run(render);

  //
  //game functionality
  //

  //pulls back whacker on space bar press
  document.onkeydown = function (keys) {
    if (keys.keyCode !== 32) return;
    keys.preventDefault();
    if (keys.repeat) return;
    // While an overlay owns the keyboard (round/bonus end, game complete,
    // level transitions), spacebar advances the overlay via the listener
    // above — it must not also start winding the whacker.
    if (gamePaused || gameOver || pickingNew ||
        awaitingBonusEndContinue || awaitingRoundEndContinue) return;
    if (!pullHeld) AudioManager.windUp();
    pullHeld = true;
  };
  document.onkeyup = function (keys) {
    if (keys.keyCode !== 32) return;
    keys.preventDefault();
    if (pullHeld) { AudioManager.release(); vibrateOnRelease(); }
    pullHeld = false;
  };

  var shotCount = SHOTS_PER_LEVEL;
  var gameOver = false;
  var shotCountText = document.getElementsByClassName('shots-number');

  var scoreNumberText = document.getElementsByClassName('score-number');
  var hudScoreNumberEl = document.querySelector('#hud-score .score-number');
  // Wall sign: running total plus the current level's live score.
  function updateHudScore(levelScore) {
    if (hudScoreNumberEl) hudScoreNumberEl.innerText = totalScore + (levelScore || 0);
    updateHighScore(levelScore);
  }

  var highScoreText = document.getElementsByClassName('high-score-number');

  var bonusTimerEl = document.querySelector('.bonus-timer');
  var bonusTimerValueEl = document.querySelector('.bonus-timer-value');
  // Shared with api/scores.js via lib/constants.js (the source of truth).
  var BONUS_DELAY_MS = HAMHUCKIN_CONSTANTS.BONUS_DELAY_MS;  // See docs/constants.md
  // A bonus shot that misses the table ends the bonus round.
  var MISSED_BONUS_SHOT_ENDS = true;
  function hideBonusTimer() {
    if (bonusTimerEl) bonusTimerEl.classList.remove('active');
  }
  
  // All-time total high score, persisted like the per-object bests (falls
  // back to per-page-load only when localStorage is unavailable).
  var HIGH_SCORE_KEY = 'tableTossinHighScore';
  window.sessionHighScore = (function() {
    try {
      var saved = Number(window.localStorage.getItem(HIGH_SCORE_KEY));
      return isFinite(saved) && saved > 0 ? saved : 0;
    } catch (e) {
      return 0;
    }
  })();
  renderHudHighScore();
  var newHighScoreTimer = null;
  // Re-inserts the text so screen readers re-announce the live region.
  function announceHighScore() {
    var el = document.getElementById('new-high-score');
    if (!el) return;
    el.textContent = '';
    el.textContent = 'New High Score!';
  }
  function flashNewHighScore() {
    var el = document.getElementById('new-high-score');
    if (!el) return;
    clearTimeout(newHighScoreTimer);
    el.classList.add('active');
    announceHighScore();
    newHighScoreTimer = setTimeout(function() {
      el.classList.remove('active');
    }, 2000);
  }
  function updateHighScore(levelScore) {
    var total = totalScore + (levelScore || 0);
    if (total <= window.sessionHighScore) return;
    flashNewHighScore();
    window.sessionHighScore = total;
    try {
      window.localStorage.setItem(HIGH_SCORE_KEY, String(total));
    } catch (e) { /* in-memory only */ }
    renderHudHighScore();
  }

  var gameOverScreen = document.getElementById('ending-screen');

  // Stops whatever the current run is doing so a restart or quit starts from
  // a clean slate: stale timers, overlays, bonus/frozen/zoom state, input.
  // sessionHighScore and bestScores are deliberately left alone.
  function abandonRun() {
    clearPause();
    runEpoch++;
    awaitingBonusEndContinue = false;
    awaitingRoundEndContinue = false;
    bonusEndElement.classList.remove('active');
    roundEndElement.classList.remove('active');
    levelIntroElement.classList.remove('active');
    levelIntroElement.classList.remove('fading');
    canvasWrapper.classList.remove('frozen');
    fallingHammo = null;
    bonusPeakOnScreen = null;
    gameOver = false;
    lastShotTime = null;
    stuckTimerStart = null;
    pickingNew = true;
    pullHeld = false;
    AudioManager.quiet(0.5);
    hideBonusTimer();
    shotsText[0].classList.remove('bonus');
    shotsText[0].style.display = 'none';
    scoreText[0].style.display = 'none';
    applyZoom(1);
    World.clear(engine.world, false);
    hammos = [];
    scorePops = [];
    comboStreak = 0;
    comboEvents = [];
    comboPulseStart = null;
    comboAnnounce();
    whackerReturnAnchor.x = whackerRestAnchor.x;
    whackerReturnAnchor.y = whackerRestAnchor.y;
    whackerPullProgress = 0;
    powerMeterFill = 0;
    setPowerPercent(0, false);
    // Runner.run starts a fresh rAF loop each call; stop the old one first so
    // loops don't stack and speed the game up.
    Runner.stop(runner);
    Runner.run(runner, engine);
  }

  // "Play Again" on the game-complete screen: reset cumulative state and
  // route straight back to the level-1 intro.
  function restartFromGameComplete() {
    abandonRun();
    // Leaderboard name-entry guard removed along with the (disabled)
    // leaderboard feature — see the commented-out block below.
    gameOverScreen.style.display = 'none';

    totalScore = 0;
    currentLevel = 0;
    runScores = {};
    // requestSessionToken();  // leaderboard disabled — see block below
    showLevelIntro(0, 'Total Score: 0', function() { startLevel(0); }, 0);
  }

  // "Main Menu": reset cumulative state and return to the title screen.
  // The world was already cleared by whichever path showed this screen, and
  // pickingNew stays true until Start Game runs startLevel(0).
  function returnToMainMenu() {
    abandonRun();
    gameOverScreen.style.display = 'none';
    totalScore = 0;
    currentLevel = 0;
    runScores = {};
    pickingNew = true;
    titleScreen.style.display = 'block';
  }

  var playAgainBtn = document.getElementById('play-again-btn');
  playAgainBtn.addEventListener('click', restartFromGameComplete);
  playAgainBtn.addEventListener('touchend', function(e) {
    e.preventDefault();
    restartFromGameComplete();
  }, { passive: false });
  var mainMenuBtn = document.getElementById('main-menu-btn');
  mainMenuBtn.addEventListener('click', returnToMainMenu);
  mainMenuBtn.addEventListener('touchend', function(e) {
    e.preventDefault();
    returnToMainMenu();
  }, { passive: false });

  // R restarts the run, Q quits to the title screen. Ignored on the title
  // screen itself, and under the same modifier / repeat / INPUT guards as
  // the press-any-key handler above.
  document.addEventListener('keydown', function(e) {
    if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.target && e.target.tagName === 'INPUT') return;
    var key = (e.key || '').toLowerCase();
    if (key !== 'r' && key !== 'q') return;
    if (titleScreen.style.display === 'block') return;
    if (key === 'r') restartFromGameComplete();
    else returnToMainMenu();
  });

  // Touch-only quit button: created only on coarse pointers (no keyboard).
  if (window.matchMedia('(pointer: coarse)').matches) {
    var quitBtn = document.createElement('button');
    quitBtn.className = 'quit-to-title-btn';
    quitBtn.type = 'button';
    quitBtn.id = 'quit-btn';
    quitBtn.setAttribute('role', 'button');
    quitBtn.setAttribute('aria-label', 'Quit to title');
    quitBtn.textContent = '✕';
    ['pointerdown', 'touchend'].forEach(function(ev) {
      quitBtn.addEventListener(ev, function(e) { e.stopPropagation(); });
    });
    quitBtn.addEventListener('click', function() {
      quitBtn.blur();
      if (titleScreen.style.display !== 'block') returnToMainMenu();
    });
    var restartBtn = document.createElement('button');
    restartBtn.className = 'quit-to-title-btn';
    restartBtn.type = 'button';
    restartBtn.id = 'restart-btn';
    restartBtn.setAttribute('role', 'button');
    restartBtn.setAttribute('aria-label', 'Restart game');
    restartBtn.textContent = '↻';
    ['pointerdown', 'touchend'].forEach(function(ev) {
      restartBtn.addEventListener(ev, function(e) { e.stopPropagation(); });
    });
    restartBtn.addEventListener('click', function() {
      restartBtn.blur();
      if (titleScreen.style.display !== 'block') restartFromGameComplete();
    });
    document.getElementById('hud').appendChild(restartBtn);
    document.getElementById('hud').appendChild(quitBtn);
  }

  // Test hooks: the restart / quit handlers, plus read-only views of the run
  // state, so JSDOM tests can assert on real state (see test/restart-quit.test.js).
  window.__TEST__ = window.__TEST__ || {};
  window.__TEST__.restartGame = () => restartFromGameComplete();
  window.__TEST__.quitToTitle = () => returnToMainMenu();
  window.__TEST__.endLevel = (score) => endLevel(score);
  window.__TEST__.clampPower = (v) => clampUnit(v);
  window.__TEST__.playTossSound = () => playTossSound();
  window.__TEST__.playLandSound = () => playLandSound();
  // Read-only view of bonus mode (no setter). The baseline flag is only
  // cleared when the next level starts, so the bonus-end sequence (which sets
  // gameOver) is what marks the bonus as over.
  Object.defineProperty(window.__TEST__, 'isBonusActive', {
    enumerable: true,
    get: function() { return bonusPeakOnScreen !== null && !gameOver; }
  });
  // Puts the current level straight into bonus mode: BONUS_THRESHOLD pieces
  // resting on the table, no shots left, baseline locked. Returns the live
  // hammos[] so a test can add its own `_bonusShot` to the loop's watch list.
  window.__TEST__.forceBonusMode = function() {
    startLevel(currentLevel);
    World.remove(engine.world, hammo);
    hammos = [];
    for (var i = 0; i < BONUS_THRESHOLD; i++) {
      var piece = spawnHammo();
      Matter.Body.setPosition(piece, { x: TABLE_CENTER_X - 100 + i * 50, y: 440 });
      hammos.push(piece);
      World.add(engine.world, piece);
    }
    shotCount = 0;
    shotCountText[0].innerText = shotCount;
    lockBonusBaseline();
    return hammos;
  };
  ['totalScore', 'currentLevel'].forEach(function(name) {
    Object.defineProperty(window, name, {
      configurable: true,
      get: function() { return name === 'totalScore' ? totalScore : currentLevel; }
    });
  });
  Object.freeze(window.__TEST__);

  // --- Leaderboard -----------------------------------------------------------
  // Disabled for now: the server backend (api/ + Neon DB) only works when run
  // locally via `vercel dev` and isn't wired up on the deployed site, so the
  // whole feature is commented out rather than shipped half-working. The
  // corresponding UI (leaderboard buttons/panels) is hidden in index.html.
  // To re-enable: uncomment this block plus the three call sites above
  // (setUpLeaderboardPanel, and the two requestSessionToken calls), and
  // un-hide the markup in index.html.
  /*
  // Server-backed via the api/ serverless functions, with the original
  // localStorage leaderboard kept as the fallback whenever the API is
  // unreachable (offline, file:// local dev, backend down). The UI above only
  // ever talks to leaderboardLoad/leaderboardSubmit, both Promise-returning.
  var LEADERBOARD_KEY = 'tableTossinLeaderboard';
  var PLAYER_NAME_KEY = 'tableTossinPlayerName';
  var LEADERBOARD_SIZE = 10;
  var SCORES_API = '/api/scores';
  var SESSION_API = '/api/session';

  // One-time session token, requested at each game start and consumed by the
  // score POST. The server compares the token's age against the score for the
  // duration-vs-score bound, so it must be fetched when play begins — not at
  // submit time.
  var sessionToken = null;
  function requestSessionToken() {
    sessionToken = null;
    if (!window.fetch) return;
    fetch(SESSION_API, { method: 'POST' })
      .then(function(r) { return r.ok ? r.json() : null; })
      .then(function(data) { sessionToken = (data && data.token) || null; })
      .catch(function() { sessionToken = null; });
  }

  var localEntries = (function() {
    try {
      return JSON.parse(window.localStorage.getItem(LEADERBOARD_KEY)) || [];
    } catch (e) {
      return [];
    }
  })();

  function localLeaderboardSubmit(entry) {
    localEntries.push(entry);
    localEntries.sort(function(a, b) { return b.score - a.score; });
    localEntries = localEntries.slice(0, LEADERBOARD_SIZE);
    try {
      window.localStorage.setItem(LEADERBOARD_KEY, JSON.stringify(localEntries));
    } catch (e) {
      // localStorage unavailable — leaderboard lives for this page load only.
    }
    return localEntries;
  }

  function leaderboardLoad() {
    if (!window.fetch) return Promise.resolve(localEntries);
    return fetchLeaderboardEntries(fetch, SCORES_API, localEntries, document);
  }

  function leaderboardSubmit(entry) {
    // Always keep the local copy current — it's what the fallback view shows.
    localLeaderboardSubmit(entry);
    if (!window.fetch || !sessionToken) return Promise.resolve(localEntries);
    var token = sessionToken;
    sessionToken = null;  // single-use; server rejects a replay anyway
    return fetch(SCORES_API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: token, name: entry.name, score: entry.score })
    })
      .then(function(r) {
        if (!r.ok) throw new Error('scores ' + r.status);
        return r.json();
      })
      .then(function(data) {
        var entries = data.entries || [];
        // Swap the caller's entry object into its server row so the UI's
        // reference-equality highlight keeps working.
        for (var i = 0; i < entries.length; i++) {
          if (entries[i].id === data.you) {
            entries[i] = entry;
            break;
          }
        }
        return entries;
      })
      .catch(function() {
        return localEntries;
      });
  }

  var leaderboardPanelEl = document.querySelector('.leaderboard-panel');
  var leaderboardListEl = document.querySelector('.leaderboard-list');
  var leaderboardFormEl = document.querySelector('.leaderboard-entry-form');
  var leaderboardNameInput = document.getElementById('leaderboard-name');
  var endingButtonsEl = document.querySelector('.ending-buttons');

  // True while the name-entry form is up on the game-complete screen. While
  // set, the Play Again / Main Menu buttons are hidden so the player
  // finishes (or skips) the entry first.
  var awaitingNameEntry = false;

  function renderLeaderboard(entries, highlightEntry, listEl) {
    listEl = listEl || leaderboardListEl;
    listEl.innerHTML = '';
    entries = bestScoreEntries(entries, LEADERBOARD_SIZE, highlightEntry);
    if (!entries.length) {
      var empty = document.createElement('li');
      empty.className = 'leaderboard-empty';
      empty.textContent = 'No scores yet — be the first!';
      listEl.appendChild(empty);
      return;
    }
    for (var i = 0; i < entries.length; i++) {
      var li = document.createElement('li');
      if (entries[i] === highlightEntry) li.className = 'leaderboard-you';
      var rank = document.createElement('span');
      rank.className = 'lb-rank';
      rank.textContent = i + 1;
      var name = document.createElement('span');
      name.className = 'lb-name';
      name.textContent = entries[i].name;
      var score = document.createElement('span');
      score.className = 'lb-score';
      score.textContent = 'Best: ' + entries[i].score;
      li.appendChild(rank);
      li.appendChild(name);
      li.appendChild(score);
      listEl.appendChild(li);
    }
  }

  function scoreQualifies(entries, score) {
    if (score <= 0) return false;
    if (entries.length < LEADERBOARD_SIZE) return true;
    return score > entries[entries.length - 1].score;
  }

  function closeNameEntry() {
    awaitingNameEntry = false;
    leaderboardFormEl.style.display = 'none';
    endingButtonsEl.style.visibility = 'visible';
    leaderboardNameInput.blur();
  }

  function submitLeaderboardName() {
    if (!awaitingNameEntry) return;
    // Arcade-style initials: letters/digits only, uppercased, max 3.
    // The server applies the same normalization plus a denylist.
    var name = leaderboardNameInput.value
      .replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 3) || 'AAA';
    try {
      window.localStorage.setItem(PLAYER_NAME_KEY, name);
    } catch (e) { } // prefill is best-effort
    var entry = { name: name, score: totalScore, date: new Date().toISOString() };
    // Close synchronously BEFORE the async submit: a double-click on Save or
    // a held Enter must not run this twice (the server is token-safe, but the
    // local fallback list would get duplicate rows).
    closeNameEntry();
    leaderboardSubmit(entry).then(function(entries) {
      renderLeaderboard(entries, entry);
    });
  }

  // Called from showGameComplete: render the current standings and, if this
  // run's total makes the cut, show the name-entry form.
  function setUpLeaderboardPanel() {
    leaderboardLoad().then(function(entries) {
      renderLeaderboard(entries, null);
      var qualifies = scoreQualifies(entries, totalScore);
      awaitingNameEntry = qualifies;
      leaderboardFormEl.style.display = qualifies ? 'block' : 'none';
      // Hide (not remove) the buttons during entry so the layout is stable.
      endingButtonsEl.style.visibility = qualifies ? 'hidden' : 'visible';
      if (qualifies) {
        try {
          leaderboardNameInput.value = window.localStorage.getItem(PLAYER_NAME_KEY) || '';
        } catch (e) { leaderboardNameInput.value = ''; }
        // Auto-focus on desktop only — on mobile it would pop the keyboard
        // over the results.
        if (!window.matchMedia('(pointer: coarse)').matches) {
          setTimeout(function() { leaderboardNameInput.focus(); }, 50);
        }
      }
    });
  }

  // Clicks/taps inside the panel must not bubble to the ending screen's
  // restart handlers (touchend deliberately does NOT preventDefault, so the
  // browser still synthesizes clicks for the input focus and the buttons).
  leaderboardPanelEl.addEventListener('click', function(e) { e.stopPropagation(); });
  leaderboardPanelEl.addEventListener('touchend', function(e) { e.stopPropagation(); });
  document.getElementById('leaderboard-save').addEventListener('click', submitLeaderboardName);
  document.getElementById('leaderboard-skip').addEventListener('click', closeNameEntry);
  leaderboardNameInput.addEventListener('keydown', function(e) {
    // Keep typing away from the document-level "any key" handlers.
    e.stopPropagation();
    if (e.repeat) return;
    if (e.key === 'Enter') submitLeaderboardName();
  });

  // Title-screen leaderboard viewer: same renderer and leaderboardLoad() as
  // the ending-screen panel, in its own overlay on top of the title art.
  var titleLbOverlay = document.getElementById('title-leaderboard');
  var titleLbList = document.getElementById('title-leaderboard-list');
  function openTitleLeaderboard() {
    titleLbOverlay.classList.add('active');
    leaderboardLoad().then(function(entries) {
      renderLeaderboard(entries, null, titleLbList);
    });
  }
  function closeTitleLeaderboard() {
    titleLbOverlay.classList.remove('active');
  }
  var titleLbBtn = document.getElementById('title-leaderboard-btn');
  titleLbBtn.addEventListener('click', openTitleLeaderboard);
  titleLbBtn.addEventListener('touchend', function(e) {
    e.preventDefault();
    openTitleLeaderboard();
  }, { passive: false });
  var titleLbClose = document.getElementById('title-leaderboard-close');
  titleLbClose.addEventListener('click', closeTitleLeaderboard);
  titleLbClose.addEventListener('touchend', function(e) {
    e.preventDefault();
    closeTitleLeaderboard();
  }, { passive: false });
  // Clicking the dimmed backdrop (but not the panel) also closes.
  titleLbOverlay.addEventListener('click', function(e) {
    if (e.target === titleLbOverlay) closeTitleLeaderboard();
  });
  */

  // Extends well above the canvas top (y < 0) so a bonus stack tall enough
  // to climb past the visible area — now reachable with the zoom-out — still
  // counts every object.
  var scoreBounds = Matter.Bounds.create([
    { x: TABLE_CENTER_X - TABLETOP_WIDTH / 2, y: -1200 },
    { x: TABLE_CENTER_X + TABLETOP_WIDTH / 2, y: 480 }
  ]);

  // Uses the same speed threshold as `calcScore()` so the two functions agree:
  // when `areAllHammosDone()` is true, `calcScore()` is guaranteed to count
  // every hammo currently inside `scoreBounds`. Tighter thresholds (< 0.01)
  // were never satisfied in practice because stacked bodies micro-jitter.
  function areAllHammosDone() {
    if (stuckTimerStart !== null && Date.now() - stuckTimerStart > 3000) {
      hammos.forEach(function(h) {
        if (h._forcedSettled || h.speed < 2) return;
        // Only freeze bodies resting on something; an airborne body (e.g. one
        // still arcing or falling) must keep falling under gravity.
        var supports = [landingPad, floor].concat(hammos.filter(function(o) { return o !== h; }));
        if (Matter.Query.collides(h, supports).length === 0) return;
        Matter.Body.setVelocity(h, { x: 0, y: 0 });
        Matter.Body.setAngularVelocity(h, 0);
        h._forcedSettled = true;
      });
    }
    return hammos.every(function(h) {
      var offScreen = h.position.x > 1050 || h.position.y > 700;
      var settled = h._forcedSettled || (h.speed < 2 && h.angularSpeed < 0.2);
      return offScreen || settled;
    });
  }

  // The containment test calcScore() uses (Query.region, non-strict).
  function isInsideScoreBounds(body) {
    return Matter.Bounds.overlaps(body.bounds, scoreBounds);
  }

  function calcScore() {
    var inBounds = Matter.Query.region(hammos, scoreBounds, false);
    return inBounds.filter(function(h) {
      return (h.position.y <= 700 && h.speed < 2) || h._forcedSettled;
    }).length;
  }

  // Swap a shot to its throwable's stacking friction the moment it leaves
  // the launch area (nothing can reach the table without crossing that
  // line, and the whacker can no longer touch it). frictionStatic gets a
  // bump too so resting pieces resist starting to slide. Compound bodies
  // collide via their parts, so every part gets the new values.
  function applyStackFriction(h) {
    var f = selectedThrowable.stackFriction;
    if (typeof f !== 'number') return;
    for (var i = 0; i < h.parts.length; i++) {
      h.parts[i].friction = f;
      h.parts[i].frictionStatic = 1;
    }
  }

  // Highest point (smallest y) of the settled stack in the table column, or
  // null if nothing qualifies. Fast-moving hammos are excluded so an in-flight
  // toss arcing overhead doesn't yank the camera out.
  function getStackTopY() {
    var top = null;
    for (var i = 0; i < hammos.length; i++) {
      var h = hammos[i];
      if (h.position.y > 700 || h.position.x > 1050) continue;
      if (h.position.x < scoreBounds.min.x || h.position.x > scoreBounds.max.x) continue;
      if (h.speed >= 2.5) continue;
      if (top === null || h.bounds.min.y < top) top = h.bounds.min.y;
    }
    return top;
  }

  var OFFSCREEN_REMOVE_Y = 1500;
  var lastShotTime = null;
  // Safety net: set with the last shot; once 3s pass, any hammo still moving
  // at speed >= 2 is forced to settle so it can't block round end forever.
  var stuckTimerStart = null;
  // null when not in bonus mode; otherwise the count of pieces locked into
  // the bonus baseline. Kept as the bonus-mode flag; the per-piece
  // `_countedInBonus` tags drive the fall detection.
  var bonusPeakOnScreen = null;

  // (Re)lock the bonus baseline: tag every piece that is actually ON the
  // table — inside the score column AND above the tabletop (y < 500). Floor
  // debris from pre-bonus missed shots (resting at y ≈ 545-565, inside the
  // falling band, with jittering velocity) stays untagged so it can't trip
  // the fall detector. Bonus shots are tagged `_bonusShot` at spawn instead:
  // a tagged piece falling off OR a bonus shot missing the table ends the
  // bonus.
  function lockBonusBaseline() {
    bonusPeakOnScreen = 0;
    for (var i = 0; i < hammos.length; i++) {
      var h = hammos[i];
      if (h.position.y < 500 &&
          h.position.x >= TABLE_CENTER_X - TABLETOP_WIDTH / 2 &&
          h.position.x <= TABLE_CENTER_X + TABLETOP_WIDTH / 2) {
        bonusPeakOnScreen += 1;
        h._countedInBonus = true;
      }
    }
  }

  // Draw a single sprite at the parent centroid for compound (concave) hammos.
  // Wrapped in the view transform so sprites stay glued to their bodies while
  // the bonus zoom-out is active.
  Events.on(render, 'afterRender', function() {
    if (gamePaused) return;
    var ctx = render.context;
    startViewTransform(ctx);
    for (var i = 0; i < hammos.length; i++) {
      var h = hammos[i];
      if (!h.customSprite) continue;
      var img = getSpriteImg(h.customSprite);
      if (!img.complete || !img.naturalWidth) continue;
      ctx.save();
      ctx.translate(h.position.x, h.position.y);
      ctx.rotate(h.angle);
      ctx.drawImage(img, -img.width / 2, -img.height / 2);
      ctx.restore();
    }
    endViewTransform(ctx);
  });

  // Floating score pops: a light green +1 when a piece settles in the score
  // column, a light red -1 when a previously-scoring piece falls off the
  // table. Drawn on the canvas in world coordinates so they track the bonus
  // zoom, and aged by wall clock so they keep animating during the bonus-end
  // freeze (the render loop keeps running while the engine stops).
  var scorePops = [];
  var reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  var SCORE_POP_LIFE_MS = 1100;
  var SCORE_POP_MAX_ALPHA = 0.75;  // "slightly opaque" by design
  var SCORE_POP_SETTLE_TICKS = 30; // consecutive settled ticks before +1 fires
  function spawnScorePop(x, y, text, fill, stroke) {
    scorePops.push({ x: x, y: y, text: text, fill: fill, stroke: stroke, born: Date.now() });
    if (text === '+1') AudioManager.play('thud');
  }
  // Red "Miss!" pop for a toss that fell off the table. Anchored where the
  // piece was when the miss was detected; clamped on screen at draw time.
  var MISS_POP_TTL_MS = 1200;
  function createMissPop(body) {
    scorePops.push({
      type: 'missPop', x: body.position.x, y: body.position.y,
      text: 'Miss!', fill: '#ff5555', stroke: '#6b1414',
      ttl: MISS_POP_TTL_MS, born: Date.now()
    });
  }
  Events.on(render, 'afterRender', function() {
    if (gamePaused || !scorePops.length) return;
    var now = Date.now();
    var ctx = render.context;
    startViewTransform(ctx);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '36px "Bungee Inline", cursive';
    for (var i = scorePops.length - 1; i >= 0; i--) {
      var p = scorePops[i];
      var t = (now - p.born) / (p.ttl || SCORE_POP_LIFE_MS);
      if (t >= 1) {
        scorePops.splice(i, 1);
        continue;
      }
      // Gradient in over the first 20%, hold, gradient out over the last 40%.
      var alpha = SCORE_POP_MAX_ALPHA *
        (t < 0.2 ? t / 0.2 : t > 0.6 ? (1 - t) / 0.4 : 1);
      var rise = reducedMotionQuery.matches ? 0 : 46 * (1 - Math.pow(1 - t, 2));  // ease-out float upward
      // Squash-pop on entry: swells to ~1.25x then settles back to 1.
      var scale = !reducedMotionQuery.matches && t < 1 / 3 ? 1 + 0.25 * Math.sin(t * 3 * Math.PI) : 1;
      ctx.save();
      // Misses are recorded below the canvas edge; keep the pop visible.
      ctx.translate(p.x, (p.type === 'missPop' ? Math.min(p.y, 540) : p.y) - rise);
      ctx.scale(scale, scale);
      ctx.globalAlpha = alpha;
      ctx.lineWidth = 5;
      ctx.strokeStyle = p.stroke;
      ctx.strokeText(p.text, 0, 0);
      ctx.fillStyle = p.fill;
      ctx.fillText(p.text, 0, 0);
      ctx.restore();
    }
    endViewTransform(ctx);
  });

  // Combo streak: consecutive tosses that earn their first +1 pop. Display
  // only — it never touches totalScore or calcScore. Each counted toss gets a
  // result: a hit when its piece first pops +1, a miss when it goes
  // off-screen or sits still outside the score column for
  // SCORE_POP_SETTLE_TICKS ticks. A late first +1 still upgrades a miss to a
  // hit. Tosses can resolve out of order (a quick follow-up can land first),
  // so the streak is recomputed in toss order (hammos[]) and stops at the
  // first toss still in the air: the run of hits ending there. startLevel
  // resets it. The label is drawn in world coordinates above the table (just
  // under the HUD panel, which covers y < ~165) so it tracks the bonus zoom,
  // and pulses (wall clock) whenever the streak grows.
  var comboStreak = 0;
  var comboEvents = [];          // score/miss history fed to computeComboStreak
  var comboPulseStart = null;
  var COMBO_MIN_STREAK = 2;      // label appears from this streak up
  var COMBO_PULSE_MS = 150;
  var COMBO_PULSE_SCALE = 1.2;
  var COMBO_LABEL_POS = { x: TABLE_CENTER_X, y: 215 };
  // Mirrors the streak into the sr-only .hud-combo live region (on change only).
  function comboAnnounce() {
    if (typeof document === 'undefined') return;
    var el = document.querySelector('.hud-combo');
    if (!el) return;
    el.setAttribute('aria-label', 'Combo streak, ' + comboStreak);
    el.textContent = comboStreak >= COMBO_MIN_STREAK ? 'Combo ' + comboStreak : '';
  }
  // Mirrors the tosses left into the sr-only .hud-remaining-live live region.
  // Pass no argument (or null) to clear it, e.g. when a level ends.
  function updateRemainingTossesLive(n) {
    if (typeof document === 'undefined') return;
    var el = document.querySelector('.hud-remaining-live');
    if (!el) return;
    if (n === undefined || n === null) {
      el.textContent = '';
      return;
    }
    var left = Math.max(0, n);
    el.textContent = left + (left === 1 ? ' toss remaining' : ' tosses remaining');
  }
  function comboRecordToss(h, hit) {
    if (hit && h._comboResult === 'hit') return;
    if (!hit && h._comboResult === 'miss') return;
    h._comboResult = hit ? 'hit' : 'miss';
    h._comboAt = Date.now();
    comboRecompute();
  }
  // Rising chime when the streak grows to 2+, bass thud when a 2+ streak breaks.
  function playComboSound(streak, broke) {
    if (streak < COMBO_MIN_STREAK) return;
    AudioManager.playCombo(streak, !!broke);
  }
  function comboRecompute() {
    comboEvents = [];
    for (var i = 0; i < hammos.length; i++) {
      var h = hammos[i];
      if (!h._counted || !h._comboResult) break;
      comboEvents.push({ type: h._comboResult === 'hit' ? 'score' : 'miss', timestamp: h._comboAt });
    }
    var streak = computeComboStreak(comboEvents);
    if (streak > comboStreak) comboPulseStart = Date.now();
    else if (streak < comboStreak) comboPulseStart = null;
    var changed = streak !== comboStreak;
    if (streak > comboStreak) playComboSound(streak);
    else if (streak < comboStreak) playComboSound(comboStreak, true);
    comboStreak = streak;
    if (changed) comboAnnounce();
  }
  // Called each engine step for a counted toss that hasn't scored yet.
  function comboCheckMiss(h, scoring) {
    if (h._comboResult === 'miss') return;
    var offScreen = h.position.x > 1050 || h.position.y > 700;
    // A piece that already hit only breaks the streak by falling off the table.
    if (h._comboResult && !offScreen) return;
    if (!scoring && h.speed < 2) {
      h._comboMissTicks = (h._comboMissTicks || 0) + 1;
    } else {
      h._comboMissTicks = 0;
    }
    if (offScreen || h._comboMissTicks >= SCORE_POP_SETTLE_TICKS) {
      comboRecordToss(h, false);
    }
  }
  Events.on(render, 'afterRender', function() {
    if (gamePaused || comboStreak < COMBO_MIN_STREAK) return;
    if (gameOver || pickingNew || fallingHammo ||
        awaitingBonusEndContinue || awaitingRoundEndContinue ||
        levelIntroElement.classList.contains('active')) return;
    var scale = 1;
    if (comboPulseStart !== null && reducedMotionQuery.matches) {
      comboPulseStart = null;
    } else if (comboPulseStart !== null) {
      var t = (Date.now() - comboPulseStart) / COMBO_PULSE_MS;
      if (t < 1) {
        scale = 1 + (COMBO_PULSE_SCALE - 1) * Math.sin(t * Math.PI);
      } else {
        comboPulseStart = null;
      }
    }
    var ctx = render.context;
    startViewTransform(ctx);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '36px "Bungee Inline", cursive';
    ctx.translate(COMBO_LABEL_POS.x, COMBO_LABEL_POS.y);
    ctx.scale(scale, scale);
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#f3e7d3';
    ctx.strokeText('COMBO x' + comboStreak, 0, 0);
    ctx.fillStyle = '#C8302C';
    ctx.fillText('COMBO x' + comboStreak, 0, 0);
    endViewTransform(ctx);
  });

  // Red circle around the falling hammo during the bonus-end freeze.
  Events.on(render, 'afterRender', function() {
    if (gamePaused || !fallingHammo) return;
    var ctx = render.context;
    startViewTransform(ctx);
    var b = fallingHammo.bounds;
    var hw = (b.max.x - b.min.x) / 2;
    var hh = (b.max.y - b.min.y) / 2;
    var r = Math.max(hw, hh) * 1.5;
    ctx.strokeStyle = '#FF2A2A';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.arc(fallingHammo.position.x, fallingHammo.position.y, r, 0, Math.PI * 2);
    ctx.stroke();
    endViewTransform(ctx);
  });


  // Whacker power meter: a vertical gauge left of the spatula, on screen for
  // the whole level. It fills with the pull while input is held and drains
  // back to empty after the toss. Hidden whenever the level isn't being
  // played. Drawn in screen space (no view transform) so its on-screen size
  // stays constant while the bonus camera zooms out.
  var POWER_METER = { x: 24, y: 80, w: 40, h: 230, border: 4 };
  var POWER_METER_BG = '#222222';
  var POWER_METER_GREEN = '#00C800';
  var POWER_METER_YELLOW = '#FFC800';
  var POWER_METER_RED = '#FF3C3C';
  var POWER_LEGEND_COLOR = '#FFFFFF';
  var POWER_LEGEND_BG = '#333333';
  var POWER_METER_DRAIN_MS = 350;  // full -> empty after release. See docs/constants.md
  var POWER_METER_FULL_MS = 2000;  // hold this long and the gauge reads full
  var powerMeterFill = 0;
  var powerMeterLastDraw = null;
  var powerMeterPullStart = null;
  var powerPercentEl = document.querySelector('.hud-power-percent');
  var powerPercentText = '0%';
  function clampUnit(v) {
    return v > 0 ? Math.min(v, 1) : 0;  // NaN and negatives -> 0
  }
  function setPowerPercent(fill, active) {
    if (!powerPercentEl) return;
    var text = Math.round(clampUnit(fill) * 100) + '%';
    if (text !== powerPercentText) {
      powerPercentText = text;
      powerPercentEl.textContent = text;
    }
    powerPercentEl.classList.toggle('active', active);
  }
  function getWhackerPullProgress() {
    if (!pullHeld) return 0;
    var dx = whackerPulledAnchor.x - whackerRestAnchor.x;
    var dy = whackerPulledAnchor.y - whackerRestAnchor.y;
    var lenSq = dx * dx + dy * dy;
    if (!lenSq) return 0;
    var t = ((whackerReturnAnchor.x - whackerRestAnchor.x) * dx +
             (whackerReturnAnchor.y - whackerRestAnchor.y) * dy) / lenSq;
    return Math.max(0, Math.min(1, t));
  }
  function powerMeterColor(t) {
    // green -> yellow -> red
    return t < 0.5 ? POWER_METER_GREEN : t < 1 ? POWER_METER_YELLOW : POWER_METER_RED;
  }
  // The pull lerps toward whackerPulledAnchor, so whackerPullProgress only
  // approaches 1 (~98% after 2s). Scale the displayed fill by the progress
  // the pull reaches at POWER_METER_FULL_MS at its current pace, so it reads
  // full at that point. With 1 - p = r^n after n steps, that progress is
  // 1 - (1 - p)^(POWER_METER_FULL_MS / heldMs); no lerp rate or frame rate
  // is hard-coded here. Physics keeps using whackerPullProgress as-is.
  function getPowerMeterPullFill(heldMs) {
    var p = clampUnit(whackerPullProgress);
    if (p <= 0 || heldMs <= 0) return 0;
    if (heldMs >= POWER_METER_FULL_MS || p >= 1) return 1;
    var pAtFull = 1 - Math.pow(1 - p, POWER_METER_FULL_MS / heldMs);
    return Math.min(p / pAtFull, 1);
  }
  // Idle cue: a non-physics DOM overlay tracks the whacker body and pulses
  // while the player is not pulling and no overlay is up.
  var whackerEl = document.getElementById('whacker');
  var whackerIdleShown = false;
  Events.on(render, 'afterRender', function() {
    if (gamePaused || !whackerEl) return;
    var whackerIdle = !pullHeld && !gameOver && !pickingNew &&
      !awaitingRoundEndContinue && !awaitingBonusEndContinue;
    if (whackerIdle !== whackerIdleShown) {
      whackerIdleShown = whackerIdle;
      whackerEl.classList.toggle('whacker-idle', whackerIdle);
    }
    if (whackerIdle) {
      whackerEl.style.left = (whacker.position.x - 95) + 'px';
      whackerEl.style.top = (whacker.position.y - 20) + 'px';
      whackerEl.style.rotate = whacker.angle + 'rad';
    }
  });
  Events.on(render, 'afterRender', function() {
    if (gamePaused) return;
    var now = Date.now();
    if (gameOver || pickingNew || fallingHammo ||
        awaitingBonusEndContinue || awaitingRoundEndContinue ||
        levelIntroElement.classList.contains('active')) {
      powerMeterFill = 0;
      powerMeterLastDraw = null;
      powerMeterPullStart = null;
      setPowerPercent(0, false);
      return;
    }
    var dt = powerMeterLastDraw === null ? 0 : now - powerMeterLastDraw;
    if (pullHeld) {
      // The first held frame has already stepped the pull, so count the
      // hold from the previous frame.
      if (powerMeterPullStart === null) {
        powerMeterPullStart = powerMeterLastDraw === null ? now - 1000 / 60 : powerMeterLastDraw;
      }
      powerMeterFill = clampUnit(getPowerMeterPullFill(now - powerMeterPullStart));
    } else {
      powerMeterPullStart = null;
      powerMeterFill = clampUnit(powerMeterFill - dt / POWER_METER_DRAIN_MS);
    }
    powerMeterLastDraw = now;
    setPowerPercent(clampUnit(pullHeld ? whackerPullProgress : powerMeterFill), true);
    var t = powerMeterFill;
    var m = POWER_METER;
    var ctx = render.context;
    ctx.save();
    ctx.fillStyle = '#3b2416';
    ctx.fillRect(m.x - m.border, m.y - m.border, m.w + m.border * 2, m.h + m.border * 2);
    ctx.fillStyle = POWER_METER_BG;
    ctx.fillRect(m.x, m.y, m.w, m.h);
    var fillH = m.h * t;
    // One green -> yellow -> red ramp across the whole meter, so a full bar is red at the top
    var grad = ctx.createLinearGradient(0, m.y + m.h, 0, m.y);
    grad.addColorStop(0, powerMeterColor(0));
    grad.addColorStop(0.5, powerMeterColor(0.5));
    grad.addColorStop(1, powerMeterColor(1));
    ctx.fillStyle = grad;
    ctx.fillRect(m.x, m.y + m.h - fillH, m.w, fillH);
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    for (var i = 1; i < 4; i++) {
      ctx.fillRect(m.x, m.y + (m.h * i) / 4 - 1, m.w * 0.35, 2);
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.font = '20px "Bungee Inline", cursive';
    ctx.lineWidth = 4;
    ctx.strokeStyle = POWER_LEGEND_BG;
    ctx.strokeText('POWER', m.x + m.w / 2 + 14, m.y - m.border - 6);
    ctx.fillStyle = POWER_LEGEND_COLOR;
    ctx.fillText('POWER', m.x + m.w / 2 + 14, m.y - m.border - 6);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = '16px "Bungee Inline", cursive';
    ctx.lineWidth = 4;
    // Beside the bar (clear of the POWER title, % readout and scoreboard), left-aligned in a column
    var capX = m.x + m.w + m.border + 8;
    var capY = m.y + 4;
    var capLines = ['Greener =', 'Weaker', 'Redder =', 'Stronger'];
    for (var li = 0; li < capLines.length; li++) {
      var ly = capY + li * 19 + (li >= 2 ? 8 : 0);
      ctx.strokeText(capLines[li], capX, ly);
      ctx.fillText(capLines[li], capX, ly);
    }
    ctx.restore();
  });

  //releases hammo after reaching a specified point
  Events.on(engine, "afterUpdate", function() {
    if (gamePaused) return;
    if (gameOver) return;
    if (pickingNew) return;

    // The bonus-end freeze sequence (zoom + circle + splash) runs entirely
    // via setTimeouts kicked off when the falling hammo is detected. While
    // fallingHammo is non-null the Runner is stopped, so this afterUpdate
    // event doesn't even fire — this check is here only as a safety guard.
    if (fallingHammo !== null) return;

    // Drive the single whacker spring's anchor.
    // NOTE: tweak these values to change the "feel" of the whacker pull and release.
    if (pullHeld) {
      whackerReturnAnchor.x += (whackerPulledAnchor.x - whackerReturnAnchor.x) * 0.017;
      whackerReturnAnchor.y += (whackerPulledAnchor.y - whackerReturnAnchor.y) * 0.017;
    } else {
      whackerReturnAnchor.x = whackerRestAnchor.x;
      whackerReturnAnchor.y = whackerRestAnchor.y;
    }
    whackerPullProgress = clampUnit(getWhackerPullProgress());
    AudioManager.windProgress(whackerPullProgress);

    // Clamp the whacker's upward rotation. Without this, a strong fire can
    // carry the body past level into an equilibrium where the spring is too
    // weak to pull it back, leaving it stuck angled up. Two-stage:
    //  - Within `softZone` of the cap: bleed angular velocity so the body
    //    decelerates before hitting the cap (no visible "tick" at the wall).
    //  - At/past the cap: hard-stop position and zero upward velocity.
    var maxUpAngle = -0.21;     // ~-12°, the hard ceiling
    var softZone   = 0.08;      // ~4.5°: start braking this far before the cap
    if (whacker.angle < maxUpAngle + softZone && whacker.angularVelocity < 0) {
      Matter.Body.setAngularVelocity(whacker, whacker.angularVelocity * 0.5);
    }
    if (whacker.angle < maxUpAngle) {
      Matter.Body.setAngle(whacker, maxUpAngle);
      if (whacker.angularVelocity < 0) {
        Matter.Body.setAngularVelocity(whacker, 0);
      }
    }

    // Carry lock: on a long pull the whacker tilts steeply and friction alone
    // lets the hammo slide down the blade before launch. While the player is
    // winding up and the hammo is still unthrown, match its velocity to the
    // whacker point it sits on (linear + angular velocity x offset from the
    // whacker's center; Matter velocities are per-step, so the units agree).
    // It only applies while the hammo is unthrown, still in the launch area and
    // touching the whacker, and drops the instant the pull is released, so the
    // launch speed comes from the whacker's own physics.
    //
    // Attachment guard: velocity matching alone can still let a hammo creep
    // toward the tip between contact frames, so while the pull is held the
    // hammo's position along the blade is also capped well short of the tip
    // (HAMMO_MAX_BLADE_U, past the normal resting spot). It runs on every
    // step while the pull is held on a hammo that has not been launched yet
    // (a counted, thrown hammo is left alone), and a second check pins the
    // hammo's x so it can never cross the toss line early.
    if (hammo && pullHeld && !hammo._counted) {
      var bladeAx = Math.cos(whacker.angle);
      var bladeAy = Math.sin(whacker.angle);
      var bladeDx = hammo.position.x - whacker.position.x;
      var bladeDy = hammo.position.y - whacker.position.y;
      var bladeU = bladeDx * bladeAx + bladeDy * bladeAy;
      if (bladeU > HAMMO_MAX_BLADE_U) {
        Matter.Body.setPosition(hammo, {
          x: hammo.position.x - (bladeU - HAMMO_MAX_BLADE_U) * bladeAx,
          y: hammo.position.y - (bladeU - HAMMO_MAX_BLADE_U) * bladeAy
        });
      }
      if (hammo.position.x > whacker.position.x + HAMMO_MAX_BLADE_U) {
        Matter.Body.setPosition(hammo, {
          x: whacker.position.x + HAMMO_MAX_BLADE_U,
          y: hammo.position.y
        });
      }
    }
    if (hammo && !fallingHammo && pullHeld && !hammo._counted &&
        Matter.SAT.collides(hammo, whacker).collided) {
      var tipDx = hammo.position.x - whacker.position.x;
      var tipDy = hammo.position.y - whacker.position.y;
      var tipW = whacker.angularVelocity;
      Matter.Body.setVelocity(hammo, {
        x: whacker.velocity.x - tipW * tipDy,
        y: whacker.velocity.y + tipW * tipDx
      });
      Matter.Body.setAngularVelocity(hammo, tipW);
    }

    // Settle assist: a freshly spawned hammo can rock or tip as it lands on
    // the whacker (the toy boat's curved keel is the worst offender). While
    // it's still in the launch area and the player hasn't started winding
    // up, ease it upright and toward HAMMO_REST_X so every throwable sits
    // identically. y is left to gravity — the blade seats it at the right
    // height — and the speed gate keeps the assist off anything moving fast
    // (a thrown hammo inside the launch area, or one still falling). Once
    // the player touches the pull input the assist is off for good: a weak
    // tap that pops the object up must let it land wherever physics puts
    // it, never snap it back to the settle spot.
    if (pullHeld) {
      hammo._pullTouched = true;
    }
    if (!hammo._counted && !hammo._pullTouched && !pullHeld &&
        hammo.position.y > 250 && hammo.speed < 6) {
      var settleDx = HAMMO_REST_X - hammo.position.x;
      if (Math.abs(settleDx) > 0.5 || Math.abs(hammo.angle) > 0.02) {
        Matter.Body.setPosition(hammo, { x: hammo.position.x + settleDx * 0.1, y: hammo.position.y });
        Matter.Body.setAngle(hammo, hammo.angle * 0.9);
        Matter.Body.setAngularVelocity(hammo, hammo.angularVelocity * 0.8);
        Matter.Body.setVelocity(hammo, { x: hammo.velocity.x * 0.8, y: hammo.velocity.y });
      }
    }

    var hammoX = hammo.position.x;
    var hammoY = hammo.position.y;

    // Count each shot the moment its hammo crosses out of the launch area.
    // For all but the final shot we spawn the next hammo immediately.
    // For the last shot (and bonus shots) we mark `lastShotTime`
    // and let the deferred "everything settled" branch below decide whether
    // to award a bonus shot or end the round, once the stack has stopped
    // wobbling enough for `calcScore()` to give a stable read.
    var leftLaunchArea = hammoX > 400 || hammoY > 500;
    if (leftLaunchArea && hammo._counted !== true) {
      hammo._counted = true;
      applyStackFriction(hammo);
      shotCount -= 1;
      shotCountText[0].innerText = shotCount;
      updateRemainingTossesLive(shotCount);

      if (shotCount > 0) {
        hammo = spawnHammo();
        hammos.push(hammo);
        World.add(engine.world, hammo);
      } else {
        lastShotTime = Date.now();
        stuckTimerStart = lastShotTime;
      }
    }

    var score = calcScore();
    scoreNumberText[0].innerText = totalScore + score;
    scoreNumberText[1].innerText = totalScore + score;
    updateHudScore(score);

    // Score pops. +1 fires once a piece has met the scoring criteria (same
    // test as calcScore) for SCORE_POP_SETTLE_TICKS consecutive ticks, so a
    // bounce that momentarily dips under the speed threshold doesn't pop.
    // -1 fires when a piece that scored drops below the tabletop (y > 520 is
    // unreachable while legitimately on the table) — position-based, so a
    // piece merely wobbling fast doesn't flicker between states. A fallen
    // piece can re-earn its +1 only by getting back into the column, which
    // keeps the pops net-consistent with the live score.
    for (var si = 0; si < hammos.length; si++) {
      var sh = hammos[si];
      if (!sh._scored) {
        var scoring = sh.position.y <= 700 && sh.speed < 2 &&
          Matter.Bounds.overlaps(sh.bounds, scoreBounds);
        if (scoring) {
          sh._scoreTicks = (sh._scoreTicks || 0) + 1;
          if (sh._scoreTicks >= SCORE_POP_SETTLE_TICKS) {
            sh._scored = true;
            spawnScorePop(sh.position.x, sh.bounds.min.y - 12, '+1', '#9CF29C', '#1f7a33');
            AudioManager.play('pop');
            AudioManager.play('ding');
            if (sh._counted) comboRecordToss(sh, true);
          }
        } else {
          sh._scoreTicks = 0;
        }
        if (sh._counted && !sh._scored) comboCheckMiss(sh, scoring);
      } else if (sh.position.y > 520) {
        sh._scored = false;
        sh._scoreTicks = 0;
        spawnScorePop(sh.position.x, sh.position.y - 30, '-1', '#FFA5A0', '#7e1f1c');
        // Falling off the table breaks the combo streak (once: miss is sticky).
        if (sh._counted) comboRecordToss(sh, false);
      }
      // Once per missed toss (floor or off-screen); play() honors mute.
      if (sh._counted && sh._comboResult === 'miss' && !sh._missSounded) {
        sh._missSounded = true;
        AudioManager.play('missThud');
      }
    }

    // Nothing stops objects at the bottom edge; once one has fallen well
    // below the canvas, drop it from the world so physics work stays bounded.
    // It stays in hammos[] (parked, y > 700 counts as done) for toss order.
    for (var ri = 0; ri < hammos.length; ri++) {
      var rh = hammos[ri];
      if (rh.position.y > OFFSCREEN_REMOVE_Y && !rh._removed) {
        rh._removed = true;
        World.remove(engine.world, rh);
      }
    }

    // Bonus-mode zoom-out: ease the camera toward whatever zoom keeps the
    // stack top in frame (with ZOOM_START_Y px of headroom above it).
    var targetZoom = 1;
    if (bonusPeakOnScreen !== null) {
      var stackTop = getStackTopY();
      if (stackTop !== null) {
        targetZoom = Math.min(ZOOM_MAX,
          Math.max(1, (BASE_VIEW_H - stackTop + ZOOM_START_Y) / BASE_VIEW_H));
      }
    }
    if (targetZoom !== zoomLevel) {
      var z = reducedMotionQuery.matches ? targetZoom : zoomLevel + (targetZoom - zoomLevel) * 0.08;
      if (Math.abs(z - targetZoom) < 0.002) z = targetZoom;
      applyZoom(z);
    }

    // Round-end resolution: wait at least 2.5s after the last shot landed and
    // all hammos are at rest, so `calcScore()` (speed < 2) sees the final
    // settled state. Then either enter bonus mode (score >= BONUS_THRESHOLD)
    // or end the level.
    // Detect a hammo crossing below the table top — that's the "falling off"
    // trigger that initiates the bonus-end freeze sequence. Two ways in:
    // a previously-on-table piece (_countedInBonus) getting knocked off, or
    // a bonus shot (_bonusShot) missing the table. Pre-bonus floor debris
    // carries neither tag, so it still can't trip the detector.
    if (bonusPeakOnScreen !== null) {
      for (var fi = 0; fi < hammos.length; fi++) {
        var fh = hammos[fi];
        // velocity.y > 1 (not > 0): resting bodies' velocities jitter around
        // zero every frame, and a piece genuinely falling from table height
        // is well past 1 by the time it enters the band. Bonus shots can only
        // reach the floor by falling through the band at speed, so they
        // trigger on the way down and never sit there jittering untripped.
        if (isBonusFall(fh) ||
            (MISSED_BONUS_SHOT_ENDS && detectMissedBonusShot(fh))) {
          fallingHammo = fh;
          startBonusEndSequence(fh);
          return;
        }
        // Once a bonus shot settles (same criteria as areAllHammosDone, incl.
        // the 3 s stuck timeout) it either counts on the table or ends the
        // bonus, without waiting for the fall-off band.
        if (fh._bonusShot && !fh._countedInBonus && !fh._missEnded && !fh.isStatic &&
            (fh.position.x > 400 || fh.position.y > 500) &&
            (fh._forcedSettled || (fh.speed < 2 && fh.angularSpeed < 0.2) ||
             (stuckTimerStart !== null && Date.now() - stuckTimerStart > 3000))) {
          if (fh.position.y < 500 && isInsideScoreBounds(fh)) {
            fh._countedInBonus = true;
          } else if (isBonusMiss(fh)) {
            fh._missEnded = true;
            fallingHammo = fh;
            startBonusEndSequence(fh);
            return;
          }
        }
      }
    }

    if (shotCount === 0 && lastShotTime) {
      if (bonusPeakOnScreen !== null) {
        // Already in bonus mode: award the next shot purely on a timer, so the
        // player has to shoot as fast as they can before any object falls off.
        var elapsed = Date.now() - lastShotTime;
        var remaining = Math.max(0, BONUS_DELAY_MS - elapsed) / 1000;
        if (bonusTimerEl && bonusTimerValueEl && elapsed >= 500) {
          bonusTimerValueEl.innerText = remaining.toFixed(2);
          bonusTimerEl.classList.add('active');
        }
        if (elapsed >= BONUS_DELAY_MS) {
          shotCount = 1;
          lastShotTime = null;
          hammo = spawnHammo();
          hammo._bonusShot = true;
          hammos.push(hammo);
          World.add(engine.world, hammo);
          shotCountText[0].innerText = shotCount;
          celebrateBonus();
          hideBonusTimer();
          // Re-lock so pieces that landed since the last award are covered.
          lockBonusBaseline();
        }
      } else if ((Date.now() - lastShotTime > 2500) && areAllHammosDone()) {
        // First round-end evaluation: wait for everything to settle, then
        // either enter bonus mode (BONUS_THRESHOLD+ objects scoring) or end
        // the level.
        var settledScore = calcScore();
        if (settledScore >= BONUS_THRESHOLD) {
          shotCount = 1;
          lastShotTime = null;
          hammo = spawnHammo();
          hammo._bonusShot = true;
          hammos.push(hammo);
          World.add(engine.world, hammo);
          shotCountText[0].innerText = shotCount;
          shotsText[0].classList.add('bonus');
          announceBonus('Bonus mode started');
          celebrateBonus();
          playBonusFanfare();
          lockBonusBaseline();
        } else {
          gameOver = true;
          levelProgress.classList.add('hidden');
          scoreNumberText[0].innerText = totalScore + settledScore;
          scoreNumberText[1].innerText = totalScore + settledScore;
          updateHudScore(settledScore);
          endLevel(settledScore);
        }
      }
    }

    // Miss! pop: once per toss that dropped off the table without scoring.
    for (var mi = 0; mi < hammos.length; mi++) {
      var mh = hammos[mi];
      if (mh._scored || mh._missed) continue;
      if (mh.position.y > OFFSCREEN_REMOVE_Y ||
          (mh.position.y > 560 && !Matter.Bounds.overlaps(mh.bounds, scoreBounds))) {
        createMissPop(mh);
        mh._missed = true;
      }
    }
  });

  (function applyMobileScale() {
    var wrapper = document.getElementById('canvas-wrapper');
    var header = document.getElementById('info-nav');
    var hint = document.getElementById('rotate-hint');
    if (!wrapper) return;
    wrapper.appendChild(render.canvas);
    function scale() {
      // Rotate hint: narrow portrait screens only (updated even mid-freeze).
      if (hint) {
        var narrowPortrait = window.innerHeight > window.innerWidth && window.innerWidth < 500;
        if (narrowPortrait) hint.removeAttribute('hidden');
        else hint.setAttribute('hidden', '');
      }
      // Don't clobber the freeze zoom transform if a freeze is currently active.
      if (fallingHammo) return;
      var headerH = (header && header.offsetHeight) || 0;
      var sW = window.innerWidth / 1050;
      var sH = (window.innerHeight - headerH) / 602;
      var s = Math.min(sW, sH, 1);
      // Phones: fill the full viewport width; the hint lives below the canvas.
      if (window.innerWidth < 500) s = sW;
      wrapper.style.transform = 'scale(' + s + ')';
      // Canvas px per screen px (transform scale x CSS zoom); the touch HUD buttons use it to render at 44px.
      var z = parseFloat(window.getComputedStyle(wrapper).zoom) || 1;
      wrapper.style.setProperty('--hud-unit', (1 / (s * z)).toFixed(4));
      wrapper.style.height = (602 * s) + 'px';
      if (s < 1) {
        var leftover = Math.max(window.innerWidth - 1050 * s, 0);
        wrapper.style.marginLeft = (leftover / 2) + 'px';
      } else {
        wrapper.style.marginLeft = '';
      }
    }
    scale();
    window.addEventListener('resize', scale);
    window.addEventListener('orientationchange', scale);

    // Add touch handlers to wrapper for mobile responsiveness
    if (window.matchMedia('(pointer: coarse)').matches) {
      wrapper.addEventListener('touchstart', function(e) {
        e.preventDefault();
        if (gamePaused) return;
        if (!pullHeld) AudioManager.windUp();
        pullHeld = true;
      }, { passive: false });
      wrapper.addEventListener('touchend', function(e) {
        e.preventDefault();
        if (pullHeld) { AudioManager.release(); vibrateOnRelease(); }
        pullHeld = false;
      }, { passive: false });
    }
  })();

  // Rotate-to-landscape prompt: coarse pointers in portrait only; dismissal is
  // remembered in memory for this page session (no storage).
  (function rotatePrompt() {
    var prompt = document.getElementById('rotate-prompt');
    var btn = document.getElementById('rotate-prompt-btn');
    if (!prompt) return;
    var dismissed = false;
    function update() {
      var show = !dismissed &&
        window.matchMedia('(pointer: coarse)').matches &&
        window.innerHeight > window.innerWidth;
      prompt.classList.toggle('active', show);
    }
    if (btn) {
      btn.addEventListener('click', function() {
        dismissed = true;
        update();
      });
    }
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    update();
  })();

}

// Modules don't create globals, so expose gameStart for <body onload>.
if (typeof window !== 'undefined') {
  window.gameStart = gameStart;
}

// Named exports; Node tests load this file with require() (require(esm)).
export {
  computeComboStreak,
  isBonusFall,
  detectMissedBonusShot,
  isBonusMiss,
  isSettledBonusMiss,
  bestScoreEntries,
  isLeaderboardOnline,
  setLeaderboardOffline,
  fetchLeaderboardEntries
};
