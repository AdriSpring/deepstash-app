/*
 * Deepstash Learning — deck loader + spaced-repetition engine + swipe UI.
 * Plain vanilla JS, no dependencies, no build step for the app itself.
 *
 * Card schema (must match what the content pipeline produces):
 *   { "question": str, "answer": str, "explanation": str, "source": str }
 *
 * Review state lives entirely in localStorage, keyed by a stable id derived
 * from (source + question). Schedule on a correct answer advances through
 * INTERVAL_DAYS; a missed answer resets to the front of that list, i.e. due
 * again tomorrow. This is the only "database" — there is no server.
 */

(function () {
  "use strict";

  var INTERVAL_DAYS = [1, 3, 7, 14, 30];
  var STORAGE_KEY = "deepstash:review-state:v1";
  var LOG_KEY = "deepstash:reviewed-today:v1";

  // ---------- date helpers (local calendar days, not UTC) ----------

  function todayStr() {
    return dateStr(new Date());
  }

  function dateStr(d) {
    var y = d.getFullYear();
    var m = String(d.getMonth() + 1).padStart(2, "0");
    var day = String(d.getDate()).padStart(2, "0");
    return y + "-" + m + "-" + day;
  }

  function addDays(baseStr, days) {
    var d = new Date(baseStr + "T00:00:00");
    d.setDate(d.getDate() + days);
    return dateStr(d);
  }

  // ---------- stable per-card id (FNV-1a over source+question) ----------

  function cardId(card) {
    var s = (card.source || "") + "::" + (card.question || "");
    var h = 0x811c9dc5;
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return (h >>> 0).toString(16);
  }

  // ---------- review state (localStorage) ----------

  function loadState() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY)) || {};
    } catch (e) {
      return {};
    }
  }

  function saveState(state) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  // Applies the spaced-repetition schedule and returns the updated entry.
  function schedule(entry, correct) {
    var now = todayStr();
    if (!entry) {
      entry = { intervalIndex: -1, lastSeen: null, nextDue: now };
    }
    if (correct) {
      entry.intervalIndex = Math.min(entry.intervalIndex + 1, INTERVAL_DAYS.length - 1);
    } else {
      entry.intervalIndex = 0; // miss: back to the shortest interval (due tomorrow)
    }
    entry.lastSeen = now;
    entry.nextDue = addDays(now, INTERVAL_DAYS[Math.max(entry.intervalIndex, 0)]);
    return entry;
  }

  function loadTodayLog() {
    try {
      var log = JSON.parse(localStorage.getItem(LOG_KEY));
      if (log && log.date === todayStr()) return log;
    } catch (e) {}
    return { date: todayStr(), count: 0 };
  }

  function bumpTodayLog() {
    var log = loadTodayLog();
    log.count += 1;
    localStorage.setItem(LOG_KEY, JSON.stringify(log));
    return log;
  }

  // ---------- deck loading ----------

  // Loads cards/manifest.json (list of filenames in cards/), then fetches
  // every listed file and concatenates their card arrays. If the manifest
  // is missing or empty (e.g. nothing has been built yet), falls back to
  // trying cards/sample.json directly so the app still demos.
  function loadAllCards() {
    return fetch("cards/manifest.json")
      .then(function (r) { return r.ok ? r.json() : []; })
      .catch(function () { return []; })
      .then(function (files) {
        if (!files || !files.length) files = ["sample.json"];
        return Promise.all(
          files.map(function (f) {
            return fetch("cards/" + f)
              .then(function (r) { return r.ok ? r.json() : []; })
              .catch(function () { return []; });
          })
        );
      })
      .then(function (arrays) {
        var all = [];
        arrays.forEach(function (arr) {
          if (Array.isArray(arr)) all = all.concat(arr);
        });
        all.forEach(function (c) { c.id = cardId(c); });
        return all;
      });
  }

  // ---------- app state ----------

  var allCards = [];
  var queue = [];
  var current = null;
  var revealed = false;
  var reviewState = loadState();

  var els = {};

  function cacheEls() {
    els.deckFilter = document.getElementById("deckFilter");
    els.dueCount = document.getElementById("dueCount");
    els.reviewedCount = document.getElementById("reviewedCount");
    els.cardArea = document.getElementById("cardArea");
    els.card = document.getElementById("card");
    els.front = document.querySelector(".card-front");
    els.back = document.querySelector(".card-back");
    els.questionText = document.getElementById("questionText");
    els.answerText = document.getElementById("answerText");
    els.explanationText = document.getElementById("explanationText");
    els.sourceText = document.getElementById("sourceText");
    els.actions = document.getElementById("actions");
    els.missedBtn = document.getElementById("missedBtn");
    els.gotItBtn = document.getElementById("gotItBtn");
    els.emptyState = document.getElementById("emptyState");
    els.emptyMessage = document.getElementById("emptyMessage");
    els.noDecksState = document.getElementById("noDecksState");
    els.installHint = document.getElementById("installHint");
  }

  function isDue(card) {
    var entry = reviewState[card.id];
    if (!entry) return true; // never seen -> due now
    return entry.nextDue <= todayStr();
  }

  function sourceLabel(source) {
    if (!source) return "Unknown";
    return source
      .replace(/[-_]/g, " ")
      .replace(/\b\w/g, function (c) { return c.toUpperCase(); });
  }

  function populateDeckFilter() {
    var sources = Array.from(new Set(allCards.map(function (c) { return c.source; }))).sort();
    var sel = els.deckFilter;
    sel.innerHTML = "";
    var allOpt = document.createElement("option");
    allOpt.value = "__all__";
    allOpt.textContent = "Due today (all decks)";
    sel.appendChild(allOpt);
    sources.forEach(function (s) {
      var opt = document.createElement("option");
      opt.value = s;
      opt.textContent = sourceLabel(s);
      sel.appendChild(opt);
    });
    sel.value = "__all__";
    sel.addEventListener("change", buildQueue);
  }

  function shuffle(arr) {
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
    }
    return arr;
  }

  function buildQueue() {
    var filter = els.deckFilter.value;
    var pool = allCards.filter(function (c) {
      if (filter !== "__all__" && c.source !== filter) return false;
      return isDue(c);
    });
    queue = shuffle(pool);
    nextCard();
  }

  function updateStats() {
    var log = loadTodayLog();
    els.dueCount.textContent = queue.length + (current ? 1 : 0) > 0
      ? (queue.length + (current ? 1 : 0)) + " due"
      : "0 due";
    els.reviewedCount.textContent = "Reviewed today: " + log.count;
  }

  function nextCard() {
    revealed = false;
    if (!queue.length) {
      current = null;
      els.cardArea.hidden = true;
      els.emptyState.hidden = false;
      els.emptyMessage.textContent = allCards.length
        ? "All caught up — nothing due right now. Come back later."
        : "No cards loaded.";
      updateStats();
      return;
    }
    els.emptyState.hidden = true;
    els.cardArea.hidden = false;
    current = queue.shift();
    els.questionText.textContent = current.question;
    els.answerText.textContent = current.answer;
    els.explanationText.textContent = current.explanation || "";
    els.sourceText.textContent = current.source ? "Source: " + sourceLabel(current.source) : "";
    els.front.hidden = false;
    els.back.hidden = true;
    els.actions.hidden = true;
    els.card.classList.remove("fly-left", "fly-right", "dragging");
    els.card.style.transform = "";
    updateStats();
  }

  function reveal() {
    if (revealed || !current) return;
    revealed = true;
    els.front.hidden = true;
    els.back.hidden = false;
    els.actions.hidden = false;
  }

  function answer(correct) {
    if (!current) return;
    var entry = schedule(reviewState[current.id], correct);
    reviewState[current.id] = entry;
    saveState(reviewState);
    bumpTodayLog();

    els.card.classList.add(correct ? "fly-right" : "fly-left");
    setTimeout(nextCard, 180);
  }

  // ---------- input: tap / click / keyboard / swipe ----------

  function wireInput() {
    els.card.addEventListener("click", function () {
      if (!revealed) reveal();
    });

    document.addEventListener("keydown", function (e) {
      if (e.code === "Space") {
        e.preventDefault();
        if (!revealed) reveal();
      } else if (revealed && e.code === "ArrowRight") {
        answer(true);
      } else if (revealed && e.code === "ArrowLeft") {
        answer(false);
      }
    });

    els.gotItBtn.addEventListener("click", function () { answer(true); });
    els.missedBtn.addEventListener("click", function () { answer(false); });

    // Swipe: only acts once the card is revealed, so a swipe can't skip
    // straight past the question without reading the answer first.
    var startX = 0, dx = 0, dragging = false;

    function start(x) {
      if (!revealed) return;
      dragging = true;
      startX = x;
      els.card.classList.add("dragging");
    }
    function move(x) {
      if (!dragging) return;
      dx = x - startX;
      els.card.style.transform = "translateX(" + dx + "px) rotate(" + (dx / 20) + "deg)";
    }
    function end() {
      if (!dragging) return;
      dragging = false;
      els.card.classList.remove("dragging");
      if (dx > 90) {
        answer(true);
      } else if (dx < -90) {
        answer(false);
      } else {
        els.card.style.transform = "";
      }
      dx = 0;
    }

    els.card.addEventListener("touchstart", function (e) { start(e.touches[0].clientX); }, { passive: true });
    els.card.addEventListener("touchmove", function (e) { move(e.touches[0].clientX); }, { passive: true });
    els.card.addEventListener("touchend", end);

    els.card.addEventListener("mousedown", function (e) { start(e.clientX); });
    window.addEventListener("mousemove", function (e) { move(e.clientX); });
    window.addEventListener("mouseup", end);
  }

  // ---------- boot ----------

  function showInstallHintIfNeeded() {
    var isStandalone = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone;
    if (!isStandalone) els.installHint.hidden = false;
  }

  function registerServiceWorker() {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("sw.js").catch(function (err) {
        console.warn("Service worker registration failed:", err);
      });
    }
  }

  document.addEventListener("DOMContentLoaded", function () {
    cacheEls();
    wireInput();
    showInstallHintIfNeeded();
    registerServiceWorker();

    loadAllCards().then(function (cards) {
      allCards = cards;
      if (!allCards.length) {
        els.cardArea.hidden = true;
        els.emptyState.hidden = true;
        els.noDecksState.hidden = false;
        els.dueCount.textContent = "0 due";
        return;
      }
      populateDeckFilter();
      buildQueue();
    });
  });

  // Exposed for manual testing from a console / headless check.
  window.__deepstash = {
    schedule: schedule,
    cardId: cardId,
    addDays: addDays,
    todayStr: todayStr,
    INTERVAL_DAYS: INTERVAL_DAYS
  };
})();
