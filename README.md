# Fraza: Real-World Language Companion

**Stop translating in your head. Start sounding like yourself.**

Want to talk to your kid in English at the playground, and freeze? Moved abroad but still can't get past "good morning"? Colleagues visiting from abroad, and you want to tell them about your work without stumbling?

Fraza turns moments like these into language practice. Record yourself in the moment, or while you're preparing for it, then pick out the lines that actually gave you trouble. For each one, AI gives you a natural translation in your own chosen style and tone, plus a tip aimed at exactly what you want to get better at. A few minutes of practice a day, and you'll find yourself speaking in full, flowing sentences — sounding like yourself in your new language.

---

## Contents

- [🚀 Install](#-install)
  - [1. Get a Gemini API key](#1-get-a-gemini-api-key)
  - [2. Open the app and install it](#2-open-the-app-and-install-it)
- [🔑 Keys, and what actually protects your data](#-keys-and-what-actually-protects-your-data)
- [🔔 Reminders, and what leaves this device](#-reminders-and-what-leaves-this-device)
- [💾 Backup](#-backup)
- [📱 Screenshots](#-screenshots)
- [🔧 How it works](#-how-it-works)
  - [🌍 Spaces](#-spaces)
  - [📅 Schedule tab](#-schedule-tab)
  - [🔴 Record](#-record)
  - [➕ Add tab](#-add-tab)
  - [🎯 Practice tab](#-practice-tab)
  - [🔩 Setup tab](#-setup-tab)
- [🧱 Stack](#-stack)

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
- Repeat this once per new device (phone, another computer) — nothing carries over between devices on its own, except what you move yourself with **Backup** (below).

## 🔑 Keys, and what actually protects your data

Your Gemini API key and your actual data (spaces, phrases, transcripts) live only in this device's browser storage — never in the repo, never on a server. It can't be stolen unless your phone is already compromised (rooted/jailbroken) or physically in someone else's hands — short of that, the browser's own storage isolation keeps it safe, the same way it protects any website's data from every other site and app.

## 🔔 Reminders, and what leaves this device

Only the minimum needed to deliver a push notification while the app isn't running (a slot's timing, your timezone, today's recorded minutes) goes to a small Cloudflare Worker — no account or login involved.

If a reminder doesn't show up, check that your phone allows notifications for Fraza — on some Android phones there's a buried per-app setting that defaults to blocking them:

1. In your phone's notification settings, find **Advanced settings** and turn on **Manage notification categories for each app** — without this, the per-category setting in step 7 won't even be visible.
2. Open **App notifications**, and pick **Fraza**.
3. Turn on **Allow notifications**.
4. Turn on **Sound and vibrate**.
5. Set **Notification pop-up style** to **Brief pop-up**.
6. Set **Show or hide content when locked** to **Always show**.
7. Now that categories are visible, open **Notification categories** and set it to **General**.

## 💾 Backup

Backup (in the Setup tab) is how you carry everything over when switching devices — export on the old one, import on the new.

**Export** downloads everything as a single `.json` file, then opens your mail app with a draft reminding you to attach it.

**Import** restores a file produced this way — meant for a fresh install, not for merging two devices used independently (it overwrites any row sharing an ID with the file).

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

A space is a separate context for your life — work, a trip, talking with your kid — each with its own tone, vocabulary focus, and history, so what you practice always matches where you'll actually use it. The app always shows exactly one active space; tap its name at the top of any tab to switch or create another. Describe the space in your own words (in any language) — who's speaking, what it's about, what style it should sound in — and that shapes the AI's translations and tips for everything captured there. A space can also just be a **Dictionary** — looking up and saving words instead of practicing sentences.

### 📅 Schedule tab

Set the moments in your day worth capturing from — a commute, dinner, bedtime — so a reminder nudges you right when you're living that part of your day, instead of a random daily ping. Anything you capture during a slot's window gets labeled with it automatically.

### 🔴 Record

The fastest way to capture a real phrase is to just keep talking and let Fraza pull the useful lines out afterward, instead of sitting down to write a vocabulary list. Tap the red button, pick a space, and record up to 7 minutes of your day — a conversation, a call, thinking out loud. Once it's transcribed, you pick which lines are worth turning into practice cards and skip the rest. On a browser that can't record in-app (iOS Safari), the Add tab's own Record mode lets you upload an existing recording instead.

### ➕ Add tab

For whenever you already know exactly what you want to say — typed rather than spoken: a phrase you thought of later, or a single word to look up. Just write in either language and send; Fraza detects which one it is and translates or polishes it accordingly, no need to pick a direction.

### 🎯 Practice tab

This is the daily habit — everything you've captured, reviewed in short (around 5-minute) self-graded sessions designed to be easy to keep doing, not a chore. You try saying a phrase yourself first, then see an AI-polished version of your own attempt alongside a tip, so you learn from what you actually said. A weekly activity strip and small celebrations keep the habit visible; **Takeaways** surfaces the insights worth remembering across your recent sessions; and anything old and untouched quietly moves to the **Archive** rather than cluttering your list, unless you've starred it.

### 🔩 Setup tab

App-wide preferences and data controls: light/dark appearance, Backup, inviting a friend, and sending feedback.

---

## 🧱 Stack

| Piece                          | Technology                                                                                                                                                |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Translation & audio processing | Google Gemini (`gemini-3.6-flash`), called straight from the browser                                                                                      |
| Text-to-speech                 | Google Gemini TTS (`gemini-3.8-flash-lite-tts`), called straight from the browser                                                                         |
| Storage                        | IndexedDB, built into the browser — your phrases, transcripts, and spaces never leave this device unless you export them                                  |
| Reminders                      | OneSignal (Web Push) + a small Cloudflare Worker that decides when each slot's reminder is due                                                            |
| Hosting                        | Any static file host (GitHub Pages, Netlify, or your own computer for local use) — plain HTML/CSS/JS, no build step, no server process for the app itself |
| App install                    | PWA (manifest + service worker)                                                                                                                           |
