/* eslint-env es2021, browser */
/* eslint-disable no-new-func */
// Runs first in every benchmark bundle: a virtual clock, so a 60-second answer
// replays in the time its JavaScript needs, and the globals the app expects.
var root = globalThis;
var hostNow =
  typeof performance !== 'undefined' && performance.now
    ? performance.now.bind(performance)
    : Date.now.bind(Date);
// Node waits a millisecond for a timeout of 0; its setImmediate does not.
var hostTimeout = root.setImmediate || root.setTimeout;
var clock = 1750000000000;
var seq = 0;
var timers = [];
var bench = {
  hostNow: hostNow,
  startedAt: hostNow(),
  now: function () {
    return clock;
  },
  at: function (time, run) {
    timers.push({at: Math.max(time, clock), id: ++seq, run: run});
    return seq;
  },
  /** Runs every timer in order, letting promises settle after each one. */
  drain: function (measure) {
    return new Promise(function (resolve) {
      function step() {
        if (timers.length === 0) {
          resolve();
          return;
        }
        var best = 0;
        for (var i = 1; i < timers.length; i++) {
          if (
            timers[i].at < timers[best].at ||
            (timers[i].at === timers[best].at && timers[i].id < timers[best].id)
          ) {
            best = i;
          }
        }
        var timer = timers.splice(best, 1)[0];
        clock = timer.at;
        measure.begin();
        timer.run();
        // The host drains the promise queue before its next task.
        hostTimeout(function () {
          measure.end();
          step();
        }, 0);
      }
      hostTimeout(step, 0);
    });
  },
};
root.__bench = bench;
Date.now = function () {
  return clock;
};
root.performance = {
  now: function () {
    return clock;
  },
};
root.setTimeout = function (run, ms) {
  return bench.at(clock + (ms || 0), run);
};
root.clearTimeout = function (id) {
  timers = timers.filter(function (timer) {
    return timer.id !== id;
  });
};
root.setInterval = function () {
  return 0;
};
root.clearInterval = function () {};
root.requestAnimationFrame = function (run) {
  return bench.at(Math.floor(clock / 16.7 + 1) * 16.7, run);
};
root.__DEV__ = false;
root.process = root.process || {env: {}};
if (!root.AbortController) {
  root.AbortController = function () {
    var signal = {
      aborted: false,
      listeners: [],
      addEventListener: function (_, run) {
        this.listeners.push(run);
      },
      removeEventListener: function (_, run) {
        this.listeners = this.listeners.filter(function (item) {
          return item !== run;
        });
      },
    };
    this.signal = signal;
    this.abort = function () {
      if (!signal.aborted) {
        signal.aborted = true;
        signal.listeners.forEach(function (run) {
          run();
        });
      }
    };
  };
}
if (typeof root.console === 'undefined') {
  root.console = {log: root.print, warn: root.print, error: root.print};
}
