// Run with: node --test test/sound-effects.test.js
// Extracts the toss/land helpers from lib/hamhuckin.js and runs them against
// a mock AudioContext and an AudioManager stub.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('node:fs');
var path = require('node:path');

var js = fs.readFileSync(path.join(__dirname, '..', 'lib', 'hamhuckin.js'), 'utf8');

var start = js.indexOf('  function playBlip(');
var end = js.indexOf('\n', js.indexOf('function playLandSound()', start)) + 1;
var src = js.slice(start, end) + '\nreturn { toss: playTossSound, land: playLandSound };';

function load(muted, state) {
  var calls = { osc: 0, start: 0, stop: 0, resume: 0, types: [], freqs: [] };
  function param() {
    return { value: 0, setValueAtTime: function() {}, linearRampToValueAtTime: function() {},
      exponentialRampToValueAtTime: function() {} };
  }
  var ctx = {
    currentTime: 0, state: state || 'running', destination: {},
    resume: function() { calls.resume++; },
    createGain: function() { return { gain: param(), connect: function() {} }; },
    createOscillator: function() {
      calls.osc++;
      var o = { frequency: {}, connect: function() {},
        start: function() { calls.start++; }, stop: function() { calls.stop++; } };
      Object.defineProperty(o, 'type', { set: function(v) { calls.types.push(v); } });
      Object.defineProperty(o.frequency, 'value', { set: function(v) { calls.freqs.push(v); } });
      return o;
    }
  };
  var AM = { isMuted: function() { return muted; }, unlock: function() { return ctx; } };
  return { fns: new Function('AudioManager', src)(AM), calls: calls };
}

test('playTossSound: one square 120 Hz oscillator, started and stopped once', function() {
  var r = load(false);
  r.fns.toss();
  assert.strictEqual(r.calls.osc, 1);
  assert.strictEqual(r.calls.start, 1);
  assert.strictEqual(r.calls.stop, 1);
  assert.deepStrictEqual(r.calls.types, ['square']);
  assert.deepStrictEqual(r.calls.freqs, [120]);
});

test('playLandSound: one sine 440 Hz oscillator, started and stopped once', function() {
  var r = load(false);
  r.fns.land();
  assert.strictEqual(r.calls.osc, 1);
  assert.strictEqual(r.calls.start, 1);
  assert.strictEqual(r.calls.stop, 1);
  assert.deepStrictEqual(r.calls.types, ['sine']);
  assert.deepStrictEqual(r.calls.freqs, [440]);
});

test('no oscillators are created when muted', function() {
  var r = load(true);
  r.fns.toss();
  r.fns.land();
  assert.strictEqual(r.calls.osc, 0);
});

test('suspended context is resumed', function() {
  var r = load(false, 'suspended');
  r.fns.toss();
  assert.strictEqual(r.calls.resume, 1);
});

test('a throwing AudioManager never escapes', function() {
  var fns = new Function('AudioManager', src)({
    isMuted: function() { return false; },
    unlock: function() { throw new Error('blocked'); }
  });
  assert.doesNotThrow(function() { fns.toss(); fns.land(); });
});
