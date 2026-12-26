(() => {
  "use strict";

  const STORAGE_KEY = "georgiaStudy.v1";
  const CARDS_URL = "./cards.json";

  const state = {
    cards: [],
    categories: [],
    statuses: {}, // { [cardId]: "mastered" | "review" }
    theme: "light",
    streak: 0,
    bestStreak: 0,
    prefs: {
      category: "ALL",
      queue: "all", // "all" | "unseen" | "review" | "mastered"
      shuffle: false,
    },
    filtersOpen: false,
    sessionDeck: [],
    currentIndex: 0,
    isFlipped: false,
    sessionCompleted: false,
  };

  let toastTimer = null;
  let touchStartX = 0;
  let touchStartY = 0;
  let touchMoved = false;
  let suppressNextClick = false;

  const el = {
    masteryText: document.getElementById("mastery-text"),
    filtersToggle: document.getElementById("filters-toggle"),
    filtersClose: document.getElementById("filters-close"),
    filtersDrawer: document.getElementById("filters-drawer"),
    filterDot: document.getElementById("filter-dot"),
    streakText: document.getElementById("streak-text"),
    bestStreak: document.getElementById("best-streak"),
    themeToggle: document.getElementById("theme-toggle"),
    loadError: document.getElementById("load-error"),
    loadErrorMessage: document.getElementById("load-error-message"),
    categoryChips: document.getElementById("category-chips"),
    queueFilters: document.getElementById("queue-filters"),
    countAll: document.getElementById("count-all"),
    countUnseen: document.getElementById("count-unseen"),
    countReview: document.getElementById("count-review"),
    countMastered: document.getElementById("count-mastered"),
    orderToggle: document.getElementById("order-toggle"),
    orderLabel: document.getElementById("order-label"),
    jumpForm: document.getElementById("jump-form"),
    jumpInput: document.getElementById("jump-input"),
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
    toast: document.getElementById("toast"),
  };

  function loadPersistedState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        if (parsed.statuses && typeof parsed.statuses === "object") {
          state.statuses = parsed.statuses;
        }
        if (parsed.theme === "dark" || parsed.theme === "light") {
          state.theme = parsed.theme;
        }
        if (Number.isInteger(parsed.streak) && parsed.streak >= 0) {
          state.streak = parsed.streak;
        }
        if (Number.isInteger(parsed.bestStreak) && parsed.bestStreak >= 0) {
          state.bestStreak = parsed.bestStreak;
        }
        if (parsed.prefs && typeof parsed.prefs === "object") {
          if (typeof parsed.prefs.category === "string") {
            state.prefs.category = parsed.prefs.category;
          }
          if (["all", "unseen", "review", "mastered"].includes(parsed.prefs.queue)) {
            state.prefs.queue = parsed.prefs.queue;
          }
          if (typeof parsed.prefs.shuffle === "boolean") {
            state.prefs.shuffle = parsed.prefs.shuffle;
          }
        }
      }
    } catch {
      // Ignore corrupt or unavailable localStorage
    }
  }

  function savePersistedState() {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          statuses: state.statuses,
          theme: state.theme,
          streak: state.streak,
          bestStreak: state.bestStreak,
          prefs: state.prefs,
        })
      );
    } catch {
      // Storage full or disabled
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
    el.filtersDrawer.hidden = !open;
    el.filtersToggle.setAttribute("aria-expanded", String(open));
  }

  function hasActiveFilter() {
    return (
      state.prefs.category !== "ALL" ||
      state.prefs.queue !== "all" ||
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

  function getFilteredCards(category, queue) {
    const base = getCategoryCards(category);
    if (queue === "all") return base;
    if (queue === "unseen") return base.filter((c) => !state.statuses[c.id]);
    if (queue === "review") return base.filter((c) => state.statuses[c.id] === "review");
    if (queue === "mastered") return base.filter((c) => state.statuses[c.id] === "mastered");
    return base;
  }

  function rebuildSessionDeck(focusCardId = null) {
    const matching = getFilteredCards(state.prefs.category, state.prefs.queue);
    const ordered = state.prefs.shuffle
      ? shuffleArray(matching)
      : matching.slice().sort((a, b) => a.id - b.id);

    state.sessionDeck = ordered;
    state.sessionCompleted = false;
    state.isFlipped = false;

    if (focusCardId !== null) {
      const idx = ordered.findIndex((c) => c.id === focusCardId);
      state.currentIndex = idx >= 0 ? idx : 0;
    } else {
      state.currentIndex = 0;
    }
  }

  function renderHeaderStats() {
    const total = state.cards.length;
    const mastered = state.cards.filter((c) => state.statuses[c.id] === "mastered").length;
    el.masteryText.textContent = `${mastered}/${total}`;
    el.streakText.textContent = String(state.streak);
    el.bestStreak.textContent = String(state.bestStreak);
    el.filterDot.hidden = !hasActiveFilter();
  }

  function renderCategoryChips() {
    const frag = document.createDocumentFragment();

    const makeChip = (value, label, count) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.role = "tab";
      btn.className = "chip" + (state.prefs.category === value ? " active" : "");
      btn.setAttribute("aria-selected", String(state.prefs.category === value));
      btn.dataset.category = value;
      btn.innerHTML = `<span>${escapeHtml(label)}</span><span class="chip-count">${count}</span>`;
      return btn;
    };

    frag.appendChild(makeChip("ALL", "All Categories", state.cards.length));
    for (const cat of state.categories) {
      const count = getCategoryCards(cat).length;
      frag.appendChild(makeChip(cat, cat, count));
    }

    el.categoryChips.innerHTML = "";
    el.categoryChips.appendChild(frag);
  }

  function renderQueueCounts() {
    const base = getCategoryCards(state.prefs.category);
    const unseen = base.filter((c) => !state.statuses[c.id]).length;
    const review = base.filter((c) => state.statuses[c.id] === "review").length;
    const mastered = base.filter((c) => state.statuses[c.id] === "mastered").length;

    el.countAll.textContent = String(base.length);
    el.countUnseen.textContent = String(unseen);
    el.countReview.textContent = String(review);
    el.countMastered.textContent = String(mastered);

    el.queueFilters.querySelectorAll(".seg-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.queue === state.prefs.queue);
    });
  }

  function renderOrderToggle() {
    el.orderToggle.setAttribute("aria-pressed", String(state.prefs.shuffle));
    el.orderLabel.textContent = state.prefs.shuffle ? "Shuffled" : "In Order";
  }

  function renderBreakdown() {
    const frag = document.createDocumentFragment();
    for (const cat of state.categories) {
      const cardsInCat = getCategoryCards(cat);
      const mastered = cardsInCat.filter((c) => state.statuses[c.id] === "mastered").length;
      const pct = cardsInCat.length ? Math.round((mastered / cardsInCat.length) * 100) : 0;

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "breakdown-item" + (state.prefs.category === cat ? " active" : "");
      btn.dataset.category = cat;
      btn.innerHTML = `
        <div class="breakdown-item-top">
          <span class="breakdown-item-name">${escapeHtml(cat)}</span>
          <span class="breakdown-item-count">${mastered} / ${cardsInCat.length}</span>
        </div>
        <div class="mini-track" aria-hidden="true">
          <div class="mini-fill" style="width: ${pct}%"></div>
        </div>
      `;
      frag.appendChild(btn);
    }

    el.breakdownGrid.innerHTML = "";
    el.breakdownGrid.appendChild(frag);
  }

  function setFlip(flipped) {
    state.isFlipped = flipped;
    el.flashcard.classList.toggle("is-flipped", flipped);
    el.flashcard.setAttribute("aria-pressed", String(flipped));
  }

  function renderStage() {
    const deck = state.sessionDeck;
    const catLabel = state.prefs.category === "ALL" ? "All" : state.prefs.category;
    const queueLabels = {
      all: "",
      unseen: "Unseen",
      review: "Study Again",
      mastered: "Got It",
    };
    const parts = [catLabel];
    if (queueLabels[state.prefs.queue]) parts.push(queueLabels[state.prefs.queue]);
    if (state.prefs.shuffle) parts.push("Shuffled");
    el.deckFilterSummary.textContent = parts.join(" · ");

    if (deck.length === 0) {
      el.cardArea.hidden = true;
      el.emptyState.hidden = false;
      el.deckPosition.textContent = "0 cards";
      el.deckProgressFill.style.width = "0%";
      el.emptyIcon.textContent = state.prefs.queue === "review" ? "🎉" : "📭";
      el.emptyTitle.textContent =
        state.prefs.queue === "review"
          ? "No cards marked Study Again"
          : state.prefs.queue === "mastered"
            ? "No cards marked Got It yet"
            : state.prefs.queue === "unseen"
              ? "Every card here has been reviewed!"
              : "No cards match this filter";
      el.emptyMessage.textContent =
        state.prefs.queue === "review"
          ? "Nice work! Everything in this category is either unseen or marked Got It."
          : "Switch back to All Cards to keep studying.";
      el.statePrimaryBtn.textContent = "Show All Cards";
      el.statePrimaryBtn.onclick = () => {
        state.prefs.queue = "all";
        savePersistedState();
        rebuildSessionDeck();
        renderAll();
      };
      el.stateSecondaryBtn.hidden = true;
      return;
    }

    if (state.sessionCompleted) {
      el.cardArea.hidden = true;
      el.emptyState.hidden = false;
      el.deckPosition.textContent = `Done · ${deck.length} cards`;
      el.deckProgressFill.style.width = "100%";

      const reviewCards = getFilteredCards(state.prefs.category, "review");
      el.emptyIcon.textContent = "🍑";
      el.emptyTitle.textContent = "Pass complete!";
      el.emptyMessage.textContent =
        reviewCards.length > 0
          ? `You finished all ${deck.length} cards in this pass. ${reviewCards.length} card${reviewCards.length === 1 ? " is" : "s are"} marked Study Again.`
          : `You finished all ${deck.length} cards in this pass with none marked Study Again!`;

      el.statePrimaryBtn.textContent = "Restart This Deck";
      el.statePrimaryBtn.onclick = () => {
        rebuildSessionDeck();
        renderAll();
      };

      if (reviewCards.length > 0) {
        el.stateSecondaryBtn.hidden = false;
        el.stateSecondaryBtn.textContent = `Review Study Again (${reviewCards.length})`;
        el.stateSecondaryBtn.onclick = () => {
          state.prefs.queue = "review";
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
      el.frontStatus.textContent = "Got It";
    } else if (status === "review") {
      el.frontStatus.classList.add("status-review");
      el.frontStatus.textContent = "Study Again";
    } else {
      el.frontStatus.classList.add("status-new");
      el.frontStatus.textContent = "New";
    }

    setFlip(state.isFlipped);

    el.prevBtn.disabled = state.currentIndex === 0;
    el.nextBtn.disabled = state.currentIndex >= deck.length - 1;
  }

  function renderAll() {
    renderHeaderStats();
    renderCategoryChips();
    renderQueueCounts();
    renderOrderToggle();
    renderStage();
    renderBreakdown();
  }

  function goToIndex(index) {
    if (state.sessionDeck.length === 0) return;
    const clamped = Math.max(0, Math.min(state.sessionDeck.length - 1, index));
    if (clamped === state.currentIndex && !state.sessionCompleted) return;
    state.currentIndex = clamped;
    state.sessionCompleted = false;
    setFlip(false);
    renderStage();
  }

  function gradeCurrentCard(status) {
    if (state.sessionCompleted || state.sessionDeck.length === 0) return;
    const card = state.sessionDeck[state.currentIndex];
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
    renderQueueCounts();
    renderBreakdown();

    if (state.currentIndex < state.sessionDeck.length - 1) {
      state.currentIndex += 1;
      setFlip(false);
      renderStage();
    } else {
      state.sessionCompleted = true;
      setFlip(false);
      renderStage();
    }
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
    rebuildSessionDeck();
    if (closeDrawer) setFiltersOpen(false);
    renderAll();
  }

  function selectQueue(queue) {
    state.prefs.queue = queue;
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

    el.filtersToggle.addEventListener("click", () => {
      setFiltersOpen(!state.filtersOpen);
    });

    el.filtersClose.addEventListener("click", () => {
      setFiltersOpen(false);
    });

    el.deckFilterSummary.addEventListener("click", () => {
      setFiltersOpen(!state.filtersOpen);
    });

    el.categoryChips.addEventListener("click", (event) => {
      const btn = event.target.closest(".chip");
      if (!btn) return;
      selectCategory(btn.dataset.category, false);
    });

    el.breakdownGrid.addEventListener("click", (event) => {
      const btn = event.target.closest(".breakdown-item");
      if (!btn) return;
      selectCategory(btn.dataset.category, true);
      window.scrollTo({ top: 0, behavior: "smooth" });
    });

    el.queueFilters.addEventListener("click", (event) => {
      const btn = event.target.closest(".seg-btn");
      if (!btn) return;
      selectQueue(btn.dataset.queue);
    });

    el.orderToggle.addEventListener("click", toggleShuffle);

    el.jumpForm.addEventListener("submit", (event) => {
      event.preventDefault();
      const targetId = parseInt(el.jumpInput.value, 10);
      if (!Number.isFinite(targetId)) return;
      const exists = state.cards.some((c) => c.id === targetId);
      if (!exists) {
        showToast(`No card #${targetId} in deck`);
        return;
      }

      const idx = state.sessionDeck.findIndex((c) => c.id === targetId);
      if (idx === -1) {
        state.prefs.category = "ALL";
        state.prefs.queue = "all";
        savePersistedState();
        rebuildSessionDeck(targetId);
      } else {
        state.currentIndex = idx;
        state.sessionCompleted = false;
        state.isFlipped = false;
      }

      el.jumpInput.value = "";
      el.jumpInput.blur();
      setFiltersOpen(false);
      renderAll();
      showToast(`Jumped to Card #${targetId}`);
    });

    // Touch swipe left/right on card without breaking tap-to-flip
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
      const ok = window.confirm(
        "Reset all flashcard progress and streaks on this device?"
      );
      if (!ok) return;
      state.statuses = {};
      state.streak = 0;
      state.bestStreak = 0;
      savePersistedState();
      rebuildSessionDeck();
      renderAll();
      showToast("Progress reset");
    });

    document.addEventListener("keydown", (event) => {
      const target = event.target;
      const isTyping =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable);
      if (isTyping || event.metaKey || event.ctrlKey || event.altKey) return;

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
      } else if (event.key.toLowerCase() === "f") {
        setFiltersOpen(!state.filtersOpen);
      } else if (event.key === "Escape" && state.filtersOpen) {
        setFiltersOpen(false);
      }
    });
  }

  async function init() {
    loadPersistedState();
    applyTheme(state.theme);
    bindEvents();

    try {
      const response = await fetch(CARDS_URL, { cache: "no-store" });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} while loading ${CARDS_URL}`);
      }
      const data = await response.json();
      if (!Array.isArray(data) || data.length === 0) {
        throw new Error("cards.json is empty or not a JSON array.");
      }

      state.cards = data.slice().sort((a, b) => a.id - b.id);
      const seenCategories = new Set();
      state.categories = [];
      for (const card of state.cards) {
        if (!seenCategories.has(card.category)) {
          seenCategories.add(card.category);
          state.categories.push(card.category);
        }
      }

      if (
        state.prefs.category !== "ALL" &&
        !seenCategories.has(state.prefs.category)
      ) {
        state.prefs.category = "ALL";
      }

      const maxId = Math.max(...state.cards.map((c) => c.id));
      el.jumpInput.max = String(maxId);

      rebuildSessionDeck();
      renderAll();
    } catch (err) {
      el.loadError.hidden = false;
      el.loadErrorMessage.textContent = `${err.message}. If opening locally, run a simple HTTP server (for example: python -m http.server 8000) and visit http://localhost:8000.`;
      el.cardArea.hidden = true;
      el.deckPosition.textContent = "Failed to load";
    }
  }

  init();
})();
