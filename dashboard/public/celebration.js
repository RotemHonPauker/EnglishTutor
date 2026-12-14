// celebration.js — the "well done" animation played every time today's
// running total crosses another multiple of 7 (7 minutes recorded, or 7
// cards practiced) — not just once the goal is first met. Checked at the
// two natural finish lines: finishing a transcript review (transcriptsTab.js's
// finishReview) and closing the practice modal (practiceSession.js's
// closePracticeSession — the single close path now, so this also runs on
// the header ✕/early-close, not just a session's own Done screen). Either
// of those can run several times after the same tier was already
// celebrated (e.g. closing early mid-session without practicing a new
// multiple of 7), so localDb.js's daily_stats row tracks which tier was
// last celebrated, and this only fires again once a new one is crossed.
// Needs localDb.js (localDateString, getDailyStats, markDailyGoalCelebrated)
// loaded first.

const DAILY_GOAL_MINUTES = 7;
const DAILY_GOAL_CARDS = 7;

async function checkAndCelebrateDailyGoal() {
    if (typeof getDailyStats !== 'function' || typeof localDateString !== 'function') return;
    const today = localDateString();
    const stats = (await getDailyStats([today]))[today];
    if (!stats) return;

    const cardsTier = Math.floor((stats.cards_practiced || 0) / DAILY_GOAL_CARDS);
    const minutesTier = Math.floor((stats.recorded_minutes || 0) / DAILY_GOAL_MINUTES);
    const celebratedCardsTier = stats.celebrated_cards_tier || 0;
    const celebratedMinutesTier = stats.celebrated_minutes_tier || 0;

    if (cardsTier > celebratedCardsTier || minutesTier > celebratedMinutesTier) {
        playDailyGoalCelebration();
        if (typeof markDailyGoalCelebrated === 'function') {
            await markDailyGoalCelebrated(today, Math.max(cardsTier, celebratedCardsTier), Math.max(minutesTier, celebratedMinutesTier));
        }
    }
}

const DAILY_GOAL_ANIMATION_MS = 1600; // matches celebration.css's daily-goal-spin-settle duration

function playDailyGoalCelebration() {
    const overlay = document.getElementById('daily-goal-celebration-overlay');
    if (!overlay) return;
    // Force a reflow so re-adding the class restarts the animation even if
    // it's still mid-play from a moment ago (every finish line re-checks).
    overlay.classList.remove('playing');
    void overlay.offsetWidth;
    overlay.classList.add('playing');

    // Once the animation's done (not during — it's gone in a flash), offer
    // the feedback modal (feedbackModal.js) directly — throttled so it
    // doesn't nag every single time the daily goal is hit.
    if (typeof maybeOpenFeedbackPrompt === 'function') {
        setTimeout(maybeOpenFeedbackPrompt, DAILY_GOAL_ANIMATION_MS);
    }
}