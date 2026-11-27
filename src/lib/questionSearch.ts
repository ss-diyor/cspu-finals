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
  variantIndex: number | null; // 1-based index within the question's variant
  exactNumberMatch: boolean;
  matchedFields: string[];
}

export function filterQuestionsByQuery(
  questions: readonly QuestionDraft[],
  rawQuery: string,
  variantFilter: string | null = null
): { matches: QuestionSearchMatch[]; exactNumber: number | null } {
  const variantCounters = new Map<string, number>();
  const variantNumbers: Array<number | null> = questions.map((q) => {
    const v = q.variant?.trim();
    if (!v) return null;
    const next = (variantCounters.get(v) ?? 0) + 1;
    variantCounters.set(v, next);
    return next;
  });

  const trimmed = rawQuery.trim();
  const matchesVariantFilter = (q: QuestionDraft) => {
    if (!variantFilter) return true;
    if (variantFilter === '__none__') return !q.variant?.trim();
    return (q.variant?.trim() ?? '') === variantFilter;
  };

  if (!trimmed) {
    const all: QuestionSearchMatch[] = [];
    for (let idx = 0; idx < questions.length; idx++) {
      if (!matchesVariantFilter(questions[idx])) continue;
      all.push({
        question: questions[idx],
        originalIndex: idx,
        variantIndex: variantNumbers[idx],
        exactNumberMatch: false,
        matchedFields: [],
      });
    }
    return { matches: all, exactNumber: null };
  }

  // Detect pure number query like "67" or "#67"
  const numOnlyMatch = trimmed.match(/^#?(\d+)$/);
  const exactNumber = numOnlyMatch ? Number(numOnlyMatch[1]) : null;

  // Detect variant-number query like "IV-13" or "II-7" or "I14"
  const varNumMatch = trimmed.match(/^([A-Za-zА-Яа-я0-9]+)[-\s]+(\d+)$/);

  const terms = normalizeSearchText(trimmed.replace(/^#/, ''))
    .split(' ')
    .filter(Boolean);

  const results: QuestionSearchMatch[] = [];

  for (let idx = 0; idx < questions.length; idx++) {
    const q = questions[idx];
    if (!matchesVariantFilter(q)) continue;

    const qNum = idx + 1;
    const vLabel = q.variant?.trim() ?? '';
    const vIdx = variantNumbers[idx];

    const isExactNum = exactNumber !== null && qNum === exactNumber;
    const isExactVarNum =
      Boolean(varNumMatch && vLabel && vIdx !== null) &&
      normalizeSearchText(vLabel) === normalizeSearchText(varNumMatch![1]) &&
      vIdx === Number(varNumMatch![2]);

    const normPrompt = normalizeSearchText(q.prompt);
    const normExp = normalizeSearchText(q.explanation ?? '');
    const normVar = normalizeSearchText(vLabel);
    const normOpts = q.options.map((o) => normalizeSearchText(o.text));
    const varCode = vLabel && vIdx ? `${normVar}-${vIdx} ${normVar}${vIdx} variant ${normVar}` : '';
    const combined = `${qNum} ${varCode} ${normVar} ${normPrompt} ${normOpts.join(' ')} ${normExp}`;

    const textMatchesAll = terms.length > 0 && terms.every((term) => combined.includes(term));

    if (!isExactNum && !isExactVarNum && !textMatchesAll) continue;

    const matchedFields: string[] = [];
    if (isExactNum || isExactVarNum) matchedFields.push('number');
    if (normVar && terms.some((term) => normVar.includes(term) || varCode.includes(term))) {
      matchedFields.push('variant');
    }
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
      variantIndex: vIdx,
      exactNumberMatch: isExactNum || isExactVarNum,
      matchedFields,
    });
  }

  if (exactNumber !== null || varNumMatch) {
    results.sort((a, b) => Number(b.exactNumberMatch) - Number(a.exactNumberMatch));
  }

  return { matches: results, exactNumber };
}
