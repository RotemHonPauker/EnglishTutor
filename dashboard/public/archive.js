// archive.js — the cross-space Archive. A phrase or dictionary entry a
// month old and not starred lands here automatically (localDb.js's
// sweepCardsIntoArchive, run once at startup) instead of just sitting in
// the main list forgotten. Restoring one stars it, so it isn't swept right
// back in. Anything left here gets purged for good after a week
// (deleteExpiredArchivedCards, also run at startup).
// Needs localDb.js and ttsStorage.js loaded first.

let archivedItemsCache = [];

async function openArchiveModal() {
    archivedItemsCache = await getArchivedItems();
    renderArchiveList();
    document.getElementById('archive-modal-overlay').style.display = 'flex';
}

function closeArchiveModal() {
    document.getElementById('archive-modal-overlay').style.display = 'none';
}

function archiveDaysAgoLabel(isoString) {
    const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const diffDays = Math.round((startOfDay(new Date()) - startOfDay(new Date(isoString))) / (24 * 60 * 60 * 1000));
    if (diffDays <= 0) return 'Today';
    if (diffDays === 1) return 'Yesterday';
    return `${diffDays} days ago`;
}

function archiveItemPreviewText(item) {
    return item._kind === 'dictionary' ? (item.word || '') : (item.source_text || '');
}

function renderArchiveList() {
    const list = document.getElementById('archive-list');
    if (!list) return;

    if (!archivedItemsCache.length) {
        list.innerHTML = '<div class="archive-empty-note">Nothing in the archive.</div>';
        return;
    }

    list.innerHTML = archivedItemsCache.map(item => `
        <div class="archive-row" style="border-inline-start-color:${item.slot_color || 'var(--border)'}">
            <div class="archive-row-main">
                <div class="archive-row-text" dir="auto">${escapeHtml(archiveItemPreviewText(item))}</div>
                <div class="archive-row-meta">${archiveDaysAgoLabel(item.archived_at)}</div>
            </div>
            <button class="primary" onclick="restoreArchiveItem('${item._kind}', '${item.id}')">Restore</button>
        </div>
    `).join('');
}

async function restoreArchiveItem(kind, id) {
    try {
        await restoreArchivedCard(kind, id);
        archivedItemsCache = archivedItemsCache.filter(item => !(item._kind === kind && item.id === id));
        renderArchiveList();
        await loadTable();
    } catch (err) {
        alert('Failed to restore');
    }
}

// Opens the shared delete-confirmation modal (phrasesTable.js) — the actual
// emptying happens in its confirmDelete(), 'archive-empty' branch.
function handleEmptyArchiveClick() {
    if (!archivedItemsCache.length) return;
    const count = archivedItemsCache.length;
    pendingDeleteId = null;
    pendingDeleteType = 'archive-empty';
    pendingDeleteExtra = null;
    document.getElementById('delete-modal-text').textContent =
        `Permanently delete all ${count} archived item${count === 1 ? '' : 's'}? This can't be undone.`;
    document.getElementById('delete-modal-overlay').style.display = 'flex';
}