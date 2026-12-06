// ===== Practice session (production drills) =====
// A short, self-graded drill: show the source sentence, let the person try
// saying/typing it (never saved), reveal the real translation, then on the
// last sentence of a phrase (or a dictionary word's single unit) either
// Continue (stamps last_practiced_at) or Delete. Nothing else is written
// to the database.
// Needs localDb.js, colorUtils.js, phrasesTable.js, slots.js, dictionary.js,
// geminiClient.js, and promptTemplates.js loaded first.

// A phrase card is always exactly one practice unit (buildPhraseUnits below)
// — cards are kept short at save time instead (translationEngine.js's
// groupPairsIntoCards), so there's no sentence-by-sentence re-splitting here
// any more. A dictionary word is also always exactly one unit. "Units", not
// phrases/words, is what the 7-unit session target counts (each item's own
// countUnitsFn — see pickSessionItems).

const PRACTICE_SESSION_TARGET_UNITS = 7;

let practiceQueue = [];
let practiceStepIndex = 0;
let practiceSessionItemCount = 0;
let practiceSessionItemLabel = 'phrase'; // 'phrase' | 'word'
let practiceRevealed = false;

// Every applicable polish correction from the session in progress — reset
// in beginPracticeSession, read at the end to generate Takeaways (see
// sessionReportEngine.js). {sourceSentence, attempt, polished}[]
let practiceSessionCorrections = [];

// Shown under the modal title throughout a phrase-space session, so the
// one-tap entry (startPracticeFlow) still says in words what it's doing —
// set right before beginPracticeSession in each scope's start function.
let practiceSessionScopeNote = '';

// ===== Recording an attempt instead of typing it =====
// A separate, much simpler recorder than globalRecord.js's — no cap, no
// overlay, no wake lock, since an attempt is always one short sentence.
// The audio itself is discarded after transcription; only the resulting
// text lands in the attempt textarea, same as a typed attempt.
const PRACTICE_ATTEMPT_RECORDING_SUPPORTED = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder);
let practiceAttemptRecordState = 'idle'; // 'idle' | 'recording' | 'transcribing'
let practiceAttemptMediaRecorder = null;
let practiceAttemptChunks = [];
let practiceAttemptStream = null;

function practiceAttemptPickMimeType() {
    const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'];
    return candidates.find(t => typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(t)) || null;
}

function practiceAttemptBlobToBase64(blob) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result.split(',')[1]);
        reader.onerror = reject;
        reader.readAsDataURL(blob);
    });
}

function togglePracticeAttemptRecording() {
    if (practiceAttemptRecordState === 'idle') {
        startPracticeAttemptRecording();
    } else if (practiceAttemptRecordState === 'recording') {
        stopPracticeAttemptRecording();
    }
}

async function startPracticeAttemptRecording() {
    let stream;
    try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (err) {
        alert('Microphone access is needed to record. Check your browser/site permissions and try again.');
        return;
    }
    practiceAttemptStream = stream;
    practiceAttemptChunks = [];
    const mimeType = practiceAttemptPickMimeType();
    practiceAttemptMediaRecorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
    practiceAttemptMediaRecorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) practiceAttemptChunks.push(e.data);
    };
    practiceAttemptMediaRecorder.onstop = handlePracticeAttemptRecordingStopped;
    practiceAttemptMediaRecorder.start();
    practiceAttemptRecordState = 'recording';
    updatePracticeAttemptRecordButtonUI();
}

function stopPracticeAttemptRecording() {
    if (!practiceAttemptMediaRecorder || practiceAttemptRecordState !== 'recording') return;
    practiceAttemptRecordState = 'transcribing';
    updatePracticeAttemptRecordButtonUI();
    practiceAttemptMediaRecorder.stop();
    practiceAttemptStream.getTracks().forEach(t => t.stop());
}

// Cuts a recording short with no transcription — used when leaving the
// step (or session) while the mic is still live.
function cancelPracticeAttemptRecording() {
    if (practiceAttemptMediaRecorder && practiceAttemptRecordState === 'recording') {
        practiceAttemptMediaRecorder.onstop = null;
        practiceAttemptMediaRecorder.stop();
    }
    if (practiceAttemptStream) practiceAttemptStream.getTracks().forEach(t => t.stop());
    practiceAttemptMediaRecorder = null;
    practiceAttemptStream = null;
    practiceAttemptChunks = [];
    practiceAttemptRecordState = 'idle';
}

async function handlePracticeAttemptRecordingStopped() {
    const mimeType = practiceAttemptMediaRecorder.mimeType || 'audio/webm';
    const blob = new Blob(practiceAttemptChunks, { type: mimeType });
    practiceAttemptChunks = [];
    practiceAttemptMediaRecorder = null;
    practiceAttemptStream = null;

    const input = document.getElementById('practice-attempt-input');
    try {
        const audioBase64 = await practiceAttemptBlobToBase64(blob);
        const { transcript } = await processRecording({ audioBase64, mimeType, spaceId: activeSpaceId });
        if (input) input.value = transcript;
    } catch (err) {
        alert(err.code === 'NO_API_KEY' ? 'No Gemini API key set yet.' : "Couldn't transcribe that — try again, or just type it instead.");
    } finally {
        practiceAttemptRecordState = 'idle';
        updatePracticeAttemptRecordButtonUI();
    }
}

function updatePracticeAttemptRecordButtonUI() {
    const btn = document.getElementById('practice-attempt-record-btn');
    if (!btn) return;
    btn.classList.toggle('recording', practiceAttemptRecordState === 'recording');
    btn.disabled = practiceAttemptRecordState === 'transcribing';
    btn.textContent = practiceAttemptRecordState === 'recording' ? '⏹' : (practiceAttemptRecordState === 'transcribing' ? '⏳' : '🎙️');
    btn.title = practiceAttemptRecordState === 'recording' ? 'Stop recording' : (practiceAttemptRecordState === 'transcribing' ? 'Transcribing…' : 'Record your attempt instead of typing it');
}

function openPracticeModal() {
    const overlay = document.getElementById('practice-modal-overlay');
    if (overlay) overlay.style.display = 'flex';
}

// The only way the modal closes — the header ✕ (every screen) and every
// screen's own Close/Cancel button all call this directly now, so leaving
// early (before a session's Done screen) refreshes the same as finishing
// one. The refreshes are harmless no-ops when nothing actually changed.
function closePracticeSession() {
    cancelPracticeAttemptRecording();
    const overlay = document.getElementById('practice-modal-overlay');
    if (overlay) overlay.style.display = 'none';
    practiceQueue = [];
    practiceStepIndex = 0;
    practiceRevealed = false;
    renderTable();
    if (typeof renderPracticeSlotsScroll === 'function') renderPracticeSlotsScroll();
    if (typeof renderWeeklyProgressRow === 'function') renderWeeklyProgressRow();
    if (typeof checkAndCelebrateDailyGoal === 'function') checkAndCelebrateDailyGoal();
}

// ===== Entry points =====

function startPracticeFlow() {
    openPracticeModal();
    if (typeof isDictionarySpace === 'function' && isDictionarySpace()) {
        startDictionaryPractice();
        return;
    }
    startRandomRoutinePractice();
}

// ===== Dictionary practice (no scope picker — just the whole space) =====

function startDictionaryPractice() {
    practiceSessionScopeNote = '';
    beginPracticeSession({
        candidates: allDictionaryEntries,
        capped: true,
        countUnitsFn: () => 1,
        buildUnitsFn: buildDictionaryUnits,
        itemLabel: 'word'
    });
}

// Treated as its own single "last sentence" so it reuses the same
// Continue/Delete branch as a phrase's final sentence.
function buildDictionaryUnits(entry) {
    return [{
        type: 'dictionary',
        entry,
        source: entry.source_synonyms || entry.source_query || '',
        sentenceIndex: 0,
        totalSentences: 1,
        isLastSentence: true
    }];
}

function countUnitsForDictionaryEntry() {
    return 1;
}

function startRandomRoutinePractice() {
    if (!allPhrases.length) {
        const body = document.getElementById('practice-modal-body');
        if (body) body.innerHTML = `<div class="tag-name">No phrases in this space yet.</div>`;
        const footer = document.getElementById('practice-modal-footer');
        if (footer) footer.innerHTML = `<button onclick="closePracticeSession()">Close</button>`;
        return;
    }
    practiceSessionScopeNote = "Random cards from this space, up to 7 — prioritizing what you haven't practiced in a while.";
    beginPracticeSession({
        candidates: allPhrases,
        capped: true,
        countUnitsFn: countUnitsForPhrase,
        buildUnitsFn: buildPhraseUnits,
        itemLabel: 'phrase'
    });
}

// ===== Splitting a phrase into sentence units =====
// No longer used to build practice units (see buildPhraseUnits above) — kept
// as transcriptsTab.js's fallback (pairsFromTranslation) for a cached
// translation that predates Gemini's own sentencePairs alignment.

// Splits on ".", "?" or "!", keeping the punctuation. Falls back to the
// whole text as one "sentence" if nothing matches.
function splitIntoSentenceUnits(text) {
    if (!text) return [''];
    const parts = (text.match(/[^.!?]+[.!?]*/g) || [text]).map(s => s.trim()).filter(Boolean);
    return parts.length ? parts : [text.trim()];
}

// A fragment this short gets folded into its neighbor rather than stand
// alone as its own unit. Measured in words, not characters.
const MIN_WORDS_PER_SENTENCE_UNIT = 6;

function countWords(text) {
    return (text || '').trim().split(/\s+/).filter(Boolean).length;
}

// Pairs the source sentences with the translation's sentences, one-to-one by
// index. If the translation's split has a different count than the
// source's, everything from its last matched sentence onward is folded onto
// the final pair so no text is lost.
function buildPhraseSentencePairs(phrase) {
    const sourceParts = splitIntoSentenceUnits(phrase.source_text);
    const target1Parts = splitIntoSentenceUnits(phrase.variant_1);
    const count = Math.max(sourceParts.length, target1Parts.length);
    const pairs = [];
    for (let i = 0; i < count; i++) {
        const isLast = i === count - 1;
        const pick = (parts) => isLast ? parts.slice(i).join(' ') : (parts[i] || '');
        pairs.push({ source: pick(sourceParts), target1: pick(target1Parts) });
    }
    return mergeShortSentencePairs(pairs);
}

function combineSentencePairs(a, b) {
    return {
        source: [a.source, b.source].filter(Boolean).join(' '),
        target1: [a.target1, b.target1].filter(Boolean).join(' ')
    };
}

// Merges a too-short pair forward into its neighbor (backward only at the
// very end), judged by the source's word count. Re-checks each merged
// result so several short fragments in a row still end up combined.
function mergeShortSentencePairs(pairs) {
    const merged = [...pairs];
    let i = 0;
    while (i < merged.length && merged.length > 1) {
        if (countWords(merged[i].source) >= MIN_WORDS_PER_SENTENCE_UNIT) {
            i++;
            continue;
        }
        if (i < merged.length - 1) {
            merged[i] = combineSentencePairs(merged[i], merged[i + 1]);
            merged.splice(i + 1, 1);
        } else {
            merged[i - 1] = combineSentencePairs(merged[i - 1], merged[i]);
            merged.splice(i, 1);
            i--;
        }
    }
    return merged;
}

// A card is always exactly one practice unit, shown whole — cards are kept
// short enough at save time (translationEngine.js's groupPairsIntoCards)
// that there's no need to re-split one here, and the pooled tips only make
// sense against the full card they were generated for anyway.
function buildPhraseUnits(phrase) {
    return [{
        type: 'phrase',
        phrase,
        source: phrase.source_text,
        target1: phrase.variant_1,
        sentenceIndex: 0,
        totalSentences: 1,
        isLastSentence: true
    }];
}

function countUnitsForPhrase() {
    return 1;
}

// ===== Picking which items a capped session practices =====
// Shared between phrases and dictionary entries — both carry last_practiced_at.

// Least-recently-practiced (null first) comes first, with a random
// tiebreak so repeated sessions don't always surface the same handful.
function sortByLastPracticed(items) {
    const withTiebreak = items.map(item => ({ item, r: Math.random() }));
    withTiebreak.sort((a, b) => {
        const at = a.item.last_practiced_at ? new Date(a.item.last_practiced_at).getTime() : 0;
        const bt = b.item.last_practiced_at ? new Date(b.item.last_practiced_at).getTime() : 0;
        if (at !== bt) return at - bt;
        return a.r - b.r;
    });
    return withTiebreak.map(x => x.item);
}

// Greedily adds items until the running unit count reaches targetUnits,
// always finishing the item it's partway through rather than cutting it
// off mid-sentence.
function pickSessionItems(candidates, targetUnits, countUnitsFn) {
    const ordered = sortByLastPracticed(candidates);
    const chosen = [];
    let total = 0;
    for (const item of ordered) {
        if (total >= targetUnits) break;
        chosen.push(item);
        total += countUnitsFn(item);
    }
    return chosen;
}

// ===== Running the session =====

function beginPracticeSession({ candidates, capped, countUnitsFn, buildUnitsFn, itemLabel }) {
    const chosenItems = capped ? pickSessionItems(candidates, PRACTICE_SESSION_TARGET_UNITS, countUnitsFn) : candidates;
    practiceQueue = chosenItems.flatMap(buildUnitsFn);
    practiceStepIndex = 0;
    practiceSessionItemCount = chosenItems.length;
    practiceSessionItemLabel = itemLabel;
    practiceSessionCorrections = [];
    if (!practiceQueue.length) {
        renderPracticeDone();
        return;
    }
    renderPracticeStep();
}

function renderPracticeStep() {
    cancelPracticeAttemptRecording();
    practiceRevealed = false;
    const unit = practiceQueue[practiceStepIndex];
    const title = document.getElementById('practice-modal-title');
    if (title) title.textContent = `Practice — ${practiceStepIndex + 1} of ${practiceQueue.length}`;
    const subtitle = document.getElementById('practice-modal-subtitle');
    if (subtitle) subtitle.textContent = practiceSessionScopeNote;
    const body = document.getElementById('practice-modal-body');
    if (!body) return;
    body.innerHTML = `
        <div class="practice-question-group">
            <div class="practice-source" dir="auto">${escapeHtml(unit.source)}</div>
            <div class="practice-attempt-row">
                <textarea id="practice-attempt-input" class="practice-attempt-input" rows="2" placeholder="Try saying it in English, then type it here..."></textarea>
                ${PRACTICE_ATTEMPT_RECORDING_SUPPORTED ? `<button type="button" id="practice-attempt-record-btn" class="practice-attempt-record-btn" title="Record your attempt instead of typing it" onclick="togglePracticeAttemptRecording()">🎙️</button>` : ''}
            </div>
        </div>
        <div class="practice-reveal-area" id="practice-reveal-area" style="display:none"></div>
    `;
    // Pinned footer, not part of the scrolling body — see #practice-modal-footer.
    const footer = document.getElementById('practice-modal-footer');
    if (footer) footer.innerHTML = `<button type="button" class="primary" onclick="revealPracticeAnswer()">Check my answer</button>`;
    const input = document.getElementById('practice-attempt-input');
    if (input) input.focus();
}

// The card's tips show right away (the variable-reward moment) — the plain
// translation itself sits behind a separate, collapsed toggle underneath,
// since seeing the tips doesn't require giving that up first. Tips/
// Translation are two tabs (modal.css's .answer-tab-pills — a compact pill
// pair, shared with transcriptsTab.js's review screen) rather than a
// reveal toggle — Tips is always the one shown first, reset fresh every step.
function renderPhraseAnswerHtml(unit) {
    const tips = Array.isArray(unit.phrase.tips) ? unit.phrase.tips.filter(t => t && t.text) : [];
    const tipsHtml = tips.length
        ? `<div class="practice-tips-list">${tips.map(t => `
            <div class="tip-item">
                <span class="tip-type-pill">${tipTypeLabel(t.type)}</span>
                <div>${escapeHtml(t.text)}</div>
            </div>
        `).join('')}</div>`
        : `<div class="practice-tips-empty">Nothing to flag on this one.</div>`;
    return `
        <div class="answer-tab-pills" id="practice-answer-toggle">
            <button type="button" class="answer-tab-pill active" data-tab="tips" onclick="selectPracticeAnswerTab('tips')">💡 Tips</button>
            <button type="button" class="answer-tab-pill" data-tab="translation" onclick="selectPracticeAnswerTab('translation')">Translation</button>
        </div>
        <div id="practice-answer-tab-tips" class="practice-tips">${tipsHtml}</div>
        <div id="practice-answer-tab-translation" class="practice-answer" style="display:none">${escapeHtml(unit.target1 || '')}</div>
    `;
}

function selectPracticeAnswerTab(tab) {
    document.querySelectorAll('#practice-answer-toggle .answer-tab-pill').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.tab === tab);
    });
    const tipsEl = document.getElementById('practice-answer-tab-tips');
    const translationEl = document.getElementById('practice-answer-tab-translation');
    if (tipsEl) tipsEl.style.display = tab === 'tips' ? '' : 'none';
    if (translationEl) translationEl.style.display = tab === 'translation' ? '' : 'none';
}

function renderDictionaryAnswerHtml(unit) {
    const e = unit.entry;
    return `
        <div class="practice-answer"><span class="practice-answer-label">Word</span>${escapeHtml(e.word || '')}</div>
        ${e.target_synonyms ? `<div class="practice-answer"><span class="practice-answer-label">Synonyms</span>${escapeHtml(e.target_synonyms)}</div>` : ''}
        ${e.example_sentence ? `<div class="practice-answer"><span class="practice-answer-label">Example</span>${escapeHtml(e.example_sentence)}</div>` : ''}
    `;
}

// Asks Gemini for the closest correct version of what was actually said,
// with its own edits/additions wrapped in ⟦ ⟧ (see promptTemplates.js).
async function requestPracticeAttemptPolish(unit, attemptText) {
    const spaceFields = await getSpaceRuleFields(activeSpaceId);
    const content = ATTEMPT_POLISH_PROMPT_TEMPLATE
        .replace(/\$\{sourceLanguage\}/g, spaceFields.sourceLanguage)
        .replace(/\$\{targetLanguage\}/g, spaceFields.targetLanguage)
        .replace('${sourceSentence}', unit.source)
        .replace('${attempt}', attemptText);

    const response = await geminiGenerateContent({
        model: 'gemini-3.6-flash',
        contents: [{ parts: [{ text: content }] }],
        generationConfig: { responseMimeType: 'application/json' }
    });

    const rawText = geminiExtractText(response);
    const cleaned = rawText.trim().replace(/```json|```/g, '').trim();
    return JSON.parse(cleaned);
}

// result is null when the request failed or returned unparseable JSON.
function renderPracticePolishResult(result) {
    const area = document.getElementById('practice-polish-area');
    if (!area) return;
    if (!result) {
        area.innerHTML = `<div class="practice-polish-error">Couldn't polish that attempt.</div>`;
        return;
    }
    if (!result.applicable) {
        area.remove();
        return;
    }
    area.innerHTML = `
        <div class="practice-polish-label">Polished attempt</div>
        <div class="practice-polish-text">${markPolishDelimiters(escapeHtml(result.polished || ''))}</div>
    `;
}

// Converts the model's ⟦...⟧ edit markers into highlighted <mark> spans.
// Runs after escapeHtml, so the delimiter characters are still plain text.
function markPolishDelimiters(escapedText) {
    return escapedText.replace(/⟦([\s\S]*?)⟧/g, '<mark class="practice-polish-mark">$1</mark>');
}

function revealPracticeAnswer() {
    if (practiceRevealed) return;
    practiceRevealed = true;
    const unit = practiceQueue[practiceStepIndex];
    const attemptInput = document.getElementById('practice-attempt-input');
    const attemptText = (attemptInput?.value || '').trim();
    if (attemptInput) attemptInput.disabled = true;
    cancelPracticeAttemptRecording();
    const attemptRecordBtn = document.getElementById('practice-attempt-record-btn');
    if (attemptRecordBtn) attemptRecordBtn.disabled = true;

    const savedAnswerHtml = unit.type === 'dictionary' ? renderDictionaryAnswerHtml(unit) : renderPhraseAnswerHtml(unit);
    const hasAttempt = !!attemptText;

    const revealArea = document.getElementById('practice-reveal-area');
    if (revealArea) {
        revealArea.style.display = 'block';
        revealArea.innerHTML = `
            ${hasAttempt ? `<div class="practice-polish-area" id="practice-polish-area"><div class="practice-polish-loading">Polishing what you said…</div></div>` : ''}
            <div class="practice-saved-content">${savedAnswerHtml}</div>
        `;
    }

    if (hasAttempt) {
        requestPracticeAttemptPolish(unit, attemptText)
            .then(result => {
                renderPracticePolishResult(result);
                if (result && result.applicable) {
                    practiceSessionCorrections.push({
                        sourceSentence: unit.source,
                        attempt: attemptText,
                        polished: result.polished || ''
                    });
                }
            })
            .catch(() => renderPracticePolishResult(null));
    }

    const actions = document.getElementById('practice-modal-footer');
    if (!actions) return;
    if (unit.isLastSentence) {
        const deleteLabel = unit.type === 'dictionary' ? '🗑️ Delete word' : '🗑️ Delete phrase';
        actions.innerHTML = `
            <button type="button" class="primary" onclick="advancePracticeAfterDecision(false)">Continue</button>
            <button type="button" class="danger" onclick="advancePracticeAfterDecision(true)">${deleteLabel}</button>
        `;
    } else {
        actions.innerHTML = `<button type="button" class="primary" onclick="advancePracticeStep()">Next sentence ▸</button>`;
    }
}

// Mid-card sentence — just steps forward. Doesn't touch last_practiced_at
// or delete anything; that only happens once per phrase/word, below.
function advancePracticeStep() {
    practiceStepIndex++;
    if (practiceStepIndex >= practiceQueue.length) {
        renderPracticeDone();
        return;
    }
    renderPracticeStep();
}

// The only two things a session ever writes: delete a phrase/word, or
// stamp last_practiced_at on one that's kept. Both update the in-memory
// array too, so the table behind this overlay is already correct once the
// session closes.
async function advancePracticeAfterDecision(shouldDelete) {
    const unit = practiceQueue[practiceStepIndex];
    try {
        if (unit.type === 'dictionary') {
            const id = unit.entry.id;
            if (shouldDelete) {
                await deleteDictionaryEntry(id);
                allDictionaryEntries = allDictionaryEntries.filter(e => e.id !== id);
            } else {
                const updated = await markDictionaryEntryPracticed(id);
                const idx = allDictionaryEntries.findIndex(e => e.id === id);
                if (idx !== -1) allDictionaryEntries[idx] = { ...allDictionaryEntries[idx], last_practiced_at: updated.last_practiced_at };
            }
        } else {
            const id = unit.phrase.id;
            if (shouldDelete) {
                await deletePhrase(id);
                if (typeof deleteTtsBlobsForPhrase === 'function') await deleteTtsBlobsForPhrase(id);
                allPhrases = allPhrases.filter(p => p.id !== id);
            } else {
                const updated = await markPhrasePracticed(id);
                const idx = allPhrases.findIndex(p => p.id === id);
                if (idx !== -1) allPhrases[idx] = { ...allPhrases[idx], last_practiced_at: updated.last_practiced_at };
            }
        }
    } catch (err) {
        alert('Something went wrong saving that — continuing anyway.');
    }
    if (typeof incrementCardsPracticedToday === 'function') await incrementCardsPracticedToday();
    advancePracticeStep();
}

function renderPracticeDone() {
    const title = document.getElementById('practice-modal-title');
    if (title) title.textContent = 'Practice';
    // The scope note (set per entry point, e.g. "Random cards from this
    // space...") belongs to the steps, not this screen.
    const subtitle = document.getElementById('practice-modal-subtitle');
    if (subtitle) subtitle.textContent = '';
    const body = document.getElementById('practice-modal-body');
    if (!body) return;
    const footer = document.getElementById('practice-modal-footer');
    const hasCorrections = practiceSessionCorrections.length > 0;
    if (practiceSessionItemCount) {
        // No Close button here — the header ✕ already does the same thing
        // (closePracticeSession handles the refresh either way) — so the
        // footer is left empty and collapses (#practice-modal-footer:empty).
        body.innerHTML = `<div class="practice-done-headline">🎉 Done</div>
            ${hasCorrections ? `<div id="practice-report-card-area" class="practice-report-card-area"><div class="practice-report-card-loading">📜 Putting together your takeaways…</div></div>` : ''}`;
        if (footer) footer.innerHTML = '';
    } else {
        body.innerHTML = `<div class="tag-name">Nothing to practice in that scope yet.</div>`;
        if (footer) footer.innerHTML = `<button type="button" class="primary" onclick="closePracticeSession()">Close</button>`;
    }

    // Runs in the background — the Done screen (and closing it) never waits
    // on this. If the person closes before it resolves, the report still
    // gets generated and saved — it just won't be shown here anymore (it'll
    // be waiting in the Takeaways button instead).
    if (hasCorrections) generateAndSaveSessionReport();
}

async function generateAndSaveSessionReport() {
    const corrections = practiceSessionCorrections;
    const spaceId = activeSpaceId;
    try {
        const conclusions = await generateSessionReport(corrections, spaceId);
        if (conclusions.length) await saveSessionReport(conclusions);

        const area = document.getElementById('practice-report-card-area');
        if (!area) {
            // Session screen already closed before this landed — still flag
            // it as new on the button, since this is the only place it's
            // been shown.
            if (conclusions.length && typeof updateTakeawaysBadge === 'function') updateTakeawaysBadge();
            return;
        }
        if (conclusions.length) {
            area.innerHTML = `<div class="practice-report-card-label">📜 Takeaways</div>${conclusions.map(renderConclusionHtml).join('')}`;
            // Shown right here — the button doesn't need to flag it too.
            if (typeof markTakeawaysViewed === 'function') markTakeawaysViewed();
        } else {
            area.innerHTML = '';
        }
    } catch (err) {
        const area = document.getElementById('practice-report-card-area');
        if (area) area.remove();
    }
}