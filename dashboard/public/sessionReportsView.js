// sessionReportsView.js — the "Takeaways" modal: shows the latest (up to 3,
// localDb.js's MAX_SESSION_REPORTS) session reports, each one generated at
// the end of a practice session by sessionReportEngine.js and saved via
// localDb.js's saveSessionReport. One shared, global list — not scoped to
// a space.
// Needs localDb.js loaded first.

const TAKEAWAYS_LAST_VIEWED_KEY = 'takeawaysLastViewedAt';

// Shared by openSessionReportsModal below and by practiceSession.js, which
// calls this when a fresh takeaway is shown right on the practice Done
// screen — already seen there, so the button shouldn't also flag it as new.
function markTakeawaysViewed() {
    localStorage.setItem(TAKEAWAYS_LAST_VIEWED_KEY, new Date().toISOString());
    const dot = document.getElementById('takeaways-unread-dot');
    if (dot) dot.style.display = 'none';
}

async function openSessionReportsModal() {
    const reports = await getSessionReports();
    renderSessionReportsList(reports);
    document.getElementById('session-reports-modal-overlay').style.display = 'flex';
    markTakeawaysViewed();
}

// Call after anything that might add a new one (a fresh practice session) or
// on app load, so the dot reflects whatever's unseen from a previous visit.
// reports is sorted newest-first (localDb.js's getSessionReports).
async function updateTakeawaysBadge() {
    const dot = document.getElementById('takeaways-unread-dot');
    if (!dot) return;
    const reports = await getSessionReports();
    if (!reports.length) {
        dot.style.display = 'none';
        return;
    }
    const lastViewed = localStorage.getItem(TAKEAWAYS_LAST_VIEWED_KEY);
    const hasUnseen = !lastViewed || new Date(reports[0].created_at) > new Date(lastViewed);
    dot.style.display = hasUnseen ? 'block' : 'none';
}

function closeSessionReportsModal() {
    document.getElementById('session-reports-modal-overlay').style.display = 'none';
}

function sessionReportDateLabel(isoString) {
    const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const diffDays = Math.round((startOfDay(new Date()) - startOfDay(new Date(isoString))) / (24 * 60 * 60 * 1000));
    if (diffDays <= 0) return 'Today';
    if (diffDays === 1) return 'Yesterday';
    return `${diffDays} days ago`;
}

function renderConclusionHtml(conclusion) {
    if (conclusion.type === 'grammar') {
        return `<div class="session-report-conclusion">
            <span class="tip-type-pill">${tipTypeLabel('grammar')}</span>
            <div class="session-report-conclusion-text">${escapeHtml(conclusion.text)}</div>
        </div>`;
    }
    if (conclusion.type === 'vocabulary' || conclusion.type === 'idioms') {
        const itemsHtml = conclusion.items.map(i =>
            `<li><strong>${escapeHtml(i.term)}</strong>${i.note ? ` — ${escapeHtml(i.note)}` : ''}</li>`
        ).join('');
        return `<div class="session-report-conclusion">
            <span class="tip-type-pill">${tipTypeLabel(conclusion.type)}</span>
            <ul class="session-report-words">${itemsHtml}</ul>
        </div>`;
    }
    return '';
}

function renderSessionReportsList(reports) {
    const list = document.getElementById('session-reports-list');
    if (!list) return;

    if (!reports.length) {
        list.innerHTML = '<div class="session-reports-empty">No takeaways yet — some get added after a practice session has something worth flagging.</div>';
        return;
    }

    list.innerHTML = reports.map(report => report.conclusions.map((c, i) => `
        <div class="session-report-card">
            <div class="session-report-card-top">
                <div class="session-report-date">${sessionReportDateLabel(report.created_at)}</div>
                <button class="session-report-conclusion-close" onclick="removeConclusion('${report.id}', ${i})">✕</button>
            </div>
            ${renderConclusionHtml(c)}
        </div>
    `).join('')).join('');
}

function removeConclusion(reportId, index) {
    pendingDeleteId = reportId;
    pendingDeleteType = 'session-report-conclusion';
    pendingDeleteExtra = index;
    document.getElementById('delete-modal-text').textContent = 'Delete this takeaway? This can\'t be undone.';
    document.getElementById('delete-modal-overlay').style.display = 'flex';
}