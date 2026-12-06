// transcriptsTab.js — the transcript-review "wizard". A transcript only
// exists in a "pending" state, deleted the moment it's dealt with. Splits
// the cached translation (localDb.js) into ~2-sentence chunks to tap-select
// — a chunk you keep in full still goes through translationEngine.js's
// groupPairsIntoCards at save time, which splits it further into two
// single-sentence cards if together they'd run long (practice no longer
// re-splits a card, so this is the only place that cap is enforced). No
// tab-bar button of its own — reached via app.js's onload, the global
// record button (globalRecord.js), or the Add tab's record icon
// (captureTab.js). Also exports convertTranscriptToCardsVerbatim, the
// legacy migration's (app.js) shortcut.
// Needs localDb.js, spacesState.js, slots.js (findActiveSlotNow),
// translationEngine.js and practiceSession.js (buildPhraseSentencePairs)
// loaded first.

const REVIEW_CHUNK_SIZE = 2;

let reviewTranscript = null;
let reviewChunks = []; // array of arrays of {source, target1, tips} pairs
let reviewChunkIndex = 0;
let reviewSelected = new Set();
let reviewLoadToken = 0; // guards against a stale translation landing late

// Leaves the transcript pending and goes back to Practice — no save, no discard.
function dismissTranscriptReview() {
    if (typeof navigateToTab === 'function') {
        navigateToTab('practice');
    } else {
        showView('practice');
    }
}

async function loadTranscriptsTabList() {
    await renderTranscriptsTab();
}

async function resetTranscriptsTab() {
    await loadTranscriptsTabList();
}

// Oldest pending transcript across every space, or an idle message.
async function renderTranscriptsTab() {
    const pending = typeof getPendingTranscripts === 'function' ? await getPendingTranscripts() : [];
    const toReview = pending[0] || null; // oldest first

    if (!toReview) {
        renderReviewIdle();
        // Nothing left to review — if the wizard screen is the one actually
        // showing right now, don't just leave the idle message up, go back
        // to Practice automatically.
        const transcriptsView = document.getElementById('view-transcripts');
        if (transcriptsView && transcriptsView.classList.contains('active')) {
            showView('practice');
        }
        return;
    }

    if (toReview.space_id !== activeSpaceId) {
        await setActiveSpace(toReview.space_id);
    }
    await renderTranscriptReviewScreen(toReview);
}

// ===== Turning a finished recording into a transcript =====
// Shared by the Add tab's file-upload Record mode (captureTab.js) and the
// global record button (globalRecord.js). durationMinutes logs toward the
// Practice tab's weekly row (localDb.js's addRecordedMinutes) — pass null
// when the recording's length couldn't be determined.
async function finishRecordingIntoTranscript(spaceId, transcriptText, durationMinutes) {
    // findActiveSlotNow() looks across every space, not just the one being
    // recorded into — if you pick a space that isn't the one its own
    // schedule says is active right now, the "active" slot it finds
    // belongs to a DIFFERENT space than spaceId. Attaching that slot_id
    // anyway would tag the resulting phrase with a slot it doesn't
    // actually belong to, which then makes the phrase impossible to find
    // (it can never match the space's own slot filter). Only use the
    // slot if it's actually one of this space's own.
    const activeSlot = typeof findActiveSlotNow === 'function' ? await findActiveSlotNow() : null;
    const slotId = (activeSlot && activeSlot.space_id === spaceId) ? activeSlot.id : null;
    await createTranscript({ spaceId, content: transcriptText, slotId });
    if (typeof addRecordedMinutes === 'function' && durationMinutes != null) {
        await addRecordedMinutes(durationMinutes);
        // Lets the Worker (notifySync.js/worker.js) know right away if today's
        // recording goal was just reached, instead of waiting for the next
        // app load to stop sending reminders.
        if (typeof syncSlotsToNotifyServer === 'function') syncSlotsToNotifyServer();
    }

    if (spaceId !== activeSpaceId) {
        await setActiveSpace(spaceId);
    }

    // Blocks recording until this one's handled.
    if (typeof refreshRecordingBlockedState === 'function') await refreshRecordingBlockedState();

    showView('transcripts'); // no tab button — this view has none of its own
    await loadTranscriptsTabList();
}

// ===== Shared translation/saving helpers =====

function groupIntoChunks(items, size) {
    const groups = [];
    for (let i = 0; i < items.length; i += size) groups.push(items.slice(i, i + size));
    return groups;
}

async function translateTranscriptContent(transcript) {
    const result = await translatePhrase(transcript.content || '', transcript.space_id);
    return {
        correctedSource: result.correctedSource,
        variant1: result.variant1,
        sentencePairs: result.sentencePairs || []
    };
}

// Prefers Gemini's own sentencePairs alignment (tips included); falls back
// to practiceSession.js's index-based pairing for translations cached
// before sentencePairs existed, or a response that omits it — that fallback
// carries no tips, since there's no AI-generated breakdown to pull them from.
function pairsFromTranslation(translation) {
    if (translation.sentencePairs && translation.sentencePairs.length) {
        return translation.sentencePairs.map(p => ({ source: p.source, target1: p.target1, tips: Array.isArray(p.tips) ? p.tips : [] }));
    }
    return buildPhraseSentencePairs({
        source_text: translation.correctedSource,
        variant_1: translation.variant1
    });
}

// A chunk kept in full (up to REVIEW_CHUNK_SIZE sentences) can still become
// more than one card — groupPairsIntoCards (translationEngine.js) splits it
// further if it would otherwise run long.
async function saveChunkAsVerbatimCard(transcript, pairs) {
    if (!pairs.length) return;
    for (const group of groupPairsIntoCards(pairs)) {
        const { sourceText, variant1, tips } = cardFieldsFromPairGroup(group);
        await saveSentence({ sourceText, variant1, tips, spaceId: transcript.space_id, slotId: transcript.slot_id });
    }
}

async function convertTranscriptToCardsVerbatim(transcript) {
    const translation = transcript.translation || await translateTranscriptContent(transcript);
    const pairs = pairsFromTranslation(translation);
    const chunks = groupIntoChunks(pairs, REVIEW_CHUNK_SIZE);
    for (const chunk of chunks) {
        await saveChunkAsVerbatimCard(transcript, chunk);
    }
    await deleteTranscript(transcript.id);
}

// ===== Idle state — nothing pending =====

function renderReviewIdle() {
    reviewTranscript = null;
    reviewLoadToken++; // orphan any translation still in flight

    document.getElementById('transcript-review-progress').textContent = '';
    document.getElementById('transcript-review-footer').style.display = 'none';
    const hint = document.getElementById('transcript-review-hint');
    if (hint) hint.style.display = 'none';
    const blockedNote = document.getElementById('transcript-review-blocked-note');
    if (blockedNote) blockedNote.style.display = 'none';
}

// ===== The review screen itself =====

async function renderTranscriptReviewScreen(transcript) {
    const token = ++reviewLoadToken;
    reviewTranscript = transcript;
    reviewChunks = [];
    // Resumes where a previous visit left off (persisted by advanceReviewChunk).
    reviewChunkIndex = transcript.reviewed_chunk_count || 0;
    reviewSelected = new Set();

    document.getElementById('transcript-review-footer').style.display = '';
    const hint = document.getElementById('transcript-review-hint');
    if (hint) hint.style.display = '';
    const blockedNote = document.getElementById('transcript-review-blocked-note');
    if (blockedNote) blockedNote.style.display = '';

    // Already translated earlier — skip the network call, re-derive pairs.
    if (transcript.translation) {
        reviewChunks = groupIntoChunks(pairsFromTranslation(transcript.translation), REVIEW_CHUNK_SIZE);
        renderReviewChunk();
        return;
    }

    renderReviewLoading();
    try {
        const translation = await translateTranscriptContent(transcript);
        if (token !== reviewLoadToken) return;
        await saveTranscriptTranslation(transcript.id, translation);
        reviewTranscript = { ...transcript, translation };
        reviewChunks = groupIntoChunks(pairsFromTranslation(translation), REVIEW_CHUNK_SIZE);
        renderReviewChunk();
    } catch (err) {
        if (token !== reviewLoadToken) return;
        renderReviewLoadError();
    }
}

function renderReviewLoading() {
    const progress = document.getElementById('transcript-review-progress');
    const body = document.getElementById('transcript-review-body');
    const saveBtn = document.getElementById('transcript-review-save-btn');
    const discardBtn = document.getElementById('transcript-review-discard-btn');
    const approveBtn = document.getElementById('transcript-review-approve-rest-btn');
    const discardRestBtn = document.getElementById('transcript-review-discard-rest-btn');

    progress.textContent = '';
    body.classList.remove('empty');
    body.classList.add('loading');
    body.textContent = 'Translating the recording…';
    saveBtn.disabled = true;
    discardBtn.disabled = true;
    approveBtn.disabled = true;
    discardRestBtn.disabled = true;
}

function renderReviewLoadError() {
    const body = document.getElementById('transcript-review-body');
    const discardBtn = document.getElementById('transcript-review-discard-btn');
    const approveBtn = document.getElementById('transcript-review-approve-rest-btn');
    const discardRestBtn = document.getElementById('transcript-review-discard-rest-btn');

    body.classList.remove('loading');
    body.classList.add('empty');
    body.innerHTML = '<div class="recording-info-note">Couldn\'t translate this recording. <a href="#" onclick="retryReviewTranslation(); return false;">Try again</a></div>';
    discardBtn.disabled = true;
    approveBtn.disabled = true;
    discardRestBtn.disabled = true;
}

function retryReviewTranslation() {
    renderTranscriptReviewScreen(reviewTranscript);
}

function renderReviewChunk() {
    const progress = document.getElementById('transcript-review-progress');
    const body = document.getElementById('transcript-review-body');
    const saveBtn = document.getElementById('transcript-review-save-btn');
    const discardBtn = document.getElementById('transcript-review-discard-btn');
    const approveBtn = document.getElementById('transcript-review-approve-rest-btn');
    const discardRestBtn = document.getElementById('transcript-review-discard-rest-btn');

    body.classList.remove('loading', 'empty');
    discardBtn.disabled = false;
    approveBtn.disabled = false;
    discardRestBtn.disabled = false;

    const total = reviewChunks.length;
    if (!total || reviewChunkIndex >= total) {
        finishReview();
        return;
    }

    progress.textContent = `${reviewChunkIndex + 1} / ${total}`;

    reviewSelected = new Set();
    renderReviewSentences(reviewChunks[reviewChunkIndex]);
    saveBtn.disabled = false; // works with no selection too — saves the whole chunk
}

// Two flowing paragraphs (source, then translation) — each sentence an
// inline span sharing its index across both, so tapping either highlights
// both — plus the tips this chunk would save with, so they're visible
// before committing rather than only later in practice.
// Translation/Tips are two tabs (modal.css's .answer-tab-pills, shared with
// practiceSession.js's practice answer toggle) — Translation shown first
// here (opposite of practice's Tips-first default), since confirming the
// translation is the point of review. Tapping a source sentence highlights
// it everywhere its data-idx shows up — including its own tip(s) in the
// Tips tab, via the same generic updateReviewSelectionUI sweep — rather
// than filtering either tab down to just the tapped sentences; what
// actually gets saved on Save/Save all is unaffected by any of this, see
// saveReviewChunkAsCard below.
function renderReviewSentences(pairs) {
    const body = document.getElementById('transcript-review-body');
    const sourceHtml = pairs.map((pair, i) =>
        `<span class="review-sentence-source" data-idx="${i}" onclick="toggleReviewSentenceSelection(${i})">${escapeHtml(pair.source)}</span>`
    ).join(' ');
    body.innerHTML = `
        <div class="review-text" dir="auto">${sourceHtml}</div>
        <div class="answer-tab-pills" id="review-answer-toggle">
            <button type="button" class="answer-tab-pill active" data-tab="translation" onclick="selectReviewAnswerTab('translation')">Translation</button>
            <button type="button" class="answer-tab-pill" data-tab="tips" onclick="selectReviewAnswerTab('tips')">💡 Tips</button>
        </div>
        <div id="review-answer-tab-translation" class="review-text review-translation"></div>
        <div id="review-answer-tab-tips" class="review-tips" style="display:none"></div>
    `;
    renderReviewTranslationTab(pairs);
    renderReviewTipsTab(pairs);
}

function renderReviewTranslationTab(pairs) {
    const el = document.getElementById('review-answer-tab-translation');
    if (!el) return;
    el.innerHTML = pairs.map((pair, i) =>
        `<span class="review-sentence-translation" data-idx="${i}" onclick="toggleReviewSentenceSelection(${i})">${escapeHtml(pair.target1 || '')}</span>`
    ).join(' ');
}

// Shows every tip for the chunk (capped at 3, matching collectTipsFromSentencePairs'
// own cap, so review never shows more tips than the saved card will carry),
// each tagged with the sentence it belongs to so selection highlighting reaches it.
function renderReviewTipsTab(pairs) {
    const el = document.getElementById('review-answer-tab-tips');
    if (!el) return;
    const tips = [];
    outer:
    for (let i = 0; i < pairs.length; i++) {
        for (const tip of pairs[i].tips || []) {
            if (tips.length >= 3) break outer;
            if (tip && tip.text) tips.push({ text: tip.text, type: tip.type, idx: i });
        }
    }
    el.innerHTML = `
        <div class="review-tips-label">💡 Tips</div>
        ${tips.length
            ? `<div class="practice-tips-list">${tips.map(t => `
                <div class="tip-item" data-idx="${t.idx}">
                    <span class="tip-type-pill">${tipTypeLabel(t.type)}</span>
                    <div>${escapeHtml(t.text)}</div>
                </div>
            `).join('')}</div>`
            : `<div class="practice-tips-empty">Nothing to flag on this one.</div>`}
    `;
}

function selectReviewAnswerTab(tab) {
    document.querySelectorAll('#review-answer-toggle .answer-tab-pill').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.tab === tab);
    });
    const translationEl = document.getElementById('review-answer-tab-translation');
    const tipsEl = document.getElementById('review-answer-tab-tips');
    if (translationEl) translationEl.style.display = tab === 'translation' ? '' : 'none';
    if (tipsEl) tipsEl.style.display = tab === 'tips' ? '' : 'none';
}

function toggleReviewSentenceSelection(i) {
    if (reviewSelected.has(i)) reviewSelected.delete(i); else reviewSelected.add(i);
    updateReviewSelectionUI();
}

// One generic sweep highlights every element tagged with this sentence's
// index — the source span, its translation span, and any of its own tips —
// whichever tab happens to be visible right now.
function updateReviewSelectionUI() {
    const body = document.getElementById('transcript-review-body');
    body.querySelectorAll('[data-idx]').forEach(el => {
        el.classList.toggle('selected', reviewSelected.has(Number(el.dataset.idx)));
    });
}

// Saves whatever's tapped-selected, or the whole chunk if nothing's tapped.
async function saveReviewChunkAsCard() {
    const pairs = reviewChunks[reviewChunkIndex];
    if (!pairs) return;

    const indices = reviewSelected.size
        ? [...reviewSelected].sort((a, b) => a - b)
        : pairs.map((_, i) => i);
    const selectedPairs = indices.map(i => pairs[i]);

    const saveBtn = document.getElementById('transcript-review-save-btn');
    if (saveBtn) { saveBtn.disabled = true; saveBtn.textContent = '...'; }

    try {
        await saveChunkAsVerbatimCard(reviewTranscript, selectedPairs);
        if (typeof loadTable === 'function') loadTable();
        advanceReviewChunk();
    } catch (err) {
        alert('Failed to save that card');
    } finally {
        if (saveBtn) saveBtn.textContent = 'Save';
    }
}

function discardReviewChunk() {
    advanceReviewChunk();
}

function advanceReviewChunk() {
    reviewChunkIndex++;
    // Persists progress so resuming later doesn't replay handled chunks.
    if (reviewTranscript && typeof updateTranscriptReviewProgress === 'function') {
        updateTranscriptReviewProgress(reviewTranscript.id, reviewChunkIndex).catch(() => {});
    }
    if (reviewChunkIndex >= reviewChunks.length) {
        finishReview();
    } else {
        renderReviewChunk();
    }
}

// The current chunk and everything after it each become their own card, verbatim.
async function approveRestReviewChunks() {
    const approveBtn = document.getElementById('transcript-review-approve-rest-btn');
    const body = document.getElementById('transcript-review-body');
    if (approveBtn) { approveBtn.disabled = true; approveBtn.textContent = '...'; }
    if (body) { body.classList.add('loading'); body.textContent = 'Saving the rest as cards…'; }

    try {
        for (let i = reviewChunkIndex; i < reviewChunks.length; i++) {
            try {
                await saveChunkAsVerbatimCard(reviewTranscript, reviewChunks[i]);
            } catch (err) {
                // One chunk failing to save shouldn't block the rest.
            }
        }
        if (typeof loadTable === 'function') loadTable();
        await finishReview();
    } finally {
        if (approveBtn) { approveBtn.disabled = false; approveBtn.textContent = 'Save all'; }
    }
}

// The current chunk and everything after it are dropped with no cards.
async function discardRestReviewChunks() {
    await finishReview();
}

async function finishReview() {
    const transcript = reviewTranscript;
    try {
        await deleteTranscript(transcript.id);
    } catch (err) {
        // Best-effort — worst case it resurfaces again next time.
    }
    if (typeof refreshRecordingBlockedState === 'function') await refreshRecordingBlockedState();
    if (typeof loadTranscriptsTabList === 'function') await loadTranscriptsTabList();
    if (typeof checkAndCelebrateDailyGoal === 'function') checkAndCelebrateDailyGoal();
}