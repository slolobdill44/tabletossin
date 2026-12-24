// Run with: node --test
// Parses lib/hamhuckin.js as text and checks the launch thwack wiring, then
// runs the AudioManager IIFE against a stubbed AudioContext.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('node:fs');
var path = require('node:path');

var js = fs.readFileSync(path.join(__dirname, '..', 'lib', 'hamhuckin.js'), 'utf8');

function loadAudioManager(storedMute) {
  var start = js.indexOf('var AudioManager = (function()');
  var end = js.indexOf('})();', start) + 5;
  var src = js.slice(start, end) + '\nreturn AudioManager;';
  var created = { oscillators: 0, sources: 0, contexts: 0 };
  function node() {
    return {
      gain: { value: 1, setValueAtTime: function() {}, exponentialRampToValueAtTime: function() {},
        linearRampToValueAtTime: function() {}, cancelScheduledValues: function() {} },
      frequency: { value: 0, setValueAtTime: function() {}, exponentialRampToValueAtTime: function() {} },
      connect: function() {}, disconnect: function() {}, start: function() {}, stop: function() {}
    };
  }
  function Ctx() {
    created.contexts++;
    this.currentTime = 0;
    this.state = 'running';
    this.sampleRate = 100;
    this.destination = {};
    this.createGain = node;
    this.createBiquadFilter = node;
    this.createOscillator = function() { created.oscillators++; return node(); };
    this.createBufferSource = function() { created.sources++; return node(); };
    this.createBuffer = function() { return { getChannelData: function() { return new Float32Array(200); } }; };
  }
  var win = { AudioContext: Ctx };
  var ls = { getItem: function() { return storedMute; }, setItem: function() {} };
  var AM = new Function('window', 'localStorage', src)(win, ls);
  return { AM: AM, created: created };
}

test('playLaunchSound creates nodes when unmuted', function() {
  var r = loadAudioManager('true');
  r.AM.playLaunchSound();
  assert.ok(r.created.oscillators >= 1);
  assert.ok(r.created.sources >= 1);
});

test('playLaunchSound is silent and node-free when muted', function() {
  var r = loadAudioManager('false');
  r.AM.playLaunchSound();
  assert.strictEqual(r.created.contexts, 0);
  assert.strictEqual(r.created.oscillators, 0);
  assert.strictEqual(r.created.sources, 0);
});

test('thwack cleans up nodes on ended and lasts <= 120 ms', function() {
  assert.ok(/function thwack[\s\S]*osc\.onended[\s\S]*src\.onended/.test(js));
  assert.ok(/osc\.stop\(t \+ 0\.1\)/.test(js));
});

test('launch sound fires once per release, not on key repeat', function() {
  assert.strictEqual((js.match(/this\.playLaunchSound\(\)/g) || []).length, 1);
  assert.ok(/if \(keys\.repeat\) return;/.test(js));
  assert.ok(/if \(pullHeld\) \{ AudioManager\.release\(\)/.test(js));
});
