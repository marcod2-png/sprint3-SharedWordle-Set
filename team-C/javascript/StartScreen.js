//Create variables for popup
const container = document.querySelector('.container');
const popup = document.querySelector('.popup');
const playButton = document.getElementById('playButton');
const returnToGameButton = document.getElementById('returnToGameButton');
const exitButton = document.getElementById('exitButton');
const popupTitle = document.getElementById("language-popup-title");
const popupDescription = document.getElementById("language-popup-description");

const playChoices = [...document.querySelectorAll(".choiceButton")];
const inviteControls = document.getElementById("invite-controls");
const inviteId = document.getElementById("invite-id");
const inviteStatus = document.getElementById("invite-status");
const onlineControls = document.getElementById("online-controls");
const onlineStatus = document.getElementById("online-status");
const cancelMatchButton = document.getElementById("cancelMatchButton");

const loginButton = document.getElementById('loginButton');
const signupButton = document.getElementById('signupButton');
const loginPopup = document.querySelector('.loginPopup');
const signupPopup = document.querySelector('.signupPopup');

const serverForm = document.getElementById("serverForm");
const apiBaseUrl = document.getElementById("apiBaseUrl");
const serverStatus = document.getElementById("serverStatus");

const accountStatus = document.getElementById("accountStatus");
const signOutStart = document.getElementById("signOutStart");
const exitLogin = document.getElementById('exitLogin');
const exitSignup = document.getElementById('exitSignup');

const GAME_KEY = "shared-wordle-active-game";
const GAME_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const POLL_INTERVAL_MS = 3000;

const finalLogin = document.getElementById('submit');
const username = document.getElementById('username');
const password = document.getElementById('password');

const finalSignup = document.getElementById('signupSubmit');
const signupUsername = document.getElementById('signupUsername');
const signupPassword = document.getElementById('signupPassword');
const signupEmail = document.getElementById('signupEmail');

let selectedLanguage = null;
let selectedMode = null;
let pendingOnlineAction = null;
let pendingOnlineLanguage = null;
let queueActive = false;
let queueTimer = null;
let queueGeneration = 0;
let inviteTimer = null;
let inviteGeneration = 0;
let panelGeneration = 0;
let returnGameGeneration = 0;

function clearSavedGame() {
    try {
        localStorage.removeItem(GAME_KEY);
    } catch (error) {
        //The start screen should still load if storage is unavailable.
    }
}

clearSavedGame();
window.addEventListener("pageshow", clearSavedGame);

function rememberChoice(key, value) {
    try {
        localStorage.setItem(key, value);
    } catch (error) {
        //The query string still works if storage is unavailable.
    }
}

function apiErrorMessage(error) {
    if (!WordleApi.getBaseUrl()) {
        return "Set Team A's backend URL under Server settings first.";
    }
    if (error && error.status === 401) {
        return "Your login expired. Please sign in again.";
    }
    if (error && error.status === 403) {
        return "This account is not a participant in that game.";
    }
    if (error && error.status === 404) {
        return "Team A could not find that game or account.";
    }
    if (error && error.status === 409) {
        return error.message || "You are already in an active game.";
    }
    if (error && error.status === 0) {
        return "Could not reach Team A. Check the server URL and CORS settings.";
    }
    return (error && error.message) || "Unable to contact Team A.";
}

function updateAccountStatus() {
    const session = WordleApi.getSession();
    const signedIn = WordleApi.isAuthenticated();
    accountStatus.textContent = signedIn
        ? "Signed in as " + (session.username || "player")
        : "Not signed in";
    signOutStart.hidden = !session;
}

async function refreshReturnToGame() {
    const generation = ++returnGameGeneration;
    returnToGameButton.hidden = true;
    returnToGameButton.removeAttribute("data-game-id");

    if (!WordleApi.isAuthenticated()) return;
    const requestedGameId = new URLSearchParams(window.location.search).get("returnGame");
    const gameId = requestedGameId || WordleApi.getSavedGameId();
    if (!GAME_ID_PATTERN.test(String(gameId || ""))) return;

    try {
        const game = await WordleApi.getGame(gameId);
        if (generation !== returnGameGeneration || !game) return;
        if (game.status !== "waiting" && game.status !== "started") return;
        returnToGameButton.dataset.gameId = game.gameId;
        returnToGameButton.hidden = false;
    } catch (error) {
        if (error.status === 403 || error.status === 404) {
            WordleApi.clearSavedGameId();
        }
        // Hide the button when the active game cannot be verified.
    }
}

function goToOnlineGame(gameId) {
    if (!GAME_ID_PATTERN.test(String(gameId || ""))) {
        onlineStatus.textContent = "Team A returned an invalid game ID.";
        return;
    }
    window.location.assign("game.html?mode=human&game=" + encodeURIComponent(gameId));
}

function stopQueuePolling() {
    clearTimeout(queueTimer);
    queueTimer = null;
    queueGeneration += 1;
}

function stopInvitePolling() {
    clearTimeout(inviteTimer);
    inviteTimer = null;
    inviteGeneration += 1;
}

function resetToLanguageStep() {
    selectedLanguage = null;
    selectedMode = null;
    inviteControls.hidden = true;
    onlineControls.hidden = true;
    cancelMatchButton.hidden = true;
    playChoices[0].hidden = false;
    playChoices[1].hidden = false;
    popupTitle.textContent = "Language Selector";
    popupDescription.textContent = "Please Select Your Preferred Game Language";
    playChoices[0].textContent = "English";
    playChoices[1].textContent = "Spanish";
    playChoices[2].textContent = "";
    playChoices[2].hidden = true;
    playChoices[0].dataset.language = "en";
    playChoices[1].dataset.language = "es";
    playChoices.forEach((choice) => {
        delete choice.dataset.mode;
        delete choice.dataset.difficulty;
    });
    playChoices.forEach((choice) => { choice.href = "#"; });
}

//Allow popup to appear
const toggle = () => {
    container.classList.toggle('active');
    popup.classList.toggle('active');
};

function openSelector() {
    panelGeneration += 1;
    resetToLanguageStep();
    if (!container.classList.contains("active")) toggle();
}

function openLogin() {
    panelGeneration += 1;
    if (!container.classList.contains("active")){
        container.classList.toggle('active');
        loginPopup.classList.toggle('active');
    };
}

function openSignup() {
    panelGeneration += 1;
    if (!container.classList.contains("active")){
        container.classList.toggle('active');
        signupPopup.classList.toggle('active');
    };
}

function closeLogin() {
    panelGeneration += 1;
    if (container.classList.contains("active")){
        container.classList.toggle('active');
        loginPopup.classList.toggle('active');
    };
}

function closeSignup() {
    panelGeneration += 1;
    if (container.classList.contains("active")){
        container.classList.toggle('active');
        signupPopup.classList.toggle('active');
    };
}

function closeSelector() {
    panelGeneration += 1;
    stopQueuePolling();
    stopInvitePolling();
    if (container.classList.contains("active")) toggle();
}

function showPlayTypeStep(language) {
    selectedLanguage = language;
    selectedMode = null;
    popupTitle.textContent = "Type of Play";
    popupDescription.textContent = "Select Your Play of Game";
    playChoices[0].textContent = "Human";
    playChoices[1].textContent = "CPU";
    playChoices[2].textContent = "Invite a Friend";
    playChoices[2].hidden = false;
    playChoices[2].dataset.mode = "invite";
    delete playChoices[0].dataset.language;
    delete playChoices[1].dataset.language;
    delete playChoices[2].dataset.language;
    playChoices[0].dataset.mode = "human";
    playChoices[1].dataset.mode = "cpu";
    delete playChoices[0].dataset.difficulty;
    delete playChoices[1].dataset.difficulty;
    delete playChoices[2].dataset.difficulty;
    playChoices[0].href = `game.html?lang=${selectedLanguage}&mode=human`;
    playChoices[1].href = `game.html?lang=${selectedLanguage}&mode=cpu`;
    playChoices[2].href = "#";
}

function showDifficultyStep() {
    selectedMode = "cpu";
    popupTitle.textContent = "Difficulty";
    popupDescription.textContent = "Select Your Preferred Difficulty";
    const difficulties = ["easy", "medium", "hard"];

    playChoices.forEach((choice, index) => {
        choice.textContent = difficulties[index].charAt(0).toUpperCase() + difficulties[index].slice(1);
        choice.hidden = false;
        delete choice.dataset.language;
        delete choice.dataset.mode;
        choice.dataset.difficulty = difficulties[index];
        choice.href = `game.html?lang=${selectedLanguage}&mode=cpu&difficulty=${difficulties[index]}`;
    });
}

function showInviteStep() {
    stopQueuePolling();
    stopInvitePolling();
    popupTitle.textContent = "Invite a Friend";
    popupDescription.textContent = "Online games use your Team A account's language.";
    playChoices.forEach(choice => { choice.hidden = true; });
    onlineControls.hidden = true;
    const savedGameId = WordleApi.getSavedGameId() || "";
    inviteId.value = savedGameId;
    inviteStatus.textContent = savedGameId
        ? "Checking your saved game..."
        : "Create an invitation or paste a friend's game ID.";
    inviteControls.hidden = false;
    if (GAME_ID_PATTERN.test(savedGameId)) {
        scheduleInvitePoll(savedGameId, inviteGeneration);
    }
}

function showQueueState(active) {
    queueActive = active;
    cancelMatchButton.hidden = !active;
    document.querySelectorAll("[data-online]").forEach(button => {
        button.disabled = active && button.dataset.online === "match";
    });
}

function scheduleQueuePoll(generation) {
    clearTimeout(queueTimer);
    queueTimer = setTimeout(function () {
        pollMatchmaking(generation);
    }, POLL_INTERVAL_MS);
}

async function pollMatchmaking(generation) {
    if (!queueActive || generation !== queueGeneration) return;
    try {
        const result = await WordleApi.getMatchmaking();
        if (!queueActive || generation !== queueGeneration) return;
        if (result && result.game_id) {
            showQueueState(false);
            stopQueuePolling();
            goToOnlineGame(result.game_id);
            return;
        }
        if (!result || !result.queued) {
            showQueueState(false);
            onlineStatus.textContent = "Matchmaking ended without a game. Try again.";
            return;
        }
        scheduleQueuePoll(generation);
    } catch (error) {
        if (!queueActive || generation !== queueGeneration) return;
        onlineStatus.textContent = apiErrorMessage(error) + " Retrying...";
        if (error.status === 401 || error.status === 403 || error.status === 404) {
            showQueueState(false);
            onlineStatus.textContent = apiErrorMessage(error);
        } else {
            scheduleQueuePoll(generation);
        }
    }
}

async function restoreQueueState() {
    if (!WordleApi.isAuthenticated()) return;
    const generation = ++queueGeneration;
    onlineStatus.textContent = "Checking for an active or queued game...";
    try {
        const result = await WordleApi.getMatchmaking();
        if (generation !== queueGeneration || onlineControls.hidden) return;
        if (result && result.game_id) {
            showQueueState(false);
            onlineStatus.textContent = "You have an active game. Select Resume Game.";
            return;
        }
        if (result && result.queued) {
            showQueueState(true);
            onlineStatus.textContent = "You are still in matchmaking.";
            scheduleQueuePoll(generation);
            return;
        }
        showQueueState(false);
        onlineStatus.textContent = "Find an opponent or resume an active game.";
    } catch (error) {
        if (generation === queueGeneration) {
            onlineStatus.textContent = apiErrorMessage(error);
        }
    }
}

function showOnlineStep() {
    popupTitle.textContent = "Online Play";
    popupDescription.textContent = "Use your Team A account to find or resume a game.";
    playChoices.forEach(choice => { choice.hidden = true; });
    inviteControls.hidden = true;
    onlineControls.hidden = false;
    restoreQueueState();
}

function scheduleInvitePoll(gameId, generation) {
    clearTimeout(inviteTimer);
    inviteTimer = setTimeout(function () {
        pollInvite(gameId, generation);
    }, POLL_INTERVAL_MS);
}

async function pollInvite(gameId, generation) {
    if (generation !== inviteGeneration) return;
    try {
        const game = await WordleApi.getGame(gameId);
        if (generation !== inviteGeneration) return;
        if (game.status === "waiting") {
            inviteStatus.textContent = "Waiting for a friend. Share the invitation ID.";
            scheduleInvitePoll(gameId, generation);
            return;
        }
        if (game.status === "started") {
            inviteStatus.textContent = "Both players joined. Opening the game...";
            goToOnlineGame(game.gameId);
            return;
        }
        inviteStatus.textContent = "Game status: " + game.status;
    } catch (error) {
        if (generation === inviteGeneration) {
            inviteStatus.textContent = apiErrorMessage(error);
            if (error.status !== 401 && error.status !== 403 && error.status !== 404) {
                scheduleInvitePoll(gameId, generation);
            }
        }
    }
}

function handleInviteGame(game) {
    stopInvitePolling();
    inviteId.value = game.gameId;
    if (game.status === "started") {
        inviteStatus.textContent = "Both players joined. Opening the game...";
        goToOnlineGame(game.gameId);
        return;
    }
    if (game.status === "waiting") {
        inviteStatus.textContent = "Waiting for a friend. Share the invitation ID.";
        scheduleInvitePoll(game.gameId, inviteGeneration);
        return;
    }
    inviteStatus.textContent = "Game status: " + game.status;
}

playChoices.forEach((choice) => {
    choice.addEventListener("click", (event) => {
        if (choice.dataset.language) {
            event.preventDefault();
            rememberChoice("shared-wordle-language", choice.dataset.language);
            showPlayTypeStep(choice.dataset.language);
            return;
        }

        if (choice.dataset.mode === "invite") {
            event.preventDefault();
            if (!WordleApi.isAuthenticated()) {
                pendingOnlineAction = "invite";
                pendingOnlineLanguage = selectedLanguage;
                closeSelector();
                openLogin();
                document.getElementById("warning").textContent = "Log in to create or join an invitation.";
                return;
            }
            showInviteStep();
            return;
        }

        if (choice.dataset.mode === "human") {
            event.preventDefault();
            rememberChoice("shared-wordle-language", selectedLanguage);
            rememberChoice("shared-wordle-mode", "human");
            if (!WordleApi.isAuthenticated()) {
                pendingOnlineAction = "online";
                pendingOnlineLanguage = selectedLanguage;
                closeSelector();
                openLogin();
                document.getElementById("warning").textContent = "Log in to play online.";
                return;
            }
            showOnlineStep();
            return;
        }

        if (selectedLanguage && choice.dataset.mode) {
            rememberChoice("shared-wordle-language", selectedLanguage);
            rememberChoice("shared-wordle-mode", choice.dataset.mode);
            if (choice.dataset.mode === "cpu") {
                event.preventDefault();
                showDifficultyStep();
                return;
            }
        }

        if (selectedLanguage && selectedMode && choice.dataset.difficulty) {
            rememberChoice("shared-wordle-language", selectedLanguage);
            rememberChoice("shared-wordle-mode", selectedMode);
            rememberChoice("shared-wordle-difficulty", choice.dataset.difficulty);
        }
    });
});

// Use Team A's existing invite endpoints; keep local gameplay separate.
inviteControls.addEventListener("click", async (event) => {
    const button = event.target.closest("[data-invite]");
    if (!button || inviteControls.disabled) return;
    if (!WordleApi.isAuthenticated()) {
        inviteStatus.textContent = "Please log in again.";
        return;
    }
    const action = button.dataset.invite;
    const id = inviteId.value.trim();
    if (action !== "create" && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
        inviteStatus.textContent = "Enter a valid invitation ID.";
        return;
    }
    inviteControls.disabled = true;
    const requestGeneration = panelGeneration;
    inviteStatus.textContent = "Contacting Team A...";
    try {
        if (action === "cancel") {
            await WordleApi.cancelGame(id);
            if (requestGeneration !== panelGeneration) return;
            stopInvitePolling();
            inviteId.value = "";
            inviteStatus.textContent = "Invitation cancelled.";
        } else {
            if (action === "create") {
                await WordleApi.setLanguage(selectedLanguage || localStorage.getItem("shared-wordle-language") || "en");
                if (requestGeneration !== panelGeneration) return;
            }
            const game = await (action === "create" ? WordleApi.createGame() :
                action === "join" ? WordleApi.joinGame(id) : WordleApi.getGame(id));
            if (requestGeneration !== panelGeneration) return;
            handleInviteGame(game);
        }
    } catch (error) {
        inviteStatus.textContent = apiErrorMessage(error);
    } finally {
        inviteControls.disabled = false;
    }
});

onlineControls.addEventListener("click", async (event) => {
    const button = event.target.closest("[data-online]");
    if (!button || button.disabled || !WordleApi.isAuthenticated()) return;
    button.disabled = true;
    const requestGeneration = panelGeneration;
    const matchGeneration = button.dataset.online === "match" ? ++queueGeneration : null;
    onlineStatus.textContent = "Contacting Team A...";
    try {
        if (button.dataset.online === "match") {
            await WordleApi.setLanguage(selectedLanguage || localStorage.getItem("shared-wordle-language") || "en");
            if (requestGeneration !== panelGeneration || matchGeneration !== queueGeneration) return;
            const result = await WordleApi.joinMatchmaking();
            if (requestGeneration !== panelGeneration || matchGeneration !== queueGeneration) return;
            if (result && result.game_id) {
                showQueueState(false);
                stopQueuePolling();
                goToOnlineGame(result.game_id);
            } else if (result && result.queued) {
                showQueueState(true);
                onlineStatus.textContent = "Waiting for an opponent...";
                scheduleQueuePoll(matchGeneration);
            } else {
                onlineStatus.textContent = "Team A returned an unexpected matchmaking response.";
            }
        } else if (button.dataset.online === "resume") {
            const game = await WordleApi.resumeGame();
            if (requestGeneration !== panelGeneration) return;
            if (game && (game.status === "waiting" || game.status === "started")) {
                goToOnlineGame(game.gameId);
            } else {
                onlineStatus.textContent = "No unfinished game was found.";
            }
        }
    } catch (error) {
        onlineStatus.textContent = apiErrorMessage(error);
    } finally {
        button.disabled = queueActive && button.dataset.online === "match";
    }
});

cancelMatchButton.addEventListener("click", async () => {
    if (!queueActive) return;
    queueGeneration += 1;
    clearTimeout(queueTimer);
    queueTimer = null;
    queueActive = false;
    cancelMatchButton.hidden = true;
    document.querySelectorAll("[data-online]").forEach(button => { button.disabled = false; });
    onlineStatus.textContent = "Leaving matchmaking...";
    try {
        await WordleApi.leaveMatchmaking();
        onlineStatus.textContent = "Matchmaking cancelled.";
    } catch (error) {
        onlineStatus.textContent = apiErrorMessage(error);
    }
});

//Create variables to display date
const months = ["January","February","March","April","May","June","July","August","September","October","November","December"];
const today = new Date();
const year = today.getFullYear();
const day = today.getDate();

//Convert month number to month title
let monthName = months[today.getMonth()];

//Format entire date
const formattedDate = monthName + ' ' + day + ', ' + year;

//Add a function that only triggers the login button when both fields are filled
async function login(event) {
    //Prevent the values in the text input to disappear when clicking the button
    event.preventDefault();
    document.getElementById("warning").innerHTML = "";

    if (username.value.trim() != '' && password.value.trim() != '') {

        if (finalLogin.disabled) return;
        finalLogin.disabled = true;
        const requestGeneration = panelGeneration;
        try {
            await WordleApi.login({ username: username.value.trim(), password: password.value });
        } catch (error) {
            document.getElementById("warning").textContent = error.message;
            document.getElementById("success").textContent = "";
            return;
        } finally {
            finalLogin.disabled = false;
        }

        username.value = "";
        password.value = "";

        localStorage.setItem('triggered', 'true');
        updateAccountStatus();
        refreshReturnToGame();
        if (requestGeneration !== panelGeneration) return;

        loginPopup.classList.remove('active');
        container.classList.remove('active');

        document.getElementById("success").innerHTML = "Successfully logged in";

        const nextAction = pendingOnlineAction;
        const nextLanguage = pendingOnlineLanguage;
        pendingOnlineAction = null;
        pendingOnlineLanguage = null;
        if (nextAction) {
            openSelector();
            selectedLanguage = nextLanguage;
            if (nextAction === "online") showOnlineStep();
            else if (nextAction === "invite") showInviteStep();
        }
    }
    else {
        document.getElementById("warning").innerHTML = "Please enter a valid username and password";
        document.getElementById("success").innerHTML = "";
        localStorage.setItem('triggered', WordleApi.isAuthenticated() ? 'true' : 'false');
        return;
    }
}

//Add a function that only triggers the login button when both fields are filled
async function signup(event) {
    //Prevent the values in the text input to disappear when clicking the button
    event.preventDefault();
    document.getElementById("signupWarning").innerHTML = "";

    if (signupUsername.value.trim() != '' && signupPassword.value.trim() != '') {
        if (!signupEmail.value.trim()) {
            document.getElementById("signupWarning").textContent = "Please enter your email.";
            return;
        }
        if (finalSignup.disabled) return;
        finalSignup.disabled = true;
        const credentials = { username: signupUsername.value.trim(), password: signupPassword.value };
        const generation = panelGeneration;
        try {
            await WordleApi.register({ ...credentials, email: signupEmail.value.trim(),
                lang_code: WordleApi.isSpanish(localStorage.getItem("shared-wordle-language")) ? "esp" : "eng" });
            if (generation !== panelGeneration) return;
            signupUsername.value = signupEmail.value = signupPassword.value = "";
            closeSignup();
            openLogin();
            username.value = credentials.username;
            password.value = credentials.password;
            await login(event);
        } catch (error) {
            if (generation === panelGeneration) document.getElementById("signupWarning").textContent = error.message;
        } finally {
            finalSignup.disabled = false;
        }
    }
    else {
        document.getElementById("signupWarning").innerHTML = "Please enter a valid username/email and password";
        document.getElementById("success").innerHTML = "";
        localStorage.setItem('triggered', WordleApi.isAuthenticated() ? 'true' : 'false');
        return;
    }
}

//Bring date to html
document.getElementById("currentDate").innerHTML = formattedDate;

//Let button presses function
playButton.addEventListener('click', openSelector);
exitButton.addEventListener('click', closeSelector);

loginButton.addEventListener('click', openLogin);
exitLogin.addEventListener('click', closeLogin);

signupButton.addEventListener('click', openSignup);
exitSignup.addEventListener('click', closeSignup);

returnToGameButton.addEventListener("click", function (event) {
    event.preventDefault();
    if (returnToGameButton.dataset.gameId) {
        goToOnlineGame(returnToGameButton.dataset.gameId);
    }
});

function saveServerUrl() {
    try {
        const baseUrl = WordleApi.configure(apiBaseUrl.value.trim());
        updateAccountStatus();
        refreshReturnToGame();
        serverStatus.textContent = baseUrl
            ? "Server saved. Sign in to use online play."
            : "Server URL cleared.";
    } catch (error) {
        serverStatus.textContent = apiErrorMessage(error);
    }
}

serverForm.addEventListener("submit", function (event) {
    event.preventDefault();
    saveServerUrl();
});
apiBaseUrl.addEventListener("change", saveServerUrl);
apiBaseUrl.addEventListener("focus", function () {
    window.setTimeout(function () {
        apiBaseUrl.scrollIntoView({ block: "nearest" });
    }, 250);
});
signOutStart.addEventListener("click", function () {
    panelGeneration += 1;
    stopQueuePolling();
    stopInvitePolling();
    if (queueActive) WordleApi.leaveMatchmaking().catch(function () {});
    queueActive = false;
    WordleApi.clearSession();
    returnGameGeneration += 1;
    returnToGameButton.hidden = true;
    localStorage.setItem("triggered", "false");
    updateAccountStatus();
    document.getElementById("success").textContent = "Signed out";
});

//Add a function call for when the login button is pressed
finalLogin.addEventListener('click', login);

//Add a function call for when the login button is pressed
finalSignup.addEventListener('click', signup);

updateAccountStatus();
apiBaseUrl.value = WordleApi.getBaseUrl();
serverStatus.textContent = apiBaseUrl.value
    ? "Current server: " + apiBaseUrl.value
    : "No backend URL configured.";
refreshReturnToGame();
window.addEventListener("pageshow", refreshReturnToGame);
