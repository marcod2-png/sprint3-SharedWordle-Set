// Shared board and keyboard rendering for local and server-authoritative games.
(function (global) {
  "use strict";

  var ORDINALS = ["th", "st", "nd", "rd"];
  var RANK = { absent: 1, present: 2, correct: 3 };
  var TYPE_DELAY_MS = 180;
  var FLIP_STAGGER_MS = 300;

  function ordinal(value) {
    var remainder = value % 100;
    var suffix =
      ORDINALS[(remainder - 20) % 10] || ORDINALS[remainder] || ORDINALS[0];
    return value + suffix;
  }

  function stateForMark(mark) {
    var value = String(mark || "").toLowerCase();
    if (value === "g" || value === "green" || value === "correct") return "correct";
    if (value === "y" || value === "yellow" || value === "present") return "present";
    if (value === "b" || value === "black" || value === "gray" || value === "grey" ||
      value === "absent") {
      return "absent";
    }
    return "tbd";
  }

  function normalizeFeedback(raw) {
    if (typeof raw === "string") {
      var value = raw.trim();
      if (/^[byg]{5}$/i.test(value)) {
        return value.toLowerCase().split("").map(stateForMark);
      }
      try {
        return normalizeFeedback(JSON.parse(value));
      } catch (error) {
        return [];
      }
    }
    if (Array.isArray(raw)) return raw.map(stateForMark);
    if (raw && typeof raw === "object" && raw.feedback) {
      return normalizeFeedback(raw.feedback);
    }
    return [];
  }

  function applyTile(tile, letter, state, column) {
    var normalizedLetter = String(letter || "").toUpperCase();
    var normalizedState = state || "empty";
    tile.textContent = normalizedLetter;
    tile.setAttribute("data-state", normalizedState);
    tile.setAttribute(
      "aria-label",
      normalizedLetter
        ? ordinal(column + 1) + " letter, " + normalizedLetter + ", " + normalizedState
        : ordinal(column + 1) + " letter, empty",
    );
  }

  function clearBoard(rows) {
    rows.forEach(function (row) {
      row.querySelectorAll('[data-testid="tile"]').forEach(function (tile, column) {
        tile.textContent = "";
        tile.setAttribute("data-state", "empty");
        tile.setAttribute("data-animation", "idle");
        tile.setAttribute(
          "aria-label",
          ordinal(column + 1) + " letter, empty",
        );
      });
    });
  }

  function mergeKeyState(keyStates, letter, state) {
    var normalizedLetter = String(letter || "").toUpperCase();
    if (rankSafe(state) &&
      (!keyStates[normalizedLetter] ||
        rankSafe(state) > rankSafe(keyStates[normalizedLetter]))) {
      keyStates[normalizedLetter] = state;
    }
  }

  function rankSafe(state) {
    return RANK[state] || 0;
  }

  function paintKeyboard(keyStates, container) {
    var keyboard = container || document.querySelector(".keyboard-Container");
    if (keyboard) {
      keyboard.querySelectorAll("button").forEach(function (button) {
        var key = button.textContent.trim().toUpperCase();
        if (keyStates[key]) button.setAttribute("data-state", keyStates[key]);
        else button.removeAttribute("data-state");
      });
    }
    document.dispatchEvent(new CustomEvent("wordle:keystates"));
    return keyStates;
  }

  function renderGuesses(rows, guesses, keyboardContainer) {
    clearBoard(rows);
    var keyStates = {};

    (guesses || []).slice(0, rows.length).forEach(function (guess, rowIndex) {
      var word = String(guess.word || "").toUpperCase();
      var feedback = normalizeFeedback(guess.feedback);
      var tiles = rows[rowIndex].querySelectorAll('[data-testid="tile"]');

      word.slice(0, tiles.length).split("").forEach(function (letter, column) {
        var state = feedback[column] || "tbd";
        applyTile(tiles[column], letter, state, column);
        mergeKeyState(keyStates, letter, state);
      });
    });

    paintKeyboard(keyStates, keyboardContainer);
    return keyStates;
  }

  function prefersReducedMotion() {
    return Boolean(window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }

  function typeRow(row, word, options) {
    var settings = options || {};
    var tiles = row.querySelectorAll('[data-testid="tile"]');
    var letters = String(word || "").toUpperCase().slice(0, tiles.length).split("");
    var reducedMotion = prefersReducedMotion();

    if (reducedMotion) {
      letters.forEach(function (letter, column) {
        applyTile(tiles[column], letter, "tbd", column);
      });
      return Promise.resolve(true);
    }

    return new Promise(function (resolve) {
      var position = 0;
      function typeNextLetter() {
        if (settings.isCancelled && settings.isCancelled()) {
          resolve(false);
          return;
        }
        if (position >= letters.length) {
          window.setTimeout(function () { resolve(true); },
            settings.delayMs == null ? TYPE_DELAY_MS : settings.delayMs);
          return;
        }

        var letter = letters[position];
        if (settings.onLetter) settings.onLetter(letter, position);
        var tile = tiles[position];
        tile.setAttribute("data-animation", "idle");
        applyTile(tile, letter, "tbd", position);
        tile.setAttribute("data-animation", "pop");
        position += 1;
        window.setTimeout(typeNextLetter,
          settings.delayMs == null ? TYPE_DELAY_MS : settings.delayMs);
      }
      typeNextLetter();
    });
  }

  function revealRow(row, word, rawFeedback, options) {
    var settings = options || {};
    var tiles = Array.prototype.slice.call(
      row.querySelectorAll('[data-testid="tile"]'),
    );
    var letters = String(word || "").toUpperCase().slice(0, tiles.length).split("");
    var feedback = normalizeFeedback(rawFeedback);
    var keyStates = {};
    var reducedMotion = prefersReducedMotion();

    function finalizeStates() {
      letters.forEach(function (letter, column) {
        var state = feedback[column] || "tbd";
        applyTile(tiles[column], letter, state, column);
        mergeKeyState(keyStates, letter, state);
      });
    }

    if (reducedMotion) {
      finalizeStates();
      return Promise.resolve(keyStates);
    }

    return new Promise(function (resolve) {
      var completed = 0;
      var resolved = false;
      var stagger = settings.staggerMs == null ? FLIP_STAGGER_MS : settings.staggerMs;

      function finish() {
        if (resolved) return;
        resolved = true;
        finalizeStates();
        tiles.forEach(function (tile) {
          tile.style.animationDelay = "";
          tile.setAttribute("data-animation", "idle");
        });
        resolve(keyStates);
      }

      function completeTile() {
        completed += 1;
        if (completed >= letters.length) finish();
      }

      letters.forEach(function (letter, column) {
        var tile = tiles[column];
        var state = feedback[column] || "tbd";
        applyTile(tile, letter, "tbd", column);
        tile.setAttribute("data-animation", "idle");
        tile.style.animationDelay = (column * stagger) + "ms";
        tile.addEventListener("animationend", function (event) {
          if (event.animationName === "wordle-flip-in") {
            applyTile(tile, letter, state, column);
            tile.style.animationDelay = "0ms";
            tile.setAttribute("data-animation", "flip-out");
          } else if (event.animationName === "wordle-flip-out") {
            completeTile();
          }
        });
        tile.setAttribute("data-animation", "flip-in");
      });

      window.setTimeout(finish, stagger * tiles.length + 1000);
    });
  }

  function bounceRow(row) {
    var wrappers = Array.prototype.slice.call(
      row.querySelectorAll(".tile-wrapper"),
    );
    if (prefersReducedMotion()) return Promise.resolve();

    return new Promise(function (resolve) {
      var completed = false;
      function finish() {
        if (completed) return;
        completed = true;
        wrappers.forEach(function (wrapper) {
          wrapper.removeAttribute("data-animation");
          wrapper.style.animationDelay = "";
        });
        resolve();
      }

      wrappers.forEach(function (wrapper, index) {
        wrapper.style.animationDelay = (index * 100) + "ms";
        wrapper.addEventListener("animationend", function (event) {
          if (event.animationName !== "wordle-row-bounce") return;
          if (index === wrappers.length - 1) finish();
        });
        wrapper.setAttribute("data-animation", "win");
      });
      window.setTimeout(finish, 1000 + wrappers.length * 100);
    });
  }

  global.WordleRenderer = {
    applyTile: applyTile,
    clearBoard: clearBoard,
    mergeKeyState: mergeKeyState,
    normalizeFeedback: normalizeFeedback,
    paintKeyboard: paintKeyboard,
    renderGuesses: renderGuesses,
    typeRow: typeRow,
    revealRow: revealRow,
    bounceRow: bounceRow,
  };
})(window);
