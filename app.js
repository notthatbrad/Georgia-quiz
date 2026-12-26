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
    lastCardId: null,
    prefs: {
      category: "ALL",
      hideKnown: false,
      reviewOnly: false,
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
    filtersBackdrop: document.getElementById("filters-backdrop"),
    filtersDrawer: document.getElementById("filters-drawer"),
    filterDot: document.getElementById("filter-dot"),
    streakText: document.getElementById("streak-text"),
    bestStreak: document.getElementById("best-streak"),
    themeToggle: document.getElementById("theme-toggle"),
    loadError: document.getElementById("load-error"),
    loadErrorMessage: document.getElementById("load-error-message"),
    categorySelect: document.getElementById("category-select"),
    hideKnownToggle: document.getElementById("hide-known-toggle"),
    reviewOnlyToggle: document.getElementById("review-only-toggle"),
    countReview: document.getElementById("count-review"),
    orderToggle: document.getElementById("order-toggle"),
    orderLabel: document.getElementById("order-label"),
    reshuffleBtn: document.getElementById("reshuffle-btn"),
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
          lastCardId: state.lastCardId,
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
    el.filtersBackdrop.hidden = !open;
    document.body.classList.toggle("modal-open", open);
    el.filtersToggle.setAttribute("aria-expanded", String(open));
  }

  function hasActiveFilter() {
    return (
      state.prefs.category !== "ALL" ||
      state.prefs.hideKnown ||
      state.prefs.reviewOnly ||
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

  function getFilteredCards(category) {
    const base = getCategoryCards(category);
    if (state.prefs.reviewOnly) {
      return base.filter((c) => state.statuses[c.id] === "review");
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

  function renderCategorySelect() {
    const frag = document.createDocumentFragment();

    const makeOption = (value, label, count) => {
      const opt = document.createElement("option");
      opt.value = value;
      opt.textContent = `${label} (${count})`;
      return opt;
    };

    frag.appendChild(makeOption("ALL", "All Categories", state.cards.length));
    for (const cat of state.categories) {
      frag.appendChild(makeOption(cat, cat, getCategoryCards(cat).length));
    }

    el.categorySelect.innerHTML = "";
    el.categorySelect.appendChild(frag);
    el.categorySelect.value = state.prefs.category;
  }

  function renderFilterToggles() {
    const base = getCategoryCards(state.prefs.category);
    const review = base.filter((c) => state.statuses[c.id] === "review").length;

    el.hideKnownToggle.setAttribute("aria-pressed", String(state.prefs.hideKnown));
    el.reviewOnlyToggle.setAttribute("aria-pressed", String(state.prefs.reviewOnly));
    el.countReview.textContent = String(review);
  }

  function renderOrderToggle() {
    el.orderToggle.setAttribute("aria-pressed", String(state.prefs.shuffle));
    el.orderLabel.textContent = state.prefs.shuffle ? "Shuffled" : "In Order";
    el.reshuffleBtn.hidden = !state.prefs.shuffle;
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
    const parts = [catLabel];
    if (state.prefs.reviewOnly) {
      parts.push("Needs Review");
    } else if (state.prefs.hideKnown) {
      parts.push('Hide "Got It"');
    }
    if (state.prefs.shuffle) parts.push("Shuffled");
    el.deckFilterSummary.textContent = parts.join(" · ");

    if (deck.length === 0) {
      el.cardArea.hidden = true;
      el.emptyState.hidden = false;
      el.deckPosition.textContent = "0 cards";
      el.deckProgressFill.style.width = "0%";
      el.emptyIcon.textContent = "🎉";

      if (state.prefs.reviewOnly) {
        el.emptyTitle.textContent = "No cards marked Needs Review";
        el.emptyMessage.textContent =
          "Nice work! Everything in this category is either unseen or marked Got It.";
        el.statePrimaryBtn.textContent = "Show All Cards";
        el.statePrimaryBtn.onclick = () => {
          state.prefs.reviewOnly = false;
          savePersistedState();
          rebuildSessionDeck();
          renderAll();
        };
      } else if (state.prefs.hideKnown) {
        el.emptyTitle.textContent = "All caught up!";
        el.emptyMessage.textContent =
          "Every card in this category is marked Got It.";
        el.statePrimaryBtn.textContent = "Show All Cards";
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
      el.deckPosition.textContent = `Done · ${deck.length} cards`;
      el.deckProgressFill.style.width = "100%";

      const reviewCards = getCategoryCards(state.prefs.category).filter(
        (c) => state.statuses[c.id] === "review"
      );
      el.emptyIcon.textContent = "🍑";
      el.emptyTitle.textContent = "Pass complete!";
      el.emptyMessage.textContent =
        reviewCards.length > 0
          ? `You finished all ${deck.length} cards in this pass. ${reviewCards.length} card${reviewCards.length === 1 ? " is" : "s are"} marked Needs Review.`
          : `You finished all ${deck.length} cards in this pass with none marked Needs Review!`;

      el.statePrimaryBtn.textContent = "Restart This Deck";
      el.statePrimaryBtn.onclick = () => {
        rebuildSessionDeck();
        renderAll();
      };

      if (reviewCards.length > 0) {
        el.stateSecondaryBtn.hidden = false;
        el.stateSecondaryBtn.textContent = `Practice Needs Review (${reviewCards.length})`;
        el.stateSecondaryBtn.onclick = () => {
          state.prefs.reviewOnly = true;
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
      el.frontStatus.textContent = "Needs Review";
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
    renderCategorySelect();
    renderFilterToggles();
    renderOrderToggle();
    renderStage();
    renderBreakdown();
  }

  function goToIndex(index) {
    if (state.sessionDeck.length === 0) return;
    const clamped = Math.max(0, Math.min(state.sessionDeck.length - 1, index));
    if (clamped === state.currentIndex && !state.sessionCompleted) return;
    state.currentIndex = clamped;
    state.lastCardId = state.sessionDeck[clamped].id;
    state.sessionCompleted = false;
    savePersistedState();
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
    renderFilterToggles();
    renderBreakdown();

    if (state.currentIndex < state.sessionDeck.length - 1) {
      state.currentIndex += 1;
      state.lastCardId = state.sessionDeck[state.currentIndex].id;
      savePersistedState();
      setFlip(false);
      renderStage();
    } else {
      state.sessionCompleted = true;
      setFlip(false);
      renderStage();
    }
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
    rebuildSessionDeck();
    if (closeDrawer) setFiltersOpen(false);
    renderAll();
  }

  function toggleHideKnown() {
    state.prefs.hideKnown = !state.prefs.hideKnown;
    if (state.prefs.hideKnown && state.prefs.reviewOnly) {
      state.prefs.reviewOnly = false;
    }
    savePersistedState();
    rebuildSessionDeck();
    renderAll();
    showToast(
      state.prefs.hideKnown ? 'Hiding "Got It" cards' : 'Showing all cards'
    );
  }

  function toggleReviewOnly() {
    state.prefs.reviewOnly = !state.prefs.reviewOnly;
    if (state.prefs.reviewOnly && state.prefs.hideKnown) {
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

    el.categorySelect.addEventListener("change", () => {
      selectCategory(el.categorySelect.value, false);
    });

    el.breakdownGrid.addEventListener("click", (event) => {
      const btn = event.target.closest(".breakdown-item");
      if (!btn) return;
      selectCategory(btn.dataset.category, true);
    });

    el.hideKnownToggle.addEventListener("click", toggleHideKnown);
    el.reviewOnlyToggle.addEventListener("click", toggleReviewOnly);

    el.orderToggle.addEventListener("click", toggleShuffle);
    el.reshuffleBtn.addEventListener("click", reshuffleDeck);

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
        state.prefs.hideKnown = false;
        state.prefs.reviewOnly = false;
        savePersistedState();
        rebuildSessionDeck(targetId);
      } else {
        state.currentIndex = idx;
        state.sessionCompleted = false;
        state.isFlipped = false;
      }

      el.jumpInput.value = "";
      el.jumpInput.blur();
      state.lastCardId = targetId;
      savePersistedState();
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
      state.lastCardId = null;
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

      // In Order resumes where you left off; Shuffled seeds a fresh random order each visit
      const resumeId = !state.prefs.shuffle ? state.lastCardId : null;
      rebuildSessionDeck(resumeId);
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
