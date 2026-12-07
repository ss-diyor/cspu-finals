import type { QuestionDraft, QuestionOption } from '../types/quiz';
import { normalizeImageUrl } from './imageUrl';

export type ImportFormat = 'md' | 'csv' | 'json';

export interface ParsedImportResult {
  questions: QuestionDraft[];
  errors: string[];
}

function makeOptionId(idx: number): string {
  return String.fromCharCode(97 + idx); // a, b, c, ...
}

function parseBool(value: unknown): boolean | null {
  if (typeof value === 'boolean') return value;
  if (typeof value !== 'string') return null;
  const v = value.trim().toLowerCase();
  if (['true', '1', 'yes', 'ha', 'да'].includes(v)) return true;
  if (['false', '0', 'no', 'yoq', "yo'q", 'нет'].includes(v)) return false;
  return null;
}

function parseTimer(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const num = Number(value);
  if (!Number.isFinite(num)) return null;
  const rounded = Math.round(num);
  if (rounded < 5 || rounded > 600) return null;
  return rounded;
}

function resolveCorrectTokens(raw: string, optionCount: number): string[] {
  const tokens = raw
    .split(/[;,|\s]+/)
    .map((t) => t.trim().toUpperCase())
    .filter(Boolean);
  const ids: string[] = [];
  for (const token of tokens) {
    if (/^[A-J]$/.test(token)) {
      const idx = token.charCodeAt(0) - 65;
      if (idx >= 0 && idx < optionCount) {
        const id = makeOptionId(idx);
        if (!ids.includes(id)) ids.push(id);
      }
    } else if (/^\d+$/.test(token)) {
      const idx = Number(token) - 1;
      if (idx >= 0 && idx < optionCount) {
        const id = makeOptionId(idx);
        if (!ids.includes(id)) ids.push(id);
      }
    }
  }
  return ids;
}

/**
 * RFC 4180 CSV parser supporting quoted fields, embedded commas, and newlines.
 */
function parseCsvRows(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    const next = clean[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(field.trim());
        field = '';
      } else if (ch === '\r' && next === '\n') {
        row.push(field.trim());
        rows.push(row);
        row = [];
        field = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        row.push(field.trim());
        rows.push(row);
        row = [];
        field = '';
      } else {
        field += ch;
      }
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    rows.push(row);
  }

  return rows.filter((r) => r.some((cell) => cell.length > 0));
}

export function parseCsvQuestions(content: string): ParsedImportResult {
  const rows = parseCsvRows(content);
  const questions: QuestionDraft[] = [];
  const errors: string[] = [];

  if (rows.length < 2) {
    return { questions: [], errors: ['CSV requires a header row and at least one question row.'] };
  }

  const headers = rows[0].map((h) => h.toLowerCase().replace(/[^a-z0-9_]/g, ''));
  const idxOf = (...names: string[]) => headers.findIndex((h) => names.includes(h));

  const promptIdx = idxOf('prompt', 'question', 'savol', 'вопрос');
  const variantIdx = idxOf('variant', 'v', 'section', 'module', 'вариант');
  const correctIdx = idxOf('correct', 'answer', 'correct_options', 'togri', 'ответ');
  const timerIdx = idxOf('time_limit_sec', 'timer', 'seconds', 'vaqt', 'время');
  const multiIdx = idxOf('allow_multiple', 'multiple', 'multi');
  const expIdx = idxOf('explanation', 'izoh', 'пояснение');
  const imgIdx = idxOf('image_url', 'image', 'rasm');
  const pointsIdx = idxOf('points', 'ball', 'баллы');

  const optionCols: number[] = [];
  const optionNames = [
    'option_a', 'option_b', 'option_c', 'option_d', 'option_e', 'option_f', 'option_g', 'option_h',
    'a', 'b', 'c', 'd', 'e', 'f', 'g', 'h',
    'option1', 'option2', 'option3', 'option4', 'option5', 'option6',
  ];
  headers.forEach((h, i) => {
    if (optionNames.includes(h)) optionCols.push(i);
  });

  if (promptIdx === -1) {
    return { questions: [], errors: ['Missing required column: "prompt" (or "question").'] };
  }
  if (optionCols.length < 2) {
    return { questions: [], errors: ['At least two option columns (option_a, option_b, ...) are required.'] };
  }
  if (correctIdx === -1) {
    return { questions: [], errors: ['Missing required column: "correct" (e.g. A or A;C).'] };
  }

  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    const lineNo = r + 1;
    const prompt = (row[promptIdx] ?? '').trim();
    if (!prompt) {
      errors.push(`Row ${lineNo}: Question prompt is empty.`);
      continue;
    }

    const options: QuestionOption[] = [];
    for (const col of optionCols) {
      const text = (row[col] ?? '').trim();
      if (text) {
        options.push({ id: makeOptionId(options.length), text });
      }
    }

    if (options.length < 2) {
      errors.push(`Row ${lineNo}: At least 2 non-empty options are required.`);
      continue;
    }

    const correctRaw = row[correctIdx] ?? '';
    const correctIds = resolveCorrectTokens(correctRaw, options.length);
    if (correctIds.length === 0) {
      errors.push(`Row ${lineNo}: Invalid or empty "correct" column ("${correctRaw}"). Use letters like A or A;C.`);
      continue;
    }

    const parsedMulti = multiIdx >= 0 ? parseBool(row[multiIdx]) : null;
    const points = pointsIdx >= 0 && Number(row[pointsIdx]) >= 1 ? Math.round(Number(row[pointsIdx])) : 1;

    questions.push({
      variant: variantIdx >= 0 && row[variantIdx] ? row[variantIdx].trim() : null,
      prompt,
      options,
      correct_option_ids: correctIds,
      allow_multiple_override: parsedMulti !== null ? parsedMulti : correctIds.length > 1 ? true : null,
      time_limit_sec: timerIdx >= 0 ? parseTimer(row[timerIdx]) : null,
      explanation: expIdx >= 0 && row[expIdx] ? row[expIdx].trim() : null,
      image_url: imgIdx >= 0 && row[imgIdx] ? normalizeImageUrl(row[imgIdx]) ?? row[imgIdx].trim() : null,
      explanation_attachment_url: null,
      explanation_attachment_name: null,
      points,
    });
  }

  return { questions, errors };
}

export function parseJsonQuestions(content: string): ParsedImportResult {
  const questions: QuestionDraft[] = [];
  const errors: string[] = [];

  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch (err) {
    return {
      questions: [],
      errors: [`Invalid JSON syntax: ${err instanceof Error ? err.message : 'Unable to parse'}`],
    };
  }

  const list = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === 'object' && Array.isArray((parsed as Record<string, unknown>).questions)
      ? ((parsed as Record<string, unknown>).questions as unknown[])
      : null;

  if (!list) {
    return {
      questions: [],
      errors: ['JSON must be an array of question objects or an object containing a "questions" array.'],
    };
  }

  list.forEach((rawItem, idx) => {
    const num = idx + 1;
    if (!rawItem || typeof rawItem !== 'object') {
      errors.push(`Item #${num}: Expected an object.`);
      return;
    }
    const item = rawItem as Record<string, unknown>;
    const prompt = String(item.prompt ?? item.question ?? '').trim();
    if (!prompt) {
      errors.push(`Item #${num}: Missing "prompt" text.`);
      return;
    }

    const rawOptions = Array.isArray(item.options) ? item.options : [];
    const options: QuestionOption[] = [];
    rawOptions.forEach((opt) => {
      if (typeof opt === 'string' && opt.trim()) {
        options.push({ id: makeOptionId(options.length), text: opt.trim() });
      } else if (opt && typeof opt === 'object') {
        const o = opt as Record<string, unknown>;
        const text = String(o.text ?? '').trim();
        if (text) {
          options.push({
            id: typeof o.id === 'string' && o.id.trim() ? o.id.trim().toLowerCase() : makeOptionId(options.length),
            text,
          });
        }
      }
    });

    if (options.length < 2) {
      errors.push(`Item #${num}: At least 2 options are required.`);
      return;
    }

    let correctIds: string[] = [];
    if (Array.isArray(item.correct_option_ids)) {
      correctIds = item.correct_option_ids
        .map((c) => String(c).trim().toLowerCase())
        .filter((id) => options.some((o) => o.id === id));
    } else if (Array.isArray(item.correct_indices)) {
      correctIds = item.correct_indices
        .map((i) => Number(i))
        .filter((i) => Number.isInteger(i) && i >= 0 && i < options.length)
        .map((i) => options[i].id);
    } else if (typeof item.correct === 'string') {
      correctIds = resolveCorrectTokens(item.correct, options.length);
    } else if (typeof item.correct === 'number' && item.correct >= 0 && item.correct < options.length) {
      correctIds = [options[item.correct].id];
    }

    correctIds = Array.from(new Set(correctIds));
    if (correctIds.length === 0) {
      errors.push(`Item #${num}: Must specify at least one valid correct option ("correct", "correct_indices", or "correct_option_ids").`);
      return;
    }

    const allowMulti = parseBool(item.allow_multiple ?? item.allow_multiple_override);
    const points = Number(item.points) >= 1 ? Math.round(Number(item.points)) : 1;

    const rawVariant = item.variant ?? item.v;
    const variant =
      typeof rawVariant === 'string' && rawVariant.trim() ? rawVariant.trim() : null;

    questions.push({
      variant,
      prompt,
      options,
      correct_option_ids: correctIds,
      allow_multiple_override: allowMulti !== null ? allowMulti : correctIds.length > 1 ? true : null,
      time_limit_sec: parseTimer(item.time_limit_sec ?? item.timer),
      explanation: typeof item.explanation === 'string' && item.explanation.trim() ? item.explanation.trim() : null,
      image_url:
        typeof item.image_url === 'string' && item.image_url.trim()
          ? normalizeImageUrl(item.image_url) ?? item.image_url.trim()
          : null,
      explanation_attachment_url:
        typeof item.explanation_attachment_url === 'string' && item.explanation_attachment_url.trim()
          ? item.explanation_attachment_url.trim()
          : null,
      explanation_attachment_name:
        typeof item.explanation_attachment_name === 'string' && item.explanation_attachment_name.trim()
          ? item.explanation_attachment_name.trim()
          : null,
      points,
    });
  });

  return { questions, errors };
}

/**
 * Parses clean academic Markdown format:
 * ## Question text (or 1. Question text / ### Question text)
 * timer: 30
 * multiple: true
 * image: https://...
 * - [x] Correct option
 * - [ ] Distractor option
 * > Explanation: Educational note shown after answering
 */
export function parseMarkdownQuestions(content: string): ParsedImportResult {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const questions: QuestionDraft[] = [];
  const errors: string[] = [];

  interface Block {
    startLine: number;
    variant: string | null;
    promptLines: string[];
    options: Array<{ text: string; correct: boolean }>;
    timer: number | null;
    multiple: boolean | null;
    points: number;
    imageUrl: string | null;
    explanationLines: string[];
  }

  let current: Block | null = null;

  const flush = () => {
    if (!current) return;
    const prompt = current.promptLines.join('\n').trim();
    if (!prompt && current.options.length === 0) {
      current = null;
      return;
    }
    if (!prompt) {
      errors.push(`Line ${current.startLine}: Missing question prompt.`);
      current = null;
      return;
    }
    if (current.options.length < 2) {
      errors.push(`Line ${current.startLine} ("${prompt.slice(0, 45)}"): At least 2 options are required.`);
      current = null;
      return;
    }
    const opts: QuestionOption[] = current.options.map((o, idx) => ({
      id: makeOptionId(idx),
      text: o.text,
    }));
    const correctIds = current.options
      .map((o, idx) => (o.correct ? makeOptionId(idx) : null))
      .filter((id): id is string => id !== null);

    if (correctIds.length === 0) {
      errors.push(`Line ${current.startLine} ("${prompt.slice(0, 45)}"): Mark at least one correct option using "- [x]".`);
      current = null;
      return;
    }

    questions.push({
      variant: current.variant,
      prompt,
      options: opts,
      correct_option_ids: correctIds,
      allow_multiple_override:
        current.multiple !== null ? current.multiple : correctIds.length > 1 ? true : null,
      time_limit_sec: current.timer,
      explanation: current.explanationLines.length > 0 ? current.explanationLines.join('\n').trim() : null,
      image_url: current.imageUrl,
      explanation_attachment_url: null,
      explanation_attachment_name: null,
      points: current.points,
    });
    current = null;
  };

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const line = rawLine.trim();
    const lineNo = i + 1;

    if (!line || line === '---') {
      continue;
    }

    // Heading starts a new question: "# ...", "## ...", "### ..."
    const headingMatch = line.match(/^#{1,4}\s+(.+)$/);
    // Or numbered question start if no active options yet or after options already collected
    const numberedMatch = line.match(/^\d+[.)]\s+(.+)$/);

    if (headingMatch || (numberedMatch && (!current || current.options.length > 0))) {
      flush();
      const text = (headingMatch ? headingMatch[1] : numberedMatch![1]).trim();
      current = {
        startLine: lineNo,
        variant: null,
        promptLines: [text],
        options: [],
        timer: null,
        multiple: null,
        points: 1,
        imageUrl: null,
        explanationLines: [],
      };
      continue;
    }

    if (!current) {
      current = {
        startLine: lineNo,
        variant: null,
        promptLines: [line],
        options: [],
        timer: null,
        multiple: null,
        points: 1,
        imageUrl: null,
        explanationLines: [],
      };
      continue;
    }

    // Checkbox option: - [x] Option or * [ ] Option
    const checkboxMatch = line.match(/^[-*]\s*\[(x|X| )\]\s+(.+)$/);
    if (checkboxMatch) {
      current.options.push({
        correct: checkboxMatch[1].toLowerCase() === 'x',
        text: checkboxMatch[2].trim(),
      });
      continue;
    }

    // Lettered option: A) Text or A. Text (trailing * marks correct)
    const letterMatch = line.match(/^([A-Ha-h])[.)]\s+(.+)$/);
    if (letterMatch) {
      let optText = letterMatch[2].trim();
      let isCorrect = false;
      if (optText.endsWith('*')) {
        isCorrect = true;
        optText = optText.slice(0, -1).trim();
      }
      current.options.push({ correct: isCorrect, text: optText });
      continue;
    }

    // Metadata lines
    const variantMatch = line.match(/^(?:variant|вариант|bo['ʻ’]?lim|module)\s*:\s*(.+)$/i);
    if (variantMatch) {
      const cleaned = variantMatch[1].trim();
      if (cleaned) current.variant = cleaned;
      continue;
    }

    const timerMatch = line.match(/^(?:timer|time|time_limit|vaqt)\s*:\s*(\d+)/i);
    if (timerMatch) {
      current.timer = parseTimer(timerMatch[1]);
      continue;
    }

    const multiMatch = line.match(/^(?:multiple|allow_multiple)\s*:\s*(.+)$/i);
    if (multiMatch) {
      current.multiple = parseBool(multiMatch[1]);
      continue;
    }

    const pointsMatch = line.match(/^(?:points|ball)\s*:\s*(\d+)/i);
    if (pointsMatch) {
      const p = Number(pointsMatch[1]);
      if (p >= 1) current.points = p;
      continue;
    }

    const imageMatch = line.match(/^(?:image|image_url|rasm)\s*:\s*(\S+)/i);
    if (imageMatch) {
      current.imageUrl = normalizeImageUrl(imageMatch[1]) ?? imageMatch[1].trim();
      continue;
    }

    const mdImageMatch = line.match(/^!\[[^\]]*\]\(\s*(https?:\/\/[^\s)]+)(?:\s+"[^"]*")?\s*\)$/i);
    if (mdImageMatch) {
      current.imageUrl = normalizeImageUrl(mdImageMatch[1]) ?? mdImageMatch[1].trim();
      continue;
    }

    // Explanation line: "> Explanation: ..." or "Explanation: ..." or "Izoh: ..." or "Пояснение: ..."
    const expMatch = line.match(/^>?\s*(?:explanation|izoh|пояснение)\s*:\s*(.*)$/i);
    if (expMatch) {
      if (expMatch[1].trim()) {
        current.explanationLines.push(expMatch[1].trim());
      }
      continue;
    }

    if (line.startsWith('>')) {
      const note = line.replace(/^>\s*/, '').trim();
      if (note) current.explanationLines.push(note);
      continue;
    }

    // Continuation of prompt if options haven't started yet
    if (current.options.length === 0) {
      current.promptLines.push(line);
    } else if (current.explanationLines.length > 0) {
      current.explanationLines.push(line);
    }
  }

  flush();
  return { questions, errors };
}

export function parseQuestionsByFormat(
  format: ImportFormat,
  content: string,
  defaultVariant?: string | null
): ParsedImportResult {
  if (!content.trim()) return { questions: [], errors: [] };
  const result =
    format === 'csv'
      ? parseCsvQuestions(content)
      : format === 'json'
        ? parseJsonQuestions(content)
        : parseMarkdownQuestions(content);

  const fallback = defaultVariant?.trim() || null;
  if (!fallback) return result;
  return {
    ...result,
    questions: result.questions.map((q) => ({
      ...q,
      variant: q.variant?.trim() ? q.variant.trim() : fallback,
    })),
  };
}

export const SAMPLE_TEMPLATES: Record<ImportFormat, { filename: string; content: string }> = {
  md: {
    filename: 'sample-questions.md',
    content: `## Which principle states that educational assessment should align directly with stated learning outcomes?
variant: I
timer: 30
- [x] Constructive alignment
- [ ] Norm-referenced distribution
- [ ] Random sampling variance
- [ ] Hawthorne effect
> Explanation: John Biggs introduced constructive alignment to ensure teaching activities and assessments match intended learning outcomes.

## Select all primary components of Bloom's Revised Taxonomy in the cognitive domain.
variant: I
timer: 45
multiple: true
- [x] Analyzing
- [x] Evaluating
- [x] Creating
- [ ] Conditioning
> Explanation: Bloom's Revised Taxonomy orders cognitive processes from Remembering and Understanding through Analyzing, Evaluating, and Creating.
`,
  },
  csv: {
    filename: 'sample-questions.csv',
    content: `variant,prompt,option_a,option_b,option_c,option_d,correct,time_limit_sec,allow_multiple,explanation
I,"Which statistical measure is least affected by extreme outliers?","Arithmetic mean","Median","Range","Standard deviation",B,30,false,"The median depends only on the middle ordered value, making it resistant to extreme outliers."
I,"Select the two foundational pillars of quantitative research validity.","Internal validity","External validity","Anecdotal narration","Informal consensus",A;B,45,true,"Internal validity establishes causal confidence, while external validity addresses generalizability."
`,
  },
  json: {
    filename: 'sample-questions.json',
    content: JSON.stringify(
      [
        {
          variant: 'I',
          prompt: 'Which memory structure operates strictly on a Last-In, First-Out (LIFO) principle?',
          options: ['Queue', 'Stack', 'Linked List', 'Hash Table'],
          correct_indices: [1],
          time_limit_sec: 25,
          explanation: 'A stack inserts and removes elements from the same top endpoint (LIFO).',
        },
        {
          variant: 'I',
          prompt: 'Select all protocols that operate at the Application Layer of the OSI model.',
          options: ['HTTP', 'DNS', 'TCP', 'SMTP'],
          correct_indices: [0, 1, 3],
          allow_multiple: true,
          time_limit_sec: 40,
          explanation: 'HTTP, DNS, and SMTP are application-layer protocols; TCP operates at the Transport Layer.',
        },
      ],
      null,
      2
    ),
  },
};
