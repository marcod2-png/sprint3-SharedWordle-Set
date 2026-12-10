// Keep the navigation game icon pointed at the player's exact active online game.
(function () {
  "use strict";

  var api = window.WordleApi;
  var links = document.querySelectorAll("[data-game-link]");
  if (!api || !links.length) return;

  var params = new URLSearchParams(window.location.search);
  if (params.get("mode") === "cpu") return;

  var gameId = params.get("game") || api.getSavedGameId();
  var gameIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!gameIdPattern.test(String(gameId || "")) || !api.isAuthenticated()) return;

  function setGameLink(target) {
    links.forEach(function (link) {
      link.href = target;
    });
  }

  var activeGameUrl = "game.html?mode=human&game=" + encodeURIComponent(gameId);
  setGameLink(activeGameUrl);

  api.getGame(gameId).then(function (game) {
    if (game.status !== "waiting" && game.status !== "started") {
      setGameLink("game.html");
    }
  }).catch(function (error) {
    if (error.status === 403 || error.status === 404) {
      api.clearSavedGameId();
      setGameLink("game.html");
    }
  });
})();
