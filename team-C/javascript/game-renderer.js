// Shared board and keyboard rendering for local and server-authoritative games.
(function (global) {
  "use strict";

  var ORDINALS = ["th", "st", "nd", "rd"];
  var RANK = { absent: 1, present: 2, correct: 3 };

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

  global.WordleRenderer = {
    applyTile: applyTile,
    clearBoard: clearBoard,
    mergeKeyState: mergeKeyState,
    normalizeFeedback: normalizeFeedback,
    paintKeyboard: paintKeyboard,
    renderGuesses: renderGuesses,
  };
})(window);
