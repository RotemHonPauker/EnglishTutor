// Needs localDb.js, geminiClient.js, translationEngine.js, audioEngine.js
// and ttsStorage.js loaded first.

const captureLog = document.getElementById('capture-log');
const captureTextInput = document.getElementById('capture-text-input');

const isTouchDevice = window.matchMedia('(pointer: coarse)').matches;

captureTextInput.addEventListener('input', () => {
    captureTextInput.style.height = 'auto';
    captureTextInput.style.height = captureTextInput.scrollHeight + 'px';
});

captureTextInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !isTouchDevice) {
        e.preventDefault();
        submitTypedPhrase();
    }
});

// ===== Add-tab input mode: Type / Dictionary / Record =====

let addInputMode = 'type'; // 'type' | 'dictionary' | 'record'

function setAddInputMode(mode, btnEl) {
    applyAddInputModeUI(mode, btnEl);
}

function applyAddInputModeUI(mode, btnEl) {
    const previousMode = addInputMode;
    addInputMode = mode;
    document.querySelectorAll('#capture-mode-icons .capture-mode-icon-btn[data-mode]').forEach(b => b.classList.remove('active'));
    const activeBtn = btnEl || document.querySelector(`#capture-mode-icons .capture-mode-icon-btn[data-mode="${mode}"]`);
    if (activeBtn) activeBtn.classList.add('active');

    const sendBtn = document.getElementById('capture-send-btn');
    const isRecord = mode === 'record';

    if (captureTextInput) captureTextInput.style.display = isRecord ? 'none' : '';
    if (sendBtn) sendBtn.style.display = isRecord ? 'none' : '';

    const textRow = document.getElementById('capture-text-row');
    if (textRow) textRow.classList.toggle('disabled', isRecord);

    if (captureTextInput && !isRecord) {
        captureTextInput.style.height = '';

        const space = typeof getActiveSpace === 'function' ? getActiveSpace() : null;
        const source = space?.source_language || 'the source language';
        const target = space?.target_language || 'the target language';
        captureTextInput.placeholder = mode === 'dictionary'
            ? `Look up a word in the ${source}-${target} dictionary...`
            : `Translate from ${source}, or polish your ${target}...`;
    }

    refreshCaptureLog(previousMode);
}

// Clears the log on an actual mode switch (not a re-tap of the same mode) —
// Dictionary mode's own back-and-forth clarifying questions don't belong
// in whatever comes next.
function refreshCaptureLog(previousMode) {
    if (previousMode === addInputMode) return;
    if (addInputMode === 'record') {
        captureLog.innerHTML = `<div class="recording-info-note">
            <button id="record-upload-btn" class="record-lang-btn" onclick="startRecordingUpload()">📁 Upload a recording file</button>
            <div>Pick an audio file you already have.<br>Recordings are limited to up to 7 minutes. Once it's processed, you'll land straight on its transcript — just select whichever lines you want to translate.</div>
        </div>`;
    } else {
        captureLog.innerHTML = '';
    }
}

// Same pending-transcript block as the global record button (globalRecord.js).
async function startRecordingUpload() {
    const pending = await getPendingTranscripts();
    if (pending.length) {
        showView('transcripts');
        await loadTranscriptsTabList();
        return;
    }
    document.getElementById('recording-file-input').click();
}

function enterCaptureTab(btnEl) {
    showView('add', btnEl);
    resetCaptureLog();
}

function resetCaptureLog() {
    captureLog.innerHTML = '';
    resetEditingUiState();

    const hasActiveSpace = typeof getActiveSpace === 'function' && !!getActiveSpace();
    applyNoSpaceUI(!hasActiveSpace);
    if (!hasActiveSpace) {
        captureLog.innerHTML = '<div class="recording-info-note">👋<br>No space yet — tap the title above, then "+ New space" to create one. Come back here once it\'s made.</div>';
        return;
    }

    setAddInputMode((typeof isDictionarySpace === 'function' && isDictionarySpace()) ? 'dictionary' : 'type');

    // Re-apply the record icon's blocked/ready look — not reset by setAddInputMode above.
    if (typeof recordingBlocked !== 'undefined' && typeof applyCaptureRecordIconBlockedState === 'function') {
        applyCaptureRecordIconBlockedState(recordingBlocked);
    }
}

// ===== Record-mode icon's blocked state (mirrors globalRecord.js) =====
// Swaps the 🎙️ icon for the transcript glyph and re-routes its tap to review instead of record mode.
function applyCaptureRecordIconBlockedState(blocked) {
    const btn = document.querySelector('#capture-mode-icons .capture-mode-icon-btn[data-mode="record"]');
    if (!btn) return;
    btn.textContent = blocked ? '📋' : '🎙️';
    btn.title = blocked ? 'A recording is waiting to be processed — tap to review it' : 'Upload a recording';
    btn.onclick = blocked
        ? () => openPendingTranscriptReviewFromCapture()
        : () => setAddInputMode('record', btn);
}

// Opens the same review wizard the blocked global record button opens.
function openPendingTranscriptReviewFromCapture() {
    showView('transcripts');
    if (typeof loadTranscriptsTabList === 'function') loadTranscriptsTabList();
}

function applyNoSpaceUI(disabled) {
    if (captureTextInput) captureTextInput.disabled = disabled;
    const sendBtn = document.getElementById('capture-send-btn');
    if (sendBtn) sendBtn.disabled = disabled;
    document.querySelectorAll('#capture-mode-icons .capture-mode-icon-btn').forEach(b => { b.disabled = disabled; });
}

// ===== Typed input =====

async function submitTypedPhrase() {
    const text = captureTextInput.value.trim();
    if (!text) return;
    if (typeof getActiveSpace === 'function' && !getActiveSpace()) return;

    if ((typeof isDictionarySpace === 'function' && isDictionarySpace()) || addInputMode === 'dictionary') {
        const canSwitchToType = !(typeof isDictionarySpace === 'function' && isDictionarySpace());
        if (canSwitchToType && looksLikeSentence(text)) {
            showModeMismatchConfirm(text, 'to-type');
            return;
        }
        submitAsDictionaryLookup(text);
        return;
    }

    if (editingPhraseId) {
        await submitPhraseEdit(text);
        return;
    }

    if (looksLikeSingleTerm(text)) {
        showModeMismatchConfirm(text, 'to-dictionary');
        return;
    }

    await submitPhraseDirect(text);
}

async function submitPhraseDirect(text) {
    const sendBtn = document.getElementById('capture-send-btn');
    captureTextInput.value = '';
    captureTextInput.style.height = 'auto';
    captureTextInput.disabled = true;
    sendBtn.disabled = true;
    sendBtn.textContent = '...';

    try {
        const result = await translatePhrase(text, activeSpaceId);
        // A long typed phrase can come back as more than one card — same cap
        // transcript chunks get (groupPairsIntoCards, translationEngine.js).
        const groups = result.sentencePairs.length
            ? groupPairsIntoCards(result.sentencePairs)
            : [[{ source: result.correctedSource, target1: result.variant1, tips: [] }]];
        for (const group of groups) {
            const { sourceText, variant1, tips } = cardFieldsFromPairGroup(group);
            const phrase = await saveSentence({ sourceText, variant1, tips, spaceId: activeSpaceId, slotId: result.slotId });
            addCaptureResult(phrase);
        }
        loadTable();
    } catch (err) {
        addCaptureMessage(err.code === 'NO_API_KEY' ? 'No Gemini API key set yet.' : "Couldn't translate that — try again.");
    } finally {
        captureTextInput.disabled = false;
        sendBtn.disabled = false;
        sendBtn.textContent = '➤';
        captureTextInput.focus();
    }
}

function submitAsDictionaryLookup(text) {
    captureTextInput.value = '';
    captureTextInput.style.height = 'auto';
    if (typeof resolveDictionarySpaceIdAndProceed === 'function') {
        resolveDictionarySpaceIdAndProceed((spaceId) => submitDictionaryLookup(text, null, null, spaceId));
    }
}

// ===== Dictionary/Type mode-mismatch confirm =====
// >3 words in Dictionary mode reads as a sentence; 1-2 words in Type mode
// reads as a lookup query. One modal, copy/buttons swap by direction.

function looksLikeSentence(text) {
    const wordCount = text.trim().split(/\s+/).filter(Boolean).length;
    return wordCount > 3;
}

function looksLikeSingleTerm(text) {
    const wordCount = text.trim().split(/\s+/).filter(Boolean).length;
    return wordCount > 0 && wordCount <= 2;
}

let pendingModeMismatchText = null;
let pendingModeMismatchDirection = null; // 'to-type' | 'to-dictionary'

function showModeMismatchConfirm(text, direction) {
    pendingModeMismatchText = text;
    pendingModeMismatchDirection = direction;

    const title = document.getElementById('mode-mismatch-modal-title');
    const body = document.getElementById('mode-mismatch-modal-text');
    const switchBtn = document.getElementById('mode-mismatch-switch-btn');
    const stayBtn = document.getElementById('mode-mismatch-confirm-btn');

    if (direction === 'to-dictionary') {
        if (title) title.textContent = 'Look it up instead?';
        if (body) body.textContent = 'This looks like a single word — send it, or look it up?';
        if (stayBtn) stayBtn.textContent = '⌨️ Send it';
        if (switchBtn) switchBtn.textContent = '📖 Look it up';
    } else {
        if (title) title.textContent = 'Send as a phrase instead?';
        if (body) body.textContent = 'This looks like a full phrase — look it up, or send it?';
        if (stayBtn) stayBtn.textContent = '📖 Look it up';
        if (switchBtn) switchBtn.textContent = '⌨️ Send it';
    }

    document.getElementById('mode-mismatch-modal-overlay').style.display = 'flex';
}

function closeModeMismatchModal() {
    document.getElementById('mode-mismatch-modal-overlay').style.display = 'none';
}

function modeMismatchSwitchAction() {
    const text = pendingModeMismatchText;
    const direction = pendingModeMismatchDirection;
    pendingModeMismatchText = null;
    pendingModeMismatchDirection = null;
    closeModeMismatchModal();
    if (!text) return;

    if (direction === 'to-dictionary') {
        setAddInputMode('dictionary');
        submitAsDictionaryLookup(text);
    } else {
        setAddInputMode('type');
        captureTextInput.value = text;
        submitTypedPhrase();
    }
}

function modeMismatchStayAction() {
    const text = pendingModeMismatchText;
    const direction = pendingModeMismatchDirection;
    pendingModeMismatchText = null;
    pendingModeMismatchDirection = null;
    closeModeMismatchModal();
    if (!text) return;

    if (direction === 'to-dictionary') {
        submitPhraseDirect(text);
    } else {
        submitAsDictionaryLookup(text);
    }
}

// ===== Recorded input =====

async function handleRecordingFileSelected(inputEl) {
    const file = inputEl.files[0];
    inputEl.value = '';
    if (!file) return;

    const uploadBtn = document.getElementById('record-upload-btn');
    if (uploadBtn) uploadBtn.disabled = true;

    try {
        // Same cap the live recorder enforces (globalRecord.js's
        // MAX_GLOBAL_RECORDING_MS) — a long existing file can bypass that otherwise.
        const maxMs = typeof MAX_GLOBAL_RECORDING_MS === 'number' ? MAX_GLOBAL_RECORDING_MS : 7 * 60 * 1000;
        const durationSec = await getAudioDurationSeconds(file).catch(() => null);
        if (durationSec != null && Number.isFinite(durationSec) && durationSec * 1000 > maxMs) {
            const maxMinutes = Math.round(maxMs / 60000);
            addCaptureMessage(`That recording is longer than ${maxMinutes} minutes — please use a shorter one.`);
            return;
        }

        addCaptureMessage('Uploading and transcribing your recording...');

        const audioBase64 = await fileToBase64(file);

        const { transcript } = await processRecording({
            audioBase64,
            mimeType: file.type || 'audio/mp4',
            spaceId: activeSpaceId
        });

        await finishRecordingIntoTranscript(activeSpaceId, transcript, durationSec != null ? durationSec / 60 : null);
    } catch (err) {
        addCaptureMessage(
            err.code === 'NO_API_KEY'
                ? 'No Gemini API key set yet.'
                : (err.message || "Something went wrong processing that recording — try again.")
        );
    } finally {
        langBtns.forEach(b => b.disabled = false);
    }
}

// Resolves null (not reject) if the browser can't read metadata for this format.
function getAudioDurationSeconds(file) {
    return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file);
        const audio = new Audio();
        audio.preload = 'metadata';
        audio.onloadedmetadata = () => {
            URL.revokeObjectURL(url);
            resolve(audio.duration);
        };
        audio.onerror = () => {
            URL.revokeObjectURL(url);
            reject(new Error("Couldn't read this recording's length."));
        };
        audio.src = url;
    });
}

// finishRecordingIntoTranscript is defined in transcriptsTab.js.

function fileToBase64(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result.split(',')[1]);
        reader.onerror = reject;
        reader.readAsDataURL(file);
    });
}

// ===== Shared log rendering =====

function addCaptureResult(phrase) {
    const div = document.createElement('div');
    div.className = 'capture-log-item';
    div.innerHTML = `
        <div class="phrase-source" dir="auto">${escapeHtml(phrase.source_text || '')}</div>
        <div class="phrase-variant">${escapeHtml(phrase.variant_1 || '')}</div>
    `;
    captureLog.appendChild(div);
    captureLog.scrollTop = captureLog.scrollHeight;
}

function addCaptureMessage(text) {
    const div = document.createElement('div');
    div.className = 'capture-log-item error';
    div.textContent = text;
    captureLog.appendChild(div);
    captureLog.scrollTop = captureLog.scrollHeight;
}

// ===== Editing an existing phrase (✎ on a Practice card) =====
// A multi-sentence phrase (e.g. from "Save all") gets a sentence picker
// first — tap to select, live-previewed in the (disabled) textarea below,
// then "Edit selected" hands that box over for free-typing. A single
// sentence skips straight to the textarea.

let editingPhraseId = null;
let editingPhraseSlotId = null; // carried over to any extra cards a split produces
let editPickerPhrase = null;
let editPickerSentences = [];
let editPickerSelected = new Set();

// Best-effort re-split on punctuation — the original per-sentence
// breakdown isn't kept once saved, so this won't always be exact. Folds any
// fragment shorter than MIN_WORDS_PER_SENTENCE_UNIT (translationEngine.js)
// into its neighbor, same rule as the regular translation flow, so editing
// doesn't present oddly-short fragments to pick from.
function splitIntoSentences(text) {
    const matches = (text || '').match(/[^.!?]+[.!?]*/g) || [];
    const parts = matches.map(s => s.trim()).filter(Boolean);
    return mergeShortTextSentences(parts);
}

function mergeShortTextSentences(sentences) {
    const merged = [...sentences];
    let i = 0;
    while (i < merged.length && merged.length > 1) {
        if (countWords(merged[i]) >= MIN_WORDS_PER_SENTENCE_UNIT) {
            i++;
            continue;
        }
        if (i < merged.length - 1) {
            merged[i] = `${merged[i]} ${merged[i + 1]}`;
            merged.splice(i + 1, 1);
        } else {
            merged[i - 1] = `${merged[i - 1]} ${merged[i]}`;
            merged.splice(i, 1);
            i--;
        }
    }
    return merged;
}

function setCaptureFooterMode(mode) {
    document.getElementById('capture-text-footer-normal').style.display = mode === 'normal' ? '' : 'none';
    document.getElementById('capture-text-footer-picker').style.display = mode === 'picker' ? '' : 'none';
}

function startEditingPhrase(phrase) {
    navigateToTab('add');
    editingPhraseId = phrase.id;
    editingPhraseSlotId = phrase.slot_id || null;
    setAddInputMode('type');

    const sentences = splitIntoSentences(phrase.source_text);
    if (sentences.length > 1) {
        startEditSentencePicker(phrase, sentences);
    } else {
        showEditTextarea(phrase.source_text || '');
    }
}

function showEditTextarea(text) {
    captureTextInput.disabled = false;
    document.getElementById('capture-text-row').classList.remove('disabled');
    captureTextInput.value = text;
    captureTextInput.style.height = 'auto';
    captureTextInput.style.height = captureTextInput.scrollHeight + 'px';
    captureTextInput.focus();
}

function startEditSentencePicker(phrase, sentences) {
    editPickerPhrase = phrase;
    editPickerSentences = sentences;
    editPickerSelected = new Set();

    document.getElementById('capture-log').style.display = 'none';
    document.getElementById('capture-sentence-picker').style.display = 'flex';
    setCaptureFooterMode('picker');
    captureTextInput.disabled = true;
    document.getElementById('capture-text-row').classList.add('disabled');

    renderEditSentencePicker();
}

function renderEditSentencePicker() {
    const sourceEl = document.getElementById('capture-sentence-picker-source');
    sourceEl.innerHTML = editPickerSentences.map((sentence, i) => `<span class="edit-sentence-picker-item${editPickerSelected.has(i) ? ' selected' : ''}" onclick="toggleEditSentenceSelection(${i})">${escapeHtml(sentence)}</span>`).join(' ');

    const translationEl = document.getElementById('capture-sentence-picker-translation');
    translationEl.textContent = editPickerPhrase.variant_1 || '';

    const selectedText = editPickerSentences.filter((_, i) => editPickerSelected.has(i)).join(' ');
    captureTextInput.value = selectedText;
    captureTextInput.style.height = 'auto';
    captureTextInput.style.height = captureTextInput.scrollHeight + 'px';

    document.getElementById('capture-sentence-picker-confirm-btn').disabled = editPickerSelected.size === 0;
}

function toggleEditSentenceSelection(i) {
    if (editPickerSelected.has(i)) editPickerSelected.delete(i);
    else editPickerSelected.add(i);
    renderEditSentencePicker();
}

function confirmEditSentenceSelection() {
    document.getElementById('capture-sentence-picker').style.display = 'none';
    document.getElementById('capture-log').style.display = '';
    setCaptureFooterMode('normal');

    showEditTextarea(captureTextInput.value);
}

// Resets editing/picker state without touching the typed text — used on
// its own so re-entering the Add tab doesn't wipe an unsent draft.
function resetEditingUiState() {
    editingPhraseId = null;
    editingPhraseSlotId = null;
    editPickerPhrase = null;
    editPickerSentences = [];
    editPickerSelected = new Set();
    document.getElementById('capture-sentence-picker').style.display = 'none';
    document.getElementById('capture-log').style.display = '';
    setCaptureFooterMode('normal');
    captureTextInput.disabled = false;
    document.getElementById('capture-text-row').classList.remove('disabled');
}

function cancelEditingPhrase() {
    resetEditingUiState();
    captureTextInput.value = '';
    captureTextInput.style.height = 'auto';
}

// Permanent Cancel button (and the picker's own) — drop everything, go to Practice.
function cancelAddTabInput() {
    cancelEditingPhrase();
    navigateToTab('practice');
}

async function submitPhraseEdit(text) {
    const id = editingPhraseId;
    const sendBtn = document.getElementById('capture-send-btn');
    captureTextInput.value = '';
    captureTextInput.style.height = 'auto';
    captureTextInput.disabled = true;
    sendBtn.disabled = true;
    sendBtn.textContent = '...';

    try {
        const result = await translatePhrase(text, activeSpaceId);
        // Same cap as a fresh capture (groupPairsIntoCards, translationEngine.js)
        // — if the edited text now runs long, this one card becomes several.
        // The first group keeps updating the card being edited (same id, slot,
        // starred flag...); any further groups become brand-new cards in the
        // same slot.
        const groups = result.sentencePairs.length
            ? groupPairsIntoCards(result.sentencePairs)
            : [[{ source: result.correctedSource, target1: result.variant1, tips: [] }]];

        const [firstGroup, ...restGroups] = groups;
        const firstFields = cardFieldsFromPairGroup(firstGroup);
        const phrase = await updatePhrase({ id, ...firstFields });
        await deleteTtsBlobsForPhrase(id);
        addCaptureResult(phrase);

        for (const group of restGroups) {
            const { sourceText, variant1, tips } = cardFieldsFromPairGroup(group);
            const extraPhrase = await saveSentence({ sourceText, variant1, tips, spaceId: activeSpaceId, slotId: editingPhraseSlotId });
            addCaptureResult(extraPhrase);
        }

        editingPhraseId = null;
        editingPhraseSlotId = null;
        loadTable();
    } catch (err) {
        addCaptureMessage(err.code === 'NO_API_KEY' ? 'No Gemini API key set yet.' : "Couldn't update that phrase — try again.");
    } finally {
        captureTextInput.disabled = false;
        sendBtn.disabled = false;
        sendBtn.textContent = '➤';
        captureTextInput.focus();
    }
}