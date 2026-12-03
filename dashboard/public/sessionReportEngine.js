// sessionReportEngine.js — generates the end-of-session "Takeaways": up to
// 2 AI conclusions drawn from the polish corrections made during one
// practice session. Calls Gemini directly (geminiClient.js) using the
// prompt text in promptTemplates.js, same pattern as translationEngine.js.
// Needs promptTemplates.js, geminiClient.js and localDb.js loaded first.

// Mirrors translationEngine.js's own TIP_FOCUS_DEFINITIONS/buildTipsStep —
// same three categories, same idea (scope the conclusion types to whatever
// this space's tips are already focused on), just phrased as an instruction
// about which conclusion types are in bounds here.
const REPORT_CONCLUSION_LABELS = {
    grammar: 'grammar',
    vocabulary: 'vocabulary',
    idioms: 'idioms'
};

function buildReportTipsFocusStep(tipFocus) {
    const focuses = Array.isArray(tipFocus) && tipFocus.length ? tipFocus : Object.keys(REPORT_CONCLUSION_LABELS);
    const wanted = focuses.map(f => REPORT_CONCLUSION_LABELS[f]).filter(Boolean);
    const skipped = Object.values(REPORT_CONCLUSION_LABELS).filter(label => !wanted.includes(label));

    if (!skipped.length) {
        return 'This learner wants grammar, vocabulary and idioms tips alike, so include any conclusion type where there is something real to say.';
    }
    return `This learner only wants ${wanted.join(' and ')} tips — skip the ${skipped.join(' and ')} conclusion type${skipped.length > 1 ? 's' : ''} entirely, even if something there stood out.`;
}

function buildCorrectionsBlock(corrections) {
    return corrections.map((c, i) =>
        `${i + 1}. Asked to say: "${c.sourceSentence}"\n   They said: "${c.attempt}"\n   Corrected to: "${c.polished}"`
    ).join('\n\n');
}

function sanitizeConclusions(raw) {
    if (!Array.isArray(raw)) return [];
    const cleaned = [];
    for (const conclusion of raw) {
        if (!conclusion || typeof conclusion !== 'object') continue;
        if (conclusion.type === 'grammar' && conclusion.text) {
            cleaned.push({ type: 'grammar', text: String(conclusion.text) });
        } else if ((conclusion.type === 'vocabulary' || conclusion.type === 'idioms') && Array.isArray(conclusion.items) && conclusion.items.length) {
            const items = conclusion.items
                .filter(i => i && i.term)
                .map(i => ({ term: String(i.term), note: String(i.note || '') }));
            if (items.length) cleaned.push({ type: conclusion.type, items: items.slice(0, 2) });
        }
    }
    return cleaned.slice(0, 2);
}

// corrections: [{sourceSentence, attempt, polished}], already filtered down
// to applicable ones only (practiceSession.js only ever pushes those).
// Returns a conclusions array — empty if there was nothing worth noting, or
// if the call failed (this is a bonus, never worth breaking the
// session-done screen over).
async function generateSessionReport(corrections, spaceId) {
    if (!corrections.length) return [];
    try {
        const spaceFields = await getSpaceRuleFields(spaceId);
        const content = SESSION_REPORT_PROMPT_TEMPLATE
            .replace(/\$\{sourceLanguage\}/g, spaceFields.sourceLanguage)
            .replace(/\$\{targetLanguage\}/g, spaceFields.targetLanguage)
            .replace('${correctionsBlock}', buildCorrectionsBlock(corrections))
            .replace('${tipsFocusStep}', buildReportTipsFocusStep(spaceFields.tipFocus));

        const response = await geminiGenerateContent({
            model: 'gemini-3.6-flash',
            contents: [{ parts: [{ text: content }] }],
            generationConfig: { responseMimeType: 'application/json' }
        });

        const rawText = geminiExtractText(response);
        const cleaned = rawText.trim().replace(/```json|```/g, '').trim();
        const result = JSON.parse(cleaned);
        return sanitizeConclusions(result.conclusions);
    } catch (err) {
        return [];
    }
}