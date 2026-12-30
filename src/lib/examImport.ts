// Parsers for importing structured exams. Two formats:
//  1. An HTML exam file containing `const QUESTIONS = [ {...}, ... ]`
//     with topic / level / q / opts[4] / ans / sol fields (LaTeX kept verbatim).
//     Each question may carry its bank topic code in `code`, `topicCode` or
//     `topic_code` (number or numeric string, Persian digits accepted); the
//     site maps question -> topic by that code, never by the written title.
//  2. A plain-text template (see TEXT_TEMPLATE_SAMPLE below).
// Parsing happens in the admin's browser; questions are then stored in the
// database where correct answers stay hidden from regular users.

export interface ParsedQuestion {
  topic: string;
  // Five-digit bank topic code (10000+), when the file provides one.
  topicCode: number | null;
  level: string;
  statement: string;
  options: string[];
  correctIndex: number;
  solution: string;
}

export interface ExamParseResult {
  title: string;
  format: 'html' | 'text';
  questions: ParsedQuestion[];
  errors: string[];
}

export const TEXT_TEMPLATE_SAMPLE = `کد مبحث: 10001
مبحث: انتگرال‌گیری
سطح: ساده
سؤال: \\(\\int 2x\\,dx\\) چیست؟
الف) \\(x^2+C\\)
ب) \\(2x^2+C\\)
ج) \\(x+C\\)
د) \\(2+C\\)
پاسخ: الف
راه‌حل: پادمشتق \\(2x\\) برابر \\(x^2\\) است.
---
کد مبحث: 10002
مبحث: سری‌ها
سطح: متوسط
سؤال: سری \\(\\sum \\frac{1}{n}\\) چه وضعیتی دارد؟
الف) همگراست
ب) واگراست
ج) نوسانی است
د) مجموعش ۱ است
پاسخ: ب
راه‌حل: سری هارمونیک واگراست.`;

// Accepts 10001, "10001" and Persian/Arabic digits; anything else is null.
export function parseTopicCode(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isInteger(value) && value > 0 ? value : null;
  }
  if (typeof value === 'string') {
    const normalized = value
      .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
      .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
      .trim();
    if (/^\d+$/.test(normalized)) {
      const parsed = Number(normalized);
      return parsed > 0 ? parsed : null;
    }
  }
  return null;
}

function validate(raw: Array<Partial<ParsedQuestion>>): { questions: ParsedQuestion[]; errors: string[] } {
  const questions: ParsedQuestion[] = [];
  const errors: string[] = [];
  raw.forEach((item, index) => {
    const label = `سؤال ${index + 1}`;
    const statement = (item.statement ?? '').trim();
    const options = (item.options ?? []).map((option) => String(option ?? '').trim());
    if (!statement) errors.push(`${label}: صورت سؤال خالی است.`);
    if (options.length !== 4 || options.some((option) => !option)) {
      errors.push(`${label}: باید دقیقاً چهار گزینهٔ غیرخالی داشته باشد.`);
    }
    if (item.correctIndex === undefined || item.correctIndex < 0 || item.correctIndex > 3) {
      errors.push(`${label}: پاسخ درست مشخص نیست.`);
    }
    if (statement && options.length === 4 && options.every(Boolean)
      && item.correctIndex !== undefined && item.correctIndex >= 0 && item.correctIndex <= 3) {
      questions.push({
        topic: (item.topic ?? '').trim(),
        topicCode: item.topicCode ?? null,
        level: (item.level ?? '').trim(),
        statement,
        options,
        correctIndex: item.correctIndex,
        solution: (item.solution ?? '').trim(),
      });
    }
  });
  return { questions, errors };
}

// Balanced-bracket scan that respects string literals and escapes.
function extractArrayLiteral(source: string, start: number): string | null {
  let depth = 0;
  let inString: string | null = null;
  for (let i = start; i < source.length; i += 1) {
    const char = source[i];
    if (inString) {
      if (char === '\\') i += 1;
      else if (char === inString) inString = null;
      continue;
    }
    if (char === '"' || char === "'" || char === '`') inString = char;
    else if (char === '[' || char === '{') depth += 1;
    else if (char === ']' || char === '}') {
      depth -= 1;
      if (depth === 0) return source.slice(start, i + 1);
    }
  }
  return null;
}

function stripTags(html: string): string {
  const textarea = document.createElement('textarea');
  textarea.innerHTML = html.replace(/<[^>]*>/g, ' ');
  return textarea.value.replace(/\s+/g, ' ').trim();
}

function parseHtmlExam(source: string): ExamParseResult | null {
  const match = source.match(/(?:const|let|var)\s+QUESTIONS\s*=\s*\[/);
  if (!match || match.index === undefined) return null;
  const arrayStart = source.indexOf('[', match.index);
  const literal = extractArrayLiteral(source, arrayStart);
  if (!literal) {
    return { title: '', format: 'html', questions: [], errors: ['فهرست سؤال‌ها در پرونده کامل خوانده نشد.'] };
  }
  let data: unknown;
  try {
    data = JSON.parse(literal);
  } catch {
    return {
      title: '', format: 'html', questions: [],
      errors: ['سؤال‌های داخل پرونده قالب JSON معتبر ندارند؛ پرونده را بررسی کن.'],
    };
  }
  if (!Array.isArray(data)) {
    return { title: '', format: 'html', questions: [], errors: ['فهرست سؤال‌ها پیدا نشد.'] };
  }
  const raw = data.map((item) => {
    const q = (item ?? {}) as Record<string, unknown>;
    const answer = q.ans ?? q.answer ?? q.correct ?? q.correct_index;
    return {
      topic: String(q.topic ?? ''),
      topicCode: parseTopicCode(q.code ?? q.topicCode ?? q.topic_code),
      level: String(q.level ?? ''),
      statement: String(q.q ?? q.statement ?? q.question ?? ''),
      options: Array.isArray(q.opts) ? q.opts.map(String)
        : Array.isArray(q.options) ? q.options.map(String) : [],
      correctIndex: typeof answer === 'number' ? answer : undefined,
      solution: String(q.sol ?? q.solution ?? q.explanation ?? ''),
    } satisfies Partial<ParsedQuestion>;
  });
  const titleMatch = source.match(/<title[^>]*>([\s\S]*?)<\/title>/i)
    ?? source.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const { questions, errors } = validate(raw);
  return {
    title: titleMatch ? stripTags(titleMatch[1]) : '',
    format: 'html',
    questions,
    errors,
  };
}

const ANSWER_LETTERS: Record<string, number> = {
  'الف': 0, 'ب': 1, 'ج': 2, 'د': 3,
  a: 0, b: 1, c: 2, d: 3,
  '۱': 0, '۲': 1, '۳': 2, '۴': 3,
  '1': 0, '2': 1, '3': 2, '4': 3,
};

function parseTextExam(source: string): ExamParseResult {
  const blocks = source.split(/^\s*-{3,}\s*$/m).map((block) => block.trim()).filter(Boolean);
  const raw: Array<Partial<ParsedQuestion>> = blocks.map((block) => {
    const item: Partial<ParsedQuestion> & { options: string[] } = { options: [] };
    let current: 'statement' | 'solution' | 'option' | null = null;
    for (const line of block.split('\n')) {
      const trimmed = line.trim();
      const field = trimmed.match(/^(کد مبحث|کد|مبحث|سطح|سؤال|سوال|پاسخ|راه‌حل|راه حل|حل)\s*[:：]\s*(.*)$/);
      const option = trimmed.match(/^(الف|ب|ج|د)\s*[).．:：]\s*(.*)$/);
      if (field) {
        const [, name, value] = field;
        if (name === 'کد مبحث' || name === 'کد') { item.topicCode = parseTopicCode(value); current = null; }
        else if (name === 'مبحث') { item.topic = value; current = null; }
        else if (name === 'سطح') { item.level = value; current = null; }
        else if (name === 'سؤال' || name === 'سوال') { item.statement = value; current = 'statement'; }
        else if (name === 'پاسخ') {
          item.correctIndex = ANSWER_LETTERS[value.trim().toLowerCase()];
          current = null;
        } else { item.solution = value; current = 'solution'; }
      } else if (option) {
        item.options[ANSWER_LETTERS[option[1]]] = option[2];
        current = 'option';
      } else if (trimmed && current === 'statement') {
        item.statement = `${item.statement ?? ''}\n${trimmed}`;
      } else if (trimmed && current === 'solution') {
        item.solution = `${item.solution ?? ''}\n${trimmed}`;
      } else if (trimmed && current === 'option' && item.options.length > 0) {
        const last = item.options.length - 1;
        item.options[last] = `${item.options[last] ?? ''} ${trimmed}`;
      }
    }
    return item;
  });
  const { questions, errors } = validate(raw);
  return { title: '', format: 'text', questions, errors };
}

export function parseExamFile(source: string): ExamParseResult {
  const html = parseHtmlExam(source);
  if (html) return html;
  return parseTextExam(source);
}
