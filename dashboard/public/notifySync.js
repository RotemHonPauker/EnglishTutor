// notifySync.js — keeps the Cloudflare Worker backend's (fraza-notify)
// stored copy of this device's slots/timezone/push-subscription-id/today's
// recorded minutes up to date. The Worker's own cron decides when a
// reminder actually fires and talks to OneSignal directly; this file never
// does either.
// Needs localDb.js (getAllSlots, localDateString, getDailyStats),
// weekendSettings.js (getWeekendDays) and the OneSignal Web SDK (index.html's
// window.OneSignalDeferred) loaded first.

const NOTIFY_WORKER_URL = 'https://fraza-notify.rotemhon.workers.dev';
const DEVICE_ID_STORAGE_KEY = 'fraza-device-id';

// Random id generated once per browser — there's no login, so this is what
// distinguishes one device's slots from another's in the Worker's storage.
function getOrCreateDeviceId() {
    try {
        let id = localStorage.getItem(DEVICE_ID_STORAGE_KEY);
        if (!id) {
            id = (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);
            localStorage.setItem(DEVICE_ID_STORAGE_KEY, id);
        }
        return id;
    } catch (err) {
        return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    }
}

function getDeviceTimezone() {
    try {
        return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    } catch (err) {
        return 'UTC';
    }
}

async function getOneSignalSubscriptionId() {
    try {
        if (typeof OneSignal === 'undefined') return null;
        return OneSignal.User?.PushSubscription?.id || null;
    } catch (err) {
        return null;
    }
}

// Today's recorded minutes, for the Worker to stop sending reminders once the
// daily goal (DAILY_RECORDED_MINUTES_CAP, worker.js) is met. Tagged with the
// date it's for, so the Worker can tell a stale value from before midnight
// apart from today's real total.
async function getTodayRecordedMinutesForSync() {
    try {
        if (typeof localDateString !== 'function' || typeof getDailyStats !== 'function') {
            return { todayDateKey: null, todayRecordedMinutes: 0 };
        }
        const todayDateKey = localDateString();
        const stats = await getDailyStats([todayDateKey]);
        return { todayDateKey, todayRecordedMinutes: stats[todayDateKey]?.recorded_minutes || 0 };
    } catch (err) {
        return { todayDateKey: null, todayRecordedMinutes: 0 };
    }
}

// Fire-and-forget: a failed sync just leaves the Worker's copy stale until
// the next successful one.
async function syncSlotsToNotifyServer() {
    try {
        const allSlots = (typeof getAllSlots === 'function') ? await getAllSlots() : [];
        const oneSignalPlayerId = await getOneSignalSubscriptionId();
        const weekendDays = (typeof getWeekendDays === 'function') ? getWeekendDays() : null;
        const { todayDateKey, todayRecordedMinutes } = await getTodayRecordedMinutesForSync();

        const body = {
            deviceId: getOrCreateDeviceId(),
            timezone: getDeviceTimezone(),
            oneSignalPlayerId,
            weekendDays,
            todayDateKey,
            todayRecordedMinutes,
            slots: allSlots.map(s => ({
                id: s.id,
                name: s.name || '',
                start_minutes: s.start_minutes,
                end_minutes: s.end_minutes,
                enabled: s.enabled !== false,
                day_mode: s.day_mode || null
            }))
        };

        await fetch(`${NOTIFY_WORKER_URL}/sync`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
        });
    } catch (err) {
        console.error('Notify sync failed (will retry on the next slot change):', err);
    }
}

// Called from slots.js as the direct user gesture for creating/enabling a
// slot. IMPORTANT: the caller must call this as close as possible to the
// actual click — before any other await — or Chrome may silently refuse
// to show the permission prompt. Does not sync to the Worker itself; the
// caller does that afterward once it knows the final slot state.
// IMPORTANT #2: never wrap requestPermission()/optIn() below in a
// Promise.race() timeout — a real permission prompt waits indefinitely for
// an actual tap, and racing it against a timeout can report a false
// "timeout" while the native prompt is still open on screen.
async function requestNotificationPermission() {
    if (typeof Notification === 'undefined') return;

    // This wait (for OneSignal.init() to finish) is safe to time out —
    // unlike the permission prompt below, no user interaction is involved.
    if (typeof window.oneSignalReady !== 'undefined') {
        try {
            const initTimeout = new Promise((_, reject) => setTimeout(() => reject(new Error('INIT_TIMEOUT_15S')), 15000));
            await Promise.race([window.oneSignalReady, initTimeout]);
        } catch (initErr) {
            console.error('OneSignal.init() did not finish in time:', initErr);
            if (typeof updateSlotsPermissionWarning === 'function') updateSlotsPermissionWarning();
            return;
        }
    }

    if (typeof OneSignal === 'undefined') {
        if (typeof updateSlotsPermissionWarning === 'function') updateSlotsPermissionWarning();
        return;
    }

    try {
        const currentPermission = Notification.permission;
        if (currentPermission === 'granted') {
            await OneSignal.User.PushSubscription.optIn();
        } else {
            await OneSignal.Notifications.requestPermission();
        }
    } catch (err) {
        console.error('Notification permission request failed:', err);
    }

    if (typeof updateSlotsPermissionWarning === 'function') updateSlotsPermissionWarning();
}

// Also sync once automatically on every app load/reload (covers the reload
// after a backup Import, and drift from a missed sync) — delayed so the
// app's own startup finishes first.
window.addEventListener('load', () => {
    setTimeout(syncSlotsToNotifyServer, 1500);
});

// The Schedule tab's "Test notification" button. Shows a notification
// right now, straight from this device via the service worker's own
// showNotification — it never touches the Worker or OneSignal's servers
// (nothing is sent anywhere, no network request at all), so it only proves
// permission + display works, not that a real reminder will arrive. Still
// useful on its own: on Android, the per-app "Notification categories"
// setting stays empty (so there's nothing to pick in the reminder-help
// modal's last step) until at least one notification has actually been
// shown, so this is also what makes that setting appear in the first
// place.
// A short cooldown (TEST_NOTIFICATION_COOLDOWN_MS) disables the button
// right after a tap: with no cooldown, mashing the button fires
// showNotification() once per tap, and — since every call used the same
// options object with no `tag` — each one would've stacked as its own
// separate notification in the shade rather than replacing the last.
// Giving them all the same `tag` already collapses repeats into one, so the
// cooldown isn't a safety net against a real problem, just against a
// confusing flicker of the status line and a shade that fills up with
// identical entries if someone taps fast.
const TEST_NOTIFICATION_COOLDOWN_MS = 2000;

async function sendTestNotification() {
    const statusEl = document.getElementById('test-notification-status');
    const btnEl = document.getElementById('test-notification-btn');
    const setStatus = (text, isError) => {
        if (!statusEl) return;
        statusEl.textContent = text;
        statusEl.classList.toggle('error', !!isError);
    };

    if (btnEl?.disabled) return; // still cooling down from the last tap
    if (btnEl) btnEl.disabled = true;
    setTimeout(() => { if (btnEl) btnEl.disabled = false; }, TEST_NOTIFICATION_COOLDOWN_MS);

    if (typeof Notification === 'undefined') {
        setStatus("This browser doesn't support notifications.", true);
        return;
    }

    if (Notification.permission !== 'granted') {
        if (typeof requestNotificationPermission === 'function') {
            await requestNotificationPermission();
        }
        if (Notification.permission !== 'granted') {
            setStatus('Notifications are blocked — allow them for this site first.', true);
            return;
        }
    }

    try {
        const registration = await navigator.serviceWorker.ready;
        await registration.showNotification('Fraza test notification', {
            body: "If you can see this, notifications work on this device.",
            icon: 'icons/icon-192.png',
            badge: 'icons/icon-192.png',
            tag: 'fraza-test-notification' // replaces the previous test notification instead of stacking a new one
        });
        setStatus('Sent — check your notification shade.');
    } catch (err) {
        console.error('Test notification failed:', err);
        setStatus('Could not send a test notification.', true);
    }
}

// The Schedule tab's "Reminder help" button — the same walkthrough that
// used to sit in the README, now reachable without leaving the app.
function openReminderHelpModal() {
    const overlay = document.getElementById('reminder-help-modal-overlay');
    if (overlay) overlay.style.display = 'flex';
}

function closeReminderHelpModal() {
    const overlay = document.getElementById('reminder-help-modal-overlay');
    if (overlay) overlay.style.display = 'none';
}

// The reminder-help modal's own "Still a problem?" button. Same
// FEEDBACK_EMAIL/mailto: pattern as feedbackModal.js's send button — opens
// the device's own mail app pre-addressed and pre-subjected, with nothing
// left to type except what's actually wrong; screenshots still have to be
// attached by hand, mailto: links can't carry files.
function sendReminderHelpEmail() {
    const subject = 'Fraza — notification problem';
    const body = "Here's what's happening with my notifications:\n\n\n(A screenshot or two helps a lot — attach them below before sending.)";
    window.location.href = `mailto:${FEEDBACK_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}