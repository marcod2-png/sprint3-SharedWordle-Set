const monthYearElement = document.getElementById('month-year');
const datesElement = document.getElementById('calendar-dates');
const prevButton = document.getElementById('prev-month');
const nextButton = document.getElementById('next-month');
const calendarElement = document.getElementById('calendar');
const calendarReturnButton = document.getElementById('calendarReturn');
const gameHistory = document.getElementById('gameHistoryPopup')
const historyInstruction = document.getElementById('historyInstruction');
const historyGameList = document.getElementById('history-game-list');
const historyStatus = document.getElementById('history-game-status');
const DEFAULT_HISTORY_INSTRUCTION = historyInstruction.textContent;

let currentDate = new Date();

function updateCalendar() {

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();

  const firstDay = new Date(year, month, 0);
  const lastDay = new Date(year, month + 1, 0);
  const totalDays = lastDay.getDate();
  const firstDayIndex = firstDay.getDay();
  const lastDayIndex = lastDay.getDay();

  const monthYearString = currentDate.toLocaleString('default', {month: 'long', year: 'numeric'});
  monthYearElement.textContent = monthYearString;

  let datesHTML = '';

  for (let i = firstDayIndex; i > 0; i--) {
    const previousDate = new Date(year, month, 0 - i + 1);
    datesHTML += `<div class="date inactive" data-date="${previousDate.toDateString()}">${previousDate.getDate()}</div>`;
  }

  for (let i = 1; i <= totalDays; i++) {
    const date = new Date(year, month, i);
    const activeClass = date.toDateString() === new Date().toDateString() ? 'active' : '';
    datesHTML += `<div class="date ${activeClass}" data-date="${date.toDateString()}">${i}</div>`;
  }

  for (let i = 1; i <= 7 - lastDayIndex; i++) {
    const nextDate = new Date(year, month + 1, i);
    datesHTML += `<div class="date inactive" data-date="${nextDate.toDateString()}">${nextDate.getDate()}</div>`;
  }

  datesElement.innerHTML = datesHTML;
}

prevButton.addEventListener("click", () => {
    currentDate.setMonth(currentDate.getMonth() - 1);
    updateCalendar();
})

nextButton.addEventListener("click", () => {
    currentDate.setMonth(currentDate.getMonth() + 1);
    updateCalendar();
})

const delay = ms => new Promise(res => setTimeout(res, ms));
const calendarToggle = async() => {
    calendarElement.classList.toggle('active');
    calendarReturnButton.classList.toggle('active');
    gameHistory.classList.toggle('active');
}

function feedbackStates(feedback) {
    const states = window.WordleRenderer
        ? window.WordleRenderer.normalizeFeedback(feedback)
        : [];
    return states.map(state => state === "tbd" ? "empty" : state);
}

function orderedGuesses(game) {
    return (Array.isArray(game.guesses) ? game.guesses : [])
        .slice()
        .sort((left, right) => Number(left.attempt_num) - Number(right.attempt_num))
        .slice(0, 6);
}

function createHistoryBoard(game) {
    const board = document.createElement("div");
    const guesses = orderedGuesses(game);
    const descriptions = [];
    board.className = "history-game-board";
    board.setAttribute("role", "img");

    for (let rowIndex = 0; rowIndex < 6; rowIndex++) {
        const row = document.createElement("div");
        const guess = guesses[rowIndex];
        const states = guess ? feedbackStates(guess.feedback) : [];
        row.className = "history-game-board-row";

        for (let columnIndex = 0; columnIndex < 5; columnIndex++) {
            const tile = document.createElement("span");
            const state = states[columnIndex] || "empty";
            tile.className = "history-game-tile history-game-tile--" + state;
            tile.setAttribute("aria-hidden", "true");
            row.appendChild(tile);
        }

        if (guess) {
            const readableStates = states.length
                ? states.map(state => {
                    if (state === "correct") return "correct";
                    if (state === "present") return "wrong position";
                    if (state === "absent") return "absent";
                    return "unknown";
                }).join(", ")
                : "feedback unavailable";
            descriptions.push("Round " + (rowIndex + 1) + ": " + readableStates);
        }
        board.appendChild(row);
    }

    board.setAttribute(
        "aria-label",
        descriptions.length
            ? "Guess feedback. " + descriptions.join(". ") + "."
            : "No guesses recorded."
    );
    return board;
}

function displayResult(value) {
    const result = String(value || "finished").toLowerCase();
    return result.charAt(0).toUpperCase() + result.slice(1);
}

function displayLanguage(value) {
    return /^(es|esp|spanish)$/i.test(value || "") ? "Spanish" : "English";
}

function opponentName(game) {
    const userId = WordleApi.getSession()?.user_id;
    const opponent = (Array.isArray(game.players) ? game.players : [])
        .find(player => player.player_id !== userId);
    return opponent?.username || "";
}

function createHistoryGameCard(game) {
    const card = document.createElement("article");
    const copy = document.createElement("div");
    const topLine = document.createElement("div");
    const time = document.createElement("time");
    const result = document.createElement("span");
    const guessCount = document.createElement("p");
    const details = document.createElement("p");
    const guesses = orderedGuesses(game);
    const createdAt = new Date(game.created_at);
    const context = [];

    card.className = "history-game-card";
    copy.className = "history-game-copy";
    topLine.className = "history-game-topline";
    time.className = "history-game-time";
    result.className = "history-game-result";
    guessCount.className = "history-game-guesses";
    details.className = "history-game-details";

    time.dateTime = Number.isNaN(createdAt.getTime()) ? "" : createdAt.toISOString();
    time.textContent = Number.isNaN(createdAt.getTime())
        ? "Unknown time"
        : createdAt.toLocaleTimeString([], {hour: "2-digit", minute: "2-digit"});
    result.textContent = displayResult(game.result || game.status);
    result.dataset.result = String(game.result || game.status || "finished").toLowerCase();
    guessCount.textContent = guesses.length + (guesses.length === 1 ? " guess" : " guesses");

    const opponent = opponentName(game);
    if (opponent) context.push("vs " + opponent);
    context.push(displayLanguage(game.language));
    details.textContent = context.join(" · ");

    topLine.append(time, result);
    copy.append(topLine, guessCount, details);
    card.append(copy, createHistoryBoard(game));
    return card;
}

function historyHeadingFor(dateValue) {
    const date = new Date(dateValue);
    if (date.toDateString() === new Date().toDateString()) return "Games Played Today";
    return "Games Played on " +
        date.toLocaleDateString([], {weekday: "long", month: "long", day: "numeric"});
}

let historyRequest = 0;
datesElement.addEventListener('click', async (event) => {
    const date = event.target.closest("[data-date]");
    if (!date || !datesElement.contains(date)) return;
    calendarToggle();
    const generation = ++historyRequest;
    const session = WordleApi.getSession();
    historyInstruction.textContent = historyHeadingFor(date.dataset.date);
    historyGameList.replaceChildren();
    historyStatus.textContent = "";
    if (!WordleApi.isAuthenticated()) {
        historyStatus.textContent = "Sign in to see your game history.";
        return;
    }
    historyStatus.textContent = "Loading game history...";
    try {
        const history = await WordleApi.getHistory();
        if (generation !== historyRequest || WordleApi.getSession()?.user_id !== session.user_id) return;
        const games = (Array.isArray(history.games) ? history.games : [])
            .filter(game => new Date(game.created_at).toDateString() === date.dataset.date)
            .sort((left, right) => new Date(right.created_at) - new Date(left.created_at));
        historyStatus.textContent = games.length ? "" : "No games played on this date.";
        const gamesFragment = document.createDocumentFragment();
        games.forEach(game => gamesFragment.appendChild(createHistoryGameCard(game)));
        historyGameList.appendChild(gamesFragment);
    } catch (error) {
        if (generation === historyRequest) historyStatus.textContent = error.message;
    }
});
calendarReturnButton.addEventListener('click', () => {
    historyRequest++;
    historyInstruction.textContent = DEFAULT_HISTORY_INSTRUCTION;
    historyGameList.replaceChildren();
    historyStatus.textContent = "";
    calendarToggle();
});

updateCalendar();

//Create variables for popup
const container = document.querySelector('.container');
const popup = document.querySelector('.optionsPopup');
const playButton = document.getElementById('optionsButton');
const exitButton = document.getElementById('optionsExitButton');
const OPTION_KEYS = {
    darkMode: "shared-wordle-dark-mode",
    highContrast: "shared-wordle-high-contrast"
};

function readOption(key) {
    try {
        return localStorage.getItem(key);
    } catch (error) {
        return null;
    }
}

function saveOption(key, enabled) {
    try {
        localStorage.setItem(key, enabled ? "true" : "false");
    } catch (error) {
        //Keep the option active for this page if storage is unavailable.
    }
}

//Allow popup to appear
const toggle = () => {
    container.classList.toggle('active');
    popup.classList.toggle('active');
    calendarReturnButton.classList.toggle('blur');
    gameHistory.classList.toggle('blur');
};

//Let button presses function
playButton.addEventListener('click', toggle);
exitButton.addEventListener('click', toggle);

//Function to activate dark mode when checked
function darkMode() {
    var checkbox = document.getElementById("darkTheme");
    document.documentElement.dataset.theme = checkbox.checked ? "dark" : "light";

    if (checkbox.checked == true) {
        document.body.classList.add("dark-mode");
    }
    else {
        document.body.classList.remove("dark-mode");
    }

    saveOption(OPTION_KEYS.darkMode, checkbox.checked);
}

//Function to activate high contrast mode when checked
function highContrastMode() {
    var checkbox = document.getElementById("highContrast");

    if (checkbox.checked == true) {
        document.body.classList.add("high-contrast-mode");
    }
    else {
        document.body.classList.remove("high-contrast-mode");
    }

    saveOption(OPTION_KEYS.highContrast, checkbox.checked);
}

var savedDarkMode = readOption(OPTION_KEYS.darkMode);
var savedHighContrast = readOption(OPTION_KEYS.highContrast);

if (savedDarkMode !== null) {
    document.getElementById("darkTheme").checked = savedDarkMode === "true";
    darkMode();
}
if (savedHighContrast !== null) {
    document.getElementById("highContrast").checked = savedHighContrast === "true";
    highContrastMode();
}

//Sign out button
const signoutButton = document.getElementById('signout');

if (localStorage.getItem("triggered") == "true") {
  signoutButton.classList.toggle('active');
}

function signoutFunction(event) {
  WordleApi.clearSession();
  signoutButton.classList.remove('active');
  localStorage.setItem('triggered', 'false');
}

//info button
const infoButton = document.getElementById('infoButton');
const infoExit = document.getElementById('infoExit')
const infoPopup = document.querySelector('.infoPopup')

function openInfo() {
    if (!container.classList.contains("active")){
        container.classList.toggle('active');
        infoPopup.classList.toggle('active');
    };
}

function closeInfo() {
    if (container.classList.contains("active")){
        container.classList.toggle('active');
        infoPopup.classList.toggle('active');
    };
}

signoutButton.addEventListener('click', signoutFunction);
infoButton.addEventListener('click', openInfo);
infoExit.addEventListener('click', closeInfo);
