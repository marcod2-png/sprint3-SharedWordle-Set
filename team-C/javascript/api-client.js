//Team A API client. Team C communicates only with Team A; Team A owns Team B integration.
(function (global) {
  "use strict";

  var BASE_URL_KEY = "shared-wordle-api-base-url";
  var SESSION_KEY = "shared-wordle-api-session";
  var GAME_ID_KEY = "shared-wordle-api-game-id";
  var DEFAULT_BASE_URL = "https://shared-state-wordle.onrender.com";
  var stateRevision = 0;
  var refreshing = null;

  function ApiError(message, status, body) {
    this.name = "ApiError";
    this.message = message;
    this.status = status;
    this.body = body;
  }
  ApiError.prototype = Object.create(Error.prototype);

  function storageGet(key) {
    try {
      return global.localStorage.getItem(key);
    } catch (error) {
      return null;
    }
  }

  function storageSet(key, value) {
    try {
      global.localStorage.setItem(key, value);
    } catch (error) {
      //Keep working for this page when storage is unavailable.
    }
  }

  function storageRemove(key) {
    try {
      global.localStorage.removeItem(key);
    } catch (error) {
      //Keep working for this page when storage is unavailable.
    }
  }

  function configure(baseUrl) {
    var normalized = String(baseUrl || "").trim().replace(/\/+$/, "");
    if (!normalized) normalized = DEFAULT_BASE_URL;
    if (normalized && !/^https?:\/\/[^/]+/i.test(normalized)) {
      throw new ApiError("API base URL must use HTTP or HTTPS.", 0, null);
    }
    if (normalized !== getBaseUrl()) {
      clearSession();
      storageSet("triggered", "false");
    }
    storageSet(BASE_URL_KEY, normalized);
    return normalized;
  }

  function getBaseUrl() {
    return storageGet(BASE_URL_KEY) || DEFAULT_BASE_URL;
  }

  function getSession() {
    try {
      return JSON.parse(storageGet(SESSION_KEY)) || null;
    } catch (error) {
      return null;
    }
  }

  function getSavedGameId() {
    return storageGet(GAME_ID_KEY);
  }

  function rememberGameId(gameId) {
    if (gameId) storageSet(GAME_ID_KEY, String(gameId));
    return gameId;
  }

  function clearSavedGameId() {
    storageRemove(GAME_ID_KEY);
  }

  function saveSession(session) {
    if (!session || !session.user_id || !session.access_token) {
      throw new ApiError("Invalid login response from Team A.", 0, null);
    }
    var previous = getSession();
    if (previous && previous.user_id !== session.user_id) {
      stateRevision += 1;
      clearSavedGameId();
    }
    var saved = {
      user_id: session.user_id,
      username: session.username,
      access_token: session.access_token,
      refresh_token: session.refresh_token,
      expires_at: session.expires_at,
    };
    storageSet(SESSION_KEY, JSON.stringify(saved));
    return saved;
  }

  function clearSession() {
    stateRevision += 1;
    storageRemove(SESSION_KEY);
    clearSavedGameId();
  }

  function sessionExpiration(session) {
    if (!session || session.expires_at === undefined || session.expires_at === null) {
      return null;
    }

    var value = session.expires_at;
    var numeric = Number(value);
    if (value !== "" && !Number.isNaN(numeric)) {
      return numeric < 1000000000000 ? numeric * 1000 : numeric;
    }

    var parsed = Date.parse(value);
    return Number.isNaN(parsed) ? null : parsed;
  }

  function isSessionExpired(session) {
    var expiration = sessionExpiration(session);
    return expiration !== null && Date.now() >= expiration;
  }

  function isAuthenticated() {
    var session = getSession();
    return Boolean(session && session.access_token && (!isSessionExpired(session) || session.refresh_token));
  }

  function refreshSession(session) {
    var revision = stateRevision;
    if (!session || !session.refresh_token) {
      return Promise.reject(new ApiError("Authentication session expired.", 401, null));
    }
    if (refreshing && refreshing.revision === revision &&
        refreshing.token === session.refresh_token) return refreshing.promise;
    var entry = { revision: revision, token: session.refresh_token };
    refreshing = entry;
    entry.promise = request("/users/refresh", {
      method: "POST", auth: false, body: { refresh_token: session.refresh_token },
    }).then(function (tokens) {
      var current = getSession();
      if (revision !== stateRevision || !current || current.refresh_token !== session.refresh_token) {
        throw new ApiError("The refresh was superseded by a session change.", 0, null);
      }
      if (!tokens || !tokens.access_token || !tokens.refresh_token ||
          tokens.expires_at == null || isSessionExpired(tokens)) {
        throw new ApiError("Invalid refresh response from Team A.", 401, null);
      }
      return saveSession(Object.assign({}, current, tokens));
    }).catch(function (error) {
      var current = getSession();
      if (error.status === 401 && revision === stateRevision &&
          current && current.refresh_token === session.refresh_token) {
        clearSession();
        storageSet("triggered", "false");
      }
      throw error;
    }).finally(function () {
      if (refreshing === entry) refreshing = null;
    });
    return entry.promise;
  }

  function request(path, options) {
    var requestOptions = options || {};
    var baseUrl = getBaseUrl();
    var session = getSession();
    var requestRevision = stateRevision;
    var headers = { Accept: "application/json" };
    var body = requestOptions.body;

    if (!baseUrl) {
      return Promise.reject(new ApiError("API base URL is not configured.", 0, null));
    }
    if (!/^https?:\/\/[^/]+/i.test(baseUrl)) {
      return Promise.reject(new ApiError("API base URL must use HTTP or HTTPS.", 0, null));
    }

    if (requestOptions.auth !== false) {
      if (!session || !session.access_token) {
        return Promise.reject(new ApiError("Authentication required.", 401, null));
      }
      if (isSessionExpired(session)) {
        if (requestOptions.retried) return Promise.reject(new ApiError("Authentication session expired.", 401, null));
        return refreshSession(session).then(function () {
          return request(path, Object.assign({}, requestOptions, { retried: true }));
        });
      }
      headers.Authorization = "Bearer " + session.access_token;
    }
    if (body !== undefined) {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(body);
    }

    var networkRequest;
    try {
      networkRequest = global.fetch(baseUrl + path, {
        method: requestOptions.method || "GET",
        headers: headers,
        body: body,
      });
    } catch (error) {
      return Promise.reject(new ApiError("Unable to reach the API.", 0, null));
    }

    return networkRequest.catch(function () {
      if (requestRevision !== stateRevision) {
        throw new ApiError("The request was superseded by a session change.", 0, null);
      }
      throw new ApiError("Unable to reach the API.", 0, null);
    }).then(function (response) {
      if (requestRevision !== stateRevision) {
        throw new ApiError("The request was superseded by a session change.", 0, null);
      }
      if (response.status === 204) return null;

      return response.text().then(function (text) {
        if (requestRevision !== stateRevision) {
          throw new ApiError("The request was superseded by a session change.", 0, null);
        }
        var data = text;
        try {
          data = text ? JSON.parse(text) : null;
        } catch (error) {
          //Return non-JSON responses as text.
        }
        if (response.status === 401 && requestOptions.auth !== false &&
            !requestOptions.retried && session.refresh_token) {
          var current = getSession();
          if (!current || current.user_id !== session.user_id) {
            throw new ApiError("The request was superseded by a session change.", 0, null);
          }
          var refreshed = current.access_token !== session.access_token
            ? Promise.resolve(current) : refreshSession(current);
          return refreshed.then(function () {
            return request(path, Object.assign({}, requestOptions, { retried: true }));
          });
        }
        if (!response.ok) {
          throw new ApiError(
            (data && (data.error || data.message)) || "API request failed.",
            response.status,
            data,
          );
        }
        return data;
      });
    });
  }

  // Team A represents Spanish accents as uppercase ASCII on the wire.
  var spanishAccents = { A: "á", E: "é", I: "í", O: "ó", U: "ú", N: "ñ" };
  function isSpanish(language) {
    return /^(es|esp|spanish)$/i.test(String(language || ""));
  }
  function decodeWord(word, language) {
    return isSpanish(language) && typeof word === "string"
      ? word.replace(/[AEIOUN]/g, function (letter) { return spanishAccents[letter]; })
      : word;
  }
  function encodeGuess(word, language) {
    word = String(word).normalize("NFC").toLowerCase();
    if (!isSpanish(language)) return word;
    return word.replace(/[áéíóúñü]/g, function (letter) {
      return ({ "á": "A", "é": "E", "í": "I", "ó": "O", "ú": "U", "ñ": "N", "ü": "U" })[letter];
    });
  }

  function normalizeGame(game) {
    if (!game) return null;

    var rawPlayers = (game.players || []).slice().sort(function (left, right) {
      return left.turn_order - right.turn_order;
    });
    var players = rawPlayers.map(function (player) {
      return {
        playerId: player.player_id,
        username: player.username,
        turnOrder: player.turn_order,
        result: player.result,
      };
    });
    var currentPlayer = players.find(function (player) {
      return player.playerId === game.current_turn;
    }) || null;

    return {
      gameId: game.game_id,
      status: game.status,
      createdAt: game.created_at,
      endedAt: game.ended_at || null,
      language: game.language,
      players: players,
      currentTurnId: game.current_turn,
      currentPlayer: currentPlayer,
      guesses: (game.guesses || []).map(function (guess) {
        return {
          attemptNumber: guess.attempt_num,
          playerId: guess.player_id,
          word: decodeWord(guess.word, game.language),
          feedback: guess.feedback,
          madeAt: guess.made_at,
        };
      }),
      answer: decodeWord(game.answer || null, game.language),
      raw: game,
    };
  }

  function login(credentials) {
    return request("/users/login", {
      method: "POST",
      auth: false,
      body: credentials,
    }).then(saveSession);
  }

  function register(credentials) {
    return request("/users", { method: "POST", auth: false, body: credentials });
  }
  function setLanguage(language) {
    return request("/users/edit/language", {
      method: "POST", body: { lang_code: isSpanish(language) ? "esp" : "eng" },
    });
  }
  function getHistory() {
    return request("/users/history", { method: "POST" });
  }
  function submitGuess(gameId, word, language) {
    return request("/games/" + encodeURIComponent(gameId) + "/guess", {
      method: "POST", body: { guess: encodeGuess(word, language) },
    });
  }

  function createGame(payload) {
    return request("/games", {
      method: "POST",
      body: payload,
    }).then(function (game) {
      rememberGameId(game.game_id);
      return {
        gameId: game.game_id,
        status: game.status || game.game_status,
        language: game.language,
        raw: game,
      };
    });
  }

  function getGame(gameId) {
    return request("/games/" + encodeURIComponent(gameId)).then(normalizeGame).then(function (game) {
      rememberGameId(game.gameId);
      return game;
    });
  }

  function joinGame(gameId, payload) {
    return request("/games/" + encodeURIComponent(gameId) + "/join", {
      method: "POST",
      body: payload,
    }).then(function (game) {
      rememberGameId(game.game_id);
      return {
        gameId: game.game_id,
        status: game.status || game.game_status,
        turnOrder: game.turn_order,
        raw: game,
      };
    });
  }

  function cancelGame(gameId) {
    return request("/games/" + encodeURIComponent(gameId), { method: "DELETE" }).then(function (result) {
      if (getSavedGameId() === String(gameId)) clearSavedGameId();
      return result;
    });
  }

  function rememberMatch(result) {
    if (result && result.game_id) rememberGameId(result.game_id);
    return result;
  }

  function joinMatchmaking() {
    return request("/games/match", { method: "POST" }).then(rememberMatch);
  }

  function getMatchmaking() {
    return request("/games/match").then(rememberMatch);
  }

  function leaveMatchmaking() {
    return request("/games/match", { method: "DELETE" });
  }

  // Reconnect only to an existing Team A game. Do not call /join again:
  // Team A rejects joining a game that has already started.
  function resumeGame() {
    function findStartedMatch() {
      return getMatchmaking().then(function (result) {
        return result && result.game_id ? getGame(result.game_id) : null;
      });
    }

    var gameId = getSavedGameId();
    if (!gameId) return findStartedMatch();
    return getGame(gameId).then(function (game) {
      if (game.status === "waiting" || game.status === "started") return game;
      clearSavedGameId();
      return findStartedMatch();
    }).catch(function (error) {
      if (error.status !== 403 && error.status !== 404) throw error;
      clearSavedGameId();
      return findStartedMatch();
    });
  }

  global.WordleApi = {
    ApiError: ApiError,
    cancelGame: cancelGame,
    clearSession: clearSession,
    clearSavedGameId: clearSavedGameId,
    configure: configure,
    createGame: createGame,
    getBaseUrl: getBaseUrl,
    getGame: getGame,
    getHistory: getHistory,
    getMatchmaking: getMatchmaking,
    getSession: getSession,
    getSavedGameId: getSavedGameId,
    isAuthenticated: isAuthenticated,
    isSessionExpired: isSessionExpired,
    joinGame: joinGame,
    joinMatchmaking: joinMatchmaking,
    leaveMatchmaking: leaveMatchmaking,
    login: login,
    normalizeGame: normalizeGame,
    request: request,
    register: register,
    setLanguage: setLanguage,
    submitGuess: submitGuess,
    isSpanish: isSpanish,
    resumeGame: resumeGame,
    saveSession: saveSession,
  };
})(window);
