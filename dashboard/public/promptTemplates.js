// promptTemplates.js — Gemini prompt templates as plain string constants.
// Every ${...} placeholder is escaped (\${...}) so it stays literal text
// for the engines to .replace() themselves (translationEngine.js /
// dictionaryEngine.js / audioEngine.js), rather than evaluating as a real
// JS template expression here.

// Shared across phrasesTable.js/practiceSession.js/transcriptsTab.js/
// sessionReportsView.js — human labels for a tip's "type" field (set by the
// Step 4 prompt below, keyed the same as translationEngine.js's own
// TIP_FOCUS_DEFINITIONS). Loaded early so every one of those can use it.
const TIP_TYPE_LABELS = { grammar: 'Grammar', vocabulary: 'Vocabulary', idioms: 'Idioms' };
function tipTypeLabel(type) {
    return TIP_TYPE_LABELS[type] || 'Tip';
}

const TRANSLATION_PROMPT_TEMPLATE = `## Input
You will receive a phrase.

## Step 1: Detect Language and Process
Look at the phrase itself and decide which of these two cases it is — do not rely on anything except the phrase's own text.

If it is in \${sourceLanguage}:
Silently correct any errors, preserving the original meaning exactly, and put the corrected text in "correctedSource".
Then translate it into \${targetLanguage} for "variant1" below.

If it is already in \${targetLanguage}, or a mix of \${targetLanguage} and \${sourceLanguage} (e.g. a \${targetLanguage} sentence with a word or two in \${sourceLanguage} where the writer didn't know the \${targetLanguage} word):
Put the input as-is, with only obvious typos fixed, into "correctedSource" — do not translate it there.
Then produce one corrected, natural \${targetLanguage} version of it for "variant1" below, fixing grammar and phrasing while preserving the original meaning and intent.
If any \${sourceLanguage} words are mixed in, translate just those words into \${targetLanguage} as part of the correction.

## Step 2: Translate
\${translationStep}
\${spaceRulesSection}

## Step 3: Align sentence-by-sentence
Break "correctedSource" into its natural sentences or clauses (each at least a few words — fold a very short fragment into its neighbor rather than leaving it standing alone). For each one, give the exact portion of "variant1" that translates it, in "sentencePairs", in the same order — you are the one deciding where each sentence's translation actually falls in variant1, since that can differ from where \${sourceLanguage}'s own punctuation would suggest. Joining every "source" piece back together (with spaces) must reproduce "correctedSource" exactly, and likewise every "target1" piece must reproduce "variant1" exactly — never drop, add, merge in extra content, or reorder anything when building this breakdown. If the phrase is only one sentence, "sentencePairs" is just that one entry.

## Step 4: Language-learning tips
For each entry in "sentencePairs", add a "tips" array of at most 1 short tip — the single most useful thing to flag about producing correct, natural \${targetLanguage} for THIS specific sentence. Every tip must be about \${targetLanguage} itself — never a fact about \${sourceLanguage}, even when something in \${sourceLanguage}'s own grammar is what makes the sentence tricky to translate. Each tip is an object with a "type" and a "text".
\${tipsStep}
Set "type" to exactly whichever of those keys the tip actually belongs to — never a value outside that list.
The tip's "text" must point to a specific word or phrase actually used in this sentence's own \${targetLanguage} translation (quote or name it), and must add something the learner can't already tell just by reading that translation — a fact about it, not a restatement or explanation of what it means. Never just label a word as "precise", "better", "more natural" or similar without saying why — briefly state what makes it fit this sentence (e.g. what it specifically adds or narrows down compared to an obvious alternative). If this sentence genuinely has nothing that specific and non-obvious to flag, in the style the chosen focus calls for, leave its "tips" array empty rather than forcing one.
For a "vocabulary" tip specifically, name one near-synonym for the word used — either an alternative that would also work, or a more familiar word that doesn't fit as well here — and say what distinguishes it: a different shade of meaning or typical context. Treat an empty result as rare for this focus, since almost any sentence has a word with an alternative worth naming.
Keep the tip's "text" to one short, scannable sentence — aim for under 20 words, a quick note rather than a mini-explanation.
Never comment on the content or meaning of the sentence itself, only on the language.

## Phrase
"\${phrase}"

## Output
Respond ONLY with valid JSON in this exact format, no other text:
{"correctedSource": "...", "variant1": "...", "sentencePairs": [{"source": "...", "target1": "...", "tips": [{"type": "...", "text": "..."}]}]}`;

const TRANSLATION_GUIDANCE_TEMPLATE = `Translate into a single natural \${targetLanguage} version that conveys the same meaning.

## General Rules
* Do not use dashes anywhere in the translation.

## Register
By default, the translation should sound like \${targetLanguage} spoken naturally between people in everyday life. Match that default unless this space's own guidance above describes a different real-world register for the content itself — written or narrated prose (a story, a book, a script), a formal or professional setting (a work meeting, a letter, a presentation), or any other register distinct from casual everyday speech — in which case write in that register instead, using your own judgment for what actually sounds natural and authentic in that register, rather than applying it uniformly regardless of context.`;

const DICTIONARY_PROMPT_TEMPLATE = `## Role
You are a precise \${sourceLanguage}-\${targetLanguage} dictionary.

## Input
You will receive a single word or short term: "\${query}"
\${partOfSpeechHintSection}

## Step 1: Correct the Input
Before anything else, decide what the person most likely meant to type — the same way a human reader would silently read past a typo. In particular, the input may have been typed in the wrong keyboard layout (so \${sourceLanguage} or \${targetLanguage} comes out as nonsense letters in the other alphabet/script); if so, recognize what was actually meant and use that corrected form for everything below instead of the literal text. Also silently fix any other obvious typos the same way. If the input is already correct as given, just use it as-is.

## Rules
Apply these to the corrected input from Step 1, not the literal text above.
1. If the (corrected) input is in \${sourceLanguage}: identify the possible distinct \${targetLanguage} translations of it. For each one, give the \${targetLanguage} word itself and a short (a few words) context/nuance note that distinguishes it from the others — enough for someone to tell them apart and pick the one they actually meant. Return these as a translations-type options list. Do not pick one yourself.
2. If the input is in \${targetLanguage} and a part-of-speech hint was given above: define the word specifically as that part of speech — skip straight to the full definition, even if the word would otherwise be ambiguous.
3. If the input is in \${targetLanguage}, no hint was given, and the word has one clearly dominant common part of speech/sense: define it directly.
4. If the input is in \${targetLanguage}, no hint was given, and the word has more than one common, genuinely distinct part of speech or sense (e.g. "slate" as a noun vs. a verb): return a senses-type options list instead of picking one yourself — one entry per distinct part of speech, with a short context note distinguishing them.

## Output
Respond ONLY with valid JSON, no other text, in ONE of these three exact shapes depending on which rule applied:

Rule 1 (\${sourceLanguage} input, needs word disambiguation):
{"type": "options", "kind": "translations", "options": [{"word": "...", "context": "..."}]}

Rule 4 (\${targetLanguage} input, needs sense disambiguation):
{"type": "options", "kind": "senses", "options": [{"partOfSpeech": "...", "context": "..."}]}

Rule 2 or 3 (ready to define — exactly one part of speech, everything else matching that same sense):
{"type": "detail", "word": "...", "partOfSpeech": "one single part of speech, e.g. \\"noun\\" — never more than one", "sourceSynonyms": ["...", "..."], "exampleSentence": "one natural \${targetLanguage} sentence using the word in that same sense", "targetSynonyms": ["...", "..."]}

The "word" field (here and in translations-type options) should always be capitalized (first letter uppercase). If \${targetLanguage} marks verb citation forms with a leading word (like English "to run"), drop that marker and give the bare verb instead (e.g. "Run", not "to run").`;

const AUDIO_PROMPT_TEMPLATE = `## Input
You will receive an audio recording.

\${spaceRulesSection}

## Step 1: Transcribe
Transcribe the audio exactly as spoken, focusing on the primary/main speaker — do not translate anything, and do not correct grammar or phrasing (that happens in a later step, not here).
The only two languages that will ever be spoken are \${sourceLanguage} and \${targetLanguage} — everything is one of these two, or a mix of the two (e.g. a sentence mostly in one with a word or two from the other mixed in, where the speaker reached for a word they didn't know in their main language). Never transcribe anything as, or assume, any other language.
Treat other voices or background sound as context, not something to transcribe verbatim.
Transcribe the speaker's actual words faithfully — never substitute a different or fancier word for the one they said, even if another word would sound more natural, unless the words as spoken genuinely don't form a coherent sentence (a slip or false start), in which case make only the minimal fix needed so it reads grammatically.
Punctuate and break the transcript into sentences the way it would naturally be written down, not the way it was spoken: split a long run-on strung together with commas into separate sentences where that's clearer, and merge a bare one- or two-word fragment into its neighboring sentence (trimming filler as needed) rather than leaving it standing alone — this is about sentence boundaries and punctuation, not rewording.

## Output
Respond ONLY with valid JSON in this exact format, no other text:
{"transcript": "the cleaned transcript as continuous text"}`;

// Used by practiceSession.js's requestPracticeAttemptPolish. ⟦ ⟧ delimiters
// (rather than a client-side diff) let the model itself mark exactly which
// words it changed or added, since it's the one doing the rewriting.
const ATTEMPT_POLISH_PROMPT_TEMPLATE = `## Input
The person is practicing speaking \${targetLanguage}. They were shown this \${sourceLanguage} sentence to translate on the spot:
"\${sourceSentence}"

They then said or typed this attempt:
"\${attempt}"

## Step 1: Check if there's anything to polish
If the attempt is entirely in \${sourceLanguage}, with no \${targetLanguage} in it at all, respond with {"applicable": false} — there is nothing of theirs to polish.

## Step 2: Polish their own attempt
Otherwise, produce the closest possible correct \${targetLanguage} version of what they actually said — not a generic or idealized rewrite, and not necessarily matching the exact wording of the reference sentence above, but it must mean the same thing as the \${sourceLanguage} sentence they were asked to say. Keep their own wording, vocabulary and structure wherever it already correctly conveys that meaning in natural \${targetLanguage}; change only what's needed to fix grammar, phrasing, or a wrong word choice — a word that is grammatically fine but doesn't actually mean what they intended. Judge this against the \${sourceLanguage} sentence above, not just by whether their attempt reads smoothly on its own. When you do replace a word, pick the plain, natural word a person would actually say in everyday speech, not a more formal, technical or clinical-sounding synonym, even if that synonym is also technically correct.
If a word or two was said in \${sourceLanguage} because they didn't know it in \${targetLanguage}, translate just that word or phrase into \${targetLanguage} and insert it in place.
Silently fix capitalization (such as capitalizing the first letter of a sentence or "I") and punctuation to what \${targetLanguage} normally expects — never treat either as something "changed" for Step 3 below.

## Step 3: Mark your changes
Wrap every word or phrase you changed or added — anything that differs from what they actually said — in ⟦ ⟧ delimiters. Leave everything unchanged from their attempt exactly as they wrote it, with no delimiters around it. Do not wrap a word solely because its capitalization or punctuation differs from their attempt — only wrap it if the word itself changed.

## Output
Respond ONLY with valid JSON, no other text, in one of these two exact shapes:
{"applicable": false}
{"applicable": true, "polished": "..."}`;

// Used by transcriptsTab.js's getTranscriptSuggestions. Works off a
// pre-split, numbered list of sentences and asks for indices back, rather
// than quoted text, since matching an index is far more robust than
// matching a quoted excerpt against the original.
const TRANSCRIPT_SUGGESTIONS_PROMPT_TEMPLATE = `## Input
You will receive a numbered list of sentences, taken from a transcript of someone speaking \${sourceLanguage} (possibly mixed with \${targetLanguage}) during their day. They're learning \${targetLanguage} and use recordings like this one to capture things worth practicing.

## Task
Decide which of these sentences would be worth turning into a \${targetLanguage} practice phrase card — something specific, concrete and reusable (a real thing that was said, or worth being able to say again), not filler, small talk with no real content, or a fragment too vague to translate meaningfully on its own.

For every sentence worth suggesting, give it a confidence level:
- 1: a strong candidate — clearly worth a card.
- 2: a maybe — could be worth it, but less certain.

Leave out any sentence you wouldn't suggest at either level — don't list it at all.

## Sentences
\${numberedSentences}

## Output
Respond ONLY with valid JSON in this exact format, no other text:
{"suggestions": [{"index": 0, "level": 1}, {"index": 3, "level": 2}]}`;

// Used by sessionReportEngine.js's generateSessionReport, once a practice
// session ends. \${correctionsBlock} is a list of every attempt that needed
// a correction this session (not every attempt — attempts entirely in
// \${sourceLanguage}, with nothing of the learner's own to polish, are left
// out before this prompt is even built). \${tipsFocusStep} mirrors
// translationEngine.js's buildTipsStep, so the conclusions respect the same
// per-space focus as the tips do.
const SESSION_REPORT_PROMPT_TEMPLATE = `## Input
A learner of \${targetLanguage} (native \${sourceLanguage} speaker) just finished a practice session. For each sentence they were asked to say, here's their own attempt and the corrected version:

\${correctionsBlock}

## Task
Look across all of these together for real, recurring patterns — not a running list of every individual fix. Produce up to 2 "conclusions" about this session, each one of:
- A grammar conclusion: one grammar point that actually came up more than once, or that matters enough to flag from a single occurrence, described in one short, plain sentence.
- A vocabulary conclusion: up to 2 words or short phrases that the attempts show the learner doesn't have yet — because they said it in \${sourceLanguage}, or used a wrong/awkward word for it — each with the correct \${targetLanguage} word or phrase and a short note on when to use it.
- An idioms conclusion: up to 2 cases where a native speaker would reach for a set idiom instead of what the learner actually said — each with that idiom and a short note on when it fits.

Keep every "text" and "note" to one short, scannable clause — aim for under 12 words, a quick reminder rather than a mini-explanation.

\${tipsFocusStep}

A session with nothing worth noting is a fine outcome — don't invent a conclusion to fill a slot. Return fewer than 2, or an empty list, rather than something thin or repetitive.

## Output
Respond ONLY with valid JSON, no other text, in this exact format:
{"conclusions": [
  {"type": "grammar", "text": "..."},
  {"type": "vocabulary", "items": [{"term": "...", "note": "..."}]},
  {"type": "idioms", "items": [{"term": "...", "note": "..."}]}
]}`;