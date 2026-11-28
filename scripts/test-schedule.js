// Standalone sanity test for the spaced-repetition math in app.js.
// Stubs just enough of the browser globals (document/window/localStorage/
// navigator) that app.js's top-level IIFE runs without a real DOM, then
// exercises window.__deepstash.schedule() directly. Run: node scripts/test-schedule.js
"use strict";

global.localStorage = (function () {
  var store = {};
  return {
    getItem: function (k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
    setItem: function (k, v) { store[k] = String(v); },
  };
})();

global.document = {
  addEventListener: function () {},
  querySelector: function () { return null; },
  getElementById: function () { return null; },
};

Object.defineProperty(global, "navigator", {
  value: { serviceWorker: undefined },
  configurable: true,
});
global.window = {
  matchMedia: function () { return { matches: false }; },
};

var fs = require("fs");
var path = require("path");
var code = fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8");
// eslint-disable-next-line no-eval
eval(code);

var api = global.window.__deepstash;
var assert = require("assert");

// New card, missed -> due in INTERVAL_DAYS[0] = 1 day.
var missed = api.schedule(undefined, false);
assert.strictEqual(missed.intervalIndex, 0);
assert.strictEqual(missed.nextDue, api.addDays(api.todayStr(), 1));

// New card, correct -> advances to intervalIndex 0 as well (first time seen),
// same as missed on the very first exposure, per the implementation (both
// start an unseen card at index -1 -> 0 on correct, or reset to 0 on miss).
var firstCorrect = api.schedule(undefined, true);
assert.strictEqual(firstCorrect.intervalIndex, 0);

// Card already at intervalIndex 2 (7-day), answered correctly -> advances to
// intervalIndex 3 (14-day), which must be a LATER due date than a miss from
// the same starting point (which resets to intervalIndex 0 / 1-day).
var atStep2 = { intervalIndex: 2, lastSeen: "2026-11-01", nextDue: "2026-11-08" };
var hit = api.schedule(Object.assign({}, atStep2), true);
var miss = api.schedule(Object.assign({}, atStep2), false);
assert.strictEqual(hit.intervalIndex, 3);
assert.strictEqual(miss.intervalIndex, 0);
assert.ok(
  new Date(miss.nextDue) < new Date(hit.nextDue),
  "a missed card's next-due date must be sooner than a correct card's"
);
console.log("missed.nextDue =", miss.nextDue, " hit.nextDue =", hit.nextDue);

// intervalIndex never exceeds the last entry (caps at 30-day).
var atLast = { intervalIndex: api.INTERVAL_DAYS.length - 1, lastSeen: "2026-01-01", nextDue: "2026-01-31" };
var capped = api.schedule(Object.assign({}, atLast), true);
assert.strictEqual(capped.intervalIndex, api.INTERVAL_DAYS.length - 1);

// cardId is stable for the same source+question and differs for different ones.
var idA1 = api.cardId({ source: "atomic-habits", question: "What is a habit?" });
var idA2 = api.cardId({ source: "atomic-habits", question: "What is a habit?" });
var idB = api.cardId({ source: "atomic-habits", question: "What is a cue?" });
assert.strictEqual(idA1, idA2);
assert.notStrictEqual(idA1, idB);

console.log("ALL SCHEDULE TESTS PASSED");
