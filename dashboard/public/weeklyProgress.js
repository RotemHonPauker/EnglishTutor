// weeklyProgress.js — the 7-day habit row at the top of the Practice tab
// (view-practice's #weekly-progress-row, above the slots scroll). Cross-space:
// recording minutes and cards practiced are tracked globally (localDb.js's
// daily_stats), not per space, same as the Cloudflare Worker's daily
// recording threshold.
// Needs localDb.js and weekendSettings.js (getWeekendDays) loaded first.

const WEEKLY_PROGRESS_DAY_LABELS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

// Each day's recorded minutes and cards practiced are weighed against this
// cap (one full recording + one full practice session) and averaged into a
// single 0-1 score, which picks one of the 5 fill levels below.
const WEEKLY_PROGRESS_DAY_CAP = 7;

function weeklyProgressDayScore(stats) {
    const minutesShare = Math.min(stats.recorded_minutes, WEEKLY_PROGRESS_DAY_CAP) / WEEKLY_PROGRESS_DAY_CAP;
    const cardsShare = Math.min(stats.cards_practiced, WEEKLY_PROGRESS_DAY_CAP) / WEEKLY_PROGRESS_DAY_CAP;
    return (minutesShare + cardsShare) / 2;
}

function weeklyProgressFillLevel(score) {
    if (score <= 0) return 0;
    if (score <= 0.2) return 1;
    if (score <= 0.4) return 2;
    if (score <= 0.6) return 3;
    if (score <= 0.8) return 4;
    return 5;
}

// The day right after the configured weekend block ends — not a fixed day,
// so the row follows whatever Setup's weekend-days picker is set to.
function weeklyProgressRowStartDay() {
    const weekend = typeof getWeekendDays === 'function' ? getWeekendDays() : [5, 6];
    for (let d = 0; d < 7; d++) {
        const prevDay = (d + 6) % 7;
        if (!weekend.includes(d) && weekend.includes(prevDay)) return d;
    }
    return 0;
}

// This week's 7 dates (as Date objects), starting from weeklyProgressRowStartDay.
function weeklyProgressWeekDates() {
    const startDay = weeklyProgressRowStartDay();
    const today = new Date();
    const daysSinceStart = (today.getDay() - startDay + 7) % 7;
    const weekStart = new Date(today);
    weekStart.setDate(today.getDate() - daysSinceStart);

    const dates = [];
    for (let i = 0; i < 7; i++) {
        const d = new Date(weekStart);
        d.setDate(weekStart.getDate() + i);
        dates.push(d);
    }
    return dates;
}

async function renderWeeklyProgressRow() {
    const container = document.getElementById('weekly-progress-row');
    if (!container) return;

    const dates = weeklyProgressWeekDates();
    const dateStrings = dates.map(d => localDateString(d));
    const statsByDate = await getDailyStats(dateStrings);

    container.innerHTML = dates.map((d, i) => {
        const dateString = dateStrings[i];
        const stats = statsByDate[dateString];
        const level = weeklyProgressFillLevel(weeklyProgressDayScore(stats));
        // The top tier IS the "gold day" — one consistent bar, not two
        // conditions that could disagree with each other.
        const goldClass = level === 5 ? ' weekly-progress-gold' : '';
        return `
            <div class="weekly-progress-day weekly-progress-fill-${level}${goldClass}">
                <span class="weekly-progress-day-label">${WEEKLY_PROGRESS_DAY_LABELS[d.getDay()]}</span>
                <span class="weekly-progress-day-cards">${stats.cards_practiced}</span>
                <span class="weekly-progress-day-minutes">${Math.round(stats.recorded_minutes)}m</span>
            </div>
        `;
    }).join('');
}