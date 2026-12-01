// globalRecord.js — the always-available record button in the tab bar.
// Tap opens a space picker; recording starts once a space is chosen
// (MediaRecorder/getUserMedia — Android/Chrome only, the Add tab's file
// upload is the fallback elsewhere). Tap again to stop; the recording is
// saved as a transcript, not a phrase, same as the upload flow.
// Needs localDb.js, audioEngine.js, spacesState.js and captureTab.js
// (finishRecordingIntoTranscript) loaded first.

const RECORDING_SUPPORTED = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder);
const MAX_GLOBAL_RECORDING_MS = 7 * 60 * 1000;

let globalRecordState = 'idle'; // 'idle' | 'picking' | 'recording' | 'processing'
let globalMediaRecorder = null;
let globalRecordedChunks = [];
let globalRecordStream = null;
let globalRecordStartedAt = null;
let globalRecordTimerInterval = null;
let globalRecordAutoStopTimeout = null;
let globalRecordSpaceId = null;
let globalRecordDurationMinutes = null;

// True while a transcript is waiting to be reviewed — recording stays
// blocked everywhere until it's handled. Kept in sync by refreshRecordingBlockedState.
let recordingBlocked = false;

const RECORD_MIC_ICON_SVG = `
    <path d="M12 14c1.66 0 3-1.34 3-3V5c0-1.66-1.34-3-3-3S9 3.34 9 5v6c0 1.66 1.34 3 3 3z"/>
    <path d="M17 11c0 2.76-2.24 5-5 5s-5-2.24-5-5H5c0 3.53 2.61 6.43 6 6.92V21h2v-3.08c3.39-.49 6-3.39 6-6.92h-2z"/>
`;

// Document-with-lines glyph shown on this button (and the Add tab's record
// icon, captureTab.js) while a transcript is waiting to be reviewed.
const RECORD_BLOCKED_ICON_SVG = `
    <path fill-rule="evenodd" clip-rule="evenodd" d="M6 2h9l5 5v14a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1zm8 7V3.5L18.5 8H15a1 1 0 0 1-1-1zM8 12h8v1.3H8V12zm0 3h8v1.3H8V15zm0 3h5v1.3H8V18z"/>
`;

function initGlobalRecordButton() {
    const btn = document.getElementById('global-record-btn');
    if (!btn) return;

    if (!RECORDING_SUPPORTED) {
        const wrap = document.querySelector('.global-record-wrap');
        if (wrap) wrap.style.display = 'none';
        return;
    }

    btn.addEventListener('click', toggleGlobalRecording);
}

async function toggleGlobalRecording() {
    if (globalRecordState === 'idle') {
        // A transcript still waiting to be reviewed blocks a new recording — go straight to review instead.
        if (recordingBlocked) {
            showView('transcripts');
            await loadTranscriptsTabList();
            return;
        }

        // Double-check against live data — recordingBlocked may be stale.
        const pending = await getPendingTranscripts();
        if (pending.length) {
            recordingBlocked = true;
            applyGlobalRecordButtonUI();
            showView('transcripts');
            await loadTranscriptsTabList();
            return;
        }

        openRecordRoutinePicker((spaceId) => {
            globalRecordSpaceId = spaceId;
            startGlobalRecording();
        });
    } else if (globalRecordState === 'recording') {
        stopGlobalRecording();
    }
}

function pickSupportedMimeType() {
    const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'];
    return candidates.find(t => typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(t)) || null;
}

async function startGlobalRecording() {
    let stream;
    try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (err) {
        alert('Microphone access is needed to record. Check your browser/site permissions and try again.');
        globalRecordSpaceId = null;
        globalRecordState = 'idle';
        applyGlobalRecordButtonUI();
        return;
    }

    globalRecordStream = stream;
    globalRecordedChunks = [];

    const mimeType = pickSupportedMimeType();
    globalMediaRecorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
    globalMediaRecorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) globalRecordedChunks.push(e.data);
    };
    globalMediaRecorder.onstop = handleGlobalRecordingStopped;
    globalMediaRecorder.start();

    globalRecordState = 'recording';
    globalRecordStartedAt = Date.now();
    applyGlobalRecordButtonUI();
    acquireWakeLock();
    globalRecordTimerInterval = setInterval(updateGlobalRecordTimerLabel, 1000);
    globalRecordAutoStopTimeout = setTimeout(() => {
        if (globalRecordState === 'recording') stopGlobalRecording();
    }, MAX_GLOBAL_RECORDING_MS);
}

function stopGlobalRecording() {
    if (!globalMediaRecorder || globalRecordState !== 'recording') return;
    globalRecordDurationMinutes = globalRecordStartedAt ? (Date.now() - globalRecordStartedAt) / 60000 : null;
    clearTimeout(globalRecordAutoStopTimeout);
    clearInterval(globalRecordTimerInterval);
    releaseWakeLock();
    globalRecordState = 'processing';
    applyGlobalRecordButtonUI();
    globalMediaRecorder.stop();
    globalRecordStream.getTracks().forEach(t => t.stop());
}

// ===== Screen wake lock while recording =====
// Held only during "recording", released on stop. Hold-to-stop (below)
// is what makes this safe against an accidental touch through a pocket.
let wakeLockSentinel = null;

async function acquireWakeLock() {
    if (!('wakeLock' in navigator)) return;
    try {
        wakeLockSentinel = await navigator.wakeLock.request('screen');
    } catch (err) {
        wakeLockSentinel = null;
    }
}

function releaseWakeLock() {
    if (wakeLockSentinel) {
        wakeLockSentinel.release().catch(() => {});
        wakeLockSentinel = null;
    }
}

// The Wake Lock API auto-releases when the document goes to the
// background — re-acquire it once visible again.
document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && globalRecordState === 'recording' && !wakeLockSentinel) {
        acquireWakeLock();
    }
});

async function handleGlobalRecordingStopped() {
    const mimeType = globalMediaRecorder.mimeType || 'audio/webm';
    const blob = new Blob(globalRecordedChunks, { type: mimeType });
    globalRecordedChunks = [];
    globalMediaRecorder = null;
    globalRecordStream = null;

    const spaceId = globalRecordSpaceId;
    globalRecordSpaceId = null;
    const durationMinutes = globalRecordDurationMinutes;
    globalRecordDurationMinutes = null;

    try {
        const audioBase64 = await blobToBase64(blob);
        await finishGlobalRecording(audioBase64, mimeType, spaceId, durationMinutes);
    } catch (err) {
        alert('Something went wrong preparing that recording — try again.');
        globalRecordState = 'idle';
        applyGlobalRecordButtonUI();
    }
}

async function finishGlobalRecording(audioBase64, mimeType, spaceId, durationMinutes) {
    try {
        const { transcript } = await processRecording({ audioBase64, mimeType, spaceId });
        await finishRecordingIntoTranscript(spaceId, transcript, durationMinutes);
    } catch (err) {
        alert(err.code === 'NO_API_KEY' ? 'No Gemini API key set yet.' : (err.message || "Something went wrong processing that recording — try again."));
    } finally {
        globalRecordState = 'idle';
        applyGlobalRecordButtonUI();
    }
}

function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result.split(',')[1]);
        reader.onerror = reject;
        reader.readAsDataURL(blob);
    });
}

// ===== Button visuals =====

function applyGlobalRecordButtonUI() {
    const btn = document.getElementById('global-record-btn');
    const label = document.getElementById('global-record-label');
    if (!btn) return;

    const showBlocked = recordingBlocked && globalRecordState === 'idle';

    btn.classList.toggle('recording', globalRecordState === 'recording');
    btn.classList.toggle('processing', globalRecordState === 'picking' || globalRecordState === 'processing');
    btn.classList.toggle('blocked', showBlocked);
    btn.disabled = globalRecordState === 'picking' || globalRecordState === 'processing';

    const svg = btn.querySelector('svg');
    if (svg) svg.innerHTML = showBlocked ? RECORD_BLOCKED_ICON_SVG : RECORD_MIC_ICON_SVG;

    const labelText = globalRecordState === 'recording' ? '0:00'
        : globalRecordState === 'processing' ? 'Processing…'
        : globalRecordState === 'picking' ? 'Choose...'
        : (showBlocked ? 'Review' : 'Record');
    if (label) label.textContent = labelText;

    const overlay = document.getElementById('global-recording-overlay');
    const overlayBtn = document.getElementById('global-recording-overlay-btn');
    const overlayLabel = document.getElementById('global-recording-overlay-label');
    const overlayHint = document.getElementById('global-recording-overlay-hint');
    const overlayVisible = globalRecordState === 'recording' || globalRecordState === 'processing';
    if (overlay) overlay.classList.toggle('visible', overlayVisible);
    if (overlayBtn) overlayBtn.disabled = globalRecordState === 'processing';
    if (overlayLabel) overlayLabel.textContent = labelText;
    if (overlayHint) overlayHint.style.visibility = globalRecordState === 'recording' ? 'visible' : 'hidden';
    if (globalRecordState !== 'recording') cancelHoldToStop();
}

// Single source of truth for the blocked/ready look (this button and the
// Add tab's own record icon, captureTab.js).
async function refreshRecordingBlockedState() {
    const pending = typeof getPendingTranscripts === 'function' ? await getPendingTranscripts() : [];
    recordingBlocked = pending.length > 0;
    applyGlobalRecordButtonUI();
    if (typeof applyCaptureRecordIconBlockedState === 'function') applyCaptureRecordIconBlockedState(recordingBlocked);
}

// ===== Hold-to-stop (overlay button) =====
// Requires holding for HOLD_TO_STOP_MS, not a tap — releasing early cancels it.
const HOLD_TO_STOP_MS = 600;
let holdToStopTimeout = null;

function startHoldToStop() {
    if (globalRecordState !== 'recording') return;
    const btn = document.getElementById('global-recording-overlay-btn');
    if (btn) btn.classList.add('holding');
    holdToStopTimeout = setTimeout(() => {
        holdToStopTimeout = null;
        stopGlobalRecording();
    }, HOLD_TO_STOP_MS);
}

function cancelHoldToStop() {
    const btn = document.getElementById('global-recording-overlay-btn');
    if (btn) btn.classList.remove('holding');
    if (holdToStopTimeout) {
        clearTimeout(holdToStopTimeout);
        holdToStopTimeout = null;
    }
}

function initGlobalRecordingOverlayButton() {
    const btn = document.getElementById('global-recording-overlay-btn');
    if (!btn) return;
    btn.addEventListener('pointerdown', startHoldToStop);
    btn.addEventListener('pointerup', cancelHoldToStop);
    btn.addEventListener('pointerleave', cancelHoldToStop);
    btn.addEventListener('pointercancel', cancelHoldToStop);
}

function updateGlobalRecordTimerLabel() {
    const label = document.getElementById('global-record-label');
    const overlayLabel = document.getElementById('global-recording-overlay-label');
    if (!label || !globalRecordStartedAt) return;
    const elapsedSec = Math.floor((Date.now() - globalRecordStartedAt) / 1000);
    const mm = Math.floor(elapsedSec / 60);
    const ss = elapsedSec % 60;
    const text = `${mm}:${String(ss).padStart(2, '0')}`;
    label.textContent = text;
    if (overlayLabel) overlayLabel.textContent = text;
}

// ===== Space picker, shown before recording starts =====

let pendingRoutinePickCallback = null;

function openRecordRoutinePicker(onChosen) {
    globalRecordState = 'picking';
    applyGlobalRecordButtonUI();
    pendingRoutinePickCallback = onChosen;

    const candidates = (typeof spaces !== 'undefined' ? spaces : []).filter(s => s.space_type !== 'dictionary');
    const list = document.getElementById('record-routine-list');

    list.innerHTML = candidates.length
        ? candidates.map(s => `<button type="button" class="record-routine-option" onclick="chooseRecordRoutine('${s.id}')">${escapeHtml(s.name)}</button>`).join('')
        : '<div class="slots-empty">No space to save this recording into yet — create one first.</div>';

    document.getElementById('record-routine-modal-overlay').style.display = 'flex';
}

function chooseRecordRoutine(spaceId) {
    const callback = pendingRoutinePickCallback;
    pendingRoutinePickCallback = null;
    document.getElementById('record-routine-modal-overlay').style.display = 'none';
    if (callback) callback(spaceId);
}

function cancelRecordRoutinePicker() {
    document.getElementById('record-routine-modal-overlay').style.display = 'none';
    pendingRoutinePickCallback = null;
    globalRecordState = 'idle';
    applyGlobalRecordButtonUI();
}

initGlobalRecordButton();
initGlobalRecordingOverlayButton();