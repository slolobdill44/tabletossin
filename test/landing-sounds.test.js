// Run with: node --test
// Checks the thud and slide sounds exist in AudioManager and are silent when muted.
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
  var ls = { getItem: function() { return storedMute; }, setItem: function() {} };
  var AM = new Function('window', 'localStorage', src)({ AudioContext: Ctx }, ls);
  return { AM: AM, created: created };
}

test('thud and slide create nodes when unmuted', function() {
  var r = loadAudioManager('true');
  r.AM.play('thud');
  assert.strictEqual(r.created.oscillators, 1);
  r.AM.play('slide');
  assert.strictEqual(r.created.sources, 1);
});

test('thud and slide are silent when muted', function() {
  var r = loadAudioManager('false');
  r.AM.play('thud');
  r.AM.play('slide');
  assert.strictEqual(r.created.contexts, 0);
  assert.strictEqual(r.created.oscillators, 0);
  assert.strictEqual(r.created.sources, 0);
});

test('slide fires once per body on first table contact; thud on +1 pops', function() {
  assert.ok(/_tableTouched[\s\S]*AudioManager\.play\('slide'\)/.test(js));
  assert.ok(/if \(text === '\+1'\) AudioManager\.play\('thud'\)/.test(js));
});
