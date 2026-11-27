import type { QuestionDraft } from '../types/quiz';

function toOptionLetter(idx: number): string {
  return String.fromCharCode(65 + idx);
}

/**
 * Normalizes Russian/Uzbek/English academic text for forgiving search:
 * - lowercases
 * - folds Cyrillic ё -> е
 * - unifies Uzbek/English apostrophe variants (ʼ ʻ ' ’ `)
 */
export function normalizeSearchText(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[\u2018\u2019\u02bb\u02bc\u02b9`\u00b4]/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

export interface QuestionSearchMatch {
  question: QuestionDraft;
  originalIndex: number; // 0-based index in full bank
  exactNumberMatch: boolean;
  matchedFields: string[]; // e.g. ['number'], ['prompt'], ['option:A'], ['explanation']
}

export function filterQuestionsByQuery(
  questions: readonly QuestionDraft[],
  rawQuery: string
): { matches: QuestionSearchMatch[]; exactNumber: number | null } {
  const trimmed = rawQuery.trim();
  if (!trimmed) {
    return {
      matches: questions.map((question, originalIndex) => ({
        question,
        originalIndex,
        exactNumberMatch: false,
        matchedFields: [],
      })),
      exactNumber: null,
    };
  }

  // Detect pure number query like "67" or "#67"
  const numOnlyMatch = trimmed.match(/^#?(\d+)$/);
  const exactNumber = numOnlyMatch ? Number(numOnlyMatch[1]) : null;
  const terms = normalizeSearchText(trimmed.replace(/^#/, ''))
    .split(' ')
    .filter(Boolean);

  const results: QuestionSearchMatch[] = [];

  for (let idx = 0; idx < questions.length; idx++) {
    const q = questions[idx];
    const qNum = idx + 1;
    const isExactNum = exactNumber !== null && qNum === exactNumber;

    const normPrompt = normalizeSearchText(q.prompt);
    const normExp = normalizeSearchText(q.explanation ?? '');
    const normOpts = q.options.map((o) => normalizeSearchText(o.text));
    const combined = `${qNum} ${normPrompt} ${normOpts.join(' ')} ${normExp}`;

    const textMatchesAll = terms.length > 0 && terms.every((term) => combined.includes(term));

    if (!isExactNum && !textMatchesAll) continue;

    const matchedFields: string[] = [];
    if (isExactNum) matchedFields.push('number');
    if (terms.some((term) => normPrompt.includes(term))) matchedFields.push('prompt');
    normOpts.forEach((optText, oIdx) => {
      if (terms.some((term) => optText.includes(term))) {
        matchedFields.push(`option:${toOptionLetter(oIdx)}`);
      }
    });
    if (normExp && terms.some((term) => normExp.includes(term))) {
      matchedFields.push('explanation');
    }

    results.push({
      question: q,
      originalIndex: idx,
      exactNumberMatch: isExactNum,
      matchedFields,
    });
  }

  // Always surface exact question number match first when searching by number
  if (exactNumber !== null) {
    results.sort((a, b) => Number(b.exactNumberMatch) - Number(a.exactNumberMatch));
  }

  return { matches: results, exactNumber };
}
