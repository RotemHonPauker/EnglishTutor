// weekendSettings.js — app-wide definition of which weekdays count as
// "weekend", used to resolve a slot's day_mode ('weekend' | 'weekday' | 'both').

const WEEKEND_DAYS_STORAGE_KEY = 'fraza-weekend-days';

// JS Date.getDay(): 0=Sunday ... 6=Saturday.
const WEEKDAY_LABELS = [
    { day: 0, short: 'SUN' },
    { day: 1, short: 'MON' },
    { day: 2, short: 'TUE' },
    { day: 3, short: 'WED' },
    { day: 4, short: 'THU' },
    { day: 5, short: 'FRI' },
    { day: 6, short: 'SAT' }
];

const DEFAULT_WEEKEND_DAYS = [5, 6]; // Friday–Saturday

function getWeekendDays() {
    try {
        const stored = JSON.parse(localStorage.getItem(WEEKEND_DAYS_STORAGE_KEY) || 'null');
        if (Array.isArray(stored) && stored.every(d => Number.isInteger(d) && d >= 0 && d <= 6)) {
            return stored;
        }
    } catch (e) {}
    return DEFAULT_WEEKEND_DAYS;
}

function setWeekendDays(days) {
    try {
        localStorage.setItem(WEEKEND_DAYS_STORAGE_KEY, JSON.stringify(days));
    } catch (e) {}
}

// No day_mode, or 'both', means every day.
function slotMatchesDayMode(slot, date) {
    if (!slot.day_mode || slot.day_mode === 'both') return true;
    const isWeekendDay = getWeekendDays().includes(date.getDay());
    return slot.day_mode === 'weekend' ? isWeekendDay : !isWeekendDay;
}

// ===== Weekend-days picker modal =====

let selectedWeekendDays = [];

function openWeekendDaysModal() {
    selectedWeekendDays = [...getWeekendDays()];
    const err = document.getElementById('weekend-days-error');
    if (err) err.style.display = 'none';
    renderWeekendDaysRow();
    document.getElementById('weekend-days-modal-overlay').style.display = 'flex';
}

function closeWeekendDaysModal() {
    document.getElementById('weekend-days-modal-overlay').style.display = 'none';
}

function renderWeekendDaysRow() {
    const container = document.getElementById('weekend-days-row');
    if (!container) return;
    container.innerHTML = WEEKDAY_LABELS.map(d => `
        <div class="weekend-day-chip ${selectedWeekendDays.includes(d.day) ? 'selected' : ''}" onclick="toggleWeekendDay(${d.day})">${d.short}</div>
    `).join('');
}

function toggleWeekendDay(day) {
    if (selectedWeekendDays.includes(day)) {
        selectedWeekendDays = selectedWeekendDays.filter(d => d !== day);
    } else {
        selectedWeekendDays = [...selectedWeekendDays, day];
    }
    const err = document.getElementById('weekend-days-error');
    if (err) err.style.display = 'none';
    renderWeekendDaysRow();
}

function saveWeekendDays() {
    if (!selectedWeekendDays.length) {
        const err = document.getElementById('weekend-days-error');
        if (err) {
            err.textContent = 'Pick at least one day.';
            err.style.display = 'block';
        }
        return;
    }

    setWeekendDays([...selectedWeekendDays].sort((a, b) => a - b));
    closeWeekendDaysModal();

    if (typeof renderSlotsList === 'function') renderSlotsList();
    if (typeof renderPracticeSlotsScroll === 'function') renderPracticeSlotsScroll();
    if (typeof syncSlotsToNotifyServer === 'function') syncSlotsToNotifyServer();
}