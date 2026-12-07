// localDb.js — all app data in IndexedDB, entirely on this device. No
// server, no login, no network call here. See ttsStorage.js for cached
// audio and backup.js for the Export/Import feature that moves data
// between devices.

const DB_NAME = 'fraza-db';
const DB_VERSION = 5;
const STORE_NAMES = ['spaces', 'phrases', 'dictionary', 'transcripts', 'slots', 'daily_stats', 'session_reports'];

let dbPromise = null;

function openDb() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
            const db = req.result;

            // Every creation is guarded with objectStoreNames.contains —
            // onupgradeneeded re-runs this whole function on an older
            // database jumping straight to the latest version.
            if (!db.objectStoreNames.contains('spaces')) {
                const spaces = db.createObjectStore('spaces', { keyPath: 'id' });
                spaces.createIndex('created_at', 'created_at');
            }

            if (!db.objectStoreNames.contains('phrases')) {
                const phrases = db.createObjectStore('phrases', { keyPath: 'id' });
                phrases.createIndex('space_id', 'space_id');
            }

            if (!db.objectStoreNames.contains('dictionary')) {
                const dictionary = db.createObjectStore('dictionary', { keyPath: 'id' });
                dictionary.createIndex('space_id', 'space_id');
            }

            if (!db.objectStoreNames.contains('transcripts')) {
                const transcripts = db.createObjectStore('transcripts', { keyPath: 'id' });
                transcripts.createIndex('space_id', 'space_id');
            }

            if (!db.objectStoreNames.contains('slots')) {
                const slots = db.createObjectStore('slots', { keyPath: 'id' });
                slots.createIndex('space_id', 'space_id');
            }

            if (!db.objectStoreNames.contains('daily_stats')) {
                db.createObjectStore('daily_stats', { keyPath: 'date' });
            }

            // Not space-scoped — one shared, rolling list across every space
            // (see saveSessionReport: always trimmed down to the latest 3).
            if (!db.objectStoreNames.contains('session_reports')) {
                const sessionReports = db.createObjectStore('session_reports', { keyPath: 'id' });
                sessionReports.createIndex('created_at', 'created_at');
            }

            if (db.objectStoreNames.contains('tags')) {
                db.deleteObjectStore('tags');
            }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
    return dbPromise;
}

function newId() {
    return crypto.randomUUID();
}

function reqToPromise(req) {
    return new Promise((resolve, reject) => {
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
}

function txDone(tx) {
    return new Promise((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error || new Error('Transaction aborted'));
    });
}

async function idbGet(storeName, id) {
    const db = await openDb();
    const tx = db.transaction(storeName, 'readonly');
    const result = await reqToPromise(tx.objectStore(storeName).get(id));
    return result || null;
}

async function idbGetAll(storeName) {
    const db = await openDb();
    const tx = db.transaction(storeName, 'readonly');
    return (await reqToPromise(tx.objectStore(storeName).getAll())) || [];
}

async function idbGetAllByIndex(storeName, indexName, value) {
    const db = await openDb();
    const tx = db.transaction(storeName, 'readonly');
    const index = tx.objectStore(storeName).index(indexName);
    return (await reqToPromise(index.getAll(value))) || [];
}

async function idbCountByIndex(storeName, indexName, value) {
    const db = await openDb();
    const tx = db.transaction(storeName, 'readonly');
    const index = tx.objectStore(storeName).index(indexName);
    return await reqToPromise(index.count(value));
}

async function idbPut(storeName, row) {
    const db = await openDb();
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(row);
    await txDone(tx);
    return row;
}

async function idbDelete(storeName, id) {
    const db = await openDb();
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(id);
    await txDone(tx);
}

function sortByCreatedAt(rows, ascending) {
    return [...rows].sort((a, b) => {
        const diff = new Date(a.created_at) - new Date(b.created_at);
        return ascending ? diff : -diff;
    });
}

function notFoundError(storeName, id) {
    return new Error(`No row with id ${id} in ${storeName}`);
}

// A card older than CARD_OLD_MS, and not starred, gets swept into the
// archive automatically (sweepCardsIntoArchive, below) instead of sitting
// in the main list forgotten.
const CARD_OLD_MS = 30 * 24 * 60 * 60 * 1000; // 1 month

const isCardOld = (card) => Date.now() - new Date(card.created_at).getTime() > CARD_OLD_MS;

// --- Phrases ------------------------------------------------------------

// When a space has exactly one (enabled) slot of its own, there's nothing
// else to tell an untagged phrase apart from it — so it gets tagged to
// that slot directly rather than left unlabeled.
const defaultSlotIdForSpace = async (spaceId) => {
    const slots = (await getSlots(spaceId)).filter(s => s.enabled !== false);
    return slots.length === 1 ? slots[0].id : null;
};

const saveSentence = async ({ sourceText, variant1, tips, spaceId, slotId }) => {
    const resolvedSlotId = slotId || await defaultSlotIdForSpace(spaceId);
    const row = {
        id: newId(),
        source_text: sourceText,
        variant_1: variant1,
        tips: Array.isArray(tips) ? tips.slice(0, 3) : [],
        space_id: spaceId,
        slot_id: resolvedSlotId || null,
        last_practiced_at: null,
        starred: false,
        archived_at: null,
        tts_url_variant1: null,
        created_at: new Date().toISOString()
    };
    return idbPut('phrases', row);
};

const getPhraseById = async (id) => idbGet('phrases', id);

const updatePhrase = async ({ id, sourceText, variant1, tips }) => {
    const existing = await idbGet('phrases', id);
    if (!existing) throw notFoundError('phrases', id);
    const updated = {
        ...existing,
        source_text: sourceText,
        variant_1: variant1,
        tips: Array.isArray(tips) ? tips.slice(0, 3) : [],
        tts_url_variant1: null
    };
    return idbPut('phrases', updated);
};

const updatePhraseSlot = async ({ id, slotId }) => {
    const existing = await idbGet('phrases', id);
    if (!existing) throw notFoundError('phrases', id);
    return idbPut('phrases', { ...existing, slot_id: slotId || null });
};

const markPhrasePracticed = async (id) => {
    const existing = await idbGet('phrases', id);
    if (!existing) throw notFoundError('phrases', id);
    return idbPut('phrases', { ...existing, last_practiced_at: new Date().toISOString() });
};

const bulkMovePhrases = async ({ ids, targetSpaceId }) => {
    const db = await openDb();
    const tx = db.transaction('phrases', 'readwrite');
    const store = tx.objectStore('phrases');
    const updated = [];
    for (const id of ids) {
        const existing = await reqToPromise(store.get(id));
        if (!existing) continue;
        const row = { ...existing, space_id: targetSpaceId, slot_id: null };
        store.put(row);
        updated.push(row);
    }
    await txDone(tx);
    return updated;
};

const deletePhrase = async (id) => {
    const existing = await idbGet('phrases', id);
    if (!existing) return null;
    await idbDelete('phrases', id);
    return existing;
};

// tts_url_variant1 is a flag ('cached' or null) — the actual audio lives
// in ttsStorage.js's own store, keyed by phraseId.
const updatePhraseTtsFlag = async ({ id, cached }) => {
    const existing = await idbGet('phrases', id);
    if (!existing) throw notFoundError('phrases', id);
    return idbPut('phrases', { ...existing, tts_url_variant1: cached ? 'cached' : null });
};

// Flattens each phrase's slot_name/slot_color in, so callers can show a
// card's color/label with no second lookup. Archived phrases are excluded —
// they only surface again through the Archive (archive.js's getArchivedItems).
const getPhrases = async (spaceId) => {
    const [phrases, slots] = await Promise.all([
        idbGetAllByIndex('phrases', 'space_id', spaceId),
        idbGetAllByIndex('slots', 'space_id', spaceId)
    ]);
    const slotById = new Map(slots.map(s => [s.id, s]));
    return sortByCreatedAt(phrases.filter(p => !p.archived_at), false).map(p => {
        const slot = p.slot_id ? slotById.get(p.slot_id) : null;
        return { ...p, slot_name: slot?.name ?? null, slot_color: slot?.color ?? null };
    });
};

const setPhraseStarred = async (id, starred) => {
    const existing = await idbGet('phrases', id);
    if (!existing) throw notFoundError('phrases', id);
    return idbPut('phrases', { ...existing, starred: !!starred });
};

// --- Spaces ---------------------------------------------------------------

const getSpaces = async () => sortByCreatedAt(await idbGetAll('spaces'), true);

// Any subset of these three. Falls back to all three — the most permissive
// choice — for a space with nothing set yet, and also normalizes the old
// single-value 'grammar' | 'vocabulary' | 'both' this field used to hold
// before tip focus became a multi-select, so older spaces keep working
// without a migration step.
const DEFAULT_TIP_FOCUS = ['grammar', 'vocabulary', 'idioms'];
function normalizeTipFocus(value) {
    if (Array.isArray(value)) return value.length ? value : DEFAULT_TIP_FOCUS;
    if (value === 'grammar' || value === 'vocabulary') return [value];
    return DEFAULT_TIP_FOCUS; // unset, or the old 'both'
}

const createSpace = async ({ name, spaceType, sourceLanguage, targetLanguage, aboutThisSpace, tipFocus }) => {
    const row = {
        id: newId(),
        name,
        space_type: spaceType || 'progression',
        source_language: sourceLanguage,
        target_language: targetLanguage,
        about_this_space: aboutThisSpace || null,
        tip_focus: normalizeTipFocus(tipFocus),
        created_at: new Date().toISOString()
    };
    return idbPut('spaces', row);
};

const updateSpace = async ({ id, name, aboutThisSpace, tipFocus }) => {
    const existing = await idbGet('spaces', id);
    if (!existing) throw notFoundError('spaces', id);
    const updated = { ...existing };
    if (name !== undefined) updated.name = name;
    if (aboutThisSpace !== undefined) updated.about_this_space = aboutThisSpace || null;
    if (tipFocus !== undefined) updated.tip_focus = normalizeTipFocus(tipFocus);
    return idbPut('spaces', updated);
};

// Deletes everything scoped to a space (including its own slots), then the
// space itself, inside one transaction — all-or-nothing. Cached TTS audio
// is cleaned up by the caller instead (phrasesTable.js/ttsStorage.js).
const deleteSpace = async (id) => {
    const db = await openDb();
    const tx = db.transaction(['spaces', 'phrases', 'dictionary', 'transcripts', 'slots'], 'readwrite');

    const spaceStore = tx.objectStore('spaces');
    const existing = await reqToPromise(spaceStore.get(id));
    if (!existing) { tx.abort(); throw notFoundError('spaces', id); }

    for (const storeName of ['phrases', 'dictionary', 'transcripts', 'slots']) {
        const store = tx.objectStore(storeName);
        const index = store.index('space_id');
        const rows = await reqToPromise(index.getAll(id));
        for (const row of rows) store.delete(row.id);
    }
    spaceStore.delete(id);

    await txDone(tx);
    return existing;
};

// Moves a space's phrases and transcripts into another space, then deletes
// the source. Slots stay with their own space; a migrated phrase's own
// slot_id is cleared, same as bulkMovePhrases above.
const migrateSpace = async ({ sourceId, targetId }) => {
    if (sourceId === targetId) {
        throw new Error('Cannot migrate a space into itself');
    }

    const db = await openDb();
    const tx = db.transaction(['spaces', 'phrases', 'transcripts'], 'readwrite');

    const transcriptStore = tx.objectStore('transcripts');
    const transcriptIndex = transcriptStore.index('space_id');
    const sourceTranscripts = await reqToPromise(transcriptIndex.getAll(sourceId));
    for (const t of sourceTranscripts) transcriptStore.put({ ...t, space_id: targetId });

    const phraseStore = tx.objectStore('phrases');
    const phraseIndex = phraseStore.index('space_id');
    const sourcePhrases = await reqToPromise(phraseIndex.getAll(sourceId));
    for (const p of sourcePhrases) phraseStore.put({ ...p, space_id: targetId, slot_id: null });

    tx.objectStore('spaces').delete(sourceId);

    await txDone(tx);
};

const getSpaceRuleFields = async (spaceId) => {
    const row = await idbGet('spaces', spaceId);
    if (!row) throw notFoundError('spaces', spaceId);
    return {
        aboutThisSpace: row.about_this_space ?? null,
        tipFocus: normalizeTipFocus(row.tip_focus),
        spaceType: row.space_type ?? 'progression',
        sourceLanguage: row.source_language ?? 'Hebrew',
        targetLanguage: row.target_language ?? 'English'
    };
};

// --- Transcripts --------------------------------------------------------

const getTranscripts = async (spaceId) => {
    const rows = await idbGetAllByIndex('transcripts', 'space_id', spaceId);
    return sortByCreatedAt(rows, false);
};

const getTranscriptById = async (id) => idbGet('transcripts', id);

const createTranscript = async ({ spaceId, content, slotId }) => {
    const row = {
        id: newId(),
        space_id: spaceId,
        content,
        slot_id: slotId || null,
        translation: null, // filled in once by saveTranscriptTranslation below
        reviewed_chunk_count: 0, // progress through the review screen's chunks (transcriptsTab.js)
        created_at: new Date().toISOString()
    };
    return idbPut('transcripts', row);
};

// Caches the raw translatePhrase result (not the derived sentence pairs),
// so a later change to the splitting/merging rules still applies next time.
const saveTranscriptTranslation = async (id, translation) => {
    const existing = await idbGet('transcripts', id);
    if (!existing) return null;
    return idbPut('transcripts', { ...existing, translation });
};

// Lets the review screen (transcriptsTab.js) resume instead of replaying handled chunks.
const updateTranscriptReviewProgress = async (id, chunkIndex) => {
    const existing = await idbGet('transcripts', id);
    if (!existing) return null;
    return idbPut('transcripts', { ...existing, reviewed_chunk_count: chunkIndex });
};

// Existing at all means pending — deleted the moment it's dealt with
// (transcriptsTab.js). Across every space, not just the active one.
const getPendingTranscripts = async () => sortByCreatedAt(await idbGetAll('transcripts'), true);

const hasPendingTranscript = async () => (await getPendingTranscripts()).length > 0;

const deleteTranscript = async (id) => {
    const existing = await idbGet('transcripts', id);
    if (!existing) return null;
    await idbDelete('transcripts', id);
    return existing;
};

// --- Dictionary ---------------------------------------------------------

// Archived entries are excluded — same reasoning as getPhrases above.
const getDictionaryEntries = async (spaceId) => {
    const rows = await idbGetAllByIndex('dictionary', 'space_id', spaceId);
    return sortByCreatedAt(rows.filter(d => !d.archived_at), false);
};

const saveDictionaryEntry = async ({ spaceId, sourceQuery, word, partOfSpeech, sourceSynonyms, exampleSentence, targetSynonyms }) => {
    const row = {
        id: newId(),
        space_id: spaceId,
        source_query: sourceQuery || null,
        word,
        part_of_speech: partOfSpeech,
        source_synonyms: sourceSynonyms,
        example_sentence: exampleSentence,
        target_synonyms: targetSynonyms,
        last_practiced_at: null,
        starred: false,
        archived_at: null,
        created_at: new Date().toISOString()
    };
    return idbPut('dictionary', row);
};

const markDictionaryEntryPracticed = async (id) => {
    const existing = await idbGet('dictionary', id);
    if (!existing) throw notFoundError('dictionary', id);
    return idbPut('dictionary', { ...existing, last_practiced_at: new Date().toISOString() });
};

const deleteDictionaryEntry = async (id) => {
    const existing = await idbGet('dictionary', id);
    if (!existing) return null;
    await idbDelete('dictionary', id);
    return existing;
};

const setDictionaryEntryStarred = async (id, starred) => {
    const existing = await idbGet('dictionary', id);
    if (!existing) throw notFoundError('dictionary', id);
    return idbPut('dictionary', { ...existing, starred: !!starred });
};

// --- Archive --------------------------------------------------------------
// A card a month old (isCardOld) and not starred is swept in here
// automatically; purged for good after ARCHIVE_RETENTION_MS. Cross-space,
// same as the Archive view (archive.js's getArchivedItems).

const ARCHIVE_RETENTION_MS = 7 * 24 * 60 * 60 * 1000; // 1 week

// No `starred` field at all (a card predating this feature) counts as
// protected too — missing means "treat as if the feature always applied".
const isCardProtectedFromArchive = (card) => card.starred !== false;

const sweepCardsIntoArchive = async () => {
    const now = new Date().toISOString();
    for (const storeName of ['phrases', 'dictionary']) {
        const rows = await idbGetAll(storeName);
        const toArchive = rows.filter(r => !isCardProtectedFromArchive(r) && !r.archived_at && isCardOld(r));
        if (!toArchive.length) continue;
        const db = await openDb();
        const tx = db.transaction(storeName, 'readwrite');
        const store = tx.objectStore(storeName);
        for (const row of toArchive) store.put({ ...row, archived_at: now });
        await txDone(tx);
    }
};

// Fixes up anything swept in before isCardProtectedFromArchive existed; a
// no-op once that's done.
const unarchiveLegacyCards = async () => {
    for (const storeName of ['phrases', 'dictionary']) {
        const rows = await idbGetAll(storeName);
        const toRestore = rows.filter(r => r.archived_at && isCardProtectedFromArchive(r));
        if (!toRestore.length) continue;
        const db = await openDb();
        const tx = db.transaction(storeName, 'readwrite');
        const store = tx.objectStore(storeName);
        for (const row of toRestore) store.put({ ...row, archived_at: null, starred: true });
        await txDone(tx);
    }
};

// Hard-deletes anything that's sat in the archive past ARCHIVE_RETENTION_MS.
// Returns the ids deleted so the caller can also clear their cached TTS audio.
const deleteExpiredArchivedCards = async () => {
    const cutoff = Date.now() - ARCHIVE_RETENTION_MS;
    const result = { phraseIds: [], dictionaryIds: [] };
    for (const storeName of ['phrases', 'dictionary']) {
        const rows = await idbGetAll(storeName);
        const expired = rows.filter(r => r.archived_at && new Date(r.archived_at).getTime() < cutoff);
        if (!expired.length) continue;
        const db = await openDb();
        const tx = db.transaction(storeName, 'readwrite');
        const store = tx.objectStore(storeName);
        for (const row of expired) store.delete(row.id);
        await txDone(tx);
        if (storeName === 'phrases') result.phraseIds = expired.map(r => r.id);
        else result.dictionaryIds = expired.map(r => r.id);
    }
    return result;
};

// Cross-space list for the Archive modal, newest-archived last so the
// longest-waiting items (closest to being purged) show first.
const getArchivedItems = async () => {
    const [phrases, dictionary, slots] = await Promise.all([
        idbGetAll('phrases'),
        idbGetAll('dictionary'),
        idbGetAll('slots')
    ]);
    const slotById = new Map(slots.map(s => [s.id, s]));
    const archivedPhrases = phrases.filter(p => p.archived_at).map(p => {
        const slot = p.slot_id ? slotById.get(p.slot_id) : null;
        return { ...p, _kind: 'phrase', slot_color: slot?.color ?? null };
    });
    const archivedDictionary = dictionary.filter(d => d.archived_at).map(d => ({ ...d, _kind: 'dictionary', slot_color: null }));
    return [...archivedPhrases, ...archivedDictionary].sort((a, b) => new Date(a.archived_at) - new Date(b.archived_at));
};

// Restoring stars the item too, so it isn't swept right back into the
// archive before it's been touched again.
const restoreArchivedCard = async (kind, id) => {
    const storeName = kind === 'dictionary' ? 'dictionary' : 'phrases';
    const existing = await idbGet(storeName, id);
    if (!existing) throw notFoundError(storeName, id);
    return idbPut(storeName, { ...existing, archived_at: null, starred: true });
};

// Hard-deletes everything currently archived. Returns the ids deleted so
// the caller can also clear their cached TTS audio.
const emptyArchive = async () => {
    const result = { phraseIds: [], dictionaryIds: [] };
    for (const storeName of ['phrases', 'dictionary']) {
        const rows = await idbGetAll(storeName);
        const archived = rows.filter(r => r.archived_at);
        if (!archived.length) continue;
        const db = await openDb();
        const tx = db.transaction(storeName, 'readwrite');
        const store = tx.objectStore(storeName);
        for (const row of archived) store.delete(row.id);
        await txDone(tx);
        if (storeName === 'phrases') result.phraseIds = archived.map(r => r.id);
        else result.dictionaryIds = archived.map(r => r.id);
    }
    return result;
};

// --- Slots ----------------------------------------------------------------
// A Slot: a time-of-day window, a name, a Space, a color (shared from one
// app-wide pool, MAX_SLOTS_TOTAL below), and a day_mode ('weekend' |
// 'weekday' | 'both') resolved against weekendSettings.js. No day_mode
// means every day (a slot saved before this field existed).

const MAX_SLOTS_TOTAL = 16;

// A `ranges` array is a leftover from a brief multi-window experiment;
// fall back to its first entry for sorting.
function slotSortKey(slot) {
    if (typeof slot.start_minutes === 'number') return slot.start_minutes;
    if (Array.isArray(slot.ranges) && slot.ranges.length) return slot.ranges[0].start_minutes;
    return 0;
}

const getSlots = async (spaceId) => {
    const rows = await idbGetAllByIndex('slots', 'space_id', spaceId);
    return [...rows].sort((a, b) => slotSortKey(a) - slotSortKey(b));
};

const getAllSlots = async () => {
    const rows = await idbGetAll('slots');
    return [...rows].sort((a, b) => slotSortKey(a) - slotSortKey(b));
};

function slotRangesOverlap(aStart, aEnd, bStart, bEnd) {
    return aStart < bEnd && bStart < aEnd;
}

// A slot covering every day ('both', or no day_mode) conflicts with
// anything; otherwise only the same explicit mode can land on the same day.
function slotDayModesOverlap(dayModeA, dayModeB) {
    if (!dayModeA || !dayModeB || dayModeA === 'both' || dayModeB === 'both') return true;
    return dayModeA === dayModeB;
}

// Checks across ALL spaces. excludeId excludes the slot being edited.
const findOverlappingSlot = async ({ startMinutes, endMinutes, excludeId, dayMode }) => {
    const all = await idbGetAll('slots');
    return all.find(s => s.id !== excludeId
        && slotRangesOverlap(startMinutes, endMinutes, s.start_minutes, s.end_minutes)
        && slotDayModesOverlap(s.day_mode, dayMode)
    ) || null;
};

const createSlot = async ({ spaceId, startMinutes, endMinutes, name, color, dayMode, enabled }) => {
    const existingCount = await idbCountAll('slots');
    if (existingCount >= MAX_SLOTS_TOTAL) {
        const err = new Error(`There's already a time slot for every available color (${MAX_SLOTS_TOTAL}) — delete one before adding another.`);
        err.code = 'TOO_MANY_SLOTS';
        err.maxSlots = MAX_SLOTS_TOTAL;
        throw err;
    }

    const row = {
        id: newId(),
        space_id: spaceId,
        start_minutes: startMinutes,
        end_minutes: endMinutes,
        name,
        color: color || null,
        day_mode: dayMode === 'weekday' ? 'weekday' : (dayMode === 'weekend' ? 'weekend' : 'both'),
        enabled: enabled !== false,
        created_at: new Date().toISOString()
    };
    return idbPut('slots', row);
};

const updateSlot = async ({ id, startMinutes, endMinutes, name, color, dayMode, enabled }) => {
    const existing = await idbGet('slots', id);
    if (!existing) throw notFoundError('slots', id);
    const updated = {
        ...existing,
        start_minutes: startMinutes,
        end_minutes: endMinutes,
        name,
        color: color || null,
        day_mode: dayMode === 'weekday' ? 'weekday' : (dayMode === 'weekend' ? 'weekend' : 'both'),
        enabled: enabled !== false
    };
    delete updated.ranges;
    return idbPut('slots', updated);
};

const deleteSlot = async (id) => {
    const existing = await idbGet('slots', id);
    if (!existing) return null;
    await idbDelete('slots', id);

    // Otherwise every phrase tagged to this slot would keep pointing at an
    // id that no longer exists — invisible to the Practice tab's slot
    // filter (it can never match a real slot or "Unlabeled" either), same
    // failure as a cross-space slot_id. They become plain Unlabeled, same
    // as any other untagged phrase — no auto-merge into a remaining slot.
    const spacePhrases = await idbGetAllByIndex('phrases', 'space_id', existing.space_id);
    for (const p of spacePhrases) {
        if (p.slot_id === id) await idbPut('phrases', { ...p, slot_id: null });
    }

    return existing;
};

async function idbCountAll(storeName) {
    const db = await openDb();
    const tx = db.transaction(storeName, 'readonly');
    return await reqToPromise(tx.objectStore(storeName).count());
}

// --- Daily stats ------------------------------------------------------

// One row per local calendar date — recorded_minutes and cards_practiced,
// both running totals for that day. Feeds the Practice tab's weekly row
// (weeklyProgress.js). Local date, not UTC, so a day's totals match her
// own calendar day regardless of timezone offset.
function localDateString(date) {
    const d = date || new Date();
    const offsetMs = d.getTimezoneOffset() * 60000;
    return new Date(d.getTime() - offsetMs).toISOString().slice(0, 10);
}

async function addRecordedMinutes(minutes) {
    if (!Number.isFinite(minutes) || minutes <= 0) return null;
    const date = localDateString();
    const existing = await idbGet('daily_stats', date);
    const row = existing
        ? { ...existing, recorded_minutes: existing.recorded_minutes + minutes }
        : { date, recorded_minutes: minutes, cards_practiced: 0 };
    return idbPut('daily_stats', row);
}

async function incrementCardsPracticedToday() {
    const date = localDateString();
    const existing = await idbGet('daily_stats', date);
    const row = existing
        ? { ...existing, cards_practiced: existing.cards_practiced + 1 }
        : { date, recorded_minutes: 0, cards_practiced: 1 };
    return idbPut('daily_stats', row);
}

// Returns a date -> {recorded_minutes, cards_practiced, celebrated_cards_tier,
// celebrated_minutes_tier} map, one entry per dateString given (zeros filled
// in for any day with no row yet). The celebrated_*_tier fields are
// celebration.js's own bookkeeping — see markDailyGoalCelebrated below.
async function getDailyStats(dateStrings) {
    const rows = await Promise.all(dateStrings.map(d => idbGet('daily_stats', d)));
    const result = {};
    dateStrings.forEach((date, i) => {
        result[date] = rows[i] || { date, recorded_minutes: 0, cards_practiced: 0, celebrated_cards_tier: 0, celebrated_minutes_tier: 0 };
    });
    return result;
}

// Records that the celebration has now played for these tiers (today's
// cards_practiced/recorded_minutes each divided by their goal and floored —
// see celebration.js's checkAndCelebrateDailyGoal), so hitting the same
// multiple of 7 again today doesn't replay it.
async function markDailyGoalCelebrated(date, cardsTier, minutesTier) {
    const existing = await idbGet('daily_stats', date);
    const row = existing
        ? { ...existing, celebrated_cards_tier: cardsTier, celebrated_minutes_tier: minutesTier }
        : { date, recorded_minutes: 0, cards_practiced: 0, celebrated_cards_tier: cardsTier, celebrated_minutes_tier: minutesTier };
    return idbPut('daily_stats', row);
}

// ===== Takeaways (session-end AI debrief) =====
// One shared, rolling list across every space — not space-scoped. A
// A "conclusion" is { type: 'grammar', text } or, for 'vocabulary'/'idioms',
// { type, items: [{ term, note }, ...] } (see sessionReportEngine.js).

const MAX_SESSION_REPORTS = 3;

// Newest first — both so the modal shows the most recent one on top, and so
// saveSessionReport's trim below (which drops everything past index
// MAX_SESSION_REPORTS) drops the oldest rather than the newest.
const getSessionReports = async () => sortByCreatedAt(await idbGetAll('session_reports'), false);

// Always keeps only the latest MAX_SESSION_REPORTS — the oldest is deleted
// as soon as a new one would push the list past that.
async function saveSessionReport(conclusions) {
    const row = {
        id: newId(),
        conclusions: Array.isArray(conclusions) ? conclusions : [],
        created_at: new Date().toISOString()
    };
    await idbPut('session_reports', row);

    const all = await getSessionReports();
    const toDrop = all.slice(MAX_SESSION_REPORTS);
    for (const old of toDrop) await idbDelete('session_reports', old.id);

    return row;
}

// Removes one conclusion from a saved report by its index. If that was the
// report's only conclusion, the whole report is deleted rather than left
// empty.
async function removeSessionReportConclusion(reportId, index) {
    const report = await idbGet('session_reports', reportId);
    if (!report) return;
    report.conclusions.splice(index, 1);
    if (report.conclusions.length) {
        await idbPut('session_reports', report);
    } else {
        await idbDelete('session_reports', reportId);
    }
}