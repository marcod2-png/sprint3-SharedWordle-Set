//Result dialog.
(function () {
  "use strict";

  var overlay = document.getElementById("game-result");
  var icon = document.getElementById("game-result-icon");
  var title = document.getElementById("game-result-title");
  var message = document.getElementById("game-result-message");
  var answer = document.getElementById("game-result-answer");
  var newGame = document.getElementById("new-game-button");
  var closeButton = document.getElementById("game-result-close");
  var previousFocus = null;
  var GAME_KEY = "shared-wordle-active-game";

  if (!overlay || !icon || !title || !message || !answer || !newGame || !closeButton) return;

  function showResult(event) {
    var detail = event.detail || {};
    var won = detail.outcome === "win";
    var cpuWon = detail.winner === "cpu";
    var guesses = Number(detail.guesses) || 0;

    newGame.textContent = detail.online ? "Main Menu" : "New Game";
    overlay.dataset.result = won ? "win" : "loss";
    icon.textContent = won ? "★" : "☆";
    title.textContent = won
      ? "Congratulations!"
      : cpuWon
        ? "CPU wins!"
        : "Thanks for playing today!";
    message.textContent = won
      ? "You solved it in " + guesses + " " + (guesses === 1 ? "guess" : "guesses") + "."
      : cpuWon
        ? "The CPU solved it in " + guesses + " guesses."
        : "You're out of guesses.";
    if (detail.online && !won) {
      title.textContent = detail.outcome === "draw" ? "Draw!" : "Opponent wins!";
      message.textContent = detail.outcome === "draw" ? "All six guesses were used." : "Your opponent solved the word.";
    }
    answer.textContent = detail.answer ? "The word was " + detail.answer.toUpperCase() + "." : "";
    answer.hidden = !detail.answer;
    previousFocus = document.activeElement;
    overlay.hidden = false;
    document.body.classList.add("game-result-open");
    window.setTimeout(function () {
      newGame.focus();
    }, 0);
  }

  function closeResult() {
    overlay.hidden = true;
    document.body.classList.remove("game-result-open");
    if (previousFocus && typeof previousFocus.focus === "function") {
      previousFocus.focus();
    }
  }

  document.addEventListener("wordle:gameover", showResult);
  closeButton.addEventListener("click", closeResult);
  newGame.addEventListener("click", function () {
    newGame.disabled = true;
    if (document.body.dataset.playMode === "human") {
      window.location.assign("index.html");
      return;
    }
    window.WordleGamePersistenceDisabled = true;
    try {
      localStorage.removeItem(GAME_KEY);
    } catch (error) {
      //Reload without a saved game if storage is unavailable.
    }
    window.location.reload();
  });
})();
