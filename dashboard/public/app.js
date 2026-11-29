// Escapes user text before it's interpolated into innerHTML, app-wide.
function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function showView(view, btnEl) {
    document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
    document.getElementById(`view-${view}`).classList.add('active');
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    if (btnEl) {
        btnEl.classList.add('active');
    } else {
        document.querySelector(`.tab-btn[data-view="${view}"]`).classList.add('active');
    }
}

// Tracks window.visualViewport so --app-height (base.css) stays correct
// when the mobile keyboard opens — 100dvh alone isn't reliable enough.
function updateAppHeight() {
    const height = window.visualViewport ? window.visualViewport.height : window.innerHeight;
    document.documentElement.style.setProperty('--app-height', `${height}px`);
}

updateAppHeight();
if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', updateAppHeight);
    window.visualViewport.addEventListener('scroll', updateAppHeight);
} else {
    window.addEventListener('resize', updateAppHeight);
}

// Clears any cached TTS audio for cards that were just hard-deleted by one
// of the startup sweeps below (expired transcripts have no audio of their
// own, so only the archive purge needs this).
async function clearTtsForDeletedCards({ phraseIds, dictionaryIds }) {
    for (const id of phraseIds) {
        await deleteTtsBlobsForPhrase(id);
    }
    for (const id of dictionaryIds) {
        if (typeof deleteTtsBlobForDictionaryEntry === 'function') await deleteTtsBlobForDictionaryEntry(id);
    }
}

// One-time cleanup of transcripts left over from before this review system
// existed. Converts every old transcript to cards verbatim, except the most
// recent one, left pending for the review screen.
async function migrateLegacyPendingTranscripts() {
    if (typeof getPendingTranscripts !== 'function' || typeof convertTranscriptToCardsVerbatim !== 'function') return;
    const pending = await getPendingTranscripts(); // oldest first
    const toMigrate = pending.slice(0, -1);
    for (const transcript of toMigrate) {
        try {
            await convertTranscriptToCardsVerbatim(transcript);
        } catch (err) {
            // Leaves that one transcript pending rather than losing it —
            // it'll just come up for review normally next time.
        }
    }
}

window.onload = async () => {
    await waitForGeminiKey();

    if (typeof unarchiveLegacyCards === 'function') {
        await unarchiveLegacyCards();
    }
    if (typeof sweepCardsIntoArchive === 'function') {
        await sweepCardsIntoArchive();
    }
    if (typeof deleteExpiredArchivedCards === 'function') {
        const deleted = await deleteExpiredArchivedCards();
        await clearTtsForDeletedCards(deleted);
    }
    await migrateLegacyPendingTranscripts();

    await loadSpaces();
    if (typeof applyDictionaryModeUI === 'function') {
        applyDictionaryModeUI();
    }
    await loadTable();
    if (typeof loadSlotsScreen === 'function') {
        await loadSlotsScreen();
    }

    // A transcript still waiting to be reviewed — land on the Transcripts tab.
    if (typeof getPendingTranscripts === 'function') {
        const pending = await getPendingTranscripts();
        if (pending.length) {
            showView('transcripts', document.querySelector('.tab-btn[data-view="transcripts"]'));
            await loadTranscriptsTabList();
        }
    }
};

if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('sw.js').catch(err => {
            console.error('Service worker registration failed:', err);
        });
    });
}