(() => {
  "use strict";

  const LEGACY_STORAGE_KEY = "georgiaStudy.v1";
  const GLOBAL_STORAGE_KEY = "georgiaStudy.v1.global";
  const DECK_STORAGE_PREFIX = "georgiaStudy.v1.deck.";
  const DECKS_INDEX_URL = "./decks/index.json";
  const QUIZ_DEFAULT_LEVEL = 3;
  const QUIZ_MIN_LEVEL = 0;
  const QUIZ_MAX_LEVEL = 9;
  const QUIZ_PRIORITY_RATIO = 0.4; // 40% lowest-level priority, 60% random
  const OPTION_LABELS = ["1", "2", "3", "4"];

  const state = {
    decks: [], // [{ id, title }]
    activeDeckId: null,
    cards: [],
    distractors: {}, // { [cardId]: [d1, d2, d3] }
    quizAvailable: false,
    categories: [],
    mode: "flashcards", // "flashcards" | "quiz"
    statuses: {}, // { [cardId]: "mastered" | "review" }
    theme: "light",
    streak: 0,
    bestStreak: 0,
    lastCardId: null,
    prefs: {
      category: "ALL",
      hideKnown: false,
      reviewOnly: false,
      knownOnly: false,
      shuffle: false,
    },
    quizScores: {}, // { [cardId]: 0..9 } (unseen = QUIZ_DEFAULT_LEVEL)
    quizStreak: 0,
    quizBestStreak: 0,
    quizPrefs: {
      size: 10, // 10 | 20 | "all"
    },
    filtersOpen: false,
    // Flashcards session state
    flashcardCategory: null,
    sessionDeck: [],
    currentIndex: 0,
    isFlipped: false,
    sessionCompleted: false,
    // Quiz session state
    quizCategory: null,
    quizQuestions: [], // [{ card, choices: [string], correctIndex, selectedIndex }]
    quizIndex: 0,
    quizCorrectCount: 0,
    quizMissedIds: [],
    quizCompleted: false,
    quizIsRetryRound: false,
  };

  let toastTimer = null;
  let touchStartX = 0;
  let touchStartY = 0;
  let touchMoved = false;
  let suppressNextClick = false;

  const el = {
    brandTitle: document.getElementById("brand-title"),
    deckSelect: document.getElementById("deck-select"),
    masteryText: document.getElementById("mastery-text"),
    tabFlashcards: document.getElementById("tab-flashcards"),
    tabQuiz: document.getElementById("tab-quiz"),
    flashcardStage: document.getElementById("flashcard-stage"),
    quizStage: document.getElementById("quiz-stage"),
    shortcutFlashcards: document.getElementById("shortcut-legend-flashcards"),
    shortcutQuiz: document.getElementById("shortcut-legend-quiz"),
    filtersToggle: document.getElementById("filters-toggle"),
    filtersClose: document.getElementById("filters-close"),
    filtersBackdrop: document.getElementById("filters-backdrop"),
    filtersDrawer: document.getElementById("filters-drawer"),
    filterDot: document.getElementById("filter-dot"),
    streakText: document.getElementById("streak-text"),
    bestStreak: document.getElementById("best-streak"),
    themeToggle: document.getElementById("theme-toggle"),
    loadError: document.getElementById("load-error"),
    loadErrorMessage: document.getElementById("load-error-message"),
    hideKnownToggle: document.getElementById("hide-known-toggle"),
    reviewOnlyToggle: document.getElementById("review-only-toggle"),
    knownOnlyToggle: document.getElementById("known-only-toggle"),
    countReview: document.getElementById("count-review"),
    countKnown: document.getElementById("count-known"),
    orderToggle: document.getElementById("order-toggle"),
    orderLabel: document.getElementById("order-label"),
    reshuffleBtn: document.getElementById("reshuffle-btn"),
    quizSizeGroup: document.getElementById("quiz-size-group"),
    quizNewBtn: document.getElementById("quiz-new-btn"),
    deckPosition: document.getElementById("deck-position"),
    deckFilterSummary: document.getElementById("deck-filter-summary"),
    deckProgressFill: document.getElementById("deck-progress-fill"),
    cardArea: document.getElementById("card-area"),
    flashcard: document.getElementById("flashcard"),
    frontCategory: document.getElementById("front-category"),
    frontCardId: document.getElementById("front-card-id"),
    frontStatus: document.getElementById("front-status"),
    frontText: document.getElementById("front-text"),
    backCategory: document.getElementById("back-category"),
    backCardId: document.getElementById("back-card-id"),
    backText: document.getElementById("back-text"),
    cardFront: document.querySelector(".card-front"),
    cardBack: document.querySelector(".card-back"),
    prevBtn: document.getElementById("prev-btn"),
    nextBtn: document.getElementById("next-btn"),
    reviewBtn: document.getElementById("review-btn"),
    masteredBtn: document.getElementById("mastered-btn"),
    emptyState: document.getElementById("empty-state"),
    emptyIcon: document.getElementById("empty-icon"),
    emptyTitle: document.getElementById("empty-title"),
    emptyMessage: document.getElementById("empty-message"),
    statePrimaryBtn: document.getElementById("state-primary-btn"),
    stateSecondaryBtn: document.getElementById("state-secondary-btn"),
    breakdownGrid: document.getElementById("breakdown-grid"),
    resetBtn: document.getElementById("reset-btn"),
    // Quiz elements
    quizPosition: document.getElementById("quiz-position"),
    quizFilterSummary: document.getElementById("quiz-filter-summary"),
    quizStreakText: document.getElementById("quiz-streak-text"),
    quizProgressFill: document.getElementById("quiz-progress-fill"),
    quizCardArea: document.getElementById("quiz-card-area"),
    quizCategory: document.getElementById("quiz-category"),
    quizCardId: document.getElementById("quiz-card-id"),
    quizQuestion: document.getElementById("quiz-question"),
    quizOptions: document.getElementById("quiz-options"),
    quizFeedbackBar: document.getElementById("quiz-feedback-bar"),
    quizFeedbackText: document.getElementById("quiz-feedback-text"),
    quizNextBtn: document.getElementById("quiz-next-btn"),
    quizSummary: document.getElementById("quiz-summary"),
    quizSummaryIcon: document.getElementById("quiz-summary-icon"),
    quizSummaryTitle: document.getElementById("quiz-summary-title"),
    quizSummaryScore: document.getElementById("quiz-summary-score"),
    quizSummaryMessage: document.getElementById("quiz-summary-message"),
    quizRetryMissedBtn: document.getElementById("quiz-retry-missed-btn"),
    quizRestartBtn: document.getElementById("quiz-restart-btn"),
    toast: document.getElementById("toast"),
  };

  function resetDeckStateToDefaults() {
    state.statuses = {};
    state.streak = 0;
    state.bestStreak = 0;
    state.lastCardId = null;
    state.prefs = {
      category: "ALL",
      hideKnown: false,
      reviewOnly: false,
      knownOnly: false,
      shuffle: false,
    };
    state.quizScores = {};
    state.quizStreak = 0;
    state.quizBestStreak = 0;
    state.quizPrefs = {
      size: 10,
    };
  }

  function applyDeckDataObject(parsed) {
    if (!parsed || typeof parsed !== "object") return;
    if (parsed.statuses && typeof parsed.statuses === "object") {
      state.statuses = parsed.statuses;
    }
    if (Number.isInteger(parsed.streak) && parsed.streak >= 0) {
      state.streak = parsed.streak;
    }
    if (Number.isInteger(parsed.bestStreak) && parsed.bestStreak >= 0) {
      state.bestStreak = parsed.bestStreak;
    }
    if (Number.isInteger(parsed.lastCardId) && parsed.lastCardId > 0) {
      state.lastCardId = parsed.lastCardId;
    }
    if (parsed.prefs && typeof parsed.prefs === "object") {
      if (typeof parsed.prefs.category === "string") {
        state.prefs.category = parsed.prefs.category;
      }
      if (typeof parsed.prefs.hideKnown === "boolean") {
        state.prefs.hideKnown = parsed.prefs.hideKnown;
      }
      if (typeof parsed.prefs.reviewOnly === "boolean") {
        state.prefs.reviewOnly = parsed.prefs.reviewOnly;
      }
      if (typeof parsed.prefs.knownOnly === "boolean") {
        state.prefs.knownOnly = parsed.prefs.knownOnly;
      }
      if (typeof parsed.prefs.shuffle === "boolean") {
        state.prefs.shuffle = parsed.prefs.shuffle;
      }
    }
    if (parsed.quizScores && typeof parsed.quizScores === "object") {
      state.quizScores = parsed.quizScores;
    }
    if (Number.isInteger(parsed.quizStreak) && parsed.quizStreak >= 0) {
      state.quizStreak = parsed.quizStreak;
    }
    if (Number.isInteger(parsed.quizBestStreak) && parsed.quizBestStreak >= 0) {
      state.quizBestStreak = parsed.quizBestStreak;
    }
    if (parsed.quizPrefs && typeof parsed.quizPrefs === "object") {
      if ([10, 20, "all"].includes(parsed.quizPrefs.size)) {
        state.quizPrefs.size = parsed.quizPrefs.size;
      }
    }
  }

  function loadGlobalState() {
    try {
      const globalRaw = localStorage.getItem(GLOBAL_STORAGE_KEY);
      if (globalRaw) {
        const parsed = JSON.parse(globalRaw);
        if (parsed && typeof parsed === "object") {
          if (parsed.theme === "dark" || parsed.theme === "light") {
            state.theme = parsed.theme;
          }
          if (parsed.mode === "flashcards" || parsed.mode === "quiz") {
            state.mode = parsed.mode;
          }
          if (typeof parsed.activeDeckId === "string" && parsed.activeDeckId) {
            state.activeDeckId = parsed.activeDeckId;
          }
        }
        return;
      }

      // One-time migration from legacy single-deck georgiaStudy.v1 key
      const legacyRaw = localStorage.getItem(LEGACY_STORAGE_KEY);
      if (!legacyRaw) return;
      const legacy = JSON.parse(legacyRaw);
      if (!legacy || typeof legacy !== "object") return;

      if (legacy.theme === "dark" || legacy.theme === "light") {
        state.theme = legacy.theme;
      }
      if (legacy.mode === "flashcards" || legacy.mode === "quiz") {
        state.mode = legacy.mode;
      }
      state.activeDeckId = "georgia";
      localStorage.setItem(
        GLOBAL_STORAGE_KEY,
        JSON.stringify({
          theme: state.theme,
          mode: state.mode,
          activeDeckId: state.activeDeckId,
        })
      );
      localStorage.setItem(
        `${DECK_STORAGE_PREFIX}georgia`,
        JSON.stringify({
          statuses: legacy.statuses || {},
          streak: legacy.streak || 0,
          bestStreak: legacy.bestStreak || 0,
          lastCardId: legacy.lastCardId || null,
          prefs: legacy.prefs || {},
          quizScores: legacy.quizScores || {},
          quizStreak: legacy.quizStreak || 0,
          quizBestStreak: legacy.quizBestStreak || 0,
          quizPrefs: legacy.quizPrefs || {},
        })
      );
    } catch {
      // Ignore corrupt or unavailable localStorage
    }
  }

  function loadDeckState(deckId) {
    resetDeckStateToDefaults();
    try {
      const raw = localStorage.getItem(`${DECK_STORAGE_PREFIX}${deckId}`);
      if (!raw) return;
      applyDeckDataObject(JSON.parse(raw));
    } catch {
      // Ignore corrupt or unavailable localStorage
    }
  }

  function savePersistedState() {
    try {
      localStorage.setItem(
        GLOBAL_STORAGE_KEY,
        JSON.stringify({
          theme: state.theme,
          mode: state.mode,
          activeDeckId: state.activeDeckId,
        })
      );
      if (state.activeDeckId) {
        localStorage.setItem(
          `${DECK_STORAGE_PREFIX}${state.activeDeckId}`,
          JSON.stringify({
            statuses: state.statuses,
            streak: state.streak,
            bestStreak: state.bestStreak,
            lastCardId: state.lastCardId,
            prefs: state.prefs,
            quizScores: state.quizScores,
            quizStreak: state.quizStreak,
            quizBestStreak: state.quizBestStreak,
            quizPrefs: state.quizPrefs,
          })
        );
      }
    } catch {
      // Storage full or disabled
    }
  }

  function renderDeckSelect() {
    const frag = document.createDocumentFragment();
    for (const deck of state.decks) {
      const opt = document.createElement("option");
      opt.value = deck.id;
      opt.textContent = deck.title;
      frag.appendChild(opt);
    }
    el.deckSelect.innerHTML = "";
    el.deckSelect.appendChild(frag);
    if (state.activeDeckId) {
      el.deckSelect.value = state.activeDeckId;
    }
  }

  function applyTheme(theme) {
    state.theme = theme;
    document.documentElement.setAttribute("data-theme", theme);
    const label = theme === "dark" ? "Switch to light mode" : "Switch to dark mode";
    el.themeToggle.setAttribute("aria-label", label);
    el.themeToggle.setAttribute("title", label);
  }

  function setFiltersOpen(open) {
    state.filtersOpen = open;
    el.filtersBackdrop.hidden = !open;
    document.body.classList.toggle("modal-open", open);
    el.filtersToggle.setAttribute("aria-expanded", String(open));
  }

  function hasActiveFilter() {
    if (state.mode === "quiz") {
      return state.prefs.category !== "ALL" || state.quizPrefs.size !== 10;
    }
    return (
      state.prefs.category !== "ALL" ||
      state.prefs.hideKnown ||
      state.prefs.reviewOnly ||
      state.prefs.knownOnly ||
      state.prefs.shuffle
    );
  }

  function showToast(message) {
    el.toast.textContent = message;
    el.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.toast.hidden = true;
    }, 2200);
  }

  function shuffleArray(items) {
    const arr = items.slice();
    for (let i = arr.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  function getCategoryCards(category) {
    if (category === "ALL") return state.cards;
    return state.cards.filter((card) => card.category === category);
  }

  function getQuizScore(cardId) {
    const val = state.quizScores[cardId];
    if (Number.isInteger(val) && val >= QUIZ_MIN_LEVEL && val <= QUIZ_MAX_LEVEL) {
      return val;
    }
    return QUIZ_DEFAULT_LEVEL;
  }

  function getFilteredCards(category) {
    const base = getCategoryCards(category);
    if (state.prefs.reviewOnly) {
      return base.filter((c) => state.statuses[c.id] === "review");
    }
    if (state.prefs.knownOnly) {
      return base.filter((c) => state.statuses[c.id] === "mastered");
    }
    if (state.prefs.hideKnown) {
      return base.filter((c) => state.statuses[c.id] !== "mastered");
    }
    return base;
  }

  function rebuildSessionDeck(focusCardId = null) {
    const matching = getFilteredCards(state.prefs.category);
    const ordered = state.prefs.shuffle
      ? shuffleArray(matching)
      : matching.slice().sort((a, b) => a.id - b.id);

    state.sessionDeck = ordered;
    state.flashcardCategory = state.prefs.category;
    state.sessionCompleted = false;
    state.isFlipped = false;

    if (focusCardId !== null) {
      const idx = ordered.findIndex((c) => c.id === focusCardId);
      state.currentIndex = idx >= 0 ? idx : 0;
    } else {
      state.currentIndex = 0;
    }
  }

  function makeQuizQuestion(card) {
    const lies = state.distractors[String(card.id)] || [];
    const sampledLies = shuffleArray(lies).slice(0, 3);
    const choices = shuffleArray([card.answer, ...sampledLies]);
    return {
      card,
      choices,
      correctIndex: choices.indexOf(card.answer),
      selectedIndex: null,
    };
  }

  function buildQuizSession(customCards = null, isRetry = false) {
    let selectedCards = [];

    if (Array.isArray(customCards)) {
      selectedCards = shuffleArray(customCards);
    } else {
      const pool = getCategoryCards(state.prefs.category).filter((c) => {
        const d = state.distractors[String(c.id)];
        return Array.isArray(d) && d.length >= 3;
      });

      const targetCount =
        state.quizPrefs.size === "all"
          ? pool.length
          : Math.min(state.quizPrefs.size, pool.length);

      if (targetCount >= pool.length) {
        selectedCards = shuffleArray(pool);
      } else {
        const priorityCount = Math.round(targetCount * QUIZ_PRIORITY_RATIO);
        const randomCount = targetCount - priorityCount;

        // Bucket by priority score (0..9), shuffle inside each bucket
        const buckets = new Map();
        for (const card of pool) {
          const score = getQuizScore(card.id);
          if (!buckets.has(score)) buckets.set(score, []);
          buckets.get(score).push(card);
        }

        const pickedIds = new Set();
        const priorityPicks = [];
        const sortedScores = Array.from(buckets.keys()).sort((a, b) => a - b);
        for (const score of sortedScores) {
          if (priorityPicks.length >= priorityCount) break;
          const group = shuffleArray(buckets.get(score));
          for (const card of group) {
            if (priorityPicks.length >= priorityCount) break;
            priorityPicks.push(card);
            pickedIds.add(card.id);
          }
        }

        const remaining = shuffleArray(pool.filter((c) => !pickedIds.has(c.id)));
        const randomPicks = remaining.slice(0, randomCount);

        selectedCards = shuffleArray([...priorityPicks, ...randomPicks]);
      }
    }

    state.quizQuestions = selectedCards.map(makeQuizQuestion);
    state.quizCategory = isRetry ? state.quizCategory : state.prefs.category;
    state.quizIndex = 0;
    state.quizCorrectCount = 0;
    state.quizMissedIds = [];
    state.quizCompleted = false;
    state.quizIsRetryRound = isRetry;
  }

  function renderModeChrome() {
    const isQuiz = state.mode === "quiz";
    el.tabFlashcards.classList.toggle("active", !isQuiz);
    el.tabFlashcards.setAttribute("aria-selected", String(!isQuiz));
    el.tabQuiz.classList.toggle("active", isQuiz);
    el.tabQuiz.setAttribute("aria-selected", String(isQuiz));
    el.tabQuiz.disabled = !state.quizAvailable;

    el.flashcardStage.hidden = isQuiz;
    el.quizStage.hidden = !isQuiz;
    el.shortcutFlashcards.hidden = isQuiz;
    el.shortcutQuiz.hidden = !isQuiz;

    el.filtersDrawer.querySelectorAll("[data-mode-only]").forEach((node) => {
      node.hidden = node.dataset.modeOnly !== state.mode;
    });

    el.resetBtn.textContent = isQuiz ? "Reset Quiz Scores" : "Reset Progress";
  }

  function renderHeaderStats() {
    const total = state.cards.length;
    if (state.mode === "quiz") {
      const roundTotal = state.quizQuestions.length;
      el.masteryText.textContent = `${state.quizCorrectCount}/${roundTotal}`;
      el.bestStreak.textContent = String(state.quizBestStreak);
    } else {
      const mastered = state.cards.filter((c) => state.statuses[c.id] === "mastered").length;
      el.masteryText.textContent = `${mastered}/${total}`;
      el.streakText.textContent = String(state.streak);
      el.bestStreak.textContent = String(state.bestStreak);
    }
    el.filterDot.hidden = !hasActiveFilter();
  }

  function renderFilterToggles() {
    const base = getCategoryCards(state.prefs.category);
    const review = base.filter((c) => state.statuses[c.id] === "review").length;
    const known = base.filter((c) => state.statuses[c.id] === "mastered").length;

    el.hideKnownToggle.setAttribute("aria-pressed", String(state.prefs.hideKnown));
    el.reviewOnlyToggle.setAttribute("aria-pressed", String(state.prefs.reviewOnly));
    el.reviewOnlyToggle.disabled = review === 0 && !state.prefs.reviewOnly;
    el.countReview.textContent = String(review);
    el.knownOnlyToggle.setAttribute("aria-pressed", String(state.prefs.knownOnly));
    el.knownOnlyToggle.disabled = known === 0 && !state.prefs.knownOnly;
    el.countKnown.textContent = String(known);

    el.quizSizeGroup.querySelectorAll(".size-btn").forEach((btn) => {
      const val = btn.dataset.size === "all" ? "all" : Number(btn.dataset.size);
      btn.classList.toggle("active", val === state.quizPrefs.size);
    });
  }

  function renderOrderToggle() {
    el.orderToggle.setAttribute("aria-pressed", String(state.prefs.shuffle));
    el.orderLabel.textContent = state.prefs.shuffle ? "Shuffled" : "In Order";
    el.reshuffleBtn.hidden = !state.prefs.shuffle;
  }

  function renderBreakdown() {
    const frag = document.createDocumentFragment();
    const isQuiz = state.mode === "quiz";

    const makeTile = (value, label, cardsInGroup, extraClass = "") => {
      let countLabel = "";
      let pct = 0;

      if (isQuiz) {
        // 0..3 all map to 0% (never negative); 9 maps to 100%
        const range = QUIZ_MAX_LEVEL - QUIZ_DEFAULT_LEVEL;
        const ratioSum = cardsInGroup.reduce(
          (acc, c) => acc + Math.max(0, getQuizScore(c.id) - QUIZ_DEFAULT_LEVEL) / range,
          0
        );
        pct = cardsInGroup.length ? Math.round((ratioSum / cardsInGroup.length) * 100) : 0;
        countLabel = `${pct}%`;
      } else {
        const mastered = cardsInGroup.filter((c) => state.statuses[c.id] === "mastered").length;
        pct = cardsInGroup.length ? Math.round((mastered / cardsInGroup.length) * 100) : 0;
        countLabel = `${mastered} / ${cardsInGroup.length}`;
      }

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className =
        "breakdown-item" +
        (extraClass ? ` ${extraClass}` : "") +
        (state.prefs.category === value ? " active" : "");
      btn.dataset.category = value;
      btn.innerHTML = `
        <div class="breakdown-item-top">
          <span class="breakdown-item-name">${escapeHtml(label)}</span>
          <span class="breakdown-item-count">${countLabel}</span>
        </div>
        <div class="mini-track" aria-hidden="true">
          <div class="mini-fill" style="width: ${pct}%"></div>
        </div>
      `;
      return btn;
    };

    frag.appendChild(makeTile("ALL", "All Categories", state.cards, "is-all"));
    for (const cat of state.categories) {
      frag.appendChild(makeTile(cat, cat, getCategoryCards(cat)));
    }

    el.breakdownGrid.innerHTML = "";
    el.breakdownGrid.appendChild(frag);
  }

  function setFlip(flipped) {
    state.isFlipped = flipped;
    el.flashcard.classList.toggle("is-flipped", flipped);
    el.flashcard.setAttribute("aria-pressed", String(flipped));
    if (el.cardFront) el.cardFront.setAttribute("aria-hidden", String(flipped));
    if (el.cardBack) el.cardBack.setAttribute("aria-hidden", String(!flipped));
  }

  function renderFlashcardStage() {
    const deck = state.sessionDeck;
    const catLabel = state.prefs.category === "ALL" ? "All" : state.prefs.category;
    const parts = [catLabel];
    if (state.prefs.reviewOnly) {
      parts.push("Flagged");
    } else if (state.prefs.knownOnly) {
      parts.push("Known");
    } else if (state.prefs.hideKnown) {
      parts.push("Hide Known");
    }
    if (state.prefs.shuffle) parts.push("Shuffled");
    el.deckFilterSummary.textContent = parts.join(" · ");

    if (deck.length === 0) {
      el.cardArea.hidden = true;
      el.emptyState.hidden = false;
      el.deckPosition.textContent = "0 cards";
      el.deckProgressFill.style.width = "0%";
      el.emptyIcon.textContent = "🎉";

      const showAllLabel =
        state.prefs.category === "ALL"
          ? "Show All Cards"
          : `Show All in ${state.prefs.category}`;

      if (state.prefs.reviewOnly) {
        el.emptyTitle.textContent = "No flagged cards";
        el.emptyMessage.textContent =
          "Nice work! Everything in this category is either unseen or marked Known.";
        el.statePrimaryBtn.textContent = showAllLabel;
        el.statePrimaryBtn.onclick = () => {
          state.prefs.reviewOnly = false;
          savePersistedState();
          rebuildSessionDeck();
          renderAll();
        };
      } else if (state.prefs.knownOnly) {
        el.emptyTitle.textContent = "No known cards";
        el.emptyMessage.textContent =
          "Tap Know It on cards as you study and they'll appear here for review.";
        el.statePrimaryBtn.textContent = showAllLabel;
        el.statePrimaryBtn.onclick = () => {
          state.prefs.knownOnly = false;
          savePersistedState();
          rebuildSessionDeck();
          renderAll();
        };
      } else if (state.prefs.hideKnown) {
        el.emptyTitle.textContent = "All caught up!";
        el.emptyMessage.textContent =
          "Every card in this category is marked Known.";
        el.statePrimaryBtn.textContent = showAllLabel;
        el.statePrimaryBtn.onclick = () => {
          state.prefs.hideKnown = false;
          savePersistedState();
          rebuildSessionDeck();
          renderAll();
        };
      } else {
        el.emptyTitle.textContent = "No cards match this filter";
        el.emptyMessage.textContent = "Switch back to All Cards to keep studying.";
        el.statePrimaryBtn.textContent = "Show All Cards";
        el.statePrimaryBtn.onclick = () => {
          state.prefs.category = "ALL";
          state.prefs.hideKnown = false;
          state.prefs.reviewOnly = false;
          state.prefs.knownOnly = false;
          savePersistedState();
          rebuildSessionDeck();
          renderAll();
        };
      }

      el.stateSecondaryBtn.hidden = true;
      return;
    }

    if (state.sessionCompleted) {
      el.cardArea.hidden = true;
      el.emptyState.hidden = false;
      el.deckPosition.textContent = `Done · ${deck.length} card${deck.length === 1 ? "" : "s"}`;
      el.deckProgressFill.style.width = "100%";

      const reviewCards = getCategoryCards(state.prefs.category).filter(
        (c) => state.statuses[c.id] === "review"
      );
      el.emptyIcon.textContent = "🍑";
      el.emptyTitle.textContent = "Pass complete!";
      el.emptyMessage.textContent =
        reviewCards.length > 0
          ? `You finished all ${deck.length} card${deck.length === 1 ? "" : "s"} in this pass. ${reviewCards.length} card${reviewCards.length === 1 ? " is" : "s are"} flagged.`
          : `You finished all ${deck.length} card${deck.length === 1 ? "" : "s"} in this pass with none flagged!`;

      el.statePrimaryBtn.textContent = "Restart This Deck";
      el.statePrimaryBtn.onclick = () => {
        rebuildSessionDeck();
        renderAll();
      };

      if (reviewCards.length > 0) {
        el.stateSecondaryBtn.hidden = false;
        el.stateSecondaryBtn.textContent = `Practice Flagged (${reviewCards.length})`;
        el.stateSecondaryBtn.onclick = () => {
          state.prefs.reviewOnly = true;
          state.prefs.knownOnly = false;
          savePersistedState();
          rebuildSessionDeck();
          renderAll();
        };
      } else {
        el.stateSecondaryBtn.hidden = true;
      }
      return;
    }

    el.emptyState.hidden = true;
    el.cardArea.hidden = false;

    const card = deck[state.currentIndex];
    const status = state.statuses[card.id] || "new";

    el.deckPosition.textContent = `Card ${state.currentIndex + 1} of ${deck.length}`;
    const pct = Math.round(((state.currentIndex + 1) / deck.length) * 100);
    el.deckProgressFill.style.width = `${pct}%`;

    el.frontCategory.textContent = card.category;
    el.backCategory.textContent = card.category;
    el.frontCardId.textContent = `#${card.id}`;
    el.backCardId.textContent = `#${card.id}`;
    el.frontText.textContent = card.question;
    el.backText.textContent = card.answer;

    el.frontStatus.className = "status-badge";
    if (status === "mastered") {
      el.frontStatus.classList.add("status-mastered");
      el.frontStatus.textContent = "Known";
    } else if (status === "review") {
      el.frontStatus.classList.add("status-review");
      el.frontStatus.textContent = "Flagged";
    } else {
      el.frontStatus.classList.add("status-new");
      el.frontStatus.textContent = "New";
    }

    const isReview = status === "review";
    const isMastered = status === "mastered";
    el.reviewBtn.classList.toggle("is-active", isReview);
    el.reviewBtn.setAttribute("aria-pressed", String(isReview));
    el.reviewBtn.title = isReview ? "Tap to unflag this card" : "Flag this card";
    el.reviewBtn.querySelector("span").textContent = isReview ? "Unflag" : "Flag";
    el.masteredBtn.classList.toggle("is-active", isMastered);
    el.masteredBtn.setAttribute("aria-pressed", String(isMastered));
    el.masteredBtn.title = isMastered ? "Tap to clear Known tag" : "Mark as Known";
    el.masteredBtn.querySelector("span").textContent = isMastered ? "Clear Known" : "Know It";

    setFlip(state.isFlipped);

    el.prevBtn.disabled = state.currentIndex === 0;
    const isLastCard = state.currentIndex >= deck.length - 1;
    el.nextBtn.disabled = false;
    el.nextBtn.querySelector("span").textContent = isLastCard ? "Finish" : "Next";
    el.nextBtn.setAttribute("aria-label", isLastCard ? "Finish pass" : "Next card");
  }

  function renderQuizStage() {
    const total = state.quizQuestions.length;
    const catLabel = state.prefs.category === "ALL" ? "All" : state.prefs.category;
    const sizeLabel = state.quizIsRetryRound
      ? "Retry Missed"
      : state.quizPrefs.size === "all"
        ? "All"
        : `${state.quizPrefs.size}`;
    el.quizFilterSummary.textContent = `${catLabel} · ${sizeLabel}`;
    el.quizStreakText.textContent = String(state.quizStreak);

    if (total === 0) {
      el.quizCardArea.hidden = true;
      el.quizSummary.hidden = false;
      el.quizPosition.textContent = "0 questions";
      el.quizProgressFill.style.width = "0%";
      el.quizSummaryIcon.textContent = "📭";
      el.quizSummaryTitle.textContent = "No quiz questions available";
      el.quizSummaryScore.textContent = "";
      el.quizSummaryMessage.textContent = "Try switching back to All Categories.";
      el.quizRetryMissedBtn.hidden = true;
      return;
    }

    if (state.quizCompleted) {
      el.quizCardArea.hidden = true;
      el.quizSummary.hidden = false;
      el.quizPosition.textContent = `Done · ${total} questions`;
      el.quizProgressFill.style.width = "100%";

      const pct = Math.round((state.quizCorrectCount / total) * 100);
      const missedCount = state.quizMissedIds.length;
      el.quizSummaryIcon.textContent = pct >= 80 ? "🍑" : pct >= 50 ? "👍" : "💪";
      el.quizSummaryTitle.textContent =
        pct === 100 ? "Perfect round!" : pct >= 80 ? "Great job!" : "Round complete!";
      el.quizSummaryScore.textContent = `${state.quizCorrectCount} / ${total} · ${pct}%`;
      el.quizSummaryMessage.textContent =
        missedCount === 0
          ? "Great work — you got every question right!"
          : `You missed ${missedCount} question${missedCount === 1 ? "" : "s"}. Tap Retry Missed to practice ${missedCount === 1 ? "it" : "them"} right away.`;

      if (missedCount > 0) {
        el.quizRetryMissedBtn.hidden = false;
        el.quizRetryMissedBtn.textContent = `Retry Missed (${missedCount})`;
      } else {
        el.quizRetryMissedBtn.hidden = true;
      }
      return;
    }

    el.quizSummary.hidden = true;
    el.quizCardArea.hidden = false;

    const q = state.quizQuestions[state.quizIndex];
    const answered = q.selectedIndex !== null;

    el.quizPosition.textContent = `Question ${state.quizIndex + 1} of ${total}`;
    const pct = Math.round(((state.quizIndex + (answered ? 1 : 0)) / total) * 100);
    el.quizProgressFill.style.width = `${pct}%`;

    el.quizCategory.textContent = q.card.category;
    el.quizCardId.textContent = `#${q.card.id}`;
    el.quizQuestion.textContent = q.card.question;

    const frag = document.createDocumentFragment();
    q.choices.forEach((choiceText, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "quiz-option";
      btn.dataset.index = String(idx);
      btn.disabled = answered;

      if (answered) {
        if (idx === q.correctIndex) {
          btn.classList.add("is-correct");
        } else if (idx === q.selectedIndex) {
          btn.classList.add("is-wrong");
        } else {
          btn.classList.add("is-dimmed");
        }
      }

      btn.innerHTML = `
        <span class="option-letter">${OPTION_LABELS[idx]}</span>
        <span class="option-text">${escapeHtml(choiceText)}</span>
      `;
      frag.appendChild(btn);
    });

    el.quizOptions.innerHTML = "";
    el.quizOptions.appendChild(frag);

    if (answered) {
      const isCorrect = q.selectedIndex === q.correctIndex;
      el.quizFeedbackBar.hidden = false;
      el.quizFeedbackText.className =
        "quiz-feedback-text " + (isCorrect ? "is-correct" : "is-wrong");
      el.quizFeedbackText.textContent = isCorrect
        ? "Correct!"
        : "Not quite — the correct answer is highlighted above.";
      el.quizNextBtn.textContent =
        state.quizIndex >= total - 1 ? "See Results" : "Next Question →";
    } else {
      el.quizFeedbackBar.hidden = true;
    }
  }

  function renderAll() {
    renderModeChrome();
    renderHeaderStats();
    renderFilterToggles();
    renderOrderToggle();
    if (state.mode === "quiz") {
      renderQuizStage();
    } else {
      renderFlashcardStage();
    }
    renderBreakdown();
  }

  function switchMode(newMode) {
    if (newMode === "quiz" && !state.quizAvailable) {
      showToast("Quiz data unavailable");
      return;
    }
    if (state.mode === newMode) return;
    state.mode = newMode;
    savePersistedState();
    if (
      newMode === "quiz" &&
      (state.quizQuestions.length === 0 || state.quizCategory !== state.prefs.category)
    ) {
      buildQuizSession();
    } else if (
      newMode === "flashcards" &&
      state.flashcardCategory !== state.prefs.category
    ) {
      rebuildSessionDeck();
    }
    renderAll();
  }

  function goToIndex(index) {
    if (state.sessionDeck.length === 0) return;
    if (index >= state.sessionDeck.length) {
      if (!state.sessionCompleted) {
        state.sessionCompleted = true;
        setFlip(false);
        renderFlashcardStage();
      }
      return;
    }
    const clamped = Math.max(0, Math.min(state.sessionDeck.length - 1, index));
    if (clamped === state.currentIndex && !state.sessionCompleted) return;
    state.currentIndex = clamped;
    state.lastCardId = state.sessionDeck[clamped].id;
    state.sessionCompleted = false;
    savePersistedState();
    setFlip(false);
    renderFlashcardStage();
  }

  function gradeCurrentCard(status) {
    if (state.sessionCompleted || state.sessionDeck.length === 0) return;
    const card = state.sessionDeck[state.currentIndex];
    if (state.statuses[card.id] === status) {
      delete state.statuses[card.id];
      if (status === "mastered" && state.streak > 0) {
        state.streak -= 1;
      }
      savePersistedState();
      renderHeaderStats();
      renderFilterToggles();
      renderBreakdown();
      renderFlashcardStage();
      showToast(status === "mastered" ? "Removed Known tag" : "Unflagged card");
      return;
    }
    state.statuses[card.id] = status;

    if (status === "mastered") {
      state.streak += 1;
      if (state.streak > state.bestStreak) {
        state.bestStreak = state.streak;
      }
    } else {
      state.streak = 0;
    }

    savePersistedState();
    renderHeaderStats();
    renderFilterToggles();
    renderBreakdown();
    renderFlashcardStage();
  }

  function selectQuizOption(optionIndex) {
    if (state.quizCompleted || state.quizQuestions.length === 0) return;
    const q = state.quizQuestions[state.quizIndex];
    if (q.selectedIndex !== null) return;
    if (optionIndex < 0 || optionIndex >= q.choices.length) return;

    q.selectedIndex = optionIndex;
    const currentLevel = getQuizScore(q.card.id);
    const isCorrect = optionIndex === q.correctIndex;

    if (isCorrect) {
      state.quizScores[q.card.id] = Math.min(QUIZ_MAX_LEVEL, currentLevel + 1);
      state.quizCorrectCount += 1;
      state.quizStreak += 1;
      if (state.quizStreak > state.quizBestStreak) {
        state.quizBestStreak = state.quizStreak;
      }
    } else {
      state.quizScores[q.card.id] = Math.max(QUIZ_MIN_LEVEL, currentLevel - 1);
      if (!state.quizMissedIds.includes(q.card.id)) {
        state.quizMissedIds.push(q.card.id);
      }
      state.quizStreak = 0;
    }

    savePersistedState();
    renderHeaderStats();
    renderBreakdown();
    renderQuizStage();
  }

  function advanceQuiz() {
    if (state.quizCompleted || state.quizQuestions.length === 0) return;
    const q = state.quizQuestions[state.quizIndex];
    if (q.selectedIndex === null) return;

    if (state.quizIndex < state.quizQuestions.length - 1) {
      state.quizIndex += 1;
    } else {
      state.quizCompleted = true;
    }
    if (document.activeElement && typeof document.activeElement.blur === "function") {
      document.activeElement.blur();
    }
    renderQuizStage();
  }

  function reshuffleDeck() {
    state.prefs.shuffle = true;
    savePersistedState();
    rebuildSessionDeck();
    renderAll();
    showToast("Deck reshuffled");
  }

  function toggleShuffle() {
    state.prefs.shuffle = !state.prefs.shuffle;
    savePersistedState();
    rebuildSessionDeck();
    renderAll();
    showToast(state.prefs.shuffle ? "Shuffled deck" : `Ordered 1 → ${state.cards.length}`);
  }

  function selectCategory(category, closeDrawer = false) {
    state.prefs.category = category;
    savePersistedState();
    if (state.mode === "quiz") {
      buildQuizSession();
    } else {
      rebuildSessionDeck();
    }
    if (closeDrawer) setFiltersOpen(false);
    renderAll();
  }

  function toggleHideKnown() {
    state.prefs.hideKnown = !state.prefs.hideKnown;
    if (state.prefs.hideKnown) {
      state.prefs.reviewOnly = false;
      state.prefs.knownOnly = false;
    }
    savePersistedState();
    rebuildSessionDeck();
    renderAll();
    showToast(
      state.prefs.hideKnown ? "Hiding known cards" : "Showing all cards"
    );
  }

  function toggleReviewOnly() {
    state.prefs.reviewOnly = !state.prefs.reviewOnly;
    if (state.prefs.reviewOnly) {
      state.prefs.hideKnown = false;
      state.prefs.knownOnly = false;
    }
    savePersistedState();
    rebuildSessionDeck();
    renderAll();
  }

  function toggleKnownOnly() {
    state.prefs.knownOnly = !state.prefs.knownOnly;
    if (state.prefs.knownOnly) {
      state.prefs.reviewOnly = false;
      state.prefs.hideKnown = false;
    }
    savePersistedState();
    rebuildSessionDeck();
    renderAll();
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function bindEvents() {
    el.themeToggle.addEventListener("click", () => {
      applyTheme(state.theme === "dark" ? "light" : "dark");
      savePersistedState();
    });

    el.tabFlashcards.addEventListener("click", () => switchMode("flashcards"));
    el.tabQuiz.addEventListener("click", () => switchMode("quiz"));

    el.filtersToggle.addEventListener("click", () => {
      setFiltersOpen(!state.filtersOpen);
    });

    el.filtersClose.addEventListener("click", () => {
      setFiltersOpen(false);
    });

    el.filtersBackdrop.addEventListener("click", (event) => {
      if (event.target === el.filtersBackdrop) {
        setFiltersOpen(false);
      }
    });

    el.deckFilterSummary.addEventListener("click", () => {
      setFiltersOpen(!state.filtersOpen);
    });

    el.quizFilterSummary.addEventListener("click", () => {
      setFiltersOpen(!state.filtersOpen);
    });

    el.deckSelect.addEventListener("change", async () => {
      const nextId = el.deckSelect.value;
      if (!nextId || nextId === state.activeDeckId) return;
      try {
        await loadDeck(nextId);
        const info = state.decks.find((d) => d.id === nextId);
        setFiltersOpen(false);
        showToast(`Switched to ${info ? info.title : nextId}`);
      } catch (err) {
        showToast(`Could not load deck: ${err.message}`);
        el.deckSelect.value = state.activeDeckId;
      }
    });

    el.breakdownGrid.addEventListener("click", (event) => {
      const btn = event.target.closest(".breakdown-item");
      if (!btn) return;
      selectCategory(btn.dataset.category, true);
    });

    el.hideKnownToggle.addEventListener("click", toggleHideKnown);
    el.reviewOnlyToggle.addEventListener("click", toggleReviewOnly);
    el.knownOnlyToggle.addEventListener("click", toggleKnownOnly);

    el.orderToggle.addEventListener("click", toggleShuffle);
    el.reshuffleBtn.addEventListener("click", reshuffleDeck);

    el.quizSizeGroup.addEventListener("click", (event) => {
      const btn = event.target.closest(".size-btn");
      if (!btn) return;
      state.quizPrefs.size = btn.dataset.size === "all" ? "all" : Number(btn.dataset.size);
      savePersistedState();
      buildQuizSession();
      renderAll();
    });

    el.quizNewBtn.addEventListener("click", () => {
      buildQuizSession();
      setFiltersOpen(false);
      renderAll();
      showToast("New quiz started");
    });

    el.quizOptions.addEventListener("click", (event) => {
      const btn = event.target.closest(".quiz-option");
      if (!btn || btn.disabled) return;
      selectQuizOption(Number(btn.dataset.index));
    });

    el.quizNextBtn.addEventListener("click", advanceQuiz);

    el.quizRestartBtn.addEventListener("click", () => {
      buildQuizSession();
      renderAll();
    });

    el.quizRetryMissedBtn.addEventListener("click", () => {
      const missedCards = state.cards.filter((c) => state.quizMissedIds.includes(c.id));
      buildQuizSession(missedCards, true);
      renderAll();
    });

    // Touch swipe left/right on flashcard without breaking tap-to-flip
    el.flashcard.addEventListener(
      "touchstart",
      (event) => {
        if (event.touches.length !== 1) return;
        touchStartX = event.touches[0].clientX;
        touchStartY = event.touches[0].clientY;
        touchMoved = false;
      },
      { passive: true }
    );

    el.flashcard.addEventListener(
      "touchmove",
      (event) => {
        if (event.touches.length !== 1) return;
        const dx = Math.abs(event.touches[0].clientX - touchStartX);
        const dy = Math.abs(event.touches[0].clientY - touchStartY);
        if (dx > 12 || dy > 12) touchMoved = true;
      },
      { passive: true }
    );

    el.flashcard.addEventListener(
      "touchend",
      (event) => {
        if (!touchMoved || event.changedTouches.length !== 1) return;
        const dx = event.changedTouches[0].clientX - touchStartX;
        const dy = event.changedTouches[0].clientY - touchStartY;
        if (Math.abs(dx) > 55 && Math.abs(dy) < 40) {
          suppressNextClick = true;
          if (dx < 0) {
            goToIndex(state.currentIndex + 1);
          } else {
            goToIndex(state.currentIndex - 1);
          }
          setTimeout(() => {
            suppressNextClick = false;
          }, 250);
        }
      },
      { passive: true }
    );

    el.flashcard.addEventListener("click", () => {
      if (suppressNextClick) return;
      setFlip(!state.isFlipped);
    });

    el.flashcard.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        setFlip(!state.isFlipped);
      }
    });

    el.prevBtn.addEventListener("click", () => goToIndex(state.currentIndex - 1));
    el.nextBtn.addEventListener("click", () => goToIndex(state.currentIndex + 1));
    el.reviewBtn.addEventListener("click", () => gradeCurrentCard("review"));
    el.masteredBtn.addEventListener("click", () => gradeCurrentCard("mastered"));

    el.resetBtn.addEventListener("click", () => {
      if (state.mode === "quiz") {
        const ok = window.confirm(
          "Reset all quiz progress and streaks on this device?"
        );
        if (!ok) return;
        state.quizScores = {};
        state.quizStreak = 0;
        state.quizBestStreak = 0;
        savePersistedState();
        buildQuizSession();
        setFiltersOpen(false);
        renderAll();
        showToast("Quiz scores reset");
      } else {
        const ok = window.confirm(
          "Reset all flashcard progress and streaks on this device?"
        );
        if (!ok) return;
        state.statuses = {};
        state.streak = 0;
        state.bestStreak = 0;
        state.lastCardId = null;
        savePersistedState();
        rebuildSessionDeck();
        setFiltersOpen(false);
        renderAll();
        showToast("Progress reset");
      }
    });

    document.addEventListener("keydown", (event) => {
      const target = event.target;
      const isTyping =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable);
      if (isTyping || event.metaKey || event.ctrlKey || event.altKey) return;

      if (event.key.toLowerCase() === "f") {
        setFiltersOpen(!state.filtersOpen);
        return;
      }
      if (event.key === "Escape" && state.filtersOpen) {
        setFiltersOpen(false);
        return;
      }

      if (state.filtersOpen) return;

      if (state.mode === "quiz") {
        if (["1", "2", "3", "4"].includes(event.key)) {
          selectQuizOption(Number(event.key) - 1);
        } else if (
          event.key === "Enter" ||
          event.key === " " ||
          event.key === "ArrowRight"
        ) {
          if (target && target.tagName === "BUTTON" && (event.key === "Enter" || event.key === " ")) {
            return;
          }
          const q = state.quizQuestions[state.quizIndex];
          if (q && q.selectedIndex !== null) {
            event.preventDefault();
            advanceQuiz();
          }
        }
        return;
      }

      if (event.key === " ") {
        if (target && (target.tagName === "BUTTON" || target === el.flashcard)) return;
        event.preventDefault();
        if (!el.cardArea.hidden) setFlip(!state.isFlipped);
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        goToIndex(state.currentIndex - 1);
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        goToIndex(state.currentIndex + 1);
      } else if (event.key === "1") {
        gradeCurrentCard("review");
      } else if (event.key === "2") {
        gradeCurrentCard("mastered");
      } else if (event.key.toLowerCase() === "s") {
        toggleShuffle();
      }
    });
  }

  async function loadDeck(deckId) {
    // Save current deck progress before switching
    if (state.activeDeckId) {
      savePersistedState();
    }

    const deckMeta = state.decks.find((d) => d.id === deckId) || { id: deckId, title: deckId };
    const cardsUrl = `./decks/${encodeURIComponent(deckId)}/cards.json`;
    const distUrl = `./decks/${encodeURIComponent(deckId)}/distractors.json`;

    const [cardsRes, distRes] = await Promise.all([
      fetch(cardsUrl, { cache: "no-store" }),
      fetch(distUrl, { cache: "no-store" }).catch(() => null),
    ]);

    if (!cardsRes.ok) {
      throw new Error(`HTTP ${cardsRes.status} while loading ${cardsUrl}`);
    }
    const data = await cardsRes.json();
    if (!Array.isArray(data) || data.length === 0) {
      throw new Error(`${cardsUrl} is empty or not a JSON array.`);
    }

    let nextDistractors = {};
    let nextQuizAvailable = false;
    if (distRes && distRes.ok) {
      const distData = await distRes.json();
      if (distData && typeof distData === "object") {
        nextDistractors = distData;
        nextQuizAvailable = true;
      }
    }

    state.activeDeckId = deckId;
    state.cards = data.slice().sort((a, b) => a.id - b.id);
    state.distractors = nextDistractors;
    state.quizAvailable = nextQuizAvailable;

    loadDeckState(deckId);

    if (state.mode === "quiz" && !state.quizAvailable) {
      state.mode = "flashcards";
    }

    const seenCategories = new Set();
    state.categories = [];
    for (const card of state.cards) {
      if (!seenCategories.has(card.category)) {
        seenCategories.add(card.category);
        state.categories.push(card.category);
      }
    }

    if (state.prefs.category !== "ALL" && !seenCategories.has(state.prefs.category)) {
      state.prefs.category = "ALL";
    }

    if (el.brandTitle) el.brandTitle.textContent = deckMeta.title;
    document.title = deckMeta.title;

    renderDeckSelect();
    savePersistedState();

    // In Order resumes where you left off; Shuffled seeds a fresh random order each visit
    const resumeId = !state.prefs.shuffle ? state.lastCardId : null;
    rebuildSessionDeck(resumeId);
    if (state.quizAvailable) {
      buildQuizSession();
    } else {
      state.quizQuestions = [];
      state.quizCategory = null;
    }

    el.loadError.hidden = true;
    renderAll();
  }

  async function init() {
    loadGlobalState();
    applyTheme(state.theme);
    bindEvents();

    try {
      const indexRes = await fetch(DECKS_INDEX_URL, { cache: "no-store" });
      if (!indexRes.ok) {
        throw new Error(`HTTP ${indexRes.status} while loading ${DECKS_INDEX_URL}`);
      }
      const indexData = await indexRes.json();
      if (!Array.isArray(indexData) || indexData.length === 0) {
        throw new Error("decks/index.json is empty or not a JSON array.");
      }

      state.decks = indexData.filter(
        (d) => d && typeof d.id === "string" && typeof d.title === "string"
      );
      if (state.decks.length === 0) {
        throw new Error("No valid deck entries found in decks/index.json.");
      }

      const validActive = state.decks.some((d) => d.id === state.activeDeckId);
      const initialDeckId = validActive ? state.activeDeckId : state.decks[0].id;
      await loadDeck(initialDeckId);
    } catch (err) {
      el.loadError.hidden = false;
      el.loadErrorMessage.textContent = `${err.message}. If opening locally, run a simple HTTP server (for example: python -m http.server 8000) and visit http://localhost:8000.`;
      el.flashcardStage.hidden = true;
      el.quizStage.hidden = true;
      el.deckPosition.textContent = "Failed to load";
    }
  }

  init();
})();
