// Needs localDb.js and ttsStorage.js loaded first.

const tableBody = document.getElementById('table-body');

let allPhrases = [];

// Slot filtering (picking one of this space's slots, or "Unlabeled") lives
// in slots.js as part of the Practice-tab slots scroll; phraseMatchesSlotFilter
// is defined there, renderTable below just calls it.

async function loadTable() {
    // Cross-space (not scoped to the active space), so it renders either way.
    if (typeof renderWeeklyProgressRow === 'function') await renderWeeklyProgressRow();
    if (typeof updateTakeawaysBadge === 'function') await updateTakeawaysBadge();

    if (typeof isDictionarySpace === 'function' && isDictionarySpace()) {
        if (typeof loadDictionaryEntries === 'function') await loadDictionaryEntries(activeSpaceId);
        return;
    }
    allPhrases = await getPhrases(activeSpaceId);
    if (typeof renderPracticeSlotsScroll === 'function') await renderPracticeSlotsScroll();
    renderTable();
}

function renderTable() {
    stopCurrentAudio();

    if (typeof isDictionarySpace === 'function' && isDictionarySpace()) {
        if (typeof renderDictionaryCards === 'function') renderDictionaryCards();
        return;
    }

    const sorted = allPhrases
        .filter(phraseMatchesSlotFilter)
        .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

    tableBody.innerHTML = sorted.map(p => {
        const slotColor = p.slot_color || null;
        const cardStyle = slotColor ? `border-color:${slotColor};` : '';
        const contrastColor = slotColor ? getContrastColor(slotColor) : null;
        const badgeStyle = slotColor ? `background:${slotColor}; color:${contrastColor};` : '';
        const badgeLabel = p.slot_name ? escapeHtml(p.slot_name) : 'Assign to slot';
        const cardClasses = ['phrase-card', slotColor ? 'has-color' : ''].filter(Boolean).join(' ');
        return `
        <div class="${cardClasses}" style="${cardStyle}">
            <div class="phrase-card-header">
                <div class="phrase-card-icons">
                    <button title="Delete phrase" onclick="deletePhraseRow('${p.id}')">🗑️</button>
                    <button title="Move to another space" onclick="openMovePhraseModalForPhrase('${p.id}')">⇄</button>
                    <button title="Edit phrase" onclick="editPhraseRow('${p.id}')">✏️</button>
                    <button class="phrase-star-btn${p.starred ? ' starred' : ''}" title="${p.starred ? 'Starred — protected from auto-archiving' : 'Star — protect from auto-archiving'}" onclick="togglePhraseStarred('${p.id}')">${p.starred ? '⭐' : '☆'}</button>
                    <button title="Tips" onclick="togglePhraseTips('${p.id}')">💡</button>
                </div>
                <div class="phrase-card-badges">
                    <button class="slot-badge" style="${badgeStyle}" onclick="openSlotPicker('${p.id}')">${badgeLabel}</button>
                </div>
            </div>
            <div class="phrase-card-main">
                <div class="phrase-source" dir="auto">${escapeHtml(p.source_text || '')}</div>
                <div class="phrase-variant"><button class="tts-btn" title="Play" onclick="playPhraseAudio('${p.id}', this)">🔊</button> ${escapeHtml(p.variant_1 || '')}</div>
            </div>
            <div class="phrase-card-tips" id="phrase-tips-${p.id}" style="display:none">${renderPhraseTipsHtml(p)}</div>
        </div>
    `;
    }).join('');
}

// Shown/hidden inline inside the card itself (used to be a separate modal —
// a 💡 tap now just expands this block in place, no overlay).
function renderPhraseTipsHtml(p) {
    const tips = Array.isArray(p.tips) ? p.tips.filter(t => t && t.text) : [];
    return tips.length
        // The pill sits inline, right before the tip's own text (not above
        // it) — the text wraps underneath the pill, flush to the left, like
        // a leading label rather than a separate column (table.css).
        ? `<div class="practice-tips-list">${tips.map(t => `
            <div class="tip-item"><span class="tip-type-pill">${tipTypeLabel(t.type)}</span> ${escapeHtml(t.text)}</div>
        `).join('')}</div>`
        : `<div class="practice-tips-empty">Nothing to flag on this one.</div>`;
}

function togglePhraseTips(id) {
    const el = document.getElementById(`phrase-tips-${id}`);
    if (!el) return;
    el.style.display = el.style.display === 'none' ? '' : 'none';
}

// Shared with dictionary.js's playDictionaryAudio, so a word's audio and a
// phrase's audio can never both be "playing" at once.
let currentlyPlayingAudio = null;
let currentlyPlayingBtn = null;

function stopCurrentAudio() {
    if (currentlyPlayingAudio) {
        currentlyPlayingAudio.pause();
        currentlyPlayingAudio.currentTime = 0;
    }
    if (currentlyPlayingBtn) {
        currentlyPlayingBtn.textContent = '🔊';
        currentlyPlayingBtn.classList.remove('playing');
    }
    currentlyPlayingAudio = null;
    currentlyPlayingBtn = null;
}

function startPlayback(url, btnEl) {
    const audio = new Audio(url);
    currentlyPlayingAudio = audio;
    currentlyPlayingBtn = btnEl;
    btnEl.textContent = '⏹️';
    btnEl.classList.add('playing');
    audio.addEventListener('ended', () => {
        if (currentlyPlayingAudio === audio) stopCurrentAudio();
    });
    audio.play();
}

// getOrCreatePhraseAudioUrl (ttsStorage.js) checks this device's own
// IndexedDB cache first, and only calls Gemini TTS the first time a given
// phrase is played on this device.
async function playPhraseAudio(phraseId, btnEl) {
    if (currentlyPlayingBtn === btnEl && currentlyPlayingAudio) {
        stopCurrentAudio();
        return;
    }
    stopCurrentAudio();

    const phrase = allPhrases.find(p => p.id === phraseId);
    if (!phrase) return;

    const originalContent = btnEl.textContent;
    btnEl.disabled = true;
    btnEl.textContent = '⏳';
    try {
        const url = await getOrCreatePhraseAudioUrl(phrase);
        btnEl.disabled = false;
        btnEl.textContent = originalContent;
        startPlayback(url, btnEl);
    } catch (err) {
        alert(err.code === 'NO_API_KEY' ? 'No Gemini API key set yet.' : 'Failed to play audio');
        btnEl.disabled = false;
        btnEl.textContent = originalContent;
    }
}

// Shared by every destructive confirmation in the app — this one modal,
// opened by deletePhraseRow (below), deleteDictionaryRow (dictionary.js),
// handleEmptyArchiveClick (archive.js), deleteSlotFromModal (slots.js),
// removeConclusion (sessionReportsView.js) and handleImportBackupFileSelected
// (backup.js), each setting these before showing #delete-modal-overlay.
// pendingDeleteExtra carries a second piece of data some types need —
// session-report-conclusion's index within its report, or backup-import's
// File object — unused by every other type.
let pendingDeleteId = null;
let pendingDeleteType = 'phrase'; // 'phrase' | 'dictionary' | 'archive-empty' | 'slot' | 'session-report-conclusion' | 'backup-import'
let pendingDeleteExtra = null;

function editPhraseRow(id) {
    const phrase = allPhrases.find(p => p.id === id);
    if (!phrase) return;
    if (typeof startEditingPhrase === 'function') startEditingPhrase(phrase);
}

// ===== Starring (protects a card from the automatic archive sweep) =====

async function togglePhraseStarred(id) {
    const phrase = allPhrases.find(p => p.id === id);
    if (!phrase) return;
    const next = !phrase.starred;
    try {
        await setPhraseStarred(id, next);
        phrase.starred = next;
        renderTable();
    } catch (err) {
        alert('Failed to update star');
    }
}

function deletePhraseRow(id) {
    const phrase = allPhrases.find(p => p.id === id);
    const preview = phrase ? (phrase.source_text || '').slice(0, 60) : '';
    pendingDeleteId = id;
    pendingDeleteType = 'phrase';
    document.getElementById('delete-modal-text').innerHTML =
        `Delete this phrase? This can't be undone.${preview ? `<span class="preview">"${escapeHtml(preview)}"</span>` : ''}`;
    document.getElementById('delete-modal-overlay').style.display = 'flex';
}

function closeDeleteModal() {
    pendingDeleteId = null;
    pendingDeleteExtra = null;
    // Reset in case backup-import's opener changed it to "Continue".
    const confirmBtn = document.getElementById('delete-modal-confirm-btn');
    if (confirmBtn) confirmBtn.textContent = 'Delete';
    document.getElementById('delete-modal-overlay').style.display = 'none';
}

// Handles every destructive confirmation that opens this shared modal — see
// the pendingDeleteType comment above for the full list of openers.
async function confirmDelete() {
    const type = pendingDeleteType;
    const noIdNeeded = type === 'archive-empty' || type === 'backup-import';
    if (!noIdNeeded && !pendingDeleteId) return;
    const id = pendingDeleteId;
    const extra = pendingDeleteExtra;
    try {
        if (type === 'dictionary') {
            await deleteDictionaryEntry(id);
            if (typeof deleteTtsBlobForDictionaryEntry === 'function') await deleteTtsBlobForDictionaryEntry(id);
            closeDeleteModal();
            await loadTable();
        } else if (type === 'archive-empty') {
            const deleted = await emptyArchive();
            for (const pid of deleted.phraseIds) await deleteTtsBlobsForPhrase(pid);
            for (const did of deleted.dictionaryIds) {
                if (typeof deleteTtsBlobForDictionaryEntry === 'function') await deleteTtsBlobForDictionaryEntry(did);
            }
            archivedItemsCache = [];
            closeDeleteModal();
            renderArchiveList();
            await loadTable();
        } else if (type === 'slot') {
            await deleteSlot(id);
            closeDeleteModal();
            closeSlotModal();
            await loadSlotsScreen();
            if (typeof loadTable === 'function') await loadTable();
            if (typeof syncSlotsToNotifyServer === 'function') syncSlotsToNotifyServer();
        } else if (type === 'session-report-conclusion') {
            await removeSessionReportConclusion(id, extra);
            closeDeleteModal();
            renderSessionReportsList(await getSessionReports());
        } else if (type === 'backup-import') {
            closeDeleteModal();
            await runBackupImport(extra);
        } else {
            await deletePhrase(id);
            await deleteTtsBlobsForPhrase(id);
            closeDeleteModal();
            await loadTable();
        }
    } catch (err) {
        closeDeleteModal();
        const messages = {
            dictionary: 'Failed to delete word',
            'archive-empty': 'Failed to empty the archive',
            slot: 'Failed to delete time slot',
            'session-report-conclusion': 'Failed to delete takeaway'
        };
        alert(messages[type] || 'Failed to delete phrase');
    }
}

async function updatePhraseSlotAssignment(id, slotId) {
    try {
        await updatePhraseSlot({ id, slotId: slotId || null });
        await loadTable();
    } catch (err) {
        alert('Failed to update time slot');
    }
}

// ===== Slot picker (opened by tapping a card's slot badge) =====

let slotPickerPhraseId = null;
let slotPickerSelectedSlot = null;

function openSlotPicker(phraseId) {
    const phrase = allPhrases.find(p => p.id === phraseId);
    if (!phrase) return;
    slotPickerPhraseId = phraseId;
    slotPickerSelectedSlot = phrase.slot_id || null;
    renderSlotPickerList();
    document.getElementById('slot-picker-modal-overlay').style.display = 'flex';
}

function closeSlotPicker() {
    slotPickerPhraseId = null;
    slotPickerSelectedSlot = null;
    document.getElementById('slot-picker-modal-overlay').style.display = 'none';
}

function renderSlotPickerList() {
    const noneChip = `<div class="tag-chip none ${!slotPickerSelectedSlot ? 'selected' : ''}" onclick="selectPickerSlot(null)">—</div>`;
    const chips = (typeof slots !== 'undefined' ? slots : []).map(s => {
        const contrast = getContrastColor(s.color);
        const selected = slotPickerSelectedSlot === s.id;
        return `<div class="tag-chip ${selected ? 'selected' : ''}" style="background:${s.color || '#333'}; color:${contrast}" onclick="selectPickerSlot('${s.id}')">${escapeHtml(s.name)}</div>`;
    }).join('');
    document.getElementById('slot-picker-list').innerHTML = noneChip + chips;
}

function selectPickerSlot(slotId) {
    slotPickerSelectedSlot = slotId;
    renderSlotPickerList();
}

async function confirmSlotPick() {
    if (!slotPickerPhraseId) return;
    const phraseId = slotPickerPhraseId;
    const slotId = slotPickerSelectedSlot;
    closeSlotPicker();
    await updatePhraseSlotAssignment(phraseId, slotId);
}

// ===== Move a phrase to another space (one card at a time, via "⇄") =====

let moveModalPhraseIds = [];

function openMovePhraseModalForPhrase(id) {
    openMovePhraseModalForIds([id]);
}

function openMovePhraseModalForIds(ids) {
    if (!ids.length) return;
    moveModalPhraseIds = ids;
    renderMovePhraseList();
    const title = document.getElementById('move-phrase-modal-title');
    const count = ids.length;
    if (title) title.textContent = count === 1 ? 'Move to...' : `Move ${count} phrases to...`;
    document.getElementById('move-phrase-modal-overlay').style.display = 'flex';
}

function closeMovePhraseModal() {
    document.getElementById('move-phrase-modal-overlay').style.display = 'none';
    moveModalPhraseIds = [];
}

// A dictionary space does word lookups, not phrase capture, so it's never a valid target.
function renderMovePhraseList() {
    const container = document.getElementById('move-phrase-list');
    const candidates = (typeof spaces !== 'undefined' ? spaces : [])
        .filter(s => s.id !== activeSpaceId && s.space_type !== 'dictionary');
    container.innerHTML = candidates.length
        ? candidates.map(s => `<div class="tag-chip" onclick="confirmBulkMove('${s.id}')">${escapeHtml(s.name)}</div>`).join('')
        : `<div class="tag-name">No other phrase space to move these into.</div>`;
}

async function confirmBulkMove(targetSpaceId) {
    const ids = moveModalPhraseIds;
    closeMovePhraseModal();
    try {
        await bulkMovePhrases({ ids, targetSpaceId });
        await loadTable();
    } catch (err) {
        alert('Failed to move phrases — try again.');
    }
}