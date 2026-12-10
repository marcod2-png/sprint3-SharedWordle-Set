//Game feedback and turn flow.
(function () {
  "use strict";

  if (new URLSearchParams(window.location.search).get("mode") === "human") return;
  if (!window.WordleCpu) return;
  if (!window.WordleRenderer) return;

  var FEEDBACK_CODE = { absent: "b", present: "y", correct: "g" };
  var FIRST_CPU_ROW = 1;
  var LANGUAGE_KEY = "shared-wordle-language";
  var MODE_KEY = "shared-wordle-mode";
  var DIFFICULTY_KEY = "shared-wordle-difficulty";
  var GAME_KEY = "shared-wordle-active-game";
  var rows = document.querySelectorAll(".board .row");
  var params = new URLSearchParams(window.location.search);
  var requestedLanguage = params.get("lang");
  if (!requestedLanguage) {
    try {
      requestedLanguage = localStorage.getItem(LANGUAGE_KEY);
    } catch (error) {
      requestedLanguage = null;
    }
  }
  var language = /^(es|spanish)$/i.test(requestedLanguage || "") ? "spanish" : "english";
  try {
    localStorage.setItem(LANGUAGE_KEY, language === "spanish" ? "es" : "en");
  } catch (error) {
    //Save language.
  }
  var requestedMode = params.get("mode");
  if (!requestedMode) {
    try {
      requestedMode = localStorage.getItem(MODE_KEY);
    } catch (error) {
      requestedMode = null;
    }
  }
  var playMode = requestedMode === "human" ? "human" : "cpu";
  try {
    localStorage.setItem(MODE_KEY, playMode);
  } catch (error) {
    //Save mode.
  }
  var requestedDifficulty = params.get("difficulty");
  if (!requestedDifficulty) {
    try {
      requestedDifficulty = localStorage.getItem(DIFFICULTY_KEY);
    } catch (error) {
      requestedDifficulty = null;
    }
  }
  var difficulty = /^(easy|medium|hard)$/i.test(requestedDifficulty || "")
    ? requestedDifficulty.toLowerCase()
    : "hard";
  try {
    localStorage.setItem(DIFFICULTY_KEY, difficulty);
  } catch (error) {
    //Save difficulty.
  }
  var forcedAnswer = params.get("answer");
  var savedGame = forcedAnswer ? null : readSavedGame();
  var game;
  if (savedGame) {
    game = savedGame.game;
    language = savedGame.language;
    playMode = savedGame.playMode;
    difficulty = savedGame.difficulty;
  } else {
    game = window.WordleCpu.createGame(language, difficulty);
  }
  document.body.dataset.wordLanguage = language;
  document.body.dataset.playMode = playMode;
  document.body.dataset.difficulty = difficulty;
  var heroName = document.getElementById("player1-name");
  if (playMode === "cpu" && typeof updatePlayerNames === "function") {
    updatePlayerNames({
      player1: heroName ? heroName.textContent : "",
      player2: "CPU",
    });
  }
  if (forcedAnswer && /^[a-z]{5}$/i.test(forcedAnswer)) game.answer = forcedAnswer.toLowerCase();
  var keyStates = {};
  var finished = savedGame ? Boolean(savedGame.finished) : false;
  var winningPlayer = savedGame ? savedGame.winner : null;

  function readSavedGame() {
    try {
      var saved = JSON.parse(localStorage.getItem(GAME_KEY));
      var savedGame = saved && saved.game;
      if (
        !savedGame ||
        !/^[a-z]{5}$/.test(savedGame.answer || "") ||
        !Array.isArray(savedGame.guesses) ||
        !Array.isArray(savedGame.feedback) ||
        savedGame.guesses.length !== savedGame.feedback.length ||
        savedGame.guesses.length > rows.length
      ) {
        return null;
      }

      saved.game.used = saved.game.used || {};
      saved.language = /^(spanish|es)$/i.test(saved.language || "") ? "spanish" : "english";
      saved.playMode = saved.playMode === "human" ? "human" : "cpu";
      saved.difficulty = /^(easy|medium|hard)$/i.test(saved.difficulty || "")
        ? saved.difficulty.toLowerCase()
        : "hard";
      saved.draft = Array.isArray(saved.draft) ? saved.draft : [];
      if (!saved.finished && savedGame.guesses.length > 0) {
        var lastGuess = savedGame.guesses[savedGame.guesses.length - 1];
        if (lastGuess === savedGame.answer) {
          saved.finished = true;
          saved.winner = (saved.playMode === "human" ||
            (savedGame.guesses.length - 1) % 2 === 0)
            ? "human"
            : "cpu";
        } else if (savedGame.guesses.length === rows.length) {
          saved.finished = true;
          saved.winner = "none";
        }
      }
      return saved;
    } catch (error) {
      return null;
    }
  }

  function saveGame() {
    if (window.WordleGamePersistenceDisabled) return;

    var input = window.WordleInput && window.WordleInput.getState
      ? window.WordleInput.getState()
      : null;
    var draft = input &&
      !input.waiting &&
      input.rowIndex === game.guesses.length
      ? input.letters
      : null;
    try {
      localStorage.setItem(GAME_KEY, JSON.stringify({
        version: 1,
        game: game,
        language: language,
        playMode: playMode,
        difficulty: difficulty,
        draft: draft,
        finished: finished,
        winner: winningPlayer,
      }));
    } catch (error) {
      //Keep the game active for this page if storage is unavailable.
    }
  }

  function encodeFeedback(feedback) {
    var encoded = "";
    for (var i = 0; i < feedback.length; i += 1) {
      encoded += FEEDBACK_CODE[feedback[i]] || "b";
    }
    return encoded;
  }

  function decodeFeedback(feedback) {
    var states = window.WordleRenderer.normalizeFeedback(feedback);
    return states.length === 5 ? states : null;
  }

  function submitGameGuess(word) {
    if (!window.WordleCpu.isValidGuess(word, language)) {
      return { response_code: -2, feedback: "bgggb" };
    }

    var feedback = window.WordleCpu.record(game, word);
    saveGame();
    return {
      response_code: 0,
      feedback: encodeFeedback(feedback),
    };
  }

  window.WordleGame = {
    submitGuess: submitGameGuess,
  };

  function paintKeys() {
    window.WordleRenderer.paintKeyboard(keyStates);
  }

  function restoreBoard() {
    var guesses = game.guesses.map(function (word, rowIndex) {
      return { word: word, feedback: game.feedback[rowIndex] };
    });
    keyStates = window.WordleRenderer.renderGuesses(rows, guesses);
  }

  function typeWord(index, word, onComplete) {
    window.WordleRenderer.typeRow(rows[index], word, {
      isCancelled: function () { return finished; },
      onLetter: function (letter) {
        if (typeof KeyboardEvent === "function") {
          document.dispatchEvent(new KeyboardEvent("keydown", { key: letter }));
        }
      },
    }).then(function (completedTyping) {
      if (completedTyping && onComplete) onComplete();
    });
  }

  function paintRow(index, word, feedback, onComplete) {
    window.WordleRenderer.revealRow(rows[index], word, feedback).then(function (rowStates) {
      Object.keys(rowStates).forEach(function (letter) {
        window.WordleRenderer.mergeKeyState(keyStates, letter, rowStates[letter]);
      });
      paintKeys();
      if (word === game.answer) return window.WordleRenderer.bounceRow(rows[index]);
    }).then(function () {
      if (onComplete) onComplete();
    });
  }

  function playCpuTurn(cpuRow) {
    if (finished) return;

    var cpuGuess = window.WordleCpu.chooseGuess(game, {
      avoidAnswer: cpuRow === FIRST_CPU_ROW,
    });
    var cpuResponse = submitGameGuess(cpuGuess);
    var cpuFeedback = decodeFeedback(cpuResponse.feedback);
    if (cpuResponse.response_code !== 0 || !cpuFeedback) {
      finish("none");
      return;
    }
    document.dispatchEvent(new CustomEvent("wordle:cputyping", {
      detail: { rowIndex: cpuRow },
    }));
    typeWord(cpuRow, cpuGuess, function () {
      paintRow(cpuRow, cpuGuess, cpuFeedback, function () {
        if (cpuGuess === game.answer) {
          finish("cpu");
          return;
        }
        if (cpuRow === rows.length - 1) {
          finish("none");
          return;
        }
        saveGame();
        advanceTurn();
        document.dispatchEvent(new CustomEvent("wordle:cpuplayed", {
          detail: { nextRow: cpuRow + 1 },
        }));
      });
    });
  }

  function finish(winner) {
    winningPlayer = winner;
    finished = true;
    saveGame();
    document.dispatchEvent(new CustomEvent("wordle:gameover", {
      detail: {
        answer: game.answer,
        guesses: game.guesses.length,
        outcome: winner === "human" ? "win" : "loss",
        winner: winner,
      },
    }));
  }

  document.addEventListener("wordle:rowcomplete", function (event) {
    if (finished) return;
    var detail = event.detail;
    var feedback = detail.response && decodeFeedback(detail.response.feedback);
    if (!feedback) feedback = window.WordleCpu.record(game, detail.word);
    paintRow(detail.rowIndex, detail.word, feedback, function () {
      if (detail.word === game.answer) {
        finish("human");
        return;
      }
      if (detail.rowIndex === rows.length - 1) {
        finish("none");
        return;
      }

      if (playMode === "human") {
        document.dispatchEvent(new CustomEvent("wordle:cpuplayed", {
          detail: { nextRow: detail.rowIndex + 1 },
        }));
        return;
      }

      //Wait for CPU.
      window.setTimeout(function () {
        playCpuTurn(detail.rowIndex + 1);
      }, 700);
    });
  });

  if (!savedGame) {
    saveGame();
  } else {
    function restoreSavedGame() {
      var nextRow = Math.min(game.guesses.length, rows.length - 1);
      restoreBoard();
      if (game.guesses.length % 2 === 1 && typeof advanceTurn === "function") {
        advanceTurn();
      }

      var waitingForCpu = !finished &&
        playMode === "cpu" &&
        nextRow % 2 === 1;

      if (!finished && !waitingForCpu) {
        document.dispatchEvent(new CustomEvent("wordle:cpuplayed", {
          detail: { nextRow: nextRow },
        }));
      }

      if (!finished && window.WordleInput && window.WordleInput.setRow) {
        window.WordleInput.setRow(nextRow, savedGame.draft || [], waitingForCpu);
      }

      if (finished) {
        document.dispatchEvent(new CustomEvent("wordle:gameover", {
          detail: {
            answer: game.answer,
            guesses: game.guesses.length,
            outcome: winningPlayer === "human" ? "win" : "loss",
            winner: winningPlayer,
          },
        }));
        return;
      }

      if (waitingForCpu) {
        playCpuTurn(nextRow);
      }
    }

    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", restoreSavedGame, { once: true });
    } else {
      restoreSavedGame();
    }
  }

  window.addEventListener("pagehide", saveGame);
})();
