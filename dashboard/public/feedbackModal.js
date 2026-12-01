// feedbackModal.js — a lightweight in-app feedback form (openFeedbackModal).
// Two entry points: the Setup tab's always-available "Send feedback" button,
// and a direct, throttled open right after the daily-goal celebration
// (celebration.js's maybeOpenFeedbackPrompt) — same modal either way, just
// with "Cancel" swapped for "Remind me later" when it opened itself rather
// than being asked for. Builds a fully pre-filled mailto: link — whoever
// sends it only has to tap Send in their own mail app, nothing left to type.
// Needs localDb.js (localDateString, getDailyStats) and slots.js
// (getAllSlots) loaded first.

const FEEDBACK_EMAIL = 'rotemhon@gmail.com';

const FEEDBACK_INSTALL_DATE_STORAGE_KEY = 'fraza-install-date';
const FEEDBACK_WEEKLY_CAP = 49; // 7 days x the 7/day daily goal (celebration.js)
const FEEDBACK_INACTIVE_THRESHOLD = 0.25; // same blended-score idea as weeklyProgress.js, just over a week instead of a day

const FEEDBACK_REACTIONS = [
    { id: 'loving', emoji: '😍', label: 'Loving it' },
    { id: 'good', emoji: '🙂', label: 'Pretty good' },
    { id: 'bothered', emoji: '😕', label: 'Bothered' },
    { id: 'idea', emoji: '💡', label: 'I have an idea' },
];

// Kept short on purpose — these render as single-line chips on a narrow
// phone screen, so a phrase that wraps to a second line breaks the layout.
const FEEDBACK_PROBLEM_OPTIONS = [
    'Not sure how to use the app',
    'Transcription isn’t accurate enough',
    'Too many / too few reminders',
    'There are bugs / it’s slow',
];

const FEEDBACK_MOTIVATION_OPTIONS = [
    'Want a second language in my routine',
    'Recently relocated, learning the language',
    'Want to talk to locals on my next trip',
    'For my career',
];

let feedbackSelectedReaction = null;
let feedbackSelectedOptions = new Set(); // indices into whichever list is active below
let feedbackActiveOptionsList = FEEDBACK_PROBLEM_OPTIONS;
let feedbackActiveOptionsKind = 'problem'; // 'problem' | 'motivation', just for the email's section label
let feedbackBranch = 'active'; // 'new' | 'inactive' | 'active' — tenure/activity, fixed for the life of one open modal
let feedbackStatsLines = [];
let feedbackIsAutoPrompt = false; // true when opened by maybeOpenFeedbackPrompt rather than the Setup button

// First time anything reads this, today becomes "install day" — there's no
// way to know an existing user's real original install date retroactively,
// so whoever is already using the app when this ships just gets "today".
function getOrCreateInstallDate() {
    try {
        let date = localStorage.getItem(FEEDBACK_INSTALL_DATE_STORAGE_KEY);
        if (!date) {
            date = localDateString();
            localStorage.setItem(FEEDBACK_INSTALL_DATE_STORAGE_KEY, date);
        }
        return date;
    } catch (err) {
        return localDateString();
    }
}

function feedbackDaysSinceInstall(installDateStr) {
    const installDate = new Date(`${installDateStr}T00:00:00`);
    const today = new Date(`${localDateString()}T00:00:00`);
    return Math.round((today - installDate) / 86400000);
}

function feedbackInstallRecencyLabel(days) {
    if (days <= 0) return 'today';
    if (days <= 7) return 'about a week ago';
    if (days <= 31) return 'about a month ago';
    return 'a while ago';
}

async function getFeedbackLast7DaysTotals() {
    const dates = [];
    for (let i = 0; i < 7; i++) {
        dates.push(localDateString(new Date(Date.now() - i * 86400000)));
    }
    const stats = await getDailyStats(dates);
    return dates.reduce((totals, d) => {
        totals.minutes += stats[d].recorded_minutes;
        totals.cards += stats[d].cards_practiced;
        return totals;
    }, { minutes: 0, cards: 0 });
}

// Same blended-share idea as weeklyProgress.js's weeklyProgressDayScore, just
// capped at a week's worth (7 days x the 7/day daily goal) instead of a day.
function feedbackWeeklyActivityScore(minutes, cards) {
    const minutesShare = Math.min(minutes, FEEDBACK_WEEKLY_CAP) / FEEDBACK_WEEKLY_CAP;
    const cardsShare = Math.min(cards, FEEDBACK_WEEKLY_CAP) / FEEDBACK_WEEKLY_CAP;
    return (minutesShare + cardsShare) / 2;
}

async function openFeedbackModal(isAutoPrompt) {
    feedbackIsAutoPrompt = !!isAutoPrompt;
    feedbackSelectedReaction = null;
    feedbackSelectedOptions = new Set();

    const installDate = getOrCreateInstallDate();
    const days = feedbackDaysSinceInstall(installDate);
    const recencyLabel = feedbackInstallRecencyLabel(days);

    const totals = await getFeedbackLast7DaysTotals();
    const slotCount = (await getAllSlots()).length;

    const minutesRounded = Math.round(totals.minutes);
    const minutesText = `${minutesRounded} minute${minutesRounded === 1 ? '' : 's'}`;
    const cardsText = `${totals.cards} card${totals.cards === 1 ? '' : 's'}`;
    const slotsText = `${slotCount} time slot${slotCount === 1 ? '' : 's'}`;

    // Split across two lines on purpose (a short, centered stanza reads
    // better here than one long sentence) — kept as separate array entries
    // so the email body gets the same two lines, just joined with \n there.
    // Plain text here (for the email body); the highlighted HTML version
    // below is built separately so the mailto: text stays markup-free.
    const activityLines = (minutesRounded > 0 || totals.cards > 0)
        ? ['In the last week you’ve', `recorded ${minutesText}, practiced ${cardsText}.`]
        : ['In the last week you’ve', 'recorded or practiced nothing yet.'];

    // The install-date line still goes in the email (same four buckets as
    // always: today / about a week ago / about a month ago / a while ago)
    // even though it's dropped from what's shown on screen below, in favor
    // of folding tenure into the headline instead (Fresh pal / Old pal).
    feedbackStatsLines = [
        `You installed Fraza ${recencyLabel}.`,
        ...activityLines,
        `You’ve created ${slotsText} in the app.`,
    ];

    const score = feedbackWeeklyActivityScore(totals.minutes, totals.cards);
    feedbackBranch = days <= 0 ? 'new' : (score < FEEDBACK_INACTIVE_THRESHOLD ? 'inactive' : 'active');

    const headline = {
        new: 'Looks like you’re new here!',
        inactive: 'Looks like you haven’t used the app much lately!',
        active: 'What an active user you are!',
    }[feedbackBranch];

    // Highlight only the number+unit phrases that actually happened — a
    // metric that's zero gets no highlight, since there's nothing to call
    // out about it.
    const hi = (text, show) => show ? `<span class="feedback-stat-highlight">${text}</span>` : text;
    const activityLineHtml = (minutesRounded > 0 || totals.cards > 0)
        ? `recorded ${hi(minutesText, minutesRounded > 0)}, practiced ${hi(cardsText, totals.cards > 0)}.`
        : 'recorded or practiced nothing yet.';
    const statsHtml = [
        'In the last week you’ve',
        activityLineHtml,
        `You’ve created ${hi(slotsText, slotCount > 0)} in the app.`,
    ];

    document.getElementById('feedback-stats-summary').innerHTML = statsHtml.map(l => `<div>${l}</div>`).join('');
    document.getElementById('feedback-personalized-line').textContent = headline;

    document.getElementById('feedback-chip-row').innerHTML = FEEDBACK_REACTIONS.map(r => `
        <button type="button" class="feedback-reaction-tile" data-reaction="${r.id}" onclick="selectFeedbackReaction('${r.id}')">
            <span class="feedback-reaction-emoji">${r.emoji}</span>
            <span class="feedback-reaction-label">${r.label}</span>
        </button>
    `).join('');

    document.getElementById('feedback-free-text').value = '';
    renderFeedbackDynamicSection();

    // Opened on its own after a celebration, closing isn't really "cancel" —
    // nothing was asked for, so it's more that it'll come back another time.
    document.getElementById('feedback-cancel-btn').textContent = feedbackIsAutoPrompt ? 'Remind me later' : 'Cancel';

    document.getElementById('feedback-modal-overlay').style.display = 'flex';
}

// What the "pick any that fit" chips and the free-text label say both
// depend on the same mode. Once the user taps a reaction, that reaction
// decides the mode outright (an active user who taps "something's
// bothering me" should land in problem mode, not stay in "positive" just
// because they're an active user) — the tenure/activity branch only sets
// the *default* mode, before any reaction has been picked. Re-run every
// time the reaction chip changes, since that's the one input that can
// change this after the modal opens.
function feedbackCurrentMode() {
    if (feedbackSelectedReaction === 'idea') return 'idea';
    if (feedbackSelectedReaction === 'loving') return 'positive';
    if (feedbackSelectedReaction === 'good' || feedbackSelectedReaction === 'bothered') return 'problem';
    // No reaction picked yet — fall back to the branch-based default.
    if (feedbackBranch === 'new') return 'new';
    return feedbackBranch === 'active' ? 'positive' : 'problem';
}

function renderFeedbackDynamicSection() {
    const mode = feedbackCurrentMode();
    feedbackSelectedOptions = new Set(); // whichever list was picked from may no longer apply

    const sectionLabelEl = document.getElementById('feedback-options-label');
    const chipsEl = document.getElementById('feedback-problem-chips');
    const freeTextLabelEl = document.getElementById('feedback-free-text-label');

    // An idea still gets the "what brought you here" chips (not hidden) —
    // that background is useful context for understanding the idea itself.
    feedbackActiveOptionsList = mode === 'problem' ? FEEDBACK_PROBLEM_OPTIONS : FEEDBACK_MOTIVATION_OPTIONS;
    feedbackActiveOptionsKind = mode === 'problem' ? 'problem' : 'motivation';
    sectionLabelEl.textContent = mode === 'problem'
        ? 'Running into a problem? Pick any, or none.'
        : 'What brought you here? Pick any, or none.';
    sectionLabelEl.style.display = '';
    chipsEl.style.display = '';
    chipsEl.innerHTML = feedbackActiveOptionsList.map((label, i) => `
        <button type="button" class="feedback-chip" data-option-index="${i}" onclick="toggleFeedbackOption(${i})">${label}</button>
    `).join('');

    freeTextLabelEl.textContent = {
        idea: 'Tell me about your idea.',
        new: 'Tell me what brought you to the app.',
        positive: 'I’d love to hear why you use the app and how it’s helping you.',
        problem: 'I’d love to hear more about the problem.',
    }[mode];
}

function closeFeedbackModal() {
    document.getElementById('feedback-modal-overlay').style.display = 'none';
}

function selectFeedbackReaction(id) {
    feedbackSelectedReaction = feedbackSelectedReaction === id ? null : id;
    document.querySelectorAll('#feedback-chip-row .feedback-reaction-tile').forEach(btn => {
        btn.classList.toggle('selected', btn.dataset.reaction === feedbackSelectedReaction);
    });
    renderFeedbackDynamicSection(); // the chip set / free-text label depend on the reaction too
}

function toggleFeedbackOption(index) {
    if (feedbackSelectedOptions.has(index)) {
        feedbackSelectedOptions.delete(index);
    } else {
        feedbackSelectedOptions.add(index);
    }
    const btn = document.querySelector(`#feedback-problem-chips .feedback-chip[data-option-index="${index}"]`);
    if (btn) btn.classList.toggle('selected', feedbackSelectedOptions.has(index));
}

function submitFeedback() {
    const reaction = FEEDBACK_REACTIONS.find(r => r.id === feedbackSelectedReaction);
    const options = [...feedbackSelectedOptions].map(i => feedbackActiveOptionsList[i]);
    const freeText = document.getElementById('feedback-free-text').value.trim();

    const reactionText = reaction ? `${reaction.emoji} ${reaction.label}` : '(none picked)';
    const lines = [];
    lines.push(`Reaction: ${reactionText}`);
    lines.push('');
    lines.push(...feedbackStatsLines);
    if (options.length) {
        lines.push('');
        lines.push(feedbackActiveOptionsKind === 'problem' ? 'Issues:' : 'What brought them here:');
        options.forEach(o => lines.push(`- ${o}`));
    }
    if (freeText) {
        lines.push('');
        lines.push('Notes:');
        lines.push(freeText);
    }

    const subject = `Fraza feedback${reaction ? ': ' + reactionText : ''}`;
    const body = lines.join('\n');
    window.location.href = `mailto:${FEEDBACK_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    closeFeedbackModal();
}

// ===== Throttled auto-open — called after the daily-goal celebration
// (celebration.js), separate from the always-available Setup tab button.
// No in-between nudge: if it's due, the full modal just opens. Throttled
// (see isFeedbackPromptDue) so it doesn't nag every single time the daily
// goal is hit — closing it either way (Remind me later, or just the X) is
// treated the same as not having shown it: the very next "due" check (per
// the schedule below) is what decides when it comes back, nothing special
// is recorded for having been dismissed. =====
const FEEDBACK_PROMPT_FIRST_SHOWN_KEY = 'fraza-feedback-prompt-first-shown';
const FEEDBACK_PROMPT_LAST_SHOWN_KEY = 'fraza-feedback-prompt-last-shown';
const FEEDBACK_PROMPT_FIRST_WEEK_DAYS = 7;
const FEEDBACK_PROMPT_REPEAT_DAYS = 14;

// Once in the prompt's first week ever shown, then at most once every two
// weeks after that.
function isFeedbackPromptDue() {
    try {
        const firstShown = localStorage.getItem(FEEDBACK_PROMPT_FIRST_SHOWN_KEY);
        if (!firstShown) return true; // never shown before — this is the one first-week slot
        const daysSinceFirst = feedbackDaysSinceInstall(firstShown); // same day-diff math, different date
        if (daysSinceFirst < FEEDBACK_PROMPT_FIRST_WEEK_DAYS) return false; // first week's slot already used
        const lastShown = localStorage.getItem(FEEDBACK_PROMPT_LAST_SHOWN_KEY) || firstShown;
        return feedbackDaysSinceInstall(lastShown) >= FEEDBACK_PROMPT_REPEAT_DAYS;
    } catch (err) {
        return false; // can't tell when it last showed — safer to skip than to nag
    }
}

function markFeedbackPromptShown() {
    try {
        const today = localDateString();
        if (!localStorage.getItem(FEEDBACK_PROMPT_FIRST_SHOWN_KEY)) {
            localStorage.setItem(FEEDBACK_PROMPT_FIRST_SHOWN_KEY, today);
        }
        localStorage.setItem(FEEDBACK_PROMPT_LAST_SHOWN_KEY, today);
    } catch (err) {
        // Best-effort — worst case it shows a bit more than intended.
    }
}

function maybeOpenFeedbackPrompt() {
    if (!isFeedbackPromptDue()) return;
    markFeedbackPromptShown();
    openFeedbackModal(true);
}