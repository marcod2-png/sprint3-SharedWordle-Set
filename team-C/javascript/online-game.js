// Server-authoritative Team A online game view.
(function () {
  "use strict";

  var params = new URLSearchParams(window.location.search);
  if (params.get("mode") !== "human") return;

  var api = window.WordleApi;
  var statusPanel = document.getElementById("online-game-status");
  var heading = document.getElementById("online-game-heading");
  var message = document.getElementById("online-game-message");
  var identifier = document.getElementById("online-game-id");
  var refreshButton = document.getElementById("online-refresh-button");
  var boardRows = document.querySelectorAll(".board .row");
  var keyboard = document.querySelector(".keyboard-Container");
  var gameId = params.get("game") || (api && api.getSavedGameId());
  var mainMenuLink = document.querySelector(".online-game-actions a");
  var leaveGameLink = document.getElementById("signout");
  var gameIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  var timer = null;
  var inFlight = false;
  var disposed = false;
  var terminalError = false;
  var submitting = false;
  var pendingPoll = null;
  var latestState = null;
  var renderedGuesses = null;
  var renderedGuessCount = null;
  var resultShown = false;

  document.body.classList.add("online-game-mode");
  document.body.dataset.playMode = "human";
  document.title = "Online Wordle";
  if (languageDisplay) languageDisplay.textContent = "Language: —";
  if (statusPanel) statusPanel.hidden = false;
  if (window.WordleInput) window.WordleInput.setRow(0, [], true);
  if (mainMenuLink && gameIdPattern.test(String(gameId || ""))) {
    mainMenuLink.href = "index.html?returnGame=" + encodeURIComponent(gameId);
  }
  if (leaveGameLink) {
    leaveGameLink.setAttribute("aria-label", "Leave Game");
    leaveGameLink.title = "Leave Game";
    if (gameIdPattern.test(String(gameId || ""))) {
      leaveGameLink.href = "index.html?returnGame=" + encodeURIComponent(gameId);
    }
  }

  function setStatus(text, error) {
    if (message) {
      message.textContent = text || "";
      message.dataset.error = error ? "true" : "false";
    }
  }

  function renderBoard(state) {
    var guesses = (state.guesses || []).slice().sort(function (left, right) {
      return Number(left.attemptNumber) - Number(right.attemptNumber);
    });
    window.WordleRenderer.renderGuesses(boardRows, guesses, keyboard);
  }

  function playerLabel(player, index) {
    if (!player) return "Waiting";
    if (player.result === "win") return "Won";
    if (player.result === "loss") return "Lost";
    if (player.result === "draw") return "Draw";
    return "Connected";
  }

  async function animateNewGuesses(guesses, previousCount) {
    window.WordleInput.setWaiting(true);
    for (var index = previousCount; index < guesses.length; index += 1) {
      if (disposed) return;
      var guess = guesses[index];
      var row = boardRows[index];
      if (!row) break;

      await window.WordleRenderer.typeRow(row, guess.word, {
        isCancelled: function () { return disposed; },
      });
      await window.WordleRenderer.revealRow(row, guess.word, guess.feedback, {
        isCancelled: function () { return disposed; },
      });

      var states = window.WordleRenderer.normalizeFeedback(guess.feedback);
      if (states.length && states.every(function (state) { return state === "correct"; })) {
        await window.WordleRenderer.bounceRow(row);
      }
    }
  }

  async function renderGame(state) {
    var gameLang = String(state.language || "").toLowerCase();
    if (languageDisplay) languageDisplay.textContent = "Language: " +
      (api.isSpanish(gameLang) ? "Spanish" : /^(en|eng|english)$/.test(gameLang) ? "English" : "—");
    window.WordleInput.setLanguage(gameLang);
    latestState = state;
    var players = state.players || [];
    var session = api.getSession();
    var myId = session && session.user_id;
    var current = state.currentPlayer;
    var names = [
      players[0] ? players[0].username || "Player 1" : "Player 1",
      players[1] ? players[1].username || "Player 2" : "Waiting for player",
    ];
    var statuses = [
      playerLabel(players[0], 0),
      playerLabel(players[1], 1),
    ];
    var turnText = "Waiting for Player 2";

    if (current && statuses[current.turnOrder - 1] !== undefined) {
      statuses[current.turnOrder - 1] = "Current turn";
    }

    if (state.status === "waiting") {
      heading.textContent = "Waiting for Player 2";
      setStatus("Share the game ID. This page will update when another player joins.");
    } else if (state.status === "started") {
      heading.textContent = "Online Match";
      turnText = current ? current.username + "'s Turn" : "Waiting for next turn";
      setStatus(current && current.playerId === myId
        ? "It is your turn. Enter a five-letter guess."
        : "Waiting for " + (current ? current.username : "the other player") + ".");
    } else if (state.status === "finished") {
      heading.textContent = "Game Complete";
      turnText = "Game Complete";
      setStatus(state.answer
        ? "The answer was " + String(state.answer).toUpperCase() + "."
        : "This game has ended.");
    } else {
      heading.textContent = "Game " + (state.status || "Status");
      turnText = "Game " + (state.status || "ended");
      setStatus("This game is not currently active.");
    }

    window.WordlePlayerView.render(names, statuses, turnText);
    if (identifier) identifier.textContent = state.gameId || gameId || "No game selected";
    var count = state.guesses.length;
    var myTurn = state.status === "started" && current && current.playerId === myId && count < boardRows.length;
    var input = window.WordleInput.getState();
    var orderedGuesses = state.guesses.slice().sort(function (left, right) {
      return Number(left.attemptNumber) - Number(right.attemptNumber);
    });
    var signature = JSON.stringify(orderedGuesses);
    if (renderedGuesses !== signature) {
      if (renderedGuessCount !== null &&
          orderedGuesses.length > renderedGuessCount &&
          orderedGuesses.length <= boardRows.length) {
        await animateNewGuesses(orderedGuesses, renderedGuessCount);
      }
      if (!disposed) renderBoard(state);
      renderedGuesses = signature;
      renderedGuessCount = orderedGuesses.length;
      if (count < boardRows.length && state.status !== "finished") {
        window.WordleInput.setRow(count, input.rowIndex === count && myTurn ? input.letters : [], !myTurn);
      }
    }
    window.WordleInput.setWaiting(!myTurn);
    if (state.status === "finished" && !resultShown) {
      resultShown = true;
      var me = players.find(function (player) { return player.playerId === myId; });
      document.dispatchEvent(new CustomEvent("wordle:gameover", {
        detail: { online: true, outcome: me && me.result, answer: state.answer, guesses: count },
      }));
    }
    return state.status === "waiting" || state.status === "started";
  }

  function describeError(error) {
    if (!api.getBaseUrl()) {
      return "Set Team A's backend URL on the start screen.";
    }
    if (error.status === 401) return "Your login has expired. Sign in again from the start screen.";
    if (error.status === 403) return "This account is not a participant in the requested game.";
    if (error.status === 404) return "Team A could not find this game.";
    return (error && error.message) || "Unable to contact Team A.";
  }

  function schedule(delay) {
    clearTimeout(timer);
    if (!disposed) timer = window.setTimeout(refresh, delay);
  }

  async function refresh(showBusy) {
    if (disposed || inFlight || submitting) return;
    if (!api) {
      heading.textContent = "Online Unavailable";
      setStatus("The Team A API client did not load.", true);
      return;
    }
    if (!api.getBaseUrl()) {
      heading.textContent = "Server Required";
      setStatus("Set Team A's backend URL on the start screen.", true);
      return;
    }
    if (!api.isAuthenticated()) {
      heading.textContent = "Login Required";
      setStatus("Sign in with your Team A account from the start screen.", true);
      return;
    }
    if (!gameIdPattern.test(String(gameId || ""))) {
      heading.textContent = "No Online Game Selected";
      setStatus("Create or resume a Team A game from the start screen.", true);
      return;
    }

    terminalError = false;
    inFlight = true;
    if (showBusy) refreshButton.disabled = true;
    try {
      pendingPoll = api.getGame(gameId);
      var state = await pendingPoll;
      if (disposed || submitting) return;
      var shouldPoll = await renderGame(state);
      if (shouldPoll) schedule(document.hidden ? 10000 : 4000);
    } catch (error) {
      if (disposed || submitting) return;
      latestState = null;
      window.WordleInput.setWaiting(true);
      heading.textContent = "Connection Unavailable";
      setStatus(describeError(error), true);
      if (error.status === 401 || error.status === 403 || error.status === 404) {
        terminalError = true;
      } else {
        schedule(6000);
      }
    } finally {
      pendingPoll = null;
      inFlight = false;
      refreshButton.disabled = submitting;
    }
  }

  window.WordleOnline = {
    submitGuess: async function (word) {
      var session = api.getSession();
      if (disposed || submitting || !latestState || latestState.status !== "started" ||
          !session || latestState.currentTurnId !== session.user_id) return;
      submitting = true;
      window.WordleInput.setWaiting(true);
      clearTimeout(timer);
      refreshButton.disabled = true;
      setStatus("Submitting guess...");
      var failure = null;
      try {
        if (pendingPoll) await pendingPoll.catch(function () {});
        if (disposed || api.getSession()?.user_id !== session.user_id) return;
        await api.submitGuess(gameId, word, latestState.language);
      } catch (error) {
        failure = error;
      } finally {
        submitting = false;
        if (!disposed) {
          await refresh();
          if (failure && latestState && latestState.status === "started") {
            setStatus(failure.message, true);
          }
        }
      }
    },
  };

  refreshButton.addEventListener("click", function () {
    clearTimeout(timer);
    refresh(true);
  });
  document.addEventListener("visibilitychange", function () {
    if (!document.hidden && !disposed && !inFlight) {
      clearTimeout(timer);
      refresh();
    }
  });
  window.addEventListener("pagehide", function () {
    disposed = true;
    clearTimeout(timer);
  });

  window.addEventListener("pageshow", function (event) {
    if (event.persisted) {
      disposed = false;
      refresh();
    }
  });

  if (identifier) identifier.textContent = gameId || "No game selected";
  refresh();
})();
