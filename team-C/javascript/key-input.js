// Letters and Delete for the playing row
(function () {
  "use strict";

  //check if spanish was selected
  var check = new URLSearchParams(window.location.search);
  var selectedLanguage = check.get("lang") || localStorage.getItem("shared-wordle-language") || "en";
  var spanish = selectedLanguage === "es";

  //display spanish keybaord instructions
  var spanishKeyboardTip = document.getElementById("spanish-keyboard-tip")
  if(spanishKeyboardTip){
    spanishKeyboardTip.hidden = !spanish;
  }

  //close instructions
  var closeKeyboardTip = document.getElementById("close-keyboard-tip");
  if(closeKeyboardTip && spanishKeyboardTip){
    closeKeyboardTip.addEventListener("click", function(){
      spanishKeyboardTip.hidden = true;
    })
  }

  var COLUMNS = 5;
  var ORDINALS = ["th", "st", "nd", "rd"];
  var letters = [];
  var boardRows = document.querySelectorAll(".board .row");
  var rowIndex = 0;
  var row = boardRows[0];
  var tiles = row ? row.querySelectorAll('[data-testid="tile"]') : [];
  var locked = false;
  var waiting = false;
  var nativeInput = document.getElementById("nativeKeyboardInput");
  var nativeKeyboardSpacer = document.getElementById("nativeKeyboardSpacer");
  var mobileLetterClues = document.getElementById("mobileLetterClues");
  var mobileLetterCluesLetters = document.getElementById("mobileLetterCluesLetters");
  var mobileKeyboardToggle = document.getElementById("mobileLetterKeyboardToggle");
  var onscreenKeyboard = document.getElementById("onscreenKeyboard");
  var mobileKeyboardQuery = window.matchMedia("(max-width: 700px), (pointer: coarse)");
  var activeRowScrollFrame = 0;

  function ordinal(value) {
    var remainder = value % 100;
    var suffix = ORDINALS[(remainder - 20) % 10] || ORDINALS[remainder] || ORDINALS[0];
    return value + suffix;
  }

  resetAccentHold();

  function selectRow(index) {
    rowIndex = Math.min(index, boardRows.length - 1);
    row = boardRows[rowIndex];
    tiles = row ? row.querySelectorAll('[data-testid="tile"]') : [];
    letters = [];
    render();
  }

  function render() {
    for (var i = 0; i < tiles.length; i += 1) {
      var letter = letters[i] || "";
      tiles[i].textContent = letter.toUpperCase();
      tiles[i].setAttribute("data-state", letter ? "tbd" : "empty");
      tiles[i].setAttribute(
        "aria-label",
        ordinal(i + 1) + " letter, " + (letter ? letter.toUpperCase() : "empty"),
      );
    }
    syncNativeInput();
  }

  function syncNativeInput() {
    if (nativeInput) nativeInput.value = letters.join("");
  }

  function refreshInputMode() {
    var checkbox = document.getElementById("keyboardElement");
    var onscreenOnly = Boolean(checkbox && checkbox.checked);
    var mobile = mobileKeyboardQuery.matches;

    document.body.classList.toggle("native-keyboard-mode", mobile);
    document.body.classList.toggle("onscreen-keyboard-only", onscreenOnly);

    if (!mobile || onscreenOnly) {
      if (nativeInput) nativeInput.blur();
    }
    updateKeyboardSpace();
  }

  function setKeyboardExpanded(expanded) {
    document.body.classList.toggle("mobile-keyboard-expanded", expanded);
    if (mobileKeyboardToggle) {
      mobileKeyboardToggle.setAttribute("aria-expanded", String(expanded));
      mobileKeyboardToggle.textContent = expanded ? "Hide" : "Keyboard";
    }
  }

  function focusNativeKeyboard() {
    refreshInputMode();
    if (!document.body.classList.contains("native-keyboard-mode") ||
      document.body.classList.contains("onscreen-keyboard-only") ||
      locked || waiting ||
      !nativeInput) {
      return;
    }

    setKeyboardExpanded(false);
    try {
      nativeInput.focus({ preventScroll: true });
    } catch (error) {
      nativeInput.focus();
    }
    nativeInput.setSelectionRange(nativeInput.value.length, nativeInput.value.length);
    scheduleActiveRowScroll();
  }

  function renderLetterClues() {
    if (!mobileLetterCluesLetters) return;

    mobileLetterCluesLetters.replaceChildren();
    var clueCount = 0;
    var keys = document.querySelectorAll(".keyboard-Container button");
    for (var i = 0; i < keys.length; i += 1) {
      var letter = keys[i].textContent.trim().toUpperCase();
      var state = keys[i].getAttribute("data-state");
      if (!/^[A-ZÑÁÉÍÓÚÜ]$/i.test(letter) || !state) continue;

      var clue = document.createElement("span");
      clue.className = "mobile-letter-clues__letter";
      clue.textContent = letter;
      clue.setAttribute("data-state", state);
      clue.setAttribute("aria-label", letter + ": " + state);
      mobileLetterCluesLetters.appendChild(clue);
      clueCount += 1;
    }

    if (mobileLetterClues) mobileLetterClues.classList.toggle("has-clues", clueCount > 0);
  }

  function updateKeyboardSpace() {
    if (!nativeKeyboardSpacer) return;

    var viewport = window.visualViewport;
    var keyboardOpen = document.body.classList.contains("native-keyboard-mode") &&
      !document.body.classList.contains("onscreen-keyboard-only") &&
      nativeInput &&
      document.activeElement === nativeInput &&
      viewport;
    var overlap = keyboardOpen
      ? Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop)
      : 0;

    nativeKeyboardSpacer.style.height = overlap + "px";
  }

  function scrollRowIntoView(targetRow) {
    if (!targetRow) return;
    var viewport = window.visualViewport;
    var viewportTop = viewport ? viewport.offsetTop : 0;
    var viewportHeight = viewport ? viewport.height : window.innerHeight;
    var viewportBottom = viewportTop + viewportHeight;
    var rowBounds = targetRow.getBoundingClientRect();
    var topMargin = mobileLetterClues &&
      window.getComputedStyle(mobileLetterClues).display !== "none"
      ? mobileLetterClues.offsetHeight + 8
      : 12;
    var bottomMargin = 12;
    var offset = 0;

    if (rowBounds.bottom > viewportBottom - bottomMargin) {
      offset = rowBounds.bottom - viewportBottom + bottomMargin;
    } else if (rowBounds.top < viewportTop + topMargin) {
      offset = rowBounds.top - viewportTop - topMargin;
    }

    if (offset !== 0) window.scrollBy(0, offset);
  }

  function keepActiveRowVisible() {
    if (!nativeInput || document.activeElement !== nativeInput) return;
    scrollRowIntoView(row);
  }

  function scheduleActiveRowScroll() {
    if (activeRowScrollFrame) window.cancelAnimationFrame(activeRowScrollFrame);
    activeRowScrollFrame = window.requestAnimationFrame(function () {
      activeRowScrollFrame = 0;
      updateKeyboardSpace();
      keepActiveRowVisible();
    });
  }

  function add(letter) {
    if (locked || waiting) return;
    // Overflow prevention
    if (letters.length >= COLUMNS) return;
    letters.push(letter);
    render();
  }

  function remove() {
    if (locked || waiting) return;
    if (letters.length === 0) return;
    letters.pop();
    render();
  }

  //letters that have accents in spanish
  var accentLetters = { a: ["a", "á"], e:["e", 'é'], i:["i", "í"], o:["o","ó"], u:["u","ú","ü"], n:["n","ñ"]};

  //variables for when a key is held
  var holdTimer = null;
  var heldLetter = null;
  var popupOpened = false;
  var heldLetterIndex = -1;

  function resetAccentHold(){
    clearTimeout(holdTimer);
    heldLetter = null;
    heldLetterIndex = -1;
    popupOpened = false;
  }


  //find the accent popup elements in HTML
  var accentPopup = document.getElementById("accent-popup");
  var accentOptions = document.getElementById("accent-options");
  var closeAccentButton = document.getElementById("close-accent-popup");
  var accentOverlay = document.getElementById("accent-overlay");

  //closing the popup for accent keys
  function closeAccentPopup(){
    accentPopup.hidden = true;
    accentOverlay.hidden = true;
    accentOptions.innerHTML = "";
  }

  //open the accent popup for the selected letter but only if spanish is the language
  function openAccentPopup(letter, replaceIndex){
    if(!spanish || locked || waiting) return;
    if(!accentPopup || !accentOptions) return;

    var options = accentLetters[letter];

    if(!options) return;

    popupOpened = true;
    accentOptions.innerHTML = "";

    options.forEach(function(option){
      var button = document.createElement("button");
      button.type = "button";
      button.textContent = option.toUpperCase();

      //Add selected letter to the wordle board
      button.addEventListener("click", function(){
        if(!locked && !waiting){
          if(typeof replaceIndex === "number"){
            if(letters[replaceIndex] === letter){
              letters[replaceIndex] = option;
              render();
            }
          }
          else{
            add(option);
          }
        }
        closeAccentPopup();
      });

      accentOptions.appendChild(button);
    });

    accentOverlay.hidden = false;
    accentPopup.hidden = false;
    closeAccentButton.focus();
  }

  if(closeAccentButton){
    closeAccentButton.addEventListener("click", closeAccentPopup);
  }

  //Function for submitting the current five-letter guess
  function submitGuess(){
    if (locked || waiting) return;

    //wont submit a guess if it's not long enough
    if(letters.length !== COLUMNS){
      alert("Please enter a five-letter word.");
      return;
    }

    // The existing input handler delegates online validation to Team A.
    if (window.WordleOnline) {
      window.WordleOnline.submitGuess(letters.join(""));
      return;
    }

    //converting the letter array into a word
    var guess = letters.join("").toUpperCase();

    //temporary testing  until middleware respounds
    console.log("Submitting guess:", guess);

    //Temporary response using team B's JSON format. Will be removed in final product 
    const response ={
      response_code: 0,
      feedback: "bgggb"
    };

    if(response.response_code === 0){
      if (!window.WordleGame || typeof window.WordleGame.submitGuess !== "function") {
        response.response_code = -3;
      } else {
        var gameResponse = window.WordleGame.submitGuess(guess.toLowerCase());
        response.response_code = gameResponse.response_code;
        response.feedback = gameResponse.feedback;
      }
    }

    if(response.response_code === 0){
      console.log("Guess accepted: ", guess);
      console.log("Feedback:", response.feedback);

      //update player turn if accepted
      waiting = true;
      advanceTurn();

      document.dispatchEvent(new CustomEvent("wordle:rowcomplete", {
        detail: {
          rowIndex: rowIndex,
          word: guess.toLowerCase(),
          feedback: response.feedback,
          response: response
        }
      }));
    }

    //Alerts for handling error response codes
    else if(response.response_code === -1){
      alert("Invalid request format.");
    }

    else if(response.response_code === -2){
      alert("Invalid guess. Please try again.");
    }

    else if(response.response_code === -3){
      alert("Unble to validate the answer.");
    }

    else{
      alert("An unexpected error occured.");
    }
  }

  document.addEventListener("wordle:cpuplayed", function (event) {
    waiting = false;

    //reset spanish keyboard hold detection
    resetAccentHold();

    if (event.detail && typeof event.detail.nextRow === "number") {
      selectRow(event.detail.nextRow);
      focusNativeKeyboard();
    }
  });

  document.addEventListener("wordle:gameover", function () {
    locked = true;
    waiting = false;
    if (nativeInput) nativeInput.blur();
  });

  document.addEventListener("wordle:cputyping", function (event) {
    if (!event.detail ||
      typeof event.detail.rowIndex !== "number" ||
      !document.body.classList.contains("native-keyboard-mode") ||
      document.body.classList.contains("onscreen-keyboard-only") ||
      !nativeInput ||
      document.activeElement !== nativeInput) {
      return;
    }
    window.requestAnimationFrame(function () {
      scrollRowIntoView(boardRows[event.detail.rowIndex]);
    });
  });

  if (nativeInput) {
    nativeInput.addEventListener("focus", scheduleActiveRowScroll);
    nativeInput.addEventListener("blur", function () {
      if (activeRowScrollFrame) {
        window.cancelAnimationFrame(activeRowScrollFrame);
        activeRowScrollFrame = 0;
      }
      updateKeyboardSpace();
    });

    nativeInput.addEventListener("input", function () {
      if (locked || waiting) {
        syncNativeInput();
        return;
      }

      var value = nativeInput.value.toLowerCase().replace(spanish ? /[^a-zñáéíóúü]/gi : /[^a-z]/gi, "").slice(0, COLUMNS);
      if (value.length === letters.length && value !== letters.join("")) {
        while (letters.length > 0) remove();
      }
      while (letters.length > value.length) remove();
      for (var i = letters.length; i < value.length; i += 1) add(value[i]);
      syncNativeInput();
    });
  }

  if (mobileKeyboardToggle) {
    mobileKeyboardToggle.addEventListener("click", function () {
      var expanded = !document.body.classList.contains("mobile-keyboard-expanded");
      if (expanded) {
        if (nativeInput) nativeInput.blur();
        setKeyboardExpanded(true);
        updateKeyboardSpace();
        if (onscreenKeyboard && typeof onscreenKeyboard.scrollIntoView === "function") {
          onscreenKeyboard.scrollIntoView({ block: "nearest" });
        }
      } else {
        setKeyboardExpanded(false);
        focusNativeKeyboard();
      }
    });
  }

  document.addEventListener("click", function (event) {
    if (!document.body.classList.contains("native-keyboard-mode") ||
      document.body.classList.contains("onscreen-keyboard-only") ||
      event.target.closest("a, button, input, label") ||
      !event.target.closest(".board, .player-layout")) {
      return;
    }
    focusNativeKeyboard();
  });

  document.addEventListener("keydown", function (event) {
    if (event.target === nativeInput) {
      if (event.key === "Enter") {
        event.preventDefault();
        submitGuess();
      }
      return;
    }

    if(!accentPopup.hidden){
      event.preventDefault();
      return;
    }

    //Check if keyboard has been disabled
    var checkbox = document.getElementById("keyboardElement");

    // If disabled, ignore key presses
    if (checkbox && checkbox.checked == true) {
      return;
    }
    // If not disabled, allow key presses
    else {

      // Ignore held keys
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === "Backspace") remove();
      else if(event.key == "Enter"){
        submitGuess();
      }

      else if(/^[a-zñáéíóúü]$/i.test(event.key)){
        var letter = event.key.toLowerCase();

        if(!spanish){
          if (/^[a-z]$/.test(letter)) add(letter);
        }
        else{
          //Spanish mode that checks if the ketter is held
          if(locked || waiting || !accentPopup.hidden) return;

          //cancel previous accent hold detection
          clearTimeout(holdTimer);
          heldLetter = null;
          heldLetterIndex = -1;
          popupOpened = false;

          if(letters.length >= COLUMNS) return;

          //adding the letter immediately
          add(letter);

          //only detect holding for letters with accent to try and prevent typing lag
          if(accentLetters[letter]){
            heldLetter = letter;
            heldLetterIndex = letters.length - 1;

            var replaceIndex = heldLetterIndex;
            holdTimer = setTimeout(function(){
              openAccentPopup(letter, heldLetterIndex);
            }, 500);
          }

        }
      }

    }
    
  });

  document.addEventListener("wordle:keystates", renderLetterClues);

  document.addEventListener("keyup", function(event){
    if(!spanish) return;

    var letter = event.key.toLowerCase();

    if(letter !== heldLetter) return;

    clearTimeout(holdTimer);
    heldLetter = null;
    heldLetterIndex = -1;
  });

  //Adding a new on screen hold detection for the spanish accents
  var screenHoldTimer = null;
  var screenHeldButton = null;
  var ignoreNextClick = false;

  document.addEventListener("pointerdown", function(event){
    var button = event.target.closest(".keyboard-Container button");

    if(!button || !spanish || locked || waiting || !accentPopup.hidden) return;

    var letter = button.textContent.trim().toLowerCase();

    if(!accentLetters[letter]) return;

    screenHeldButton = button;

    screenHoldTimer = setTimeout(function(){
      ignoreNextClick = true;
      openAccentPopup(letter);
    }, 500);
  });

  //stop timer when the key is released
  document.addEventListener("pointerup", function(){
    clearTimeout(screenHoldTimer);
    screenHeldButton = null;
  });

  //cancel interrupted press
  document.addEventListener("pointercancel", function(){
    clearTimeout(screenHoldTimer);
    screenHeldButton = null;
  });

  //cancel press if pointer leaves key
  document.addEventListener("pointerout", function(event){
    if(event.target === screenHeldButton){
      clearTimeout(screenHoldTimer);
      screenHeldButton = null;
    }
  });
  
  document.addEventListener("click", function (event) {
    var button = event.target.closest(".keyboard-Container button");
    if (!button) return;
    if(!accentPopup.hidden) return;

    if(ignoreNextClick){
      ignoreNextClick = false;
      return;
    }
    var label = button.textContent.trim().toLowerCase();
    if (label === "delete") remove();

    //submitting guess so call the function
    else if(label == "enter"){
      submitGuess();
    }
    
    else if (/^[a-z]$/.test(label)){
      if(spanish || /^[a-z]$/.test(label)){
        add(label);
      }
    }
  });

  window.WordleInput = {
    focusNativeKeyboard: focusNativeKeyboard,
    getState: function () {
      return {
        rowIndex: rowIndex,
        letters: letters.slice(),
        waiting: waiting,
      };
    },
    setRow: function (index, draft, isWaiting) {
      selectRow(index);
      letters = Array.isArray(draft) ? draft.slice(0, COLUMNS) : [];
      waiting = Boolean(isWaiting);
      render();
      focusNativeKeyboard();
    },
    refreshMode: refreshInputMode,
    setLanguage: function (language) {
      var nextSpanish = window.WordleApi.isSpanish(language);
      if (spanish === nextSpanish) return;
      spanish = nextSpanish;
      if (spanishKeyboardTip) spanishKeyboardTip.hidden = !spanish;
      resetAccentHold();
      closeAccentPopup();
    },
    setWaiting: function (value) {
      if (waiting === Boolean(value)) return;
      waiting = Boolean(value);
      if (waiting) {
        resetAccentHold();
        closeAccentPopup();
        clearTimeout(screenHoldTimer);
        screenHeldButton = null;
        ignoreNextClick = false;
        if (nativeInput) nativeInput.blur();
      } else focusNativeKeyboard();
    },
  };

  render();
  renderLetterClues();
  refreshInputMode();
  if (mobileKeyboardQuery.addEventListener) {
    mobileKeyboardQuery.addEventListener("change", refreshInputMode);
  }
  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", scheduleActiveRowScroll);
  }
  window.setTimeout(focusNativeKeyboard, 0);
})();
