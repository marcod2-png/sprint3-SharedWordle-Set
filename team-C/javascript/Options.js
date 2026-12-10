//Create variables for popup
(function () {
"use strict";

const container = document.querySelector('.container');
const popup = document.querySelector('.optionsPopup');
const playButton = document.getElementById('optionsButton');
const exitButton = document.getElementById('optionsExitButton');
const isStartScreen = document.body.dataset.page === "start";
const OPTION_KEYS = {
    darkMode: "shared-wordle-dark-mode",
    highContrast: "shared-wordle-high-contrast",
    keyboardOnly: "shared-wordle-keyboard-only"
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
};

//Let button presses function
playButton.addEventListener('click', toggle);
exitButton.addEventListener('click', toggle);

//Function to activate dark mode when checked
function darkMode() {
    var checkbox = document.getElementById("darkTheme");
    if (!isStartScreen) {
        document.documentElement.dataset.theme = checkbox.checked ? "dark" : "light";

        if (checkbox.checked == true) {
            document.body.classList.add("dark-mode");
        }
        else {
            document.body.classList.remove("dark-mode");
        }
    }
    else {
        document.documentElement.dataset.theme = "light";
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

//Function to save onscreen keyboard input setting
function disableKeys() {
    var checkbox = document.getElementById("keyboardElement");
    saveOption(OPTION_KEYS.keyboardOnly, checkbox.checked);
    document.body.classList.toggle("onscreen-keyboard-only", checkbox.checked);
    if (window.WordleInput && window.WordleInput.refreshMode) {
        window.WordleInput.refreshMode();
        if (!checkbox.checked && window.WordleInput.focusNativeKeyboard) {
            window.WordleInput.focusNativeKeyboard();
        }
    }
}

var savedDarkMode = readOption(OPTION_KEYS.darkMode);
var savedHighContrast = readOption(OPTION_KEYS.highContrast);
var savedKeyboardOnly = readOption(OPTION_KEYS.keyboardOnly);

if (savedDarkMode !== null) {
    document.getElementById("darkTheme").checked = savedDarkMode === "true";
    darkMode();
}
if (savedHighContrast !== null) {
    document.getElementById("highContrast").checked = savedHighContrast === "true";
    highContrastMode();
}
if (savedKeyboardOnly !== null) {
    document.getElementById("keyboardElement").checked = savedKeyboardOnly === "true";
    disableKeys();
}

//infomation button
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

infoButton.addEventListener('click', openInfo);
infoExit.addEventListener('click', closeInfo);

window.darkMode = darkMode;
window.highContrastMode = highContrastMode;
window.disableKeys = disableKeys;
})();
