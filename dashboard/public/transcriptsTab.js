// transcriptsTab.js — the Transcripts tab. A transcript only ever exists in
// a "pending" state — it's deleted the moment it's dealt with (saved,
// discarded, or Approve/Discard the rest). The review screen translates the
// whole transcript in one call, splits it into ~4-sentence chunks, and lets
// you tap-select which sentences become a card. The translation is cached
// on the transcript row (localDb.js), so re-entering the screen is free.
// Also exports convertTranscriptToCardsVerbatim, the legacy migration's
// shortcut (app.js) for turning an old transcript into cards with no screen.
// Needs localDb.js, spacesState.js, slots.js (findActiveSlotNow),
// translationEngine.js and practiceSession.js (buildPhraseSentencePairs)
// loaded first.

const REVIEW_CHUNK_SIZE = 4;

let reviewTranscript = null;
let reviewChunks = []; // array of arrays of {source, target1, target2} pairs
let reviewChunkIndex = 0;
let reviewSelected = new Set();
let reviewLevel = 1;
let reviewLoadToken = 0; // guards against a stale translation landing late

// ===== Entering the tab =====

function enterTranscriptsTab(btnEl) {
    showView('transcripts', btnEl);
    loadTranscriptsTabList();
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
    const activeSlot = typeof findActiveSlotNow === 'function' ? await findActiveSlotNow() : null;
    await createTranscript({ spaceId, content: transcriptText, slotId: activeSlot?.id || null });
    if (typeof addRecordedMinutes === 'function' && durationMinutes != null) {
        await addRecordedMinutes(durationMinutes);
    }

    if (spaceId !== activeSpaceId) {
        await setActiveSpace(spaceId);
    }

    // Plain showView (not navigateToTab) skips the unsaved-rules guard.
    showView('transcripts', document.querySelector('.tab-btn[data-view="transcripts"]'));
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
        variant2: result.variant2,
        sentencePairs: result.sentencePairs || []
    };
}

// Prefers Gemini's own sentencePairs alignment; falls back to
// practiceSession.js's index-based pairing for translations cached before
// sentencePairs existed, or a response that omits it.
function pairsFromTranslation(translation) {
    if (translation.sentencePairs && translation.sentencePairs.length) {
        return translation.sentencePairs.map(p => ({ source: p.source, target1: p.target1, target2: p.target2 }));
    }
    return buildPhraseSentencePairs({
        source_text: translation.correctedSource,
        variant_1: translation.variant1,
        variant_2: translation.variant2
    });
}

async function saveChunkAsVerbatimCard(transcript, pairs) {
    if (!pairs.length) return;
    const sourceText = pairs.map(p => p.source).join(' ');
    const variant1 = pairs.map(p => p.target1).join(' ');
    const variant2 = pairs.map(p => p.target2).join(' ');
    await saveSentence({ sourceText, variant1, variant2, spaceId: transcript.space_id, slotId: transcript.slot_id });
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
    document.getElementById('transcript-review-level-toggle').style.display = 'none';
    document.getElementById('transcript-review-footer').style.display = 'none';

    const body = document.getElementById('transcript-review-body');
    body.classList.remove('loading');
    body.classList.add('empty');
    body.innerHTML = '<div class="recording-info-note">🎙️<br>Nothing to review — a new recording\'s transcript shows up here.</div>';
}

// ===== The review screen itself =====

async function renderTranscriptReviewScreen(transcript) {
    const token = ++reviewLoadToken;
    reviewTranscript = transcript;
    reviewChunks = [];
    reviewChunkIndex = 0;
    reviewSelected = new Set();
    reviewLevel = 1;

    document.getElementById('transcript-review-level-toggle').style.display = '';
    document.getElementById('transcript-review-footer').style.display = '';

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
    if (!total) {
        finishReview();
        return;
    }

    progress.textContent = `${reviewChunkIndex + 1} / ${total}`;
    updateReviewLevelToggleUI();

    reviewSelected = new Set();
    renderReviewSentences(reviewChunks[reviewChunkIndex]);
    saveBtn.disabled = false; // works with no selection too — saves the whole chunk
}

// Two flowing paragraphs (source, then translation) — each sentence an
// inline span sharing its index across both, so tapping either highlights both.
function renderReviewSentences(pairs) {
    const body = document.getElementById('transcript-review-body');
    const sourceHtml = pairs.map((pair, i) =>
        `<span class="review-sentence-source" data-idx="${i}" onclick="toggleReviewSentenceSelection(${i})">${escapeHtml(pair.source)}</span>`
    ).join(' ');
    const translationHtml = pairs.map((pair, i) => {
        const translation = reviewLevel === 2 ? pair.target2 : pair.target1;
        return `<span class="review-sentence-translation" data-idx="${i}" onclick="toggleReviewSentenceSelection(${i})">${escapeHtml(translation || '')}</span>`;
    }).join(' ');
    body.innerHTML = `
        <div class="review-text" dir="auto">${sourceHtml}</div>
        <div class="review-text review-translation">${translationHtml}</div>
    `;
}

function toggleReviewSentenceSelection(i) {
    if (reviewSelected.has(i)) reviewSelected.delete(i); else reviewSelected.add(i);
    updateReviewSelectionUI();
}

function updateReviewSelectionUI() {
    const body = document.getElementById('transcript-review-body');
    body.querySelectorAll('[data-idx]').forEach(el => {
        el.classList.toggle('selected', reviewSelected.has(Number(el.dataset.idx)));
    });
}

function setReviewLevel(level) {
    reviewLevel = level === 2 ? 2 : 1;
    updateReviewLevelToggleUI();
    if (reviewChunks[reviewChunkIndex]) {
        renderReviewSentences(reviewChunks[reviewChunkIndex]);
        updateReviewSelectionUI();
    }
}

function updateReviewLevelToggleUI() {
    const l1 = document.getElementById('transcript-review-level-1-btn');
    const l2 = document.getElementById('transcript-review-level-2-btn');
    if (l1) l1.classList.toggle('active', reviewLevel === 1);
    if (l2) l2.classList.toggle('active', reviewLevel === 2);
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
        if (approveBtn) { approveBtn.disabled = false; approveBtn.textContent = 'Approve the rest'; }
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
    if (typeof loadTranscriptsTabList === 'function') await loadTranscriptsTabList();
}