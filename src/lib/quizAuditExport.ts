import type { QuestionDraft, Quiz } from '../types/quiz';
import { optionLetter } from './format';
import { resolveQuestionMedia } from './imageUrl';

export type QuizAuditKind =
  | 'empty_prompt'
  | 'few_options'
  | 'empty_option'
  | 'no_correct'
  | 'duplicate_prompt'
  | 'duplicate_option';

export interface QuizAuditIssue {
  questionNumber: number;
  severity: 'error' | 'warning';
  kind: QuizAuditKind;
  otherQuestionNumber?: number;
}

export interface QuizAuditReport {
  score: number;
  errors: QuizAuditIssue[];
  warnings: QuizAuditIssue[];
  missingExplanationCount: number;
}

function normalizeText(raw: string): string {
  return raw.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function auditQuizQuestions(questions: QuestionDraft[]): QuizAuditReport {
  const errors: QuizAuditIssue[] = [];
  const warnings: QuizAuditIssue[] = [];
  const seenPrompts = new Map<string, number>();
  let missingExplanationCount = 0;

  questions.forEach((q, idx) => {
    const qNum = idx + 1;
    const normPrompt = normalizeText(q.prompt || '');

    if (!normPrompt) {
      errors.push({ questionNumber: qNum, severity: 'error', kind: 'empty_prompt' });
    } else {
      const prevNum = seenPrompts.get(normPrompt);
      if (prevNum !== undefined) {
        warnings.push({
          questionNumber: qNum,
          severity: 'warning',
          kind: 'duplicate_prompt',
          otherQuestionNumber: prevNum,
        });
      } else {
        seenPrompts.set(normPrompt, qNum);
      }
    }

    const filledOptions = q.options.filter((o) => o.text.trim().length > 0);
    if (filledOptions.length < 2) {
      errors.push({ questionNumber: qNum, severity: 'error', kind: 'few_options' });
    } else if (filledOptions.length < q.options.length) {
      warnings.push({ questionNumber: qNum, severity: 'warning', kind: 'empty_option' });
    }

    const optionIds = new Set(filledOptions.map((o) => o.id));
    const validCorrect = (q.correct_option_ids ?? []).filter((cid) => optionIds.has(cid));
    if (validCorrect.length === 0) {
      errors.push({ questionNumber: qNum, severity: 'error', kind: 'no_correct' });
    }

    const optNormSet = new Set<string>();
    let hasDupOpt = false;
    for (const o of filledOptions) {
      const n = normalizeText(o.text);
      if (optNormSet.has(n)) {
        hasDupOpt = true;
        break;
      }
      optNormSet.add(n);
    }
    if (hasDupOpt) {
      warnings.push({ questionNumber: qNum, severity: 'warning', kind: 'duplicate_option' });
    }

    if (!q.explanation || q.explanation.trim().length === 0) {
      missingExplanationCount++;
    }
  });

  if (questions.length === 0) {
    return { score: 100, errors, warnings, missingExplanationCount: 0 };
  }

  const penalty = errors.length * 14 + warnings.length * 5;
  const maxWeight = Math.max(100, questions.length * 10);
  const score = Math.max(0, Math.min(100, Math.round(100 - (penalty / maxWeight) * 100)));

  return { score, errors, warnings, missingExplanationCount };
}

function slugFile(title: string): string {
  const clean = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return clean.slice(0, 40) || 'cspu-quiz';
}

function triggerDownload(content: string, filename: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportQuizAsJson(quiz: Quiz, questions: QuestionDraft[]): void {
  const payload = {
    title: quiz.title,
    subject: quiz.subject,
    description: quiz.description,
    exported_at: new Date().toISOString(),
    questions: questions.map((q) => ({
      variant: q.variant ?? null,
      prompt: q.prompt,
      options: q.options.map((o) => o.text),
      correct_indices: q.options
        .map((o, i) => ((q.correct_option_ids ?? []).includes(o.id) ? i : -1))
        .filter((i) => i >= 0),
      points: q.points ?? 1,
      explanation: q.explanation ?? null,
    })),
  };
  triggerDownload(
    JSON.stringify(payload, null, 2),
    `${slugFile(quiz.title)}.json`,
    'application/json;charset=utf-8'
  );
}

function csvCell(val: string): string {
  const s = String(val ?? '');
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function exportQuizAsCsv(quiz: Quiz, questions: QuestionDraft[]): void {
  const header = [
    'No',
    'Variant',
    'Prompt',
    'Option A',
    'Option B',
    'Option C',
    'Option D',
    'Correct',
    'Points',
    'Explanation',
  ];
  const rows = questions.map((q, idx) => {
    const correctLetters = q.options
      .map((o, oi) => ((q.correct_option_ids ?? []).includes(o.id) ? optionLetter(oi) : null))
      .filter(Boolean)
      .join(',');
    return [
      String(idx + 1),
      q.variant ?? '',
      q.prompt,
      q.options[0]?.text ?? '',
      q.options[1]?.text ?? '',
      q.options[2]?.text ?? '',
      q.options[3]?.text ?? '',
      correctLetters,
      String(q.points ?? 1),
      q.explanation ?? '',
    ]
      .map(csvCell)
      .join(',');
  });

  const bom = '\uFEFF';
  triggerDownload(
    bom + [header.join(','), ...rows].join('\r\n'),
    `${slugFile(quiz.title)}.csv`,
    'text/csv;charset=utf-8'
  );
}

export function exportQuizAsMarkdown(quiz: Quiz, questions: QuestionDraft[]): void {
  const lines: string[] = [
    `# ${quiz.title}`,
    '',
    quiz.subject ? `- **Subject:** ${quiz.subject}` : '',
    `- **Questions:** ${questions.length}`,
    '',
  ].filter((x, i) => i < 4 || x !== '');

  const answerRows: string[] = [];

  questions.forEach((q, idx) => {
    const num = idx + 1;
    const varTag = q.variant ? ` [${q.variant}]` : '';
    lines.push(`### ${num}.${varTag} ${q.prompt}`);
    lines.push('');
    const correctLetters: string[] = [];
    q.options.forEach((o, oi) => {
      const letter = optionLetter(oi);
      if ((q.correct_option_ids ?? []).includes(o.id)) correctLetters.push(letter);
      lines.push(`- **${letter})** ${o.text}`);
    });
    if (q.explanation) {
      lines.push('');
      lines.push(`> ${q.explanation}`);
    }
    lines.push('');
    answerRows.push(`| ${num} | ${correctLetters.join(', ') || '-'} | ${q.points ?? 1} |`);
  });

  lines.push('## Answer Key');
  lines.push('');
  lines.push('| # | Correct | Points |');
  lines.push('| :--- | :--- | :--- |');
  lines.push(...answerRows);
  lines.push('');

  triggerDownload(lines.join('\n'), `${slugFile(quiz.title)}.md`, 'text/markdown;charset=utf-8');
}

export interface PrintableQuestion {
  number: number;
  prompt: string;
  imageUrl: string | null;
  options: Array<{ letter: string; text: string; isCorrect: boolean }>;
  correctLetters: string[];
  points: number;
}

export interface PrintablePaperVariant {
  code: string;
  questions: PrintableQuestion[];
  totalPoints: number;
}

function seededShuffle<T>(items: T[], seedInput: number): T[] {
  const copy = [...items];
  let seed = (seedInput * 9301 + 49297) % 233280;
  for (let i = copy.length - 1; i > 0; i--) {
    seed = (seed * 9301 + 49297) % 233280;
    const j = Math.floor((seed / 233280) * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

const VARIANT_CODES = ['A', 'B', 'C', 'D'];

export function buildPrintableVariants(
  questions: QuestionDraft[],
  opts: {
    variantScope: string | null;
    copies: number;
    limit: number | null;
    shuffleQuestions: boolean;
    shuffleOptions: boolean;
    seedBase: number;
  }
): PrintablePaperVariant[] {
  const pool = opts.variantScope
    ? questions.filter((q) => (q.variant?.trim() || '') === opts.variantScope)
    : questions;

  const usable = pool.filter((q) => q.prompt.trim().length > 0);
  const copyCount = Math.max(1, Math.min(4, opts.copies));

  return Array.from({ length: copyCount }, (_, vIdx) => {
    const ordered = opts.shuffleQuestions
      ? seededShuffle(usable, opts.seedBase + (vIdx + 1) * 137)
      : [...usable];
    const sliced = opts.limit && opts.limit > 0 ? ordered.slice(0, opts.limit) : ordered;

    const mapped: PrintableQuestion[] = sliced.map((q, qIdx) => {
      const nonEmptyOpts = q.options.filter((o) => o.text.trim().length > 0);
      const optList = opts.shuffleOptions
        ? seededShuffle(nonEmptyOpts, opts.seedBase + (vIdx + 1) * 313 + qIdx * 19)
        : nonEmptyOpts;
      const correctSet = new Set(q.correct_option_ids ?? []);
      const options = optList.map((o, oi) => ({
        letter: optionLetter(oi),
        text: o.text,
        isCorrect: correctSet.has(o.id),
      }));
      const media = resolveQuestionMedia(q.prompt, q.image_url);
      return {
        number: qIdx + 1,
        prompt: media.promptText,
        imageUrl: media.imageUrl,
        options,
        correctLetters: options.filter((o) => o.isCorrect).map((o) => o.letter),
        points: q.points ?? 1,
      };
    });

    const totalPoints = mapped.reduce((acc, m) => acc + m.points, 0);
    return {
      code: VARIANT_CODES[vIdx] ?? String(vIdx + 1),
      questions: mapped,
      totalPoints,
    };
  });
}
