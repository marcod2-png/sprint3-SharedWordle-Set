// Run: node --test tests/api-client.test.js
// No external dependencies or live Supabase credentials are needed.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "..", "javascript", "api-client.js"), "utf8");
const UUID = "11111111-2222-3333-4444-555555555555";
const AUTH = {
  user_id: "player-a",
  username: "alice",
  access_token: "test-token",
  refresh_token: "refresh-token",
  expires_at: 4102444800,
};
const STARTED = {
  game_id: UUID,
  status: "started",
  created_at: "2026-11-25T12:00:00Z",
  ended_at: null,
  language: "eng",
  players: [
    { player_id: "player-a", username: "alice", turn_order: 1, result: null },
    { player_id: "player-b", username: "bob", turn_order: 2, result: null },
  ],
  guesses: [
    { attempt_num: 1, player_id: "player-a", word: "berry", feedback: "gybbb", made_at: "2026-11-25T12:01:00Z" },
  ],
  current_turn: "player-b",
};

function harness(routes = {}) {
  const stored = new Map();
  const calls = [];
  const window = {
    localStorage: {
      getItem: key => stored.has(key) ? stored.get(key) : null,
      setItem: (key, value) => stored.set(key, String(value)),
      removeItem: key => stored.delete(key),
    },
    fetch: async (url, options) => {
      const pathname = url.replace("http://127.0.0.1:5000", "");
      calls.push({ pathname, options });
      const response = routes[pathname];
      if (!response) throw new Error("Mock did not supply " + pathname);
      const status = response.status || 200;
      return {
        ok: status >= 200 && status < 300,
        status,
        text: async () => JSON.stringify(response.body === undefined ? null : response.body),
      };
    },
  };
  vm.runInNewContext(source, { window, Date, Promise, Number, String, Boolean, Error, JSON, encodeURIComponent });
  const api = window.WordleApi;
  api.configure("http://127.0.0.1:5000");
  return { api, calls, stored };
}

test("login stores Team A session, uses bearer authentication for subsequent requests", async () => {
  const h = harness({
    "/users/login": { body: AUTH },
    ["/games/" + UUID]: { body: STARTED },
  });
  const session = await h.api.login({ username: "alice", password: "secret" });
  assert.equal(session.username, "alice");
  assert.equal(h.api.isAuthenticated(), true);
  const state = await h.api.getGame(UUID);
  assert.equal(state.currentPlayer.username, "bob");
  assert.equal(state.guesses[0].feedback, "gybbb");
  assert.equal(h.calls[0].options.headers.Authorization, undefined);
  assert.equal(h.calls[1].options.headers.Authorization, "Bearer test-token");
});

test("create and join use Team A's actual status fields", async () => {
  const h = harness({
    "/users/login": { body: AUTH },
    "/games": { status: 201, body: { game_id: UUID, status: "waiting", language: "eng" } },
    ["/games/" + UUID + "/join"]: { body: { game_id: UUID, status: "started", turn_order: 2 } },
  });
  await h.api.login({ username: "alice", password: "secret" });
  const created = await h.api.createGame();
  assert.equal(created.status, "waiting");
  assert.equal(h.api.getSavedGameId(), UUID);
  const joined = await h.api.joinGame(UUID);
  assert.equal(joined.status, "started");
  assert.equal(joined.turnOrder, 2);
});

test("reconnect gets existing Team A game state without calling join again", async () => {
  const h = harness({
    "/users/login": { body: AUTH },
    "/games": { body: { game_id: UUID, status: "waiting", language: "eng" } },
    ["/games/" + UUID]: { body: STARTED },
  });
  await h.api.login({ username: "alice", password: "secret" });
  await h.api.createGame();
  const state = await h.api.resumeGame();
  assert.equal(state.status, "started");
  assert.equal(h.calls.filter(c => c.pathname.endsWith("/join")).length, 0);
  assert.equal(h.calls.filter(c => c.pathname === "/games/" + UUID).length, 1);
});

test("a missing saved game is cleared and matchmaking can recover an active game", async () => {
  const h = harness({
    "/users/login": { body: AUTH },
    "/games": { body: { game_id: UUID, status: "waiting" } },
    ["/games/" + UUID]: { status: 404, body: { error: "Game not found" } },
    "/games/match": { body: { queued: false, game_id: null } },
  });
  await h.api.login({ username: "alice", password: "secret" });
  await h.api.createGame();
  assert.equal(await h.api.resumeGame(), null);
  assert.equal(h.api.getSavedGameId(), null);
});

test("cancel invitation and signout clear persisted game state", async () => {
  const h = harness({
    "/users/login": { body: AUTH },
    "/games": { body: { game_id: UUID, status: "waiting" } },
    ["/games/" + UUID]: { status: 204 },
  });
  await h.api.login({ username: "alice", password: "secret" });
  await h.api.createGame();
  await h.api.cancelGame(UUID);
  assert.equal(h.api.getSavedGameId(), null);
  await h.api.createGame();
  h.api.clearSession();
  assert.equal(h.api.isAuthenticated(), false);
  assert.equal(h.api.getSavedGameId(), null);
});

test("unauthenticated requests fail before hitting the network", async () => {
  const h = harness();
  await assert.rejects(h.api.getGame(UUID), error => error.status === 401);
  assert.equal(h.calls.length, 0);
});

test("defaults to the deployed Team A URL when no override is saved", () => {
  const stored = new Map();
  const window = {
    localStorage: {
      getItem: key => stored.has(key) ? stored.get(key) : null,
      setItem: (key, value) => stored.set(key, String(value)),
      removeItem: key => stored.delete(key),
    },
    fetch: async () => {
      throw new Error("No network request expected");
    },
  };
  vm.runInNewContext(source, { window, Date, Promise, Number, String, Boolean, Error, JSON, encodeURIComponent });
  assert.equal(window.WordleApi.getBaseUrl(), "https://shared-state-wordle.onrender.com");
});

test("signout invalidates an in-flight login response", async () => {
  const stored = new Map();
  let resolveFetch;
  const fetchPromise = new Promise(resolve => { resolveFetch = resolve; });
  const window = {
    localStorage: {
      getItem: key => stored.has(key) ? stored.get(key) : null,
      setItem: (key, value) => stored.set(key, String(value)),
      removeItem: key => stored.delete(key),
    },
    fetch: () => fetchPromise,
  };
  vm.runInNewContext(source, { window, Date, Promise, Number, String, Boolean, Error, JSON, encodeURIComponent });
  const api = window.WordleApi;
  api.configure("http://127.0.0.1:5000");

  const pendingLogin = api.login({ username: "alice", password: "secret" });
  api.clearSession();
  resolveFetch({
    ok: true,
    status: 200,
    text: async () => JSON.stringify(AUTH),
  });

  await assert.rejects(
    pendingLogin,
    error => error.status === 0 && /superseded/.test(error.message),
  );
  assert.equal(api.isAuthenticated(), false);
});

test("signout prevents a stale game response from restoring a saved game ID", async () => {
  const stored = new Map();
  let resolveFetch;
  const fetchPromise = new Promise(resolve => { resolveFetch = resolve; });
  const window = {
    localStorage: {
      getItem: key => stored.has(key) ? stored.get(key) : null,
      setItem: (key, value) => stored.set(key, String(value)),
      removeItem: key => stored.delete(key),
    },
    fetch: () => fetchPromise,
  };
  vm.runInNewContext(source, { window, Date, Promise, Number, String, Boolean, Error, JSON, encodeURIComponent });
  const api = window.WordleApi;
  api.configure("http://127.0.0.1:5000");
  api.saveSession(AUTH);

  const pendingGame = api.getGame(UUID);
  api.clearSession();
  resolveFetch({
    ok: true,
    status: 200,
    text: async () => JSON.stringify(STARTED),
  });

  await assert.rejects(
    pendingGame,
    error => error.status === 0 && /superseded/.test(error.message),
  );
  assert.equal(api.getSavedGameId(), null);
});

test("changing the server clears the old session and game ID", async () => {
  const h = harness({"/users/login": {body: AUTH}, "/games": {body: {game_id: UUID, status: "waiting"}}});
  await h.api.login({username: "alice", password: "secret"});
  await h.api.createGame();
  h.api.configure("https://different.example");
  assert.equal(h.api.isAuthenticated(), false);
  assert.equal(h.api.getSavedGameId(), null);
});
test("an invalid successful login response is not treated as authenticated", async () => {
  const h = harness({"/users/login": {body: {username: "alice"}}});
  await assert.rejects(h.api.login({username: "alice", password: "secret"}), /Invalid login response/);
  assert.equal(h.api.isAuthenticated(), false);
});


test("signup, language, history and guesses use Team A v1 routes", async () => {
  const h = harness({
    "/users": {status: 201, body: {player_id: "player-a", username: "alice"}},
    "/users/edit/language": {body: {lang_code: "esp"}},
    "/users/history": {body: {player_id: "player-a", games: []}},
    ["/games/" + UUID + "/guess"]: {status: 201, body: {feedback: "GGGGG"}},
  });
  await h.api.register({username: "alice", email: "alice@example.org", password: "password"});
  assert.equal(h.calls[0].options.headers.Authorization, undefined);
  assert.equal(h.api.isAuthenticated(), false);
  h.api.saveSession(AUTH);
  await h.api.setLanguage("es");
  await h.api.getHistory();
  await h.api.submitGuess(UUID, "acuñe", "esp");
  assert.equal(JSON.parse(h.calls[1].options.body).lang_code, "esp");
  assert.equal(h.calls[2].options.method, "POST");
  assert.equal(JSON.parse(h.calls[3].options.body).guess, "acuNe");
  assert.equal(h.calls[3].options.headers.Authorization, "Bearer test-token");
});
test("expired token is refreshed once for concurrent calls, retaining identity and game", async () => {
  const h = harness({
    "/users/refresh": {body: {access_token: "new-token", refresh_token: "new-refresh", expires_at: 4102444800}},
    ["/games/" + UUID]: {body: STARTED},
    "/users/history": {body: {games: []}},
  });
  h.api.saveSession({...AUTH, expires_at: 1});
  assert.equal(h.api.isAuthenticated(), true);
  await Promise.all([h.api.getGame(UUID), h.api.getHistory()]);
  assert.equal(h.calls.filter(c => c.pathname === "/users/refresh").length, 1);
  assert.equal(h.calls[0].options.headers.Authorization, undefined);
  assert.equal(JSON.parse(h.calls[0].options.body).refresh_token, "refresh-token");
  assert.equal(h.calls[1].options.headers.Authorization, "Bearer new-token");
  assert.equal(h.api.getSession().user_id, "player-a");
  assert.equal(h.api.getSavedGameId(), UUID);
});
test("invalid refresh clears the expired session", async () => {
  const h = harness({"/users/refresh": {status: 401, body: {error: "Invalid refresh token"}}});
  h.api.saveSession({...AUTH, expires_at: 1});
  await assert.rejects(h.api.getHistory(), error => error.status === 401);
  assert.equal(h.api.getSession(), null);
  assert.equal(h.api.isAuthenticated(), false);
});
test("Spanish game state converts wire accents for the existing renderer", () => {
  const h = harness();
  const state = h.api.normalizeGame({...STARTED, language: "esp",
    guesses: [{attempt_num: 1, word: "acuNe", feedback: "GBBBG"}], answer: "aviOn"});
  assert.equal(state.guesses[0].word, "acuñe");
  assert.equal(state.answer, "avión");
});
