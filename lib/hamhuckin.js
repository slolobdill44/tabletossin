// Debug toggle: widens the table to make landing easy so the bonus-shot
// mechanic and game-over flow can be exercised quickly. Set back to false
// before committing.
var CHEAT_MODE = false;

// Main gameplay speed multiplier. 1 = real time, 2 = the classic shipped
// feel (the engine has always been double-stepped per frame), higher =
// faster; fractional values like 2.5 work. Values below 1 are not supported
// (the runner always simulates 1x on its own). Physics AND whacker-pull
// pacing scale with this — the game loop runs once per engine step — but
// wall-clock timers (bonus shot timer, settle waits, screen transitions)
// do not.
var GAME_SPEED = 1.6;

// Bonus-end trigger, kept pure so test/bonus-end.test.js can exercise it
// without the DOM. A piece tagged `_countedInBonus` (on the table when the
// bonus began) or `_bonusShot` (fired during the bonus) that falls through the
// 530-602 band at velocity.y > 1 ends the bonus. Being in flight, or landing
// on the table (y < 500), never matches.
function isBonusFall(h) {
  return !!(h._countedInBonus || h._bonusShot) &&
    h.position.y > 530 && h.position.y < 602 &&
    h.velocity.y > 1;
}

function gameStart() {
  var TABLE_CENTER_X = 750;
  var TABLETOP_WIDTH = CHEAT_MODE ? 700 : 532;
  var LEG_INSET = 45;  // distance from tabletop edge to leg center
  // Shared with api/scores.js via lib/constants.js (the source of truth).
  var SHOTS_PER_LEVEL = HAMHUCKIN_CONSTANTS.SHOTS_PER_LEVEL;
  // Scoring objects that must be on the table when the tosses run out to
  // enter bonus mode (no longer requires a perfect round).
  var BONUS_THRESHOLD = 5;
  // X the settle assist eases a freshly spawned hammo toward — every
  // throwable ends up resting at the same spot on the whacker.
  var HAMMO_REST_X = 225;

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
    if (fallingHammo !== null) return;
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
  var ZOOM_START_Y = 130;  // stack-top world y at which zoom-out begins
  var ZOOM_MAX = 2.2;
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

  var throwables = {
    // ham: {
    //   label: 'Ham',
    //   width: 30,
    //   height: 90,
    //   density: 0.001,
    //   friction: 0.1,
    //   restitution: 0.1,
    //   sprite: 'assets/ham.png'
    // },
    burger: {
      label: 'Burger',
      width: 70,
      height: 55,
      density: 0.001,
      friction: 0.1,
      restitution: 0.1,
      sprite: 'assets/hamburger.png',
      // y position of whackerRestAnchor that keeps the whacker level when one
      // of these is resting on it. Heavier objects need a smaller y (anchor
      // pulled higher) to compensate for the downward sag they cause.
      restAnchorY: 321,
      // Friction applied once the shot leaves the launch area, so pieces grip
      // the table and each other for stacking. `friction` above still governs
      // the launch (the whacker only ever touches the object before then), so
      // the throw feel is untouched — tune the two independently.
      stackFriction: 0.9,
      vertices: [
        { x: -12.8, y: -27.5 }, // Top curve left
        { x:   0.0, y: -27.5 }, // Top center apex
        { x:  12.8, y: -27.5 }, // Top curve right
        { x:  26.0, y: -19.8 }, // Upper bun upper-right edge
        { x:  33.0, y:  -8.4 }, // Upper bun lower-right edge
        { x:  35.0, y:   3.8 }, // Lettuce flare right edge
        { x:  33.4, y:  11.1 }, // Lower patty right edge
        { x:  30.3, y:  24.1 }, // Bottom bun lower-right corner
        { x: -30.3, y:  24.1 }, // Bottom bun lower-left corner
        { x: -33.4, y:  11.1 }, // Lower patty left edge
        { x: -11.3, y:  11.1 }, // Tip of the melting cheese drip (center-left)
        { x: -35.0, y:   3.8 }, // Lettuce flare left edge
        { x: -33.0, y:  -8.4 }, // Upper bun lower-left edge
        { x: -26.0, y: -19.8 }  // Upper bun upper-left edge
      ]
    },
    // bowlingBall: {
    //   label: 'Bowling Ball',
    //   width: 70,
    //   height: 70,
    //   chamfer: 35,
    //   density: 0.01,
    //   friction: 0.05,
    //   restitution: 0.2,
    //   sprite: 'assets/bowling-ball.png'
    // },
    fish: {
      label: 'Fish',
      width: 90,
      height: 60,
      density: 0.0005,
      friction: 0.4,
      restitution: 0.05,
      sprite: 'assets/fish.png',
      restAnchorY: 322,
      stackFriction: 0.9,
      vertices: [
        { x:  -5.6, y: -21.1 },
        { x:   4.3, y: -21.3 },
        { x:  15.0, y: -17.6 },
        { x:  33.0, y:  -7.3 },
        { x:  41.3, y:  -6.8 },
        { x:  44.8, y:  -4.1 },
        { x:  45.0, y:   3.1 },
        { x:  41.8, y:   7.6 },
        { x:  32.1, y:   8.7 },
        { x:  15.0, y:  18.3 },
        { x:   6.6, y:  21.3 },
        { x: -12.4, y:  21.3 },
        { x: -34.0, y:  14.0 },
        { x: -45.0, y:   4.9 },
        { x: -44.5, y:  -1.4 },
        { x: -24.2, y: -16.0 }
      ]
    },
    rubberDuck: {
      label: 'Rubber Duck',
      width: 55,
      height: 55,
      density: 0.0002,
      friction: 0.05,
      restitution: 0.15,
      sprite: 'assets/rubber-duck.png',
      restAnchorY: 322,
      // A touch lower than the foods — ducks staying slightly slippery when
      // stacked keeps some of their character.
      stackFriction: 0.7,
      vertices: [
        { x:  -5.8, y: -27.5 },
        { x:   2.9, y: -26.1 },
        { x:  10.4, y: -17.8 },
        { x:  10.6, y:  -9.4 },
        { x:  21.1, y:  -7.5 },
        { x:  27.5, y:   0.2 },
        { x:  26.0, y:  19.1 },
        { x:  12.0, y:  27.5 },
        { x: -10.1, y:  27.5 },
        { x: -24.4, y:  18.1 },
        { x: -24.6, y:   9.4 },
        { x: -21.3, y:   3.7 },
        { x: -27.5, y: -10.4 },
        { x: -16.0, y: -24.5 }
      ]
    },
    toyBoat: {
      label: 'Toy Boat',
      width: 82,
      height: 76,
      density: 0.001,
      friction: 0.1,
      restitution: 0.1,
      sprite: 'assets/toy-boat.png',
      restAnchorY: 320,
      stackFriction: 0.9,
      // Tugboat silhouette traced from the sprite (~81x76): stack, roof, and
      // cabin up top; a hull that curves under and rises to a pointed bow on
      // the right; stern lip and deck notch on the left. Pulled ~3% inside
      // the artwork so the visible outline clips slightly into surfaces.
      vertices: [
        { x:    4.4, y: -37.8 }, // Stack top-left
        { x:   12.9, y: -37.8 }, // Stack top-right
        { x:   14.5, y: -36.2 }, // Stack neck right
        { x:   14.6, y: -26.3 }, // Roof right base
        { x:   18.8, y: -24.9 }, // Roof right edge
        { x:   18.9, y:   2.1 }, // Cabin right wall down to deck
        { x:   30.3, y:  -0.7 }, // Gunwale step
        { x:   36.3, y:  -5.0 }, // Bow rise
        { x:   40.6, y:  -3.5 }, // Bow tip
        { x:   40.6, y:   9.2 }, // Bow lower edge
        { x:   37.9, y:  12.1 }, // Hull right
        { x:   34.9, y:  19.9 }, // Hull right-lower
        { x:   20.2, y:  34.8 }, // Bottom curve right
        { x:   14.2, y:  37.8 }, // Keel right
        { x:    0.1, y:  37.8 }, // Keel left
        { x:  -14.6, y:  32.0 }, // Hull bottom-left
        { x:  -32.0, y:  23.5 }, // Hull left
        { x:  -38.0, y:  12.1 }, // Hull upper-left
        { x:  -40.7, y:  12.0 }, // Stern bottom corner
        { x:  -40.7, y:   6.4 }, // Stern top corner
        { x:  -35.0, y:   5.0 }, // Stern lip
        { x:  -26.0, y:   9.1 }, // Deck notch
        { x:  -14.7, y: -26.3 }, // Cabin left wall up to roof
        { x:    2.7, y: -26.3 }, // Roof span under stack
        { x:    2.9, y: -36.3 }  // Stack neck left
      ]
    }
  };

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

  function celebrateBonus() {
    var bonusEl = shotsText[0].querySelector('.bonus-text');
    if (!bonusEl) return;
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

  // Linear progression of levels. Adding a level is one entry here plus
  // a matching `throwables` entry — no other code changes.
  var levels = [
    { name: 'Level 1', label: 'Hamburger',   throwableKey: 'burger',
      img: 'assets/hamburger.png' },
    { name: 'Level 2', label: 'Fish',        throwableKey: 'fish',
      img: 'assets/fish.png' },
    { name: 'Level 3', label: 'Duck', throwableKey: 'rubberDuck',
      img: 'assets/rubber-duck.png' },
    { name: 'Level 4', label: 'Toy Boat', throwableKey: 'toyBoat',
      img: 'assets/toy-boat.png' }
  ];
  var currentLevel = 0;
  var totalScore = 0;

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

  // True at boot until the title-screen click starts level 1, and again on
  // game-complete-restart. While true the engine tick early-returns.
  var pickingNew = true;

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
    setTimeout(function() {
      if (preReveal) preReveal();
      levelIntroElement.classList.add('fading');
      setTimeout(function() {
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

  // Synthesized sound effects (Web Audio, no audio files). The context is
  // created/resumed lazily on a user gesture; any failure is swallowed so the
  // game still runs without audio.
  var AudioManager = (function() {
    var ctx = null;
    var noiseBuf = null;
    var muted = false;
    try { muted = localStorage.getItem('tableTossinMuted') === '1'; } catch (e) {}

    function unlock() {
      try {
        if (!ctx) {
          var AC = window.AudioContext || window.webkitAudioContext;
          if (!AC) return null;
          ctx = new AC();
        }
        if (ctx.state === 'suspended') ctx.resume();
      } catch (e) { ctx = null; }
      return ctx;
    }
    // Oscillator sweeping f0 -> f1 under a short attack/decay gain envelope.
    function tone(type, f0, f1, dur, vol, delay) {
      var t = ctx.currentTime + (delay || 0);
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(f0, t);
      osc.frequency.exponentialRampToValueAtTime(f1, t + dur);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(vol, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    }
    function noise(dur, vol) {
      if (!noiseBuf) {
        noiseBuf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.3), ctx.sampleRate);
        var d = noiseBuf.getChannelData(0);
        for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      var t = ctx.currentTime;
      var src = ctx.createBufferSource();
      var filter = ctx.createBiquadFilter();
      var gain = ctx.createGain();
      src.buffer = noiseBuf;
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1800, t);
      filter.frequency.exponentialRampToValueAtTime(400, t + dur);
      gain.gain.setValueAtTime(vol, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      src.start(t);
      src.stop(t + dur);
    }
    var sounds = {
      launch: function() { noise(0.18, 0.35); tone('triangle', 220, 660, 0.15, 0.2); },
      land: function() { tone('sine', 660, 990, 0.12, 0.25); tone('sine', 990, 1320, 0.15, 0.2, 0.08); },
      'bonus-miss': function() { tone('sawtooth', 330, 110, 0.45, 0.2); tone('square', 220, 70, 0.5, 0.1, 0.12); }
    };
    return {
      unlock: unlock,
      isMuted: function() { return muted; },
      setMuted: function(m) {
        muted = !!m;
        try { localStorage.setItem('tableTossinMuted', muted ? '1' : '0'); } catch (e) {}
      },
      play: function(name) {
        if (muted || !sounds[name]) return;
        try { if (unlock()) sounds[name](); } catch (e) {}
      }
    };
  })();

  var muteBtn = document.querySelector('#hud .mute-btn');
  function renderMuteBtn() {
    var m = AudioManager.isMuted();
    muteBtn.textContent = m ? '🔇' : '🔊';
    muteBtn.setAttribute('aria-label', m ? 'Unmute sound' : 'Mute sound');
    muteBtn.setAttribute('aria-pressed', m ? 'true' : 'false');
  }
  if (muteBtn) {
    renderMuteBtn();
    // Keep the click away from the game's pull input; touchend only stops
    // propagation (no preventDefault) so the click still synthesizes.
    ['touchstart', 'touchend', 'mousedown', 'mouseup'].forEach(function(ev) {
      muteBtn.addEventListener(ev, function(e) { e.stopPropagation(); });
    });
    muteBtn.addEventListener('click', function(e) {
      e.stopPropagation();
      AudioManager.setMuted(!AudioManager.isMuted());
      AudioManager.unlock();
      renderMuteBtn();
      muteBtn.blur(); // so Space doesn't re-toggle it
    });
  }
  // Any first gesture unlocks audio (autoplay policy).
  ['pointerdown', 'keydown', 'touchend'].forEach(function(ev) {
    document.addEventListener(ev, function() { AudioManager.unlock(); }, { once: true });
  });

  // Called the moment a falling hammo is detected. Shows the bonus-end
  // overlay immediately (with the zoom happening behind it), and waits for
  // the user to click/tap/press space anywhere on the screen to advance.
  function startBonusEndSequence(fh) {
    AudioManager.play('bonus-miss');
    Runner.stop(runner);
    canvasWrapper.classList.add('frozen');
    // Hide HUD overlays. These have inline display:block set by startLevel, so
    // CSS rules can't override them — clear them imperatively and restore in
    // advanceFromBonusEnd.
    shotsText[0].style.display = 'none';
    scoreText[0].style.display = 'none';
    // The diner backdrop and the flat freeze color are sibling DOM elements
    // behind the (transparent) canvas. .frozen toggles which is visible via
    // CSS — no Matter render-state fighting required.
    Render.world(render);  // one final render so the red circle is drawn

    // Lock in the level score immediately (calcScore on this frame catches
    // any borderline-settled hammos correctly).
    var liveScore = calcScore();
    gameOver = true;
    scoreNumberText[0].innerText = totalScore + liveScore;
    scoreNumberText[1].innerText = totalScore + liveScore;
    updateHudScore(liveScore);
    hideBonusTimer();
    bonusEndPendingScore = liveScore;
    recordLevelScore(currentLevel, liveScore);

    setTimeout(function() {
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
    roundEndPendingScore = levelScore;
    roundEndScoreEl.innerText = 'Level score: ' + levelScore;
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
    if (awaitingBonusEndContinue || awaitingRoundEndContinue) {
      // Swallow the key so the spacebar doesn't ALSO trigger a whacker
      // pullback when the next level begins.
      e.preventDefault();
      advancePending();
    }
    // The game-complete screen has no key handling: it's driven by the
    // Play Again / Main Menu buttons.
  });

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
    shotCount = SHOTS_PER_LEVEL;
    shotCountText[0].innerText = shotCount;
    shotsText[0].classList.remove('bonus');
    gameOver = false;
    lastShotTime = null;
    bonusPeakOnScreen = null;
    hideBonusTimer();

    // HUD shows the running total across all levels.
    scoreNumberText[0].innerText = totalScore;
    scoreNumberText[1].innerText = totalScore;
    updateHudScore(0);

    hammo = spawnHammo();
    hammos = [hammo];
    World.add(engine.world, [whacker, whackerPivot, whackerReturn, hammo, landingPad, ground]);
    pullHeld = false;
    whackerReturnAnchor.x = whackerRestAnchor.x;
    whackerReturnAnchor.y = whackerRestAnchor.y;
    whackerPullProgress = 0;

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
    pickingNew = true;  // freeze the engine tick during the transition
    recordLevelScore(currentLevel, thisLevelScore);
    var isLastLevel = currentLevel >= levels.length - 1;
    setTimeout(function() {
      if (!isLastLevel) {
        startRoundEndSequence(thisLevelScore);
        return;
      }
      // Same post-level plumbing the round-end overlay would have done.
      totalScore += thisLevelScore;
      updateHighScore();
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

  var ground = Bodies.rectangle(525, 610, 1060, 60, {
                              isStatic: true,
                            });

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
    ground
  ]);

  var pullHeld = false;
  // 0 at whackerRestAnchor, 1 at whackerPulledAnchor; updated by the game loop.
  var whackerPullProgress = 0;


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
    if (gameOver || pickingNew ||
        awaitingBonusEndContinue || awaitingRoundEndContinue) return;
    pullHeld = true;
  };
  document.onkeyup = function (keys) {
    if (keys.keyCode !== 32) return;
    keys.preventDefault();
    if (pullHeld) AudioManager.play('launch');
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
  }

  var highScoreText = document.getElementsByClassName('high-score-number');

  var bonusTimerEl = document.querySelector('.bonus-timer');
  var bonusTimerValueEl = document.querySelector('.bonus-timer-value');
  // Shared with api/scores.js via lib/constants.js (the source of truth).
  var BONUS_DELAY_MS = HAMHUCKIN_CONSTANTS.BONUS_DELAY_MS;
  function hideBonusTimer() {
    if (bonusTimerEl) bonusTimerEl.classList.remove('active');
  }
  
  // All-time total high score, persisted like the per-object bests (falls
  // back to per-page-load only when localStorage is unavailable).
  var HIGH_SCORE_KEY = 'tableTossinHighScore';
  if (typeof window.sessionHighScore === 'undefined') {
    window.sessionHighScore = (function() {
      try {
        return parseInt(window.localStorage.getItem(HIGH_SCORE_KEY), 10) || 0;
      } catch (e) {
        return 0;
      }
    })();
  }
  function updateHighScore() {
    if (totalScore <= window.sessionHighScore) return;
    window.sessionHighScore = totalScore;
    try {
      window.localStorage.setItem(HIGH_SCORE_KEY, String(totalScore));
    } catch (e) { /* in-memory only */ }
  }

  var gameOverScreen = document.getElementById('ending-screen');

  // "Play Again" on the game-complete screen: reset cumulative state and
  // route straight back to the level-1 intro.
  function restartFromGameComplete() {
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
    return fetch(SCORES_API)
      .then(function(r) {
        if (!r.ok) throw new Error('scores ' + r.status);
        return r.json();
      })
      .then(function(data) {
        return data.entries || [];
      })
      .catch(function() {
        return localEntries;
      });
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
      score.textContent = entries[i].score;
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
    return hammos.every(function(h) {
      var offScreen = h.position.x > 1050 || h.position.y > 700;
      var settled = h.speed < 2 && h.angularSpeed < 0.2;
      return offScreen || settled;
    });
  }

  function calcScore() {
    var inBounds = Matter.Query.region(hammos, scoreBounds, false);
    return inBounds.filter(function(h) {
      return h.position.y <= 700 && h.speed < 2;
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

  var lastShotTime = null;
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
          h.position.x >= scoreBounds.min.x &&
          h.position.x <= scoreBounds.max.x) {
        bonusPeakOnScreen += 1;
        h._countedInBonus = true;
      }
    }
  }

  // Draw a single sprite at the parent centroid for compound (concave) hammos.
  // Wrapped in the view transform so sprites stay glued to their bodies while
  // the bonus zoom-out is active.
  Events.on(render, 'afterRender', function() {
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
  var SCORE_POP_LIFE_MS = 1100;
  var SCORE_POP_MAX_ALPHA = 0.75;  // "slightly opaque" by design
  var SCORE_POP_SETTLE_TICKS = 30; // consecutive settled ticks before +1 fires
  function spawnScorePop(x, y, text, fill, stroke) {
    scorePops.push({ x: x, y: y, text: text, fill: fill, stroke: stroke, born: Date.now() });
  }
  Events.on(render, 'afterRender', function() {
    if (!scorePops.length) return;
    var now = Date.now();
    var ctx = render.context;
    startViewTransform(ctx);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '36px "Bungee Inline", cursive';
    for (var i = scorePops.length - 1; i >= 0; i--) {
      var p = scorePops[i];
      var t = (now - p.born) / SCORE_POP_LIFE_MS;
      if (t >= 1) {
        scorePops.splice(i, 1);
        continue;
      }
      // Gradient in over the first 20%, hold, gradient out over the last 40%.
      var alpha = SCORE_POP_MAX_ALPHA *
        (t < 0.2 ? t / 0.2 : t > 0.6 ? (1 - t) / 0.4 : 1);
      var rise = 46 * (1 - Math.pow(1 - t, 2));  // ease-out float upward
      // Squash-pop on entry: swells to ~1.25x then settles back to 1.
      var scale = t < 1 / 3 ? 1 + 0.25 * Math.sin(t * 3 * Math.PI) : 1;
      ctx.save();
      ctx.translate(p.x, p.y - rise);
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

  // Red circle around the falling hammo during the bonus-end freeze.
  Events.on(render, 'afterRender', function() {
    if (!fallingHammo) return;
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
  var POWER_METER_DRAIN_MS = 350;  // full -> empty after release
  var POWER_METER_FULL_MS = 2000;  // hold this long and the gauge reads full
  var powerMeterFill = 0;
  var powerMeterLastDraw = null;
  var powerMeterPullStart = null;

  // Narrow (portrait phone) viewports: the 1050px canvas is CSS-scaled to
  // ~0.35x, so the HUD text and the power meter are enlarged in canvas pixels
  // to stay readable on screen. Visual only — updated by applyMobileScale()
  // on load, resize and orientationchange.
  var MOBILE_HUD_MAX_VIEWPORT_W = 480;  // applies when window.innerWidth < this
  var MOBILE_HUD_MIN_FONT_PX = 16;      // minimum on-screen HUD font size
  var POWER_METER_MOBILE_MIN = { w: 60, h: 260 };
  var POWER_LABEL_MAX_RIGHT_X = 150;  // canvas x: clear gap left of the HUD sign (~188)
  var hudNarrow = false;
  var hudScreenScale = 1;  // on-screen CSS px per canvas px
  var hudSignFontPx = 0;   // mobile scoreboard label size (canvas px)
  function getPowerMeterRect() {
    var m = POWER_METER;
    if (!hudNarrow) return m;
    // Grows right/down only: the left/top anchor beside the whacker stays put.
    return {
      x: m.x,
      y: m.y,
      w: Math.max(m.w, POWER_METER_MOBILE_MIN.w),
      h: Math.max(m.h, POWER_METER_MOBILE_MIN.h),
      border: m.border
    };
  }
  // Font size (canvas px) for the POWER label: >= MOBILE_HUD_MIN_FONT_PX on
  // screen when narrow, shrunk only if needed to fit in maxW.
  function getPowerLabelFontPx(ctx, maxW) {
    var base = 20;
    if (!hudNarrow) return base;
    // Matches the scoreboard labels so the HUD reads as one size.
    var size = Math.max(base, hudSignFontPx);
    ctx.font = size + 'px "Bungee Inline", cursive';
    var w = ctx.measureText('POWER').width + ctx.lineWidth;
    if (w > maxW) size = Math.max(base, size * maxW / w);
    return size;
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
    var r = t < 0.5 ? Math.round(80 + 350 * t) : 235;
    var g = t < 0.5 ? 200 : Math.round(200 - 300 * (t - 0.5));
    return 'rgb(' + r + ',' + g + ',40)';
  }
  // The pull lerps toward whackerPulledAnchor, so whackerPullProgress only
  // approaches 1 (~98% after 2s). Scale the displayed fill by the progress
  // the pull reaches at POWER_METER_FULL_MS at its current pace, so it reads
  // full at that point. With 1 - p = r^n after n steps, that progress is
  // 1 - (1 - p)^(POWER_METER_FULL_MS / heldMs); no lerp rate or frame rate
  // is hard-coded here. Physics keeps using whackerPullProgress as-is.
  function getPowerMeterPullFill(heldMs) {
    var p = Math.min(whackerPullProgress, 1);
    if (p <= 0 || heldMs <= 0) return 0;
    if (heldMs >= POWER_METER_FULL_MS || p >= 1) return 1;
    var pAtFull = 1 - Math.pow(1 - p, POWER_METER_FULL_MS / heldMs);
    return Math.min(p / pAtFull, 1);
  }
  Events.on(render, 'afterRender', function() {
    var now = Date.now();
    if (gameOver || pickingNew || fallingHammo ||
        awaitingBonusEndContinue || awaitingRoundEndContinue ||
        levelIntroElement.classList.contains('active')) {
      powerMeterFill = 0;
      powerMeterLastDraw = null;
      powerMeterPullStart = null;
      return;
    }
    var dt = powerMeterLastDraw === null ? 0 : now - powerMeterLastDraw;
    if (pullHeld) {
      // The first held frame has already stepped the pull, so count the
      // hold from the previous frame.
      if (powerMeterPullStart === null) {
        powerMeterPullStart = powerMeterLastDraw === null ? now - 1000 / 60 : powerMeterLastDraw;
      }
      powerMeterFill = getPowerMeterPullFill(now - powerMeterPullStart);
    } else {
      powerMeterPullStart = null;
      powerMeterFill = Math.max(0, powerMeterFill - dt / POWER_METER_DRAIN_MS);
    }
    powerMeterLastDraw = now;
    var t = powerMeterFill;
    var m = getPowerMeterRect();
    var ctx = render.context;
    ctx.save();
    ctx.fillStyle = '#3b2416';
    ctx.fillRect(m.x - m.border, m.y - m.border, m.w + m.border * 2, m.h + m.border * 2);
    ctx.fillStyle = '#f3e7d3';
    ctx.fillRect(m.x, m.y, m.w, m.h);
    var fillH = m.h * t;
    ctx.fillStyle = powerMeterColor(t);
    ctx.fillRect(m.x, m.y + m.h - fillH, m.w, fillH);
    ctx.fillStyle = 'rgba(59,36,22,0.55)';
    for (var i = 1; i < 4; i++) {
      ctx.fillRect(m.x, m.y + (m.h * i) / 4 - 1, m.w * 0.35, 2);
    }
    ctx.textBaseline = 'bottom';
    ctx.lineWidth = 4;
    var labelX;
    if (hudNarrow) {
      // Enlarged label starts at the meter frame's left edge and keeps a
      // clear gap before the HUD sign.
      ctx.textAlign = 'left';
      labelX = m.x - m.border;
      ctx.font = getPowerLabelFontPx(ctx, POWER_LABEL_MAX_RIGHT_X - labelX) + 'px "Bungee Inline", cursive';
    } else {
      ctx.textAlign = 'center';
      labelX = m.x + m.w / 2 + 14;
      ctx.font = getPowerLabelFontPx(ctx) + 'px "Bungee Inline", cursive';
    }
    ctx.strokeStyle = '#f3e7d3';
    ctx.strokeText('POWER', labelX, m.y - m.border - 6);
    ctx.fillStyle = '#3b2416';
    ctx.fillText('POWER', labelX, m.y - m.border - 6);
    ctx.restore();
  });

  //releases hammo after reaching a specified point
  Events.on(engine, "afterUpdate", function() {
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
    whackerPullProgress = getWhackerPullProgress();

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

      if (shotCount > 0) {
        hammo = spawnHammo();
        hammos.push(hammo);
        World.add(engine.world, hammo);
      } else {
        lastShotTime = Date.now();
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
            AudioManager.play('land');
          }
        } else {
          sh._scoreTicks = 0;
        }
      } else if (sh.position.y > 520) {
        sh._scored = false;
        sh._scoreTicks = 0;
        spawnScorePop(sh.position.x, sh.position.y - 30, '-1', '#FFA5A0', '#7e1f1c');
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
      var z = zoomLevel + (targetZoom - zoomLevel) * 0.08;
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
        if (isBonusFall(fh)) {
          fallingHammo = fh;
          startBonusEndSequence(fh);
          return;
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
          celebrateBonus();
          lockBonusBaseline();
        } else {
          gameOver = true;
          scoreNumberText[0].innerText = totalScore + settledScore;
          scoreNumberText[1].innerText = totalScore + settledScore;
          updateHudScore(settledScore);
          endLevel(settledScore);
        }
      }
    }
  });

  (function applyMobileScale() {
    var wrapper = document.getElementById('canvas-wrapper');
    var header = document.getElementById('info-nav');
    if (!wrapper) return;
    wrapper.appendChild(render.canvas);
    function fitScale() {
      var headerH = (header && header.offsetHeight) || 0;
      var sW = window.innerWidth / 1050;
      var sH = (window.innerHeight - headerH) / 602;
      return Math.min(sW, sH, 1);
    }
    function scale() {
      scaleHud(fitScale());
      // Don't clobber the freeze zoom transform if a freeze is currently active.
      if (fallingHammo) return;
      var s = fitScale();
      wrapper.style.transform = 'scale(' + s + ')';
      wrapper.style.height = (602 * s) + 'px';
      if (s < 1) {
        var leftover = Math.max(window.innerWidth - 1050 * s, 0);
        wrapper.style.marginLeft = (leftover / 2) + 'px';
      } else {
        wrapper.style.marginLeft = '';
      }
    }
    // HUD text: on narrow viewports one injected stylesheet raises the HUD
    // font sizes so they render >= MOBILE_HUD_MIN_FONT_PX on screen; px
    // offsets between stacked lines grow by the same factor so lines don't
    // overlap. The sign labels need two lines at that size, so the sign's
    // upper panels are stretched upward (bottom edge fixed, so the wall art
    // below stays visible) in the existing .canvas-bg-diner backdrop. If the
    // stretched backdrop can't be built (file:// taints the canvas), the
    // labels instead keep the largest size that fits on one line.
    var HUD_SIGN_TEXT_MAX_W = 236;  // canvas px: sign panel (264) minus margins
    var hudTextRules = [
      { sel: '.shots-text', sign: { label: '.shots-label', num: '.shots-number', sample: '7' } },
      { sel: '.score-text', sign: { num: '.score-number', sample: '99' } },
      { sel: '.bonus-label' },
      { sel: '.bonus-timer', offset: 'margin-top' },
      { sel: '.bonus-explainer', offset: 'top' }
    ];
    // Scoreboard sign in assets/dinerandscore.png pixels. Upper panels span
    // slotTop..slotBottom; bandY/bandH is one panel-line period below the
    // logo lettering. maxGrow is the wall above the sign (keeps it on canvas).
    var SIGN_ART = { x: 460, y: 40, w: 1820, bandY: 283, bandH: 26, slotTop: 101, slotBottom: 315, maxGrow: 40 };
    var SIGN_PANELS = [
      { sel: '.shots-text', x0: 528, x1: 1212 },
      { sel: '.score-text', x0: 1530, x1: 2219 }
    ];
    var SIGN_LINE_HEIGHT = 0.9;  // all-caps lettering: no descenders to clear
    var SIGN_TEXT_PAD = 2;       // canvas px above/below the two-line label
    var hudStyleEl = document.createElement('style');
    document.head.appendChild(hudStyleEl);
    // The grown backdrop's blob: URL goes in through the CSSOM: HTML
    // validators reject blob: URLs in serialized <style> text.
    var signBgStyleEl = document.createElement('style');
    document.head.appendChild(signBgStyleEl);
    function setSignBg(url) {
      var sheet = signBgStyleEl.sheet;
      while (sheet.cssRules.length) sheet.deleteRule(0);
      if (url) sheet.insertRule('#canvas-wrapper .canvas-bg-diner{background-image:url("' + url + '")}', 0);
    }
    var hudMeasureCtx = document.createElement('canvas').getContext('2d');
    var signArt = new Image();
    var signBgUrls = {};  // grow (art px) -> blob URL, or null while building
    var signBgFailed = false;
    signArt.onload = function() { scale(); };
    signArt.src = 'assets/dinerandscore.png';
    // Font size (canvas px) at which a sign label plus its number fits
    // HUD_SIGN_TEXT_MAX_W on one line.
    function signFitFontPx(el, sign, cs) {
      var base = parseFloat(cs.fontSize);
      var labelEl = sign.label && el.querySelector(sign.label);
      var label = labelEl ? labelEl.textContent : (el.firstChild ? el.firstChild.textContent : '');
      var numEl = el.querySelector(sign.num);
      var gap = numEl ? parseFloat(window.getComputedStyle(numEl).marginLeft) || 0 : 0;
      hudMeasureCtx.font = cs.fontWeight + ' ' + base + 'px ' + cs.fontFamily;
      var textW = hudMeasureCtx.measureText(label.trim().toUpperCase() + sign.sample).width;
      if (!textW) return Infinity;
      return base * (HUD_SIGN_TEXT_MAX_W - gap) / textW;
    }
    // Blob URL of the diner art with the sign's upper panels grown upward by
    // `grow` art px, or null if it isn't ready (scale() re-runs when it is).
    function signBgUrl(grow) {
      if (grow in signBgUrls) return signBgUrls[grow];
      signBgUrls[grow] = null;
      var a = SIGN_ART;
      var c = document.createElement('canvas');
      c.width = signArt.naturalWidth;
      c.height = signArt.naturalHeight;
      var g = c.getContext('2d');
      g.drawImage(signArt, 0, 0);
      g.drawImage(signArt, a.x, a.y, a.w, a.bandY - a.y, a.x, a.y - grow, a.w, a.bandY - a.y);
      for (var y = a.bandY - grow; y < a.bandY; y += a.bandH) {
        var h = Math.min(a.bandH, a.bandY - y);
        g.drawImage(signArt, a.x, a.bandY, a.w, h, a.x, y, a.w, h);
      }
      try {
        c.toBlob(function(blob) {
          if (!blob) { signBgFailed = true; return; }
          signBgUrls[grow] = URL.createObjectURL(blob);
          scale();
        });
      } catch (e) {
        signBgFailed = true;
      }
      return null;
    }
    function px(v) { return v.toFixed(2) + 'px'; }
    // Two-line sign labels at `size` (canvas px) in a sign grown to fit
    // them. Returns '' when the grown backdrop isn't available.
    function tallSignCss(size, shotsCs) {
      if (signBgFailed || !signArt.naturalWidth) return '';
      var a = SIGN_ART;
      // The diner art is 'cover'-fitted to the 1050x602 backdrop.
      var k = Math.max(1050 / signArt.naturalWidth, 602 / signArt.naturalHeight);
      var ox = (1050 - signArt.naturalWidth * k) / 2;
      var oy = (602 - signArt.naturalHeight * k) / 2;
      var slotH = (a.slotBottom - a.slotTop) * k;
      var maxSize = (slotH + a.maxGrow * k - 2 * SIGN_TEXT_PAD) / (2 * SIGN_LINE_HEIGHT);
      size = Math.min(size, maxSize);
      var textH = 2 * size * SIGN_LINE_HEIGHT;
      var grow = Math.min(a.maxGrow, Math.max(0, Math.ceil((textH + 2 * SIGN_TEXT_PAD - slotH) / k)));
      var url = signBgUrl(grow);
      if (!url) return '';
      hudSignFontPx = size;
      setSignBg(url);
      var top = oy + (a.slotTop - grow) * k + ((a.slotBottom - a.slotTop + grow) * k - textH) / 2;
      var css = '';
      SIGN_PANELS.forEach(function(p) {
        css += '#canvas-wrapper ' + p.sel + '{left:' + px(ox + p.x0 * k) + ';width:' + px((p.x1 - p.x0) * k) +
          ';top:' + px(top) + ';font-size:' + px(size) + ';line-height:' + SIGN_LINE_HEIGHT + '}\n';
      });
      css += '#canvas-wrapper .score-number{display:block;margin-left:0}\n';
      // Bonus mode swaps the tosses label for the bonus text: keep its
      // original box so that text sits where it does without the taller sign.
      css += '#canvas-wrapper .shots-text.bonus{left:' + shotsCs.left + ';width:' + shotsCs.width +
        ';top:' + shotsCs.top + ';line-height:1.15}\n';
      return css;
    }
    function scaleHud(s) {
      // CSS zoom on the wrapper (narrow-window padding) shrinks it further.
      var zoom = parseFloat(window.getComputedStyle(wrapper).zoom) || 1;
      hudScreenScale = s * zoom;
      hudNarrow = window.innerWidth < MOBILE_HUD_MAX_VIEWPORT_W;
      hudStyleEl.textContent = '';
      setSignBg(null);
      hudSignFontPx = 0;
      if (!hudNarrow) return;
      var items = [];
      var signMax = Infinity;
      var shotsCs = null;
      hudTextRules.forEach(function(r) {
        var el = wrapper.querySelector(r.sel);
        if (!el) return;
        var cs = window.getComputedStyle(el);
        var base = parseFloat(cs.fontSize);
        var item = {
          r: r,
          base: base,
          size: Math.max(base, MOBILE_HUD_MIN_FONT_PX / hudScreenScale),
          lineHeightNormal: cs.lineHeight === 'normal',
          offset: r.offset ? parseFloat(cs.getPropertyValue(r.offset)) : 0
        };
        if (r.sign) signMax = Math.min(signMax, signFitFontPx(el, r.sign, cs));
        if (r.sel === '.shots-text') shotsCs = { left: cs.left, width: cs.width, top: cs.top };
        items.push(item);
      });
      var signTarget = 0;
      items.forEach(function(it) { if (it.r.sign) signTarget = Math.max(signTarget, it.size); });
      var tallCss = shotsCs && signTarget > signMax ? tallSignCss(signTarget, shotsCs) : '';
      var css = '';
      items.forEach(function(it) {
        if (it.r.sign && tallCss) return;
        var size = it.r.sign ? Math.max(it.base, Math.min(it.size, signMax)) : it.size;
        if (it.r.sign) hudSignFontPx = size;
        if (size <= it.base) return;
        var k = size / it.base;
        css += '#canvas-wrapper ' + it.r.sel + '{font-size:' + px(size) + ';' +
          (it.lineHeightNormal ? 'line-height:1.15;' : '') +
          (it.r.offset ? it.r.offset + ':' + px(it.offset * k) + ';' : '') + '}\n';
      });
      hudStyleEl.textContent = css + tallCss;
    }

    scale();
    // Re-measure the sign labels once the HUD font has loaded.
    if (document.fonts && document.fonts.load) {
      document.fonts.load('29px "Bungee Inline"').then(scale, function() {});
    }
    window.addEventListener('resize', scale);
    window.addEventListener('orientationchange', scale);

    // Add touch handlers to wrapper for mobile responsiveness
    if (window.matchMedia('(pointer: coarse)').matches) {
      wrapper.addEventListener('touchstart', function(e) {
        e.preventDefault();
        pullHeld = true;
      }, { passive: false });
      wrapper.addEventListener('touchend', function(e) {
        e.preventDefault();
        if (pullHeld) AudioManager.play('launch');
        pullHeld = false;
      }, { passive: false });
    }
  })();

}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { isBonusFall: isBonusFall };
}
