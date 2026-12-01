// celebration.js — the "well done" animation played whenever today's goal
// (7 minutes recorded, or 7 cards practiced) is met. Checked at the two
// natural finish lines: finishing a transcript review (transcriptsTab.js's
// finishReview) and truly completing a practice session (practiceSession.js's
// finishPracticeSession — not the X/early-close path).
// Needs localDb.js (localDateString, getDailyStats) loaded first.

const DAILY_GOAL_MINUTES = 7;
const DAILY_GOAL_CARDS = 7;

async function checkAndCelebrateDailyGoal() {
    if (typeof getDailyStats !== 'function' || typeof localDateString !== 'function') return;
    const today = localDateString();
    const stats = (await getDailyStats([today]))[today];
    if (!stats) return;
    if (stats.recorded_minutes >= DAILY_GOAL_MINUTES || stats.cards_practiced >= DAILY_GOAL_CARDS) {
        playDailyGoalCelebration();
    }
}

const DAILY_GOAL_ANIMATION_MS = 1000; // matches celebration.css's daily-goal-drain duration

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