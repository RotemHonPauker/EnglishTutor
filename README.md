# Fraza: Real-World Language Companion

**Capture the phrases you actually need. Express yourself naturally.**

Fraza is built for learners who already have a basic grasp of a language, helping them overcome the hurdle of getting stuck on real-life phrasing. Record yourself living your day — a conversation with your kids, rehearsing for a work call — in sessions up to 15 minutes long. Each recording is transcribed right away, and AI makes it easy to pull out exactly the lines worth practicing and turn them into cards. Pick the tone and translation style per space — work, time with your kid, a trip — so each card matches where it was actually captured. Short, roughly five-minute practice sessions turn review into a daily habit, so your phrasing improves faster and you actually notice it.

---

## Contents

- [🚀 Install](#-install)
  - [1. Get a Gemini API key](#1-get-a-gemini-api-key)
  - [2. Open the app and install it](#2-open-the-app-and-install-it)
- [📱 Screenshots](#-screenshots)
- [🔧 How it works](#-how-it-works)
  - [🌍 Spaces](#-spaces)
  - [🔴 Record](#-record)
  - [➕ Add tab](#-add-tab)
  - [🎯 Practice tab](#-practice-tab)
  - [📅 Schedule tab](#-schedule-tab)
  - [🔩 Setup tab](#-setup-tab)
- [🧱 Stack](#-stack)
- [💾 Backup](#-backup)
- [🔔 Reminders, and what leaves this device](#-reminders-and-what-leaves-this-device)
- [🔑 Keys, and what actually protects your data](#-keys-and-what-actually-protects-your-data)

---

## 🚀 Install

Takes about 2 minutes, start to finish — just a key and a link.

### 1. Get a Gemini API key

- Go to **aistudio.google.com** → **API Keys** in the left sidebar → **Create API Key** (pick or create a Google Cloud project if prompted).
- You'll paste this into the app itself in step 2 — it isn't needed anywhere else.

### 2. Open the app and install it

- Open **[rotemhonpauker.github.io/EnglishTutor](https://rotemhonpauker.github.io/EnglishTutor/)** on your phone (or computer).
- The first time, it asks for your Gemini API key — paste the one from step 1. It's saved on this device and won't ask again.
- To install it as an app on your phone: "Add to Home Screen" (Safari, via the share button) or "Install app" (Chrome, via the ⋮ menu). It opens full-screen from then on, like a native app.
- Repeat this once per new device (phone, another computer) — nothing carries over between devices on its own, except what you move yourself with **Backup** (export on the old device, import on the new one — see [💾 Backup](#-backup) above).

---

## 📱 Screenshots

<p align="center">
  <img src="screenshots/Screenshot_spaces_list.jpg" width="23%" />
  <img src="screenshots/Screenshot_spaces_progression.jpg" width="23%" />
  <img src="screenshots/Screenshot_spaces_bridge.jpg" width="23%" />
  <img src="screenshots/Screenshot_add_recording.jpg" width="23%" />
</p>
<p align="center">
  <img src="screenshots/Screenshot_add_transcript.jpg" width="23%" />
  <img src="screenshots/Screenshot_add_type.jpg" width="23%" />
  <img src="screenshots/Screenshot_practice_cards.jpg" width="23%" />
  <img src="screenshots/Screenshot_practice_filter.jpg" width="23%" />
</p>
<p align="center">
  <img src="screenshots/Screenshot_practice_dictionary.jpg" width="23%" />
  <img src="screenshots/Screenshot_analysis.jpg" width="23%" />
  <img src="screenshots/Screenshot_setup_rules.jpg" width="23%" />
  <img src="screenshots/Screenshot_setup_tags.jpg" width="23%" />
</p>

> These screenshots are from an earlier version of the app and haven't been retaken since the redesign described below

---

## 🔧 How it works

### 🌍 Spaces

The app always shows exactly one active space, named in the header at the top of every tab. Tap the name to switch to another space, or create a new one. Creating a space asks for:

- **Type**:
  - **Progression** — practice one language at two levels of fluency, simple and advanced. Good for steady, ongoing vocabulary building in a single target language.
  - **Bridge** — translate into your target language, plus a separate reference language. Useful when you're starting a new language and want extra help from another one you already know.
  - **📖 Dictionary** — a standalone word-lookup list: look up individual words and save their definitions, synonyms, and an example sentence. Has no time slots or Setup tab of its own — just word lookups and practice.
- **Source/target language** (plus a **bridge language** for Bridge spaces), each chosen from a fixed list so every language's name and code stay consistent everywhere.

You can also **⇄ migrate** one space into another — this moves its phrases and transcripts into the target space.

### 🔴 Record

A single red button sits in the middle of the bottom tab bar; tap it, pick which space the recording belongs to, then record straight from the microphone (Android/Chrome) for up to 15 minutes — tap again to stop.

On browsers without in-browser recording support (iOS Safari, mainly), this button is hidden, and the Add tab's own 🎙️ Record mode (below) — picking an existing recording file instead — is the way in.

Either way, as soon as a recording finishes processing, the app jumps straight to the **transcript review** screen with that fresh transcript already open, ready to pick lines out of. Only one transcript can be pending review at a time — while one's waiting, the record button turns blue with a document icon instead of the usual red mic, and tapping it (or the Add tab's own record icon) takes you straight back to the review screen instead of starting a new recording.

- **Tap a sentence** to select it — a bold hint in the header row ("Tap sentences to select") calls this out.
- **Save** turns the current chunk into one phrase card — just the sentences you tapped, or the whole chunk as shown if you haven't tapped anything.
- **Discard** drops the current chunk with no card, and moves to the next one.
- **Not now** leaves the transcript pending and takes you back to Practice — come back to it any time via the blocked record button.
- **Save all** saves the current chunk and everything still left in the transcript, each as its own card, verbatim — no more picking.
- **Discard all** drops the current chunk and everything still left, with no cards made from any of it. Anything already saved earlier in the same review stays saved.

Either "...all" button ends the review right there — the transcript is gone, and whatever's pending (if anything new has come in) is what you see next.

### ➕ Add tab

A single text input, with three small icon buttons (**⌨️ 📖 🎙️**).

- **⌨️ Type** (the default):
  - Write in the space's source or target language (or a mix — a phrase, a sentence, a short paragraph) and hit Send.
  - The language is detected automatically, so there's nothing to pick beforehand: source-language text gets translated, target-language (or mixed) text gets grammar/phrasing-corrected instead.
  - Saved right away as a card — you'll see it in the Practice tab — and automatically tagged with whichever time slot is active right now, if any (see Practice tab below) — no AI involved in that decision, it's a plain time-of-day lookup.
- **📖 Dictionary**:
  - Look up a word in the space's source or target language.
  - Doesn't require switching to a dictionary space at all — if more than one dictionary space exists, a quick picker asks which one first (if there's only one, it's used directly; if there are none yet, you're told to create one).
  - if what you typed doesn't match the selected icon (a single word while ⌨️ Type is active, or a full phrase while 📖 Dictionary is active), a quick prompt offers to send it the other way instead — catches the easy mistake of forgetting which mode is selected.
- **🎙️ Record**:
  - Swaps the text input out for a single "Choose a recording" button, opening the file picker — the fallback for browsers that can't record straight from the microphone (see 🔴 Record above for the always-available in-browser option).
  - Turns into the same blocked look as the global record button while a transcript is still waiting to be reviewed — tapping it goes straight to the review screen instead of picking a file.

### 🎯 Practice tab

Your full phrase list as cards — in a dictionary space, each card is a looked-up word instead of a phrase.

- **The weekly row**, at the very top, shows the last 7 days (cross-space, not scoped to the active space) as a strip of cells shaded by how much you practiced that day — darker means more of both recording time and cards practiced, out of a full day's worth of each. A day that reaches the top tier gets a gold gradient instead of the usual blue, to make your best days stand out.
- **The schedule strip** is where you set the moments in your day worth capturing from. Each one gets a notification shortly beforehand, nudging you to record yourself living that part of your day. Anything you capture during that window gets labeled with it automatically, so afterward you can look back at exactly what came out of each part of your day.
  - Shows every space's slots, not just the active space's.
  - A slot belonging to the **active** space is tappable: tap it to see just what you captured during that window, with its own phrase count shown right on the pill.
  - An extra **"Unlabeled"** pill (its own space's name shown underneath, same as a real slot) covers anything captured outside any window.
  - A slot belonging to a **different** space stays informational only — no count, nothing to tap.
  - A slot that doesn't apply today (its Weekend/Weekday mode doesn't match today — see Schedule tab below) is hidden from the strip by default, to keep it from being confused with today's real schedule. A **"Show other days »"** link appears at the end of the strip whenever any of your slots are hidden this way; tap it to reveal them too (dimmed, same look as a disabled slot) so you can still tap one to filter/practice its phrases, even on a day it doesn't normally apply. A disabled (inactive) slot never shows up here, with or without that toggle on.
  - In a dictionary space (no slot concept at all), the whole strip is purely informational.
- **Cards** have:
  - **Level / language code badge**: toggles which translation is shown — "Level 1"/"Level 2" in a progression space, or the actual language code (e.g. "EN"/"CS") in a bridge space, since there variant 2 is a different language, not a more advanced version of variant 1.
  - **Slot badge**: shows which time slot the card belongs to (or "Assign to slot" if it has none yet) — tap to reassign it.
  - **⭐ Star**: marks a card as protected from the automatic Archive sweep below — tap again to unstar it.
  - **✏️**: edit a phrase's wording, re-translating it in place.
  - **⇄**: move this one card into another space — moving is always a single-card action, there's no bulk "move several at once".
  - **🗑️**: delete, with a confirm — immediate and permanent, unlike the automatic Archive below.
  - **🔊**: hear the shown variant spoken aloud — generated once on first play and cached on this device from then on.
- **📦 Archive** — a cross-space archive for old, forgotten cards, opened via the box icon next to 🎯 Practice:
  - A card (phrase or dictionary entry) a month old and not starred is swept into the Archive automatically the next time the app opens — nothing is ever deleted outright by this, and nothing you delete yourself (the 🗑️ icon, or Delete at the end of a practice drill) ever passes through it.
  - Each archived item shows how long it's been there ("Today" / "Yesterday" / "N days ago") and a **Restore** button — restoring one un-archives it and stars it automatically, so it isn't swept right back in.
  - Anything left in the Archive for a week is deleted for good, checked the same way (next app open) — or clear it all at once with **"Empty archive"**.
- **🎯 Practice** — a short, self-graded practice session, the actual daily-review habit loop:
  - Tap it and a session starts right away — a random sample from the whole space, no picker in the way. A small **🕐** button next to it opens a secondary scope instead: pick one or more time slots to practice just the phrases captured during them.
  - Sessions are kept short — up to 7 cards, around 5 minutes — prioritizing whatever you haven't practiced in a while.
  - Each unit shows the phrase's source-language sentence and lets you try saying/typing your own attempt (never saved anywhere, not even temporarily). Tapping **Check my answer** reveals, if you made an attempt, an AI-polished version of what you actually said — the closest correct wording to your own attempt, with anything the AI changed or added highlighted — plus the card's own saved translation underneath.
  - A phrase recorded as several sentences back-to-back is drilled one sentence at a time; on the very last sentence (or a dictionary word's own single unit) you choose **Continue** (keep it — just marks it as recently practiced, so future sessions prioritize other things) or **Delete** (it's solid enough that there's no reason to keep seeing it).
  - In a dictionary space, practice skips straight to a session over the whole space.

### 📅 Schedule tab

This space's own time slots — not shown at all for a dictionary space.

- Each slot has a name, a "Notify at" time (when the reminder fires), an "Active until" time (how long its window stays open for labeling anything captured during it), a color shared across every space in the app (so no two slots anywhere clash), an **Active** toggle (push reminders on/off), and applies on **🏖️ Weekend**, **💼 Weekday**, or **🗓️ Both** days. All of this is set from inside the slot's own modal.
- **💼/🏖️**, the button next to "Add slot", decides which real days of the week count as the weekend for every slot's Weekend/Weekday/Both choice, app-wide (not per space).
- Once you've recorded 7 minutes total in a day (across every space), reminders stop for the rest of that day.
- See [🔔 Reminders](#-reminders-and-what-leaves-this-device) below for how the actual push works, and for a phone setting worth double-checking if a reminder isn't showing up.

### 🔩 Setup tab

Not shown at all for a dictionary space.

- **Appearance** — switch between **🌙 Dark** (default) and **☀️ Light** mode.
- **Backup** — export or import all your data. See [💾 Backup](#-backup) below.
- **Invite a friend** — copies a ready-to-send message with the app's link to your clipboard, to paste into WhatsApp or wherever, so you don't have to type it out each time.
- **📬 Send feedback** — a quick in-app form (how you feel about the app, a few relevant chips, and free text) that's turned into a ready-to-send email, already filled in with a short summary of your own usage so there's nothing left to type but the actual feedback. Also pops up as a small, dismissible nudge shortly after you hit the daily goal (see Schedule tab below) — at most once in your first week with the app, then at most once every two weeks after that.
- **Translation & Transcription Guidelines** — this is where you help sharpen the translations: each field you fill in becomes part of the AI prompt that shapes this space's transcription and translation. Four fields, each opening one at a time with its own Save/Cancel and a "Copy from..." option to pull that field's content from another space:
  - **About this space** — who's speaking, common topics, and terminology particular to this space, so translations sound like they belong in it.
  - **Level 1 / Level 2** (labeled with the actual target/bridge language names in a Bridge space) — how each level should sound: Level 1 sets the baseline phrasing, Level 2 a step up in fluency from it. In a Bridge space, the second field shapes how that reference-language translation should sound so that it actually helps you learn the target language.
  - **Audio Recording** — anything that helps transcribe this space's recordings accurately: background noise to expect, long silences, or other quirks particular to how you record.

---

## 🧱 Stack

| Piece                          | Technology                                                                                                                                                         |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Translation & audio processing | Google Gemini (`gemini-3.6-flash`), called straight from the browser                                                                                               |
| Text-to-speech                 | Google Gemini TTS (`gemini-3.8-flash-lite-tts`), called straight from the browser                                                                                  |
| Storage                        | IndexedDB, built into the browser — your phrases, transcripts, and spaces never leave this device unless you export them                                           |
| Reminders                      | OneSignal (Web Push) + a small Cloudflare Worker that decides when each slot's reminder is due — see [🔔 Reminders](#-reminders-and-what-leaves-this-device) below |
| Hosting                        | Any static file host (GitHub Pages, Netlify, or your own computer for local use) — plain HTML/CSS/JS, no build step, no server process for the app itself          |
| App install                    | PWA (manifest + service worker)                                                                                                                                    |

---

## 💾 Backup

Your actual data — spaces, phrases, transcripts — lives only in this device's browser storage (IndexedDB). On first launch on any device, it asks once for your Gemini API key, and remembers it on that device from then on (see [🔑 Keys, and what actually protects your data](#-keys-and-what-actually-protects-your-data)).

Since your data lives only on this device, **Backup** (in the Setup tab) is the only way it ever moves anywhere else. Two reasons you'd use it:

- **A safety copy** — in case you clear your browser's data, lose the device, or something goes wrong. Export every so often and keep the file somewhere safe (email it to yourself, save it to Drive, etc.).
- **Switching devices** — export on the old device, then import that same file on the new one, to carry everything over.

**Export** reads everything — every space, phrase, dictionary entry, and transcript — and downloads it as a single `.json` file, then opens your mail app with a draft reminding you to attach it. Browsers can't attach a downloaded file to an email automatically, so you still need to attach it yourself from Downloads if you're sending it somewhere.

**Import** reads a file produced this way and restores it onto this device. It's meant for restoring into a fresh install, not for merging two devices that have each been used independently: importing overwrites any existing row that shares an ID with the file, rather than combining them. If you've used two devices separately and want everything in one place, there's no automatic way to merge them — you'd need to pick one device's data as the one to keep.

---

## 🔔 Reminders, and what leaves this device

Reminders are the one feature that genuinely needs something outside this device: a push notification has to be delivered by someone while the app itself isn't running, which a purely local, no-backend app can't do on its own.

**What actually leaves this device:** only a slot's name, its notify/active times, its color, its Weekend/Weekday mode, this device's timezone, today's total recorded minutes (so reminders can stop once you've hit the daily goal — see Schedule tab above), and a push-subscription id handed out by the browser's own push service (via OneSignal) — sent to a small Cloudflare Worker (`fraza-notify`) whenever a slot or the weekend-days setting changes, or a recording finishes. The Worker runs on a schedule, decides which slots are due, and asks OneSignal's API to deliver the push — it's the only place holding OneSignal's own secret key.

There's no login or account tying this to you personally — the Worker just recognizes this browser by a random id it generates once and stores locally, same spirit as the device-scoped audio cache.

**If a reminder doesn't show up:** the Schedule tab shows a banner if your browser has push notifications blocked outright. But on some Android phones there's a second, OS-level setting worth checking too, since by default it hides the very setting that actually controls this:

1. In your phone's notification settings, find **Advanced settings** and turn on **Manage notification categories for each app** — without this, the per-category setting in step 7 won't even be visible.
2. Open **App notifications**, and pick **Fraza**.
3. Turn on **Allow notifications**.
4. Turn on **Sound and vibrate**.
5. Set **Notification pop-up style** to **Brief pop-up**.
6. Set **Show or hide content when locked** to **Always show**.
7. Now that categories are visible, open **Notification categories** and set it to **General**.

---

## 🔑 Keys, and what actually protects your data

Your Gemini API key lives only in this device's browser storage (`localStorage`), never in the repo. It isn't encrypted beyond that.

**How someone could actually get it:**

1. **A rooted/jailbroken phone** — breaks the OS sandbox that normally keeps one app from reading another app's storage.
2. **A malicious browser extension** — installed in the same browser, with permission to read page content.
3. **Physical access to an unlocked phone, or forensic recovery tools** — reads device storage directly.

Put simply: it can't be stolen unless your phone is already compromised (rooted/jailbroken) or physically in someone else's hands. Short of that, the browser itself is what keeps it safe — every website gets its own completely isolated storage, so no _other_ app on your phone and no _other_ website you visit can ever read Fraza's `localStorage`. Installing Fraza as a PWA doesn't change any of this — it still runs inside the browser's engine, under that same storage isolation, like any website.

The same is true of your actual data — your phrases, transcripts — which also lives only in this device's browser storage (IndexedDB), nowhere else, while the recording itself is never stored anywhere at all, only the resulting transcript text is kept.
