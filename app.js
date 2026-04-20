const STORAGE_KEY = "habit-flow-v1";

const state = {
  habits: [],
  filter: "all",
  editingId: null,
};

const ui = {
  todayText: document.querySelector("#todayText"),
  completedToday: document.querySelector("#completedToday"),
  activeHabits: document.querySelector("#activeHabits"),
  totalCheckins: document.querySelector("#totalCheckins"),
  habitForm: document.querySelector("#habitForm"),
  habitName: document.querySelector("#habitName"),
  saveButton: document.querySelector("#saveButton"),
  cancelEditButton: document.querySelector("#cancelEditButton"),
  habitList: document.querySelector("#habitList"),
  emptyState: document.querySelector("#emptyState"),
  filterButtons: Array.from(document.querySelectorAll(".filter-btn")),
  habitCardTemplate: document.querySelector("#habitCardTemplate"),
};

init();

function init() {
  hydrateState();
  renderDate();
  wireEvents();
  render();
}

function hydrateState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed.habits)) return;
    state.habits = parsed.habits
      .filter((habit) => habit && typeof habit.name === "string")
      .map((habit) => ({
        id: habit.id || createId(),
        name: habit.name.trim(),
        createdAt: habit.createdAt || new Date().toISOString(),
        history: sanitizeHistory(habit.history),
      }));
  } catch {
    state.habits = [];
  }
}

function sanitizeHistory(history) {
  if (!history || typeof history !== "object") return {};
  const next = {};
  for (const [dateKey, value] of Object.entries(history)) {
    if (typeof dateKey === "string" && value === true) {
      next[dateKey] = true;
    }
  }
  return next;
}

function persistState() {
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      habits: state.habits,
    }),
  );
}

function wireEvents() {
  ui.habitForm.addEventListener("submit", onHabitSubmit);
  ui.cancelEditButton.addEventListener("click", resetEditor);
  ui.habitList.addEventListener("click", onHabitListClick);
  ui.filterButtons.forEach((button) => {
    button.addEventListener("click", () => {
      state.filter = button.dataset.filter;
      ui.filterButtons.forEach((item) => item.classList.toggle("is-active", item === button));
      render();
    });
  });
}

function onHabitSubmit(event) {
  event.preventDefault();
  const name = ui.habitName.value.trim();
  if (!name) return;

  if (state.editingId) {
    const habit = state.habits.find((item) => item.id === state.editingId);
    if (habit) {
      habit.name = name;
    }
    resetEditor(false);
  } else {
    state.habits.unshift({
      id: createId(),
      name,
      createdAt: new Date().toISOString(),
      history: {},
    });
  }

  ui.habitForm.reset();
  persistState();
  render();
}

function onHabitListClick(event) {
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;

  const actionElement = target.closest("[data-action]");
  if (!(actionElement instanceof HTMLElement)) return;

  const action = actionElement.dataset.action;
  const habitId = actionElement.closest(".habit-card")?.dataset.habitId;
  if (!habitId) return;
  const habit = state.habits.find((item) => item.id === habitId);
  if (!habit) return;

  if (action === "toggle-today") {
    toggleDate(habit, getDateKey(0));
    return;
  }

  if (action === "edit") {
    state.editingId = habit.id;
    ui.habitName.value = habit.name;
    ui.saveButton.textContent = "Update Habit";
    ui.cancelEditButton.hidden = false;
    ui.habitName.focus();
    return;
  }

  if (action === "delete") {
    const ok = window.confirm(`Delete "${habit.name}"? This cannot be undone.`);
    if (!ok) return;
    state.habits = state.habits.filter((item) => item.id !== habit.id);
    if (state.editingId === habit.id) resetEditor(false);
    persistState();
    render();
    return;
  }

  const dateValue = actionElement.dataset.date;
  if (action === "toggle-date" && dateValue) {
    toggleDate(habit, dateValue);
  }
}

function toggleDate(habit, dateKey) {
  if (habit.history[dateKey]) {
    delete habit.history[dateKey];
  } else {
    habit.history[dateKey] = true;
  }
  persistState();
  render();
}

function resetEditor(shouldRender = true) {
  state.editingId = null;
  ui.habitForm.reset();
  ui.saveButton.textContent = "Save Habit";
  ui.cancelEditButton.hidden = true;
  if (shouldRender) render();
}

function renderDate() {
  const now = new Date();
  const text = now.toLocaleDateString(undefined, {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });
  ui.todayText.textContent = text;
}

function render() {
  renderSummary();
  renderList();
}

function renderSummary() {
  const today = getDateKey(0);
  const completedToday = state.habits.filter((habit) => habit.history[today]).length;
  const totalCheckins = state.habits.reduce((sum, habit) => sum + Object.keys(habit.history).length, 0);

  ui.completedToday.textContent = String(completedToday);
  ui.activeHabits.textContent = String(state.habits.length);
  ui.totalCheckins.textContent = String(totalCheckins);
}

function renderList() {
  ui.habitList.innerHTML = "";

  const habits = getFilteredHabits();
  ui.emptyState.hidden = habits.length > 0;
  if (!habits.length) {
    ui.emptyState.textContent =
      state.habits.length === 0
        ? "No habits yet. Add one above to start your streak."
        : "No habits match this filter today.";
  }

  habits.forEach((habit) => {
    const node = ui.habitCardTemplate.content.firstElementChild.cloneNode(true);
    const todayDone = Boolean(habit.history[getDateKey(0)]);

    node.dataset.habitId = habit.id;
    node.querySelector(".habit-name").textContent = habit.name;
    node.querySelector(".habit-created").textContent = `Started ${formatDate(habit.createdAt)}`;

    const toggleButton = node.querySelector('[data-action="toggle-today"]');
    toggleButton.textContent = todayDone ? "Completed Today" : "Mark Today";
    toggleButton.classList.toggle("is-complete", todayDone);

    node.querySelector(".stat-current-streak").textContent = String(getCurrentStreak(habit.history));
    node.querySelector(".stat-best-streak").textContent = String(getBestStreak(habit.history));
    node.querySelector(".stat-checkins").textContent = String(Object.keys(habit.history).length);

    const weekGrid = node.querySelector(".week-grid");
    getLast7Days().forEach(({ dateKey, dayLabel }) => {
      const dayButton = document.createElement("button");
      dayButton.type = "button";
      dayButton.className = "day-pill";
      dayButton.dataset.action = "toggle-date";
      dayButton.dataset.date = dateKey;
      dayButton.classList.toggle("is-done", Boolean(habit.history[dateKey]));
      dayButton.setAttribute("aria-label", `${dayLabel} ${dateKey}`);
      dayButton.innerHTML = `
        <span class="day-pill__label">${dayLabel}</span>
        <span class="day-pill__dot"></span>
      `;
      weekGrid.appendChild(dayButton);
    });

    ui.habitList.appendChild(node);
  });
}

function getFilteredHabits() {
  const today = getDateKey(0);
  if (state.filter === "done") {
    return state.habits.filter((habit) => habit.history[today]);
  }
  if (state.filter === "pending") {
    return state.habits.filter((habit) => !habit.history[today]);
  }
  return state.habits;
}

function getCurrentStreak(history) {
  let streak = 0;
  let offset = 0;

  if (!history[getDateKey(0)]) {
    offset = 1;
  }

  while (history[getDateKey(offset)]) {
    streak += 1;
    offset += 1;
  }

  return streak;
}

function getBestStreak(history) {
  const dateKeys = Object.keys(history).sort();
  if (dateKeys.length === 0) return 0;

  let best = 1;
  let current = 1;

  for (let i = 1; i < dateKeys.length; i += 1) {
    const previous = parseDateKey(dateKeys[i - 1]);
    const currentDate = parseDateKey(dateKeys[i]);
    const diffDays = Math.round((currentDate - previous) / 86400000);
    if (diffDays === 1) {
      current += 1;
      best = Math.max(best, current);
    } else {
      current = 1;
    }
  }

  return best;
}

function getLast7Days() {
  const days = [];
  for (let offset = 6; offset >= 0; offset -= 1) {
    const date = shiftDate(offset);
    days.push({
      dateKey: formatLocalDate(date),
      dayLabel: date.toLocaleDateString(undefined, { weekday: "short" }).slice(0, 2),
    });
  }
  return days;
}

function getDateKey(daysAgo) {
  return formatLocalDate(shiftDate(daysAgo));
}

function shiftDate(daysAgo) {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() - daysAgo);
  return date;
}

function formatLocalDate(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function parseDateKey(dateKey) {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function formatDate(value) {
  const date = new Date(value);
  return date.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

function createId() {
  if (window.crypto?.randomUUID) {
    return window.crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}
