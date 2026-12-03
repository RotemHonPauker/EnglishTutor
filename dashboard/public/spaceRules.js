// Space Setup: the 3-field accordion (About this space / Tip focus / Tip
// notes), each with its own Save/Cancel (About and Tip notes also get
// Copy-from; Tip focus is a choice, not free text), plus the navigation
// guard that blocks switching tabs or spaces while a field has an unsaved
// edit. Split out of spacesState.js, which owns spaces/activeSpaceId/
// getActiveSpace() and calls renderSpaceRulesForm() from its own
// renderSpaceHeader(). Needs localDb.js loaded first.

const SPACE_RULE_FIELDS = {
    about: { type: 'text', textareaId: 'space-rules-about', dbKey: 'about_this_space', bodyKey: 'aboutThisSpace', label: 'About this space' },
    tipFocus: { type: 'choice', dbKey: 'tip_focus', bodyKey: 'tipFocus', label: 'Tip focus', default: 'both' },
    tipNotes: { type: 'text', textareaId: 'space-rules-tipNotes', dbKey: 'tip_notes', bodyKey: 'tipNotes', label: 'Tip notes' }
};

// Only one field open at a time — opening one collapses the others.
function toggleSpaceRuleItem(field) {
    const item = document.querySelector(`.space-rules-item[data-field="${field}"]`);
    if (!item) return;

    const isOpening = !item.classList.contains('open');

    document.querySelectorAll('.space-rules-item.open').forEach(other => {
        if (other !== item) {
            other.classList.remove('open');
            closeCopyPicker(other.dataset.field);
        }
    });

    item.classList.toggle('open', isOpening);
    if (!isOpening) closeCopyPicker(field);
}

function closeAllSpaceRuleItems() {
    document.querySelectorAll('.space-rules-item.open').forEach(item => item.classList.remove('open'));
    Object.keys(SPACE_RULE_FIELDS).forEach(closeCopyPicker);
}

function setFieldStatus(field, text, isError = false) {
    const statusEl = document.getElementById(`space-rules-status-${field}`);
    if (!statusEl) return;
    statusEl.textContent = text;
    statusEl.classList.toggle('error', isError);
}

function renderSpaceRulesForm() {
    const aboutEl = document.getElementById('space-rules-about');
    if (!aboutEl) return;

    const active = getActiveSpace();
    Object.entries(SPACE_RULE_FIELDS).forEach(([field, cfg]) => {
        if (cfg.type === 'choice') {
            renderTipFocusChoice(active?.[cfg.dbKey] || cfg.default);
        } else {
            const el = document.getElementById(cfg.textareaId);
            if (el) el.value = active?.[cfg.dbKey] || '';
        }
        setFieldStatus(field, '');
    });

    closeAllSpaceRuleItems();
}

// ===== Tip focus (grammar / vocabulary / both) — a choice, not free text =====

function renderTipFocusChoice(value) {
    document.querySelectorAll('#space-rules-tip-focus-toggle .mode-toggle-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.focus === value);
    });
}

function selectTipFocus(value) {
    renderTipFocusChoice(value);
}

function cancelSpaceRuleField(field) {
    const cfg = SPACE_RULE_FIELDS[field];
    if (!cfg) return;
    const active = getActiveSpace();
    if (cfg.type === 'choice') {
        renderTipFocusChoice(active?.[cfg.dbKey] || cfg.default);
    } else {
        const el = document.getElementById(cfg.textareaId);
        if (el) el.value = active?.[cfg.dbKey] || '';
    }
    setFieldStatus(field, '');
    closeCopyPicker(field);
    document.querySelector(`.space-rules-item[data-field="${field}"]`)?.classList.remove('open');
}

async function saveSpaceRuleField(field) {
    const cfg = SPACE_RULE_FIELDS[field];
    const active = getActiveSpace();
    if (!cfg || !active) return;

    const value = cfg.type === 'choice'
        ? (document.querySelector('#space-rules-tip-focus-toggle .mode-toggle-btn.active')?.dataset.focus || cfg.default)
        : document.getElementById(cfg.textareaId).value.trim();

    const item = document.querySelector(`.space-rules-item[data-field="${field}"]`);
    const btn = item?.querySelector('.space-rules-save-btn');
    if (btn) btn.disabled = true;

    try {
        const updated = await updateSpace({ id: active.id, [cfg.bodyKey]: value });
        const idx = spaces.findIndex(s => s.id === active.id);
        if (idx !== -1) spaces[idx] = updated;

        setFieldStatus(field, 'Saved');
        setTimeout(() => setFieldStatus(field, ''), 2000);
        closeCopyPicker(field);
        item?.classList.remove('open');
    } catch (err) {
        setFieldStatus(field, 'Failed to save', true);
    } finally {
        if (btn) btn.disabled = false;
    }
}

// ===== Copy a field's content from another space =====

function toggleCopyPicker(field) {
    const container = document.getElementById(`space-rules-copy-${field}`);
    if (!container) return;
    if (container.classList.contains('open')) {
        closeCopyPicker(field);
    } else {
        renderCopyPicker(field);
    }
}

function closeCopyPicker(field) {
    const container = document.getElementById(`space-rules-copy-${field}`);
    if (!container) return;
    container.classList.remove('open');
    container.innerHTML = '';
}

function renderCopyPicker(field) {
    const cfg = SPACE_RULE_FIELDS[field];
    const active = getActiveSpace();
    const container = document.getElementById(`space-rules-copy-${field}`);
    if (!cfg || !active || !container) return;

    const candidates = spaces.filter(s => s.id !== active.id && s[cfg.dbKey]);

    container.classList.add('open');
    container.innerHTML = candidates.length
        ? `<div class="tag-picker-chip-list">${candidates.map(s => `<div class="tag-chip" onclick="copyFieldFromSpace('${field}', '${s.id}')">${escapeHtml(s.name)}</div>`).join('')}</div>`
        : `<div class="space-rules-copy-empty">No other space has "${escapeHtml(cfg.label)}" filled in yet.</div>`;
}

function copyFieldFromSpace(field, sourceSpaceId) {
    const cfg = SPACE_RULE_FIELDS[field];
    const source = spaces.find(s => s.id === sourceSpaceId);
    if (!cfg || !source) return;
    const el = document.getElementById(cfg.textareaId);
    if (el) el.value = source[cfg.dbKey] || '';
    closeCopyPicker(field);
}

// ===== Guarding tab switches against an unsaved rules field =====

function getDirtySpaceRuleField() {
    const openItem = document.querySelector('.space-rules-item.open');
    if (!openItem) return null;
    const field = openItem.dataset.field;
    const cfg = SPACE_RULE_FIELDS[field];
    const active = getActiveSpace();
    if (!cfg || !active) return null;

    if (cfg.type === 'choice') {
        const current = document.querySelector('#space-rules-tip-focus-toggle .mode-toggle-btn.active')?.dataset.focus || cfg.default;
        const saved = active[cfg.dbKey] || cfg.default;
        return current !== saved ? field : null;
    }

    const el = document.getElementById(cfg.textareaId);
    if (!el) return null;
    const savedValue = active[cfg.dbKey] || '';
    return el.value.trim() !== savedValue ? field : null;
}

let pendingNavigation = null; // { type: 'tab', view, btnEl } | { type: 'space', spaceId }

function requestTabSwitch(view, btnEl) {
    const alreadyThere = document.querySelector('.view.active')?.id === `view-${view}`;
    if (alreadyThere) return;

    const dirtyField = getDirtySpaceRuleField();
    if (dirtyField) {
        showUnsavedRulesPrompt(dirtyField, { type: 'tab', view, btnEl });
        return;
    }

    navigateToTab(view, btnEl);
}

function requestOpenSpacePicker() {
    const dirtyField = getDirtySpaceRuleField();
    if (dirtyField) {
        showUnsavedRulesPrompt(dirtyField, { type: 'space', spaceId: null });
        return;
    }
    openSpacePicker();
}

function requestSpaceSwitch(id) {
    if (id === activeSpaceId) {
        closeSpacePicker();
        return;
    }

    const dirtyField = getDirtySpaceRuleField();
    if (dirtyField) {
        showUnsavedRulesPrompt(dirtyField, { type: 'space', spaceId: id });
        return;
    }

    setActiveSpace(id);
}

function navigateToTab(view, btnEl) {
    if (view === 'add') {
        enterCaptureTab(btnEl);
    } else if (view === 'practice') {
        enterPracticeTab(btnEl);
    } else if (view === 'schedule') {
        enterScheduleTab(btnEl);
    } else {
        showView(view, btnEl);
    }
}

function showUnsavedRulesPrompt(field, pending) {
    const cfg = SPACE_RULE_FIELDS[field];
    pendingNavigation = pending;
    document.getElementById('unsaved-rules-modal-text').textContent =
        `You have an unsaved change in "${cfg.label}". Discard it, or go back and save it first.`;
    document.getElementById('unsaved-rules-modal-overlay').style.display = 'flex';
}

function closeUnsavedRulesModal() {
    if (pendingNavigation?.type === 'space') {
        closeSpacePicker();
    }
    pendingNavigation = null;
    document.getElementById('unsaved-rules-modal-overlay').style.display = 'none';
}

function discardUnsavedRulesAndSwitch() {
    const openItem = document.querySelector('.space-rules-item.open');
    if (openItem) cancelSpaceRuleField(openItem.dataset.field);

    document.getElementById('unsaved-rules-modal-overlay').style.display = 'none';
    const pending = pendingNavigation;
    pendingNavigation = null;
    if (!pending) return;

    if (pending.type === 'tab') {
        navigateToTab(pending.view, pending.btnEl);
    } else if (pending.type === 'space') {
        if (pending.spaceId) {
            setActiveSpace(pending.spaceId);
        } else {
            openSpacePicker();
        }
    }
}