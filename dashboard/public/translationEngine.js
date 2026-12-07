// translationEngine.js — calls Gemini directly (geminiClient.js) using the
// prompt text in promptTemplates.js. Wrapped in an IIFE since its helpers
// share names with dictionaryEngine.js's/audioEngine.js's.
// Needs promptTemplates.js, geminiClient.js, localDb.js and slots.js
// (findActiveSlotNow) loaded first.

const translatePhrase = (function () {
    function parseTranslationResponse(rawText) {
        const cleaned = rawText.trim().replace(/```json|```/g, '').trim();
        return JSON.parse(cleaned);
    }

    function buildSpaceRulesSection(spaceFields) {
        return spaceFields.aboutThisSpace
            ? `## About This Space\n${spaceFields.aboutThisSpace}\n\n`
            : '';
    }

    function buildTranslationStep(spaceFields) {
        return TRANSLATION_GUIDANCE_TEMPLATE.replace(/\$\{targetLanguage\}/g, spaceFields.targetLanguage);
    }

    // tipFocus is an array, any subset of these three keys (localDb.js's
    // getSpaceRuleFields defaults to all three). Each one carries its own
    // concrete definition rather than just a bare category name, so Gemini
    // gets the same clarity either way — just scoped to what's selected.
    const TIP_FOCUS_DEFINITIONS = {
        vocabulary: 'a richer or more precise synonym for a word',
        grammar: 'a grammar point worth noticing',
        idioms: 'a common idiom a native speaker would actually reach for'
    };

    function buildTipsStep(spaceFields) {
        const focuses = Array.isArray(spaceFields.tipFocus) && spaceFields.tipFocus.length
            ? spaceFields.tipFocus
            : Object.keys(TIP_FOCUS_DEFINITIONS);
        const definitions = focuses
            .filter(f => TIP_FOCUS_DEFINITIONS[f])
            .map(f => `"${f}" (${TIP_FOCUS_DEFINITIONS[f]})`);
        let step = `Each tip's "type" must be one of: ${definitions.join('; ')}.`;

        // Only mentioned at all when vocabulary is actually one of the
        // active focuses — otherwise this has no business shaping the
        // output, and used to bias the model toward "vocabulary" even when
        // it wasn't an allowed type.
        if (focuses.includes('vocabulary')) {
            step += ` For a "vocabulary" tip specifically, name one near-synonym for the word used — either an alternative that would also work, or a more familiar word that doesn't fit as well here — and say what distinguishes it: a different shade of meaning or typical context. Treat an empty result as rare for this focus, since almost any sentence has a word with an alternative worth naming.`;
        }

        // With more than one focus active, vocabulary's "almost always has
        // something" nature (above) would otherwise crowd out a real
        // grammar or idiom point just because it's the easier one to find —
        // push back on that instead of letting it win by default.
        if (focuses.length > 1) {
            step += ` Don't default to whichever of these is easiest to satisfy for a given sentence — actively check this sentence against every active focus and pick whichever one it genuinely best fits, so across many sentences the tips end up reasonably spread across all of them, not dominated by one.`;
        }

        return step;
    }

    // Returns { correctedSource, variant1, sentencePairs, slotId }.
    return async function translatePhrase(sourceText, spaceId) {
        const spaceFields = await getSpaceRuleFields(spaceId);

        // Slot assignment is a plain time-of-day lookup, not something
        // Gemini is asked about — whichever slot is active now becomes the
        // phrase's slot, as long as it belongs to this space.
        const activeSlot = typeof findActiveSlotNow === 'function' ? await findActiveSlotNow() : null;
        const slotId = (activeSlot && activeSlot.space_id === spaceId) ? activeSlot.id : null;

        const content = TRANSLATION_PROMPT_TEMPLATE
            .replace(/\$\{sourceLanguage\}/g, spaceFields.sourceLanguage)
            .replace(/\$\{targetLanguage\}/g, spaceFields.targetLanguage)
            .replace('${translationStep}', buildTranslationStep(spaceFields))
            .replace('${spaceRulesSection}', buildSpaceRulesSection(spaceFields))
            .replace('${tipsStep}', buildTipsStep(spaceFields))
            .replace('${phrase}', sourceText);

        const response = await geminiGenerateContent({
            model: 'gemini-3.6-flash',
            contents: [{ parts: [{ text: content }] }],
            generationConfig: { responseMimeType: 'application/json' }
        });

        const rawText = geminiExtractText(response);
        const result = parseTranslationResponse(rawText);

        return {
            correctedSource: result.correctedSource,
            variant1: result.variant1,
            // Gemini's own alignment (promptTemplates.js's Step 3), each pair
            // carrying its own up-to-3 language-learning tips (Step 4) —
            // merged to fold any too-short fragment into its neighbor, same
            // rule as everywhere else sentences get split.
            sentencePairs: mergeShortSentencePairs(Array.isArray(result.sentencePairs) ? result.sentencePairs : []),
            slotId
        };
    };
})();

// A fragment this short gets folded into its neighbor rather than stand
// alone as its own sentence unit. Measured in words, not characters. Shared
// by translatePhrase below (the regular flow), captureTab.js's edit-sentence
// picker, and practiceSession.js's legacy fallback for a cached translation
// that predates Gemini's own sentencePairs alignment.
const MIN_WORDS_PER_SENTENCE_UNIT = 6;

function countWords(text) {
    return (text || '').trim().split(/\s+/).filter(Boolean).length;
}

// Merges a too-short pair forward into its neighbor (backward only at the
// very end), judged by the source's word count — re-checks each merged
// result so several short fragments in a row still end up combined. A
// merged pair is still just one sentence unit as far as a card is concerned
// (collectTipsFromSentencePairs), so it keeps only one tip too — the longer
// original sentence's, since it's the substantial one (that's exactly why
// the other one was too short to stand on its own); falls back to the
// shorter one's tip if the longer one didn't have one.
function mergeShortSentencePairs(pairs) {
    const merged = [...pairs];
    let i = 0;
    while (i < merged.length && merged.length > 1) {
        if (countWords(merged[i].source) >= MIN_WORDS_PER_SENTENCE_UNIT) {
            i++;
            continue;
        }
        const combine = (a, b) => {
            const anchor = countWords(a.source) >= countWords(b.source) ? a : b;
            const fallback = anchor === a ? b : a;
            return {
                source: [a.source, b.source].filter(Boolean).join(' '),
                target1: [a.target1, b.target1].filter(Boolean).join(' '),
                tips: (anchor.tips && anchor.tips.length ? anchor.tips : (fallback.tips || [])).slice(0, 1)
            };
        };
        if (i < merged.length - 1) {
            merged[i] = combine(merged[i], merged[i + 1]);
            merged.splice(i + 1, 1);
        } else {
            merged[i - 1] = combine(merged[i - 1], merged[i]);
            merged.splice(i, 1);
            i--;
        }
    }
    return merged;
}

// Pools a card's up-to-3 tips from the sentence pairs that make it up — a
// single-sentence phrase just gets that one sentence's own tips, a
// multi-sentence card (e.g. a saved transcript chunk) gets the first ones
// found across its sentences, capped at 3 total rather than per sentence.
function collectTipsFromSentencePairs(pairs) {
    const tips = [];
    for (const pair of pairs || []) {
        for (const tip of pair.tips || []) {
            if (tips.length >= 3) return tips;
            if (tip && tip.text) tips.push(tip);
        }
    }
    return tips;
}

// ===== Grouping sentence pairs into cards (shared by captureTab.js's direct
// capture and transcriptsTab.js's chunk saving) =====
//
// Practice no longer re-splits a card into per-sentence steps (see
// practiceSession.js) — a card's pooled tips need to describe exactly what's
// shown, in full, in one practice step. So the cap has to be enforced here,
// at save time, instead: at most 2 sentences per card, and even a pair of
// sentences gets split into two single-sentence cards if together they'd run
// long. Word count is counted on the source text — close enough between
// Hebrew and English for this purpose, unlike character count.

const MAX_SENTENCES_PER_CARD = 2;
const MAX_WORDS_PER_CARD = 20;

function countSourceWords(text) {
    return (text || '').trim().split(/\s+/).filter(Boolean).length;
}

// pairs: array of {source, target1, tips}. Returns an array of groups, each
// group itself an array of 1-2 pairs — one group per resulting card.
function groupPairsIntoCards(pairs) {
    const groups = [];
    for (let i = 0; i < pairs.length; i += MAX_SENTENCES_PER_CARD) {
        const group = pairs.slice(i, i + MAX_SENTENCES_PER_CARD);
        const combinedWords = countSourceWords(group.map(p => p.source).join(' '));
        if (group.length > 1 && combinedWords > MAX_WORDS_PER_CARD) {
            group.forEach(pair => groups.push([pair]));
        } else {
            groups.push(group);
        }
    }
    return groups;
}

// Turns one such group into the plain {sourceText, variant1, tips} shape
// saveSentence/updatePhrase expect.
function cardFieldsFromPairGroup(group) {
    return {
        sourceText: group.map(p => p.source).join(' '),
        variant1: group.map(p => p.target1).join(' '),
        tips: collectTipsFromSentencePairs(group)
    };
}