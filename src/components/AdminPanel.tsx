import { useCallback, useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import type { User } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { formatFaNumber } from '../lib/dates';
import type { Challenge, Chapter, Exam, Question, RecommendedTask, Subject, Topic } from '../lib/types';
import Icon from './Icon';
import MathText from './MathText';
import { parseExamFile, TEXT_TEMPLATE_SAMPLE, type ExamParseResult } from '../lib/examImport';

interface AdminPanelProps {
  user: User;
  subjects: Subject[];
  chapters: Chapter[];
  topics: Topic[];
  onBack: () => void;
  onChanged: () => void;
}

type AdminSection = 'exams' | 'questions' | 'codes' | 'challenges' | 'recommended' | 'medals';

const EXAM_PROTOCOL = `// در پایان آزمونک، نمره را این‌طور به رهنما بفرست:
window.parent.postMessage(
  { type: 'rahnama-exam-score', score: 85 },
  '*'
);`;

export default function AdminPanel({ user, subjects, chapters, topics, onBack, onChanged }: AdminPanelProps) {
  const [section, setSection] = useState<AdminSection>('exams');

  return (
    <section className="admin-page">
      <div className="page-title-row">
        <div>
          <span className="eyebrow">فقط مدیران رهنما</span>
          <h1>مدیریت</h1>
          <p>آزمونک، سؤال، چالش و برنامهٔ پیشنهادی را از همین‌جا منتشر و مدیریت کن.</p>
        </div>
        <button type="button" className="button secondary-button" onClick={onBack}>
          بازگشت به مدیریت حساب
        </button>
      </div>

      <div className="subsection-tabs admin-tabs" role="tablist" aria-label="بخش‌های مدیریت">
        {([
          ['exams', 'آزمونک‌ها'],
          ['questions', 'سؤال‌ها'],
          ['codes', 'کد مباحث'],
          ['challenges', 'چالش‌ها'],
          ['recommended', 'برنامه‌های پیشنهادی'],
          ['medals', 'مدال‌ها'],
        ] as Array<[AdminSection, string]>).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={section === id}
            className={section === id ? 'active' : ''}
            onClick={() => setSection(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {section === 'exams' && <AdminExams user={user} subjects={subjects} chapters={chapters} topics={topics} onChanged={onChanged} />}
      {section === 'questions' && (
        <AdminQuestions user={user} subjects={subjects} chapters={chapters} topics={topics} />
      )}
      {section === 'codes' && <AdminTopicCodes subjects={subjects} chapters={chapters} topics={topics} />}
      {section === 'challenges' && <AdminChallenges user={user} onChanged={onChanged} />}
      {section === 'recommended' && <AdminRecommended user={user} onChanged={onChanged} />}
      {section === 'medals' && <AdminMedals />}
    </section>
  );
}

function useAdminList<T>(table: string) {
  const [items, setItems] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!supabase) return;
    setLoading(true);
    const { data, error: loadError } = await supabase
      .from(table)
      .select('*')
      .order('created_at', { ascending: false });
    setLoading(false);
    if (loadError) {
      setError('بارگذاری فهرست انجام نشد. دوباره امتحان کن.');
      return;
    }
    setItems((data ?? []) as T[]);
  }, [table]);

  useEffect(() => {
    void load();
  }, [load]);

  return { items, loading, error, setError, load };
}

async function removeRow(table: string, id: string): Promise<boolean> {
  if (!supabase) return false;
  if (!window.confirm('از حذف این مورد مطمئنی؟ این کار برگشت‌پذیر نیست.')) return false;
  const { error } = await supabase.from(table).delete().eq('id', id);
  return !error;
}

function AdminExams({ user, subjects, chapters, topics, onChanged }: {
  user: User; subjects: Subject[]; chapters: Chapter[]; topics: Topic[]; onChanged: () => void;
}) {
  const { items: exams, loading, error, setError, load } = useAdminList<Exam>('exams');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [html, setHtml] = useState('');
  const [maxPoints, setMaxPoints] = useState('100');
  const [isActive, setIsActive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [questionCounts, setQuestionCounts] = useState<Record<string, number>>({});

  const loadCounts = useCallback(async () => {
    if (!supabase) return;
    const { data } = await supabase.from('exam_questions').select('exam_id');
    const counts: Record<string, number> = {};
    ((data ?? []) as Array<{ exam_id: string }>).forEach((row) => {
      counts[row.exam_id] = (counts[row.exam_id] ?? 0) + 1;
    });
    setQuestionCounts(counts);
  }, []);

  useEffect(() => { void loadCounts(); }, [loadCounts, exams.length]);

  useEffect(() => {
    if (!supabase) return;
    // Move expired exams' questions into the bank, then refresh the list.
    void supabase.rpc('transfer_expired_exams').then(({ data }) => {
      const moved = (data as { transferred_exams?: number } | null)?.transferred_exams ?? 0;
      if (moved > 0) { void load(); void loadCounts(); onChanged(); }
    }, () => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const resetAttempts = async (exam: Exam) => {
    if (!supabase) return;
    if (!window.confirm(`تلاش‌های همهٔ کاربران در «${exam.title}» بازنشانی شود؟ امتیازهای گرفته‌شده برگردانده نمی‌شوند.`)) return;
    const sessionResult = await supabase.from('exam_sessions').delete().eq('exam_id', exam.id);
    const attemptResult = await supabase.from('exam_attempts').delete().eq('exam_id', exam.id);
    if (sessionResult.error || attemptResult.error) {
      setError('بازنشانی تلاش‌ها انجام نشد. دوباره امتحان کن.');
      return;
    }
    setMessage('تلاش‌های این آزمونک بازنشانی شد.');
    onChanged();
  };

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setDescription('');
    setHtml('');
    setMaxPoints('100');
    setIsActive(false);
  };

  const startEdit = (exam: Exam) => {
    setEditingId(exam.id);
    setTitle(exam.title);
    setDescription(exam.description ?? '');
    setHtml(exam.html_content ?? '');
    setMaxPoints(String(exam.max_points));
    setIsActive(exam.is_active);
  };

  const readFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setHtml(await file.text());
    if (!title) setTitle(file.name.replace(/\.html?$/i, ''));
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!supabase) return;
    const points = Number(maxPoints);
    if (!title.trim() || !html.trim() || !Number.isInteger(points) || points < 1 || points > 10000) {
      setError('عنوان، محتوای آزمونک و سقف امتیاز (۱ تا ۱۰۰۰۰) را درست وارد کن.');
      return;
    }
    setBusy(true);
    setError('');
    setMessage('');
    const payload = {
      title: title.trim(),
      description: description.trim() || null,
      html_content: html,
      max_points: points,
      is_active: isActive,
    };
    const { error: saveError } = editingId
      ? await supabase.from('exams').update(payload).eq('id', editingId)
      : await supabase.from('exams').insert({ ...payload, created_by: user.id });
    setBusy(false);
    if (saveError) {
      setError('ذخیرهٔ آزمونک انجام نشد. دوباره امتحان کن.');
      return;
    }
    setMessage(editingId ? 'آزمونک به‌روزرسانی شد.' : 'آزمونک ساخته شد.');
    resetForm();
    void load();
    onChanged();
  };

  const toggleActive = async (exam: Exam) => {
    if (!supabase) return;
    const nextActive = !exam.is_active;
    const payload: { is_active: boolean; active_until?: string | null } = { is_active: nextActive };
    if (nextActive && exam.active_days) {
      // The active window counts from activation.
      payload.active_until = new Date(Date.now() + exam.active_days * 24 * 60 * 60 * 1000).toISOString();
    }
    await supabase.from('exams').update(payload).eq('id', exam.id);
    void load();
    onChanged();
  };

  const transferToBank = async (exam: Exam) => {
    if (!supabase) return;
    if (!window.confirm(`سؤال‌های «${exam.title}» همین حالا به بانک سؤال منتقل و آزمونک غیرفعال شود؟`)) return;
    const { data, error: rpcError } = await supabase.rpc('transfer_exam_to_bank', { p_exam_id: exam.id });
    if (rpcError) {
      setError('انتقال سؤال‌ها به بانک انجام نشد. دوباره امتحان کن.');
      return;
    }
    const moved = (data as { transferred_questions?: number } | null)?.transferred_questions ?? 0;
    setMessage(`${formatFaNumber(moved)} سؤال به بانک سؤال منتقل شد.`);
    void load();
    onChanged();
  };

  return (
    <div className="admin-section">
      <StructuredExamImporter
        user={user}
        subjects={subjects}
        chapters={chapters}
        topics={topics}
        onImported={() => { void load(); void loadCounts(); onChanged(); }}
      />
      <form className="surface-card admin-form" onSubmit={save}>
        <h3>{editingId ? 'ویرایش آزمونک تمرینی' : 'آزمونک تمرینی تازه (فایل HTML)'}</h3>
        <p className="soft-note">آزمونک HTML برای تمرین است و نمره را خود فایل می‌فرستد؛ برای نمره‌دهی امن سمت سرور از واردکنندهٔ بالا استفاده کن.</p>
        <label className="field-label">عنوان<input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} /></label>
        <label className="field-label">توضیح (اختیاری)<input value={description} onChange={(e) => setDescription(e.target.value)} /></label>
        <label className="field-label">
          فایل آزمونک
          <input type="file" accept=".html,.htm,text/html" onChange={(e) => void readFile(e)} />
        </label>
        <label className="field-label">
          یا محتوای آزمونک را اینجا بچسبان
          <textarea value={html} onChange={(e) => setHtml(e.target.value)} rows={6} dir="ltr" className="code-input" />
        </label>
        <div className="admin-form-row">
          <label className="field-label">سقف امتیاز<input type="number" min={1} max={10000} value={maxPoints} onChange={(e) => setMaxPoints(e.target.value)} /></label>
          <label className="admin-check">
            <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
            فعال باشد و کاربران ببینند
          </label>
        </div>
        <details className="protocol-note">
          <summary>آزمونک چطور نمره را به رهنما می‌فرستد؟</summary>
          <p>در پایان آزمونک، این کد را در فایلت بگذار و عدد نمره را جایگزین کن. نمره نباید از سقف امتیاز بیشتر باشد.</p>
          <pre dir="ltr">{EXAM_PROTOCOL}</pre>
        </details>
        {message && <div className="form-alert success-alert" role="status">{message}</div>}
        {error && <div className="form-alert error-alert" role="alert">{error}</div>}
        <div className="admin-form-actions">
          {editingId && <button type="button" className="button secondary-button" onClick={resetForm}>انصراف از ویرایش</button>}
          <button type="submit" className="button primary-button" disabled={busy}>{busy ? 'در حال ذخیره…' : 'ذخیرهٔ آزمونک'}</button>
        </div>
      </form>

      <div className="surface-card admin-list-card">
        <h3>آزمونک‌های ساخته‌شده</h3>
        {loading && exams.length === 0 ? <p className="empty-inline">در حال بارگذاری…</p>
          : exams.length === 0 ? <p className="empty-inline">هنوز آزمونکی ساخته نشده است.</p>
          : (
            <ul className="admin-list">
              {exams.map((exam) => (
                <li key={exam.id} className="admin-row">
                  <div className="admin-row-copy">
                    <strong>{exam.title}</strong>
                    <small>
                      {exam.kind === 'structured' ? 'ساخت‌یافته' : 'تمرینی HTML'}
                      {exam.kind === 'structured' && questionCounts[exam.id] !== undefined
                        ? ` · ${formatFaNumber(questionCounts[exam.id])} سؤال` : ''}
                      {' · '}{exam.is_active ? 'فعال' : 'غیرفعال'} · سقف {formatFaNumber(exam.max_points)} امتیاز
                      {exam.bank_transferred_at
                        ? ' · سؤال‌ها به بانک سؤال منتقل شده‌اند'
                        : exam.active_until
                          ? ` · فعال تا ${new Intl.DateTimeFormat('fa-IR', { timeZone: 'Asia/Tehran', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(exam.active_until))}`
                          : exam.active_days
                            ? ` · مدت فعال بودن: ${formatFaNumber(exam.active_days)} روز از فعال‌سازی`
                            : ''}
                    </small>
                  </div>
                  <button type="button" className="text-button" onClick={() => void toggleActive(exam)}>
                    {exam.is_active ? 'غیرفعال کن' : 'فعال کن'}
                  </button>
                  {exam.kind === 'html' && (
                    <button type="button" className="text-button" onClick={() => startEdit(exam)}>ویرایش</button>
                  )}
                  {exam.kind === 'structured' && !exam.bank_transferred_at && (
                    <button type="button" className="text-button" onClick={() => void transferToBank(exam)}>
                      انتقال سؤال‌ها به بانک سؤال
                    </button>
                  )}
                  {exam.kind === 'structured' && (
                    <button type="button" className="text-button" onClick={() => void resetAttempts(exam)}>
                      بازنشانی تلاش‌ها
                    </button>
                  )}
                  <button
                    type="button"
                    className="text-button danger-text"
                    onClick={async () => { if (await removeRow('exams', exam.id)) { void load(); onChanged(); } }}
                  >
                    حذف
                  </button>
                </li>
              ))}
            </ul>
          )}
      </div>
    </div>
  );
}

function StructuredExamImporter({ user, topics, onImported }: {
  user: User; subjects: Subject[]; chapters: Chapter[]; topics: Topic[]; onImported: () => void;
}) {
  const [source, setSource] = useState('');
  const [parsed, setParsed] = useState<ExamParseResult | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [duration, setDuration] = useState('60');
  const [correctPoints, setCorrectPoints] = useState('3');
  const [wrongPoints, setWrongPoints] = useState('1');
  const [activeDays, setActiveDays] = useState('7');
  const [remedial, setRemedial] = useState(true);
  const [remedialSeconds, setRemedialSeconds] = useState('120');
  const [isActive, setIsActive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const topicByCode = useMemo(
    () => new Map(topics.filter((topic) => topic.code != null).map((topic) => [topic.code as number, topic])),
    [topics],
  );
  const mappedTopics = useMemo(() => {
    if (!parsed) return [];
    const byCode = new Map<number, Topic>();
    parsed.questions.forEach((question) => {
      if (question.topicCode != null) {
        const topic = topicByCode.get(question.topicCode);
        if (topic) byCode.set(question.topicCode, topic);
      }
    });
    return Array.from(byCode.entries()).sort((a, b) => a[0] - b[0]).map(([, topic]) => topic);
  }, [parsed, topicByCode]);
  const unknownCodes = useMemo(() => {
    if (!parsed) return [];
    return Array.from(new Set(
      parsed.questions
        .map((question) => question.topicCode)
        .filter((code): code is number => code != null && !topicByCode.has(code)),
    )).sort((a, b) => a - b);
  }, [parsed, topicByCode]);
  const missingCodeCount = parsed
    ? parsed.questions.filter((question) => question.topicCode == null).length
    : 0;
  const generatedDescription = parsed && mappedTopics.length > 0
    ? `${formatFaNumber(parsed.questions.length)} سؤال از مباحث: ${mappedTopics.map((topic) => topic.title).join('، ')}`
    : '';

  const analyze = (text: string) => {
    const result = parseExamFile(text);
    setParsed(result);
    if (result.title) setTitle(result.title);
    setError('');
    setMessage('');
  };

  const readFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setSource(text);
    analyze(text);
    if (!title && !parseExamFile(text).title) {
      setTitle(file.name.replace(/\.(html?|txt)$/i, ''));
    }
  };

  const downloadSample = () => {
    const blob = new Blob([TEXT_TEMPLATE_SAMPLE], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'rahnama-exam-template.txt';
    link.click();
    URL.revokeObjectURL(url);
  };

  const importExam = async () => {
    if (!supabase || !parsed || parsed.questions.length === 0 || parsed.errors.length > 0) return;
    const durationValue = Number(duration);
    const correctValue = Number(correctPoints);
    const wrongValue = Number(wrongPoints);
    const remedialSecondsValue = Number(remedialSeconds);
    const activeDaysValue = activeDays.trim() === '' ? 0 : Number(activeDays);
    if (!title.trim()
      || !Number.isInteger(durationValue) || durationValue < 1 || durationValue > 600
      || !Number.isInteger(correctValue) || correctValue < 1 || correctValue > 100
      || !Number.isInteger(wrongValue) || wrongValue < 0 || wrongValue > 100
      || !Number.isInteger(activeDaysValue) || activeDaysValue < 0 || activeDaysValue > 3650
      || unknownCodes.length > 0
      || !Number.isInteger(remedialSecondsValue) || remedialSecondsValue < 10 || remedialSecondsValue > 3600) {
      setError('عنوان و تنظیم‌های آزمونک را درست وارد کن.');
      return;
    }
    setBusy(true);
    setError('');
    setMessage('');
    const { data: examRow, error: examError } = await supabase
      .from('exams')
      .insert({
        title: title.trim(),
        // With topic codes, the description users see is built from the real
        // bank topic titles, not from titles written inside the file.
        description: generatedDescription || description.trim() || null,
        html_content: null,
        kind: 'structured',
        duration_minutes: durationValue,
        correct_points: correctValue,
        // Admin enters the magnitude; wrong answers always count negative.
        wrong_points: -wrongValue,
        active_days: activeDaysValue > 0 ? activeDaysValue : null,
        active_until: isActive && activeDaysValue > 0
          ? new Date(Date.now() + activeDaysValue * 24 * 60 * 60 * 1000).toISOString()
          : null,
        remedial,
        remedial_seconds_per_question: remedialSecondsValue,
        max_points: parsed.questions.length * correctValue,
        is_active: isActive,
        created_by: user.id,
      })
      .select('id')
      .single();
    if (examError || !examRow) {
      setBusy(false);
      setError('ساخت آزمونک انجام نشد. دوباره امتحان کن.');
      return;
    }
    const rows = parsed.questions.map((question, index) => {
      const bankTopic = question.topicCode != null ? topicByCode.get(question.topicCode) : undefined;
      return {
      exam_id: examRow.id,
      position: index + 1,
      topic: bankTopic?.title ?? question.topic ?? null,
      topic_code: question.topicCode,
      topic_id: bankTopic?.id ?? null,
      level: question.level || null,
      statement: question.statement,
      options: question.options,
      correct_index: question.correctIndex,
      solution: question.solution || null,
      };
    });
    let failed = false;
    for (let start = 0; start < rows.length; start += 100) {
      const { error: insertError } = await supabase
        .from('exam_questions')
        .insert(rows.slice(start, start + 100));
      if (insertError) { failed = true; break; }
    }
    if (failed) {
      await supabase.from('exams').delete().eq('id', examRow.id);
      setBusy(false);
      setError('ذخیرهٔ سؤال‌ها انجام نشد و آزمونک ساخته نشد. دوباره امتحان کن.');
      return;
    }
    setBusy(false);
    setMessage(`آزمونک «${title.trim()}» با ${formatFaNumber(rows.length)} سؤال وارد شد${isActive ? ' و فعال است' : ''}.`);
    setSource('');
    setParsed(null);
    setTitle('');
    setDescription('');
    setIsActive(false);
    onImported();
  };

  return (
    <div className="surface-card admin-form">
      <h3>وارد کردن آزمونک ساخت‌یافته</h3>
      <p className="soft-note">
        فایل HTML آزمونک (همانی که فهرست QUESTIONS دارد) یا فایل متنی با قالب زیر را بارگذاری کن.
        سؤال‌ها و پاسخ‌ها خودکار خوانده می‌شوند و فرمول‌های لاتکس دست‌نخورده می‌مانند.
        برای هر سؤال کد پنج‌رقمی مبحث را در فایل بگذار (در HTML فیلد code و در فایل متنی «کد مبحث») تا سؤال با همان کد به مبحث بانک سؤال وصل شود؛
        فهرست کدها در بخش «کد مباحث» همین پنل است.
      </p>
      <label className="field-label">
        فایل آزمونک (.html یا .txt)
        <input type="file" accept=".html,.htm,.txt,text/html,text/plain" onChange={(e) => void readFile(e)} />
      </label>
      <label className="field-label">
        یا متن فایل را اینجا بچسبان
        <textarea
          value={source}
          onChange={(e) => { setSource(e.target.value); setParsed(null); }}
          rows={5}
          dir="auto"
          className="code-input"
        />
      </label>
      <div className="admin-form-actions">
        <button type="button" className="button secondary-button" disabled={!source.trim()} onClick={() => analyze(source)}>
          بررسی فایل
        </button>
        <button type="button" className="text-button" onClick={downloadSample}>
          دانلود قالب متنی نمونه
        </button>
      </div>
      <details className="protocol-note">
        <summary>قالب فایل متنی چطور است؟</summary>
        <p>
          هر سؤال یک بلوک است و بلوک‌ها با سه خط تیره جدا می‌شوند. خط «کد مبحث» کد پنج‌رقمی مبحث در بانک سؤال است.
          فرمول‌ها را با لاتکس بنویس،
          مثل <code dir="ltr">\(\int x\,dx\)</code>. پاسخ می‌تواند الف، ب، ج، د یا عدد ۱ تا ۴ باشد.
        </p>
        <pre>{TEXT_TEMPLATE_SAMPLE}</pre>
      </details>

      {parsed && (
        <div className="import-preview">
          <p>
            قالب شناسایی‌شده: {parsed.format === 'html' ? 'فایل HTML' : 'فایل متنی'}
            {' · '}{formatFaNumber(parsed.questions.length)} سؤال سالم
            {mappedTopics.length > 0 && ` · مباحث بانک سؤال: ${mappedTopics.map((topic) => `${topic.title} (${formatFaNumber(topic.code ?? 0)})`).join('، ')}`}
          </p>
          {generatedDescription && <p>توضیحی که کاربران می‌بینند: {generatedDescription}</p>}
          {unknownCodes.length > 0 && (
            <div className="form-alert error-alert" role="alert">
              کد مبحث ناشناخته: {unknownCodes.map((code) => formatFaNumber(code)).join('، ')}.
              این کدها در بانک مباحث نیستند؛ کد درست را از بخش «کد مباحث» بردار. تا اصلاح نشوند وارد کردن ممکن نیست.
            </div>
          )}
          {missingCodeCount > 0 && (
            <div className="form-alert info-alert" role="status">
              {formatFaNumber(missingCodeCount)} سؤال کد مبحث ندارد؛ این سؤال‌ها در آزمونک می‌مانند ولی بعد از پایان مدت فعال بودن به بانک سؤال منتقل نمی‌شوند.
            </div>
          )}
          {parsed.errors.length > 0 && (
            <div className="form-alert error-alert" role="alert">
              {parsed.errors.slice(0, 10).map((item) => <div key={item}>{item}</div>)}
              {parsed.errors.length > 10 && <div>و {formatFaNumber(parsed.errors.length - 10)} خطای دیگر…</div>}
              <div>تا وقتی خطاها برطرف نشوند، وارد کردن ممکن نیست.</div>
            </div>
          )}
          {parsed.questions.slice(0, 3).map((question, index) => (
            <div className="import-preview-question" key={index}>
              <strong>{formatFaNumber(index + 1)}.</strong>{' '}
              <MathText text={question.statement} />
              <small>
                پاسخ درست: {['الف', 'ب', 'ج', 'د'][question.correctIndex]}
                {question.topicCode != null && topicByCode.get(question.topicCode)
                  ? ` · ${topicByCode.get(question.topicCode)?.title} (کد ${formatFaNumber(question.topicCode)})`
                  : question.topicCode != null
                    ? ` · کد ناشناخته ${formatFaNumber(question.topicCode)}`
                    : ' · بدون کد مبحث'}
                {question.solution ? ' · راه‌حل دارد' : ' · بدون راه‌حل'}
              </small>
            </div>
          ))}
        </div>
      )}

      <label className="field-label">عنوان آزمونک<input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} /></label>
      <label className="field-label">توضیح (اختیاری)<input value={description} onChange={(e) => setDescription(e.target.value)} /></label>
      <div className="admin-form-row import-settings">
        <label className="field-label">زمان مرحلهٔ اصلی (دقیقه)<input type="number" min={1} max={600} value={duration} onChange={(e) => setDuration(e.target.value)} /></label>
        <label className="field-label">امتیاز پاسخ صحیح<input type="number" min={1} max={100} value={correctPoints} onChange={(e) => setCorrectPoints(e.target.value)} /></label>
        <label className="field-label">امتیاز پاسخ غلط (عدد مثبت وارد کن، منفی حساب می‌شود)<input type="number" inputMode="numeric" min={0} max={100} value={wrongPoints} onChange={(e) => setWrongPoints(e.target.value)} /></label>
        <label className="field-label">مدت فعال بودن (روز)<input type="number" inputMode="numeric" min={0} max={3650} value={activeDays} onChange={(e) => setActiveDays(e.target.value)} /></label>
        <label className="field-label">زمان اصلاح هر سؤال (ثانیه)<input type="number" min={10} max={3600} value={remedialSeconds} onChange={(e) => setRemedialSeconds(e.target.value)} /></label>
      </div>
      <p className="soft-note">مدت فعال بودن از لحظهٔ فعال‌سازی حساب می‌شود؛ صفر یعنی بدون پایان. بعد از تمام‌شدن این مدت، آزمونک غیرفعال و سؤال‌های کددارش خودکار به بانک سؤال یکی‌یکی منتقل می‌شوند.</p>
      <div className="admin-form-row">
        <label className="admin-check">
          <input type="checkbox" checked={remedial} onChange={(e) => setRemedial(e.target.checked)} />
          مرحلهٔ اصلاحی داشته باشد
        </label>
        <label className="admin-check">
          <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
          فعال باشد و کاربران ببینند
        </label>
      </div>
      {message && <div className="form-alert success-alert" role="status">{message}</div>}
      {error && <div className="form-alert error-alert" role="alert">{error}</div>}
      <div className="admin-form-actions">
        <button
          type="button"
          className="button primary-button"
          disabled={busy || !parsed || parsed.questions.length === 0 || parsed.errors.length > 0 || unknownCodes.length > 0}
          onClick={() => void importExam()}
        >
          {busy ? 'در حال وارد کردن…' : 'وارد کردن آزمونک'}
        </button>
      </div>
    </div>
  );
}


function AdminTopicCodes({ subjects, chapters, topics }: {
  subjects: Subject[]; chapters: Chapter[]; topics: Topic[];
}) {
  const [search, setSearch] = useState('');
  const [message, setMessage] = useState('');
  const chapterById = useMemo(() => new Map(chapters.map((chapter) => [chapter.id, chapter])), [chapters]);
  const subjectById = useMemo(() => new Map(subjects.map((subject) => [subject.id, subject])), [subjects]);

  const rows = useMemo(() => topics
    .map((topic) => {
      const chapter = chapterById.get(topic.chapter_id);
      const subject = chapter ? subjectById.get(chapter.subject_id) : undefined;
      return { topic, chapter, subject };
    })
    .sort((a, b) => (a.topic.code ?? Number.MAX_SAFE_INTEGER) - (b.topic.code ?? Number.MAX_SAFE_INTEGER)),
  [topics, chapterById, subjectById]);

  const visible = rows.filter(({ topic, chapter, subject }) => {
    const query = search.trim();
    if (!query) return true;
    return topic.title.includes(query)
      || (chapter?.title ?? '').includes(query)
      || (subject?.name ?? '').includes(query)
      || String(topic.code ?? '').includes(query);
  });

  const copyText = async (text: string, done: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setMessage(done);
    } catch {
      setMessage('کپی انجام نشد؛ کد را دستی بردار.');
    }
  };

  return (
    <div className="surface-card admin-list-card">
      <h3>کد مباحث</h3>
      <p className="soft-note">
        هر مبحث یک کد پنج‌رقمی ثابت دارد که از ۱۰۰۰۰ شروع شده و برای مباحث تازه یکی‌یکی جلو می‌رود.
        در فایل آزمونک برای هر سؤال همین کد را بگذار (در HTML فیلد code و در فایل متنی «کد مبحث») تا سایت سؤال را با کد به مبحث درست وصل کند، نه با عنوان نوشته‌شده.
      </p>
      <div className="admin-form-row">
        <label className="field-label">
          جست‌وجو
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="نام مبحث، فصل، درس یا کد…" />
        </label>
        <div className="admin-form-actions">
          <button
            type="button"
            className="button secondary-button"
            onClick={() => void copyText(
              rows.map(({ topic, chapter, subject }) => `${topic.code ?? ''}\t${subject?.name ?? ''}\t${chapter?.title ?? ''}\t${topic.title}`).join('\n'),
              'فهرست همهٔ کدها کپی شد.',
            )}
          >
            کپی همهٔ کدها
          </button>
        </div>
      </div>
      {message && <div className="form-alert success-alert" role="status">{message}</div>}
      {rows.every(({ topic }) => topic.code == null) ? (
        <p className="empty-inline">کدها هنوز ساخته نشده‌اند؛ مهاجرت کد مباحث باید اجرا شود.</p>
      ) : visible.length === 0 ? (
        <p className="empty-inline">مبحثی با این جست‌وجو پیدا نشد.</p>
      ) : (
        <ul className="admin-list">
          {visible.map(({ topic, chapter, subject }) => (
            <li key={topic.id} className="admin-row">
              <div className="admin-row-copy">
                <strong>{topic.title}</strong>
                <small>{subject?.name ?? ''}{chapter ? ` · ${chapter.title}` : ''}</small>
              </div>
              <strong dir="ltr">{topic.code ?? '—'}</strong>
              <button
                type="button"
                className="text-button"
                disabled={topic.code == null}
                onClick={() => void copyText(String(topic.code), `کد ${formatFaNumber(topic.code ?? 0)} کپی شد.`)}
              >
                کپی کد
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

interface AdminQuestionsProps {
  user: User;
  subjects: Subject[];
  chapters: Chapter[];
  topics: Topic[];
}

function AdminQuestions({ user, subjects, chapters, topics }: AdminQuestionsProps) {
  const { items: questions, loading, error, setError, load } = useAdminList<Question>('questions');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [subjectId, setSubjectId] = useState(subjects[0]?.id ?? '');
  const [topicId, setTopicId] = useState('');
  const [statement, setStatement] = useState('');
  const [options, setOptions] = useState<string[]>(['', '', '', '']);
  const [correctIndex, setCorrectIndex] = useState(0);
  const [isActive, setIsActive] = useState(true);
  const [filterTopicId, setFilterTopicId] = useState('');
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const subjectTopics = useMemo(() => {
    const chapterIds = new Set(chapters.filter((chapter) => chapter.subject_id === subjectId).map((chapter) => chapter.id));
    return topics.filter((topic) => chapterIds.has(topic.chapter_id));
  }, [chapters, topics, subjectId]);

  const topicsById = useMemo(() => new Map(topics.map((topic) => [topic.id, topic])), [topics]);

  const visible = questions.filter((question) => {
    if (filterTopicId && question.topic_id !== filterTopicId) return false;
    if (search.trim() && !question.statement.includes(search.trim())) return false;
    return true;
  });

  const resetForm = () => {
    setEditingId(null);
    setStatement('');
    setOptions(['', '', '', '']);
    setCorrectIndex(0);
    setIsActive(true);
  };

  const startEdit = (question: Question) => {
    setEditingId(question.id);
    setSubjectId(question.subject_id);
    setTopicId(question.topic_id);
    setStatement(question.statement);
    setOptions([...question.options]);
    setCorrectIndex(question.correct_index);
    setIsActive(question.is_active);
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!supabase) return;
    if (!subjectId || !topicId || !statement.trim() || options.some((option) => !option.trim())) {
      setError('درس، مبحث، صورت سؤال و هر چهار گزینه را کامل وارد کن.');
      return;
    }
    setBusy(true);
    setError('');
    setMessage('');
    const payload = {
      subject_id: subjectId,
      topic_id: topicId,
      statement: statement.trim(),
      options: options.map((option) => option.trim()),
      correct_index: correctIndex,
      is_active: isActive,
    };
    const { error: saveError } = editingId
      ? await supabase.from('questions').update(payload).eq('id', editingId)
      : await supabase.from('questions').insert({ ...payload, created_by: user.id });
    setBusy(false);
    if (saveError) {
      setError('ذخیرهٔ سؤال انجام نشد. دوباره امتحان کن.');
      return;
    }
    setMessage(editingId ? 'سؤال به‌روزرسانی شد.' : 'سؤال به بانک اضافه شد.');
    resetForm();
    void load();
  };

  return (
    <div className="admin-section">
      <form className="surface-card admin-form" onSubmit={save}>
        <h3>{editingId ? 'ویرایش سؤال' : 'سؤال تازه'}</h3>
        <div className="admin-form-row">
          <label className="field-label">
            درس
            <select value={subjectId} onChange={(e) => { setSubjectId(e.target.value); setTopicId(''); }}>
              {subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}
            </select>
          </label>
          <label className="field-label">
            مبحث
            <select value={topicId} onChange={(e) => setTopicId(e.target.value)}>
              <option value="">یک مبحث انتخاب کن…</option>
              {subjectTopics.map((topic) => <option key={topic.id} value={topic.id}>{topic.title}</option>)}
            </select>
          </label>
        </div>
        <label className="field-label">
          صورت سؤال
          <textarea value={statement} onChange={(e) => setStatement(e.target.value)} rows={3} />
        </label>
        {options.map((option, index) => (
          <div className="admin-option-row" key={index}>
            <label className="admin-check">
              <input
                type="radio"
                name="correct-option"
                checked={correctIndex === index}
                onChange={() => setCorrectIndex(index)}
              />
              گزینهٔ درست
            </label>
            <input
              value={option}
              onChange={(e) => setOptions((previous) => previous.map((item, i) => (i === index ? e.target.value : item)))}
              placeholder={`گزینهٔ ${['الف', 'ب', 'ج', 'د'][index]}`}
              aria-label={`گزینهٔ ${['الف', 'ب', 'ج', 'د'][index]}`}
            />
          </div>
        ))}
        <label className="admin-check">
          <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
          فعال باشد
        </label>
        {message && <div className="form-alert success-alert" role="status">{message}</div>}
        {error && <div className="form-alert error-alert" role="alert">{error}</div>}
        <div className="admin-form-actions">
          {editingId && <button type="button" className="button secondary-button" onClick={resetForm}>انصراف از ویرایش</button>}
          <button type="submit" className="button primary-button" disabled={busy}>{busy ? 'در حال ذخیره…' : 'ذخیرهٔ سؤال'}</button>
        </div>
      </form>

      <div className="surface-card admin-list-card">
        <h3>بانک سؤال ({formatFaNumber(questions.length)} سؤال)</h3>
        <div className="admin-form-row">
          <label className="field-label">
            پالایهٔ مبحث
            <select value={filterTopicId} onChange={(e) => setFilterTopicId(e.target.value)}>
              <option value="">همهٔ مباحث</option>
              {topics.map((topic) => <option key={topic.id} value={topic.id}>{topic.title}</option>)}
            </select>
          </label>
          <label className="field-label">
            جست‌وجو در صورت سؤال
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="جست‌وجو…" />
          </label>
        </div>
        {loading && questions.length === 0 ? <p className="empty-inline">در حال بارگذاری…</p>
          : visible.length === 0 ? <p className="empty-inline">سؤالی با این پالایه پیدا نشد.</p>
          : (
            <ul className="admin-list">
              {visible.map((question) => (
                <li key={question.id} className="admin-row">
                  <div className="admin-row-copy">
                    <strong>{question.statement}</strong>
                    <small>
                      {topicsById.get(question.topic_id)?.title ?? ''} · {question.is_active ? 'فعال' : 'غیرفعال'}
                      {' · پاسخ درست: '}{question.options[question.correct_index]}
                    </small>
                  </div>
                  <button type="button" className="text-button" onClick={() => startEdit(question)}>ویرایش</button>
                  <button
                    type="button"
                    className="text-button danger-text"
                    onClick={async () => { if (await removeRow('questions', question.id)) void load(); }}
                  >
                    حذف
                  </button>
                </li>
              ))}
            </ul>
          )}
      </div>
    </div>
  );
}

function AdminChallenges({ user, onChanged }: { user: User; onChanged: () => void }) {
  const { items, loading, error, setError, load } = useAdminList<Challenge>('challenges');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [points, setPoints] = useState('50');
  const [isActive, setIsActive] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setDescription('');
    setPoints('50');
    setIsActive(true);
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!supabase) return;
    const value = Number(points);
    if (!title.trim() || !Number.isInteger(value) || value < 1 || value > 1000) {
      setError('عنوان و امتیاز چالش (۱ تا ۱۰۰۰) را درست وارد کن.');
      return;
    }
    setBusy(true);
    setError('');
    setMessage('');
    const payload = { title: title.trim(), description: description.trim() || null, points: value, is_active: isActive };
    const { error: saveError } = editingId
      ? await supabase.from('challenges').update(payload).eq('id', editingId)
      : await supabase.from('challenges').insert({ ...payload, created_by: user.id });
    setBusy(false);
    if (saveError) {
      setError('ذخیرهٔ چالش انجام نشد. دوباره امتحان کن.');
      return;
    }
    setMessage(editingId ? 'چالش به‌روزرسانی شد.' : 'چالش منتشر شد.');
    resetForm();
    void load();
    onChanged();
  };

  return (
    <div className="admin-section">
      <form className="surface-card admin-form" onSubmit={save}>
        <h3>{editingId ? 'ویرایش چالش' : 'چالش تازه'}</h3>
        <label className="field-label">عنوان<input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} /></label>
        <label className="field-label">توضیح (اختیاری)<textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} /></label>
        <div className="admin-form-row">
          <label className="field-label">امتیاز<input type="number" min={1} max={1000} value={points} onChange={(e) => setPoints(e.target.value)} /></label>
          <label className="admin-check">
            <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
            فعال باشد
          </label>
        </div>
        {message && <div className="form-alert success-alert" role="status">{message}</div>}
        {error && <div className="form-alert error-alert" role="alert">{error}</div>}
        <div className="admin-form-actions">
          {editingId && <button type="button" className="button secondary-button" onClick={resetForm}>انصراف از ویرایش</button>}
          <button type="submit" className="button primary-button" disabled={busy}>{busy ? 'در حال ذخیره…' : 'ذخیرهٔ چالش'}</button>
        </div>
      </form>
      <div className="surface-card admin-list-card">
        <h3>چالش‌ها</h3>
        {loading && items.length === 0 ? <p className="empty-inline">در حال بارگذاری…</p>
          : items.length === 0 ? <p className="empty-inline">هنوز چالشی ساخته نشده است.</p>
          : (
            <ul className="admin-list">
              {items.map((item) => (
                <li key={item.id} className="admin-row">
                  <div className="admin-row-copy">
                    <strong>{item.title}</strong>
                    <small>{item.is_active ? 'فعال' : 'غیرفعال'} · {formatFaNumber(item.points)} امتیاز</small>
                  </div>
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => {
                      setEditingId(item.id);
                      setTitle(item.title);
                      setDescription(item.description ?? '');
                      setPoints(String(item.points));
                      setIsActive(item.is_active);
                    }}
                  >
                    ویرایش
                  </button>
                  <button
                    type="button"
                    className="text-button danger-text"
                    onClick={async () => { if (await removeRow('challenges', item.id)) { void load(); onChanged(); } }}
                  >
                    حذف
                  </button>
                </li>
              ))}
            </ul>
          )}
      </div>
    </div>
  );
}

function AdminRecommended({ user, onChanged }: { user: User; onChanged: () => void }) {
  const { items, loading, error, setError, load } = useAdminList<RecommendedTask>('recommended_tasks');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setDescription('');
    setIsActive(true);
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!supabase) return;
    if (!title.trim()) {
      setError('عنوان برنامه را وارد کن.');
      return;
    }
    setBusy(true);
    setError('');
    setMessage('');
    const payload = { title: title.trim(), description: description.trim() || null, is_active: isActive };
    const { error: saveError } = editingId
      ? await supabase.from('recommended_tasks').update(payload).eq('id', editingId)
      : await supabase.from('recommended_tasks').insert({ ...payload, created_by: user.id });
    setBusy(false);
    if (saveError) {
      setError('ذخیرهٔ برنامه انجام نشد. دوباره امتحان کن.');
      return;
    }
    setMessage(editingId ? 'برنامه به‌روزرسانی شد.' : 'برنامه منتشر شد؛ انجامش ۱۰ امتیاز دارد.');
    resetForm();
    void load();
    onChanged();
  };

  return (
    <div className="admin-section">
      <form className="surface-card admin-form" onSubmit={save}>
        <h3>{editingId ? 'ویرایش برنامهٔ پیشنهادی' : 'برنامهٔ پیشنهادی تازه'}</h3>
        <p className="soft-note">انجام هر برنامهٔ پیشنهادی دقیقاً ۱۰ امتیاز دارد.</p>
        <label className="field-label">عنوان<input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} /></label>
        <label className="field-label">توضیح (اختیاری)<textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} /></label>
        <label className="admin-check">
          <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
          فعال باشد
        </label>
        {message && <div className="form-alert success-alert" role="status">{message}</div>}
        {error && <div className="form-alert error-alert" role="alert">{error}</div>}
        <div className="admin-form-actions">
          {editingId && <button type="button" className="button secondary-button" onClick={resetForm}>انصراف از ویرایش</button>}
          <button type="submit" className="button primary-button" disabled={busy}>{busy ? 'در حال ذخیره…' : 'ذخیرهٔ برنامه'}</button>
        </div>
      </form>
      <div className="surface-card admin-list-card">
        <h3>برنامه‌های پیشنهادی</h3>
        {loading && items.length === 0 ? <p className="empty-inline">در حال بارگذاری…</p>
          : items.length === 0 ? <p className="empty-inline">هنوز برنامه‌ای ساخته نشده است.</p>
          : (
            <ul className="admin-list">
              {items.map((item) => (
                <li key={item.id} className="admin-row">
                  <div className="admin-row-copy">
                    <strong>{item.title}</strong>
                    <small>{item.is_active ? 'فعال' : 'غیرفعال'} · ۱۰ امتیاز</small>
                  </div>
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => {
                      setEditingId(item.id);
                      setTitle(item.title);
                      setDescription(item.description ?? '');
                      setIsActive(item.is_active);
                    }}
                  >
                    ویرایش
                  </button>
                  <button
                    type="button"
                    className="text-button danger-text"
                    onClick={async () => { if (await removeRow('recommended_tasks', item.id)) { void load(); onChanged(); } }}
                  >
                    حذف
                  </button>
                </li>
              ))}
            </ul>
          )}
      </div>
    </div>
  );
}

function AdminMedals() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const finalize = async () => {
    if (!supabase) return;
    setBusy(true);
    setMessage('');
    setError('');
    const { data, error: rpcError } = await supabase.rpc('finalize_medals');
    setBusy(false);
    if (rpcError) {
      setError('قطعی‌کردن مدال‌ها انجام نشد. دوباره امتحان کن.');
      return;
    }
    const awarded = (data as { awarded?: number } | null)?.awarded ?? 0;
    setMessage(
      awarded > 0
        ? `${formatFaNumber(awarded)} مدال تازه ثبت شد.`
        : 'مدال تازه‌ای برای ثبت نبود؛ همهٔ دوره‌های کامل‌شده قبلاً قطعی شده‌اند.',
    );
  };

  return (
    <div className="surface-card admin-form">
      <h3>قطعی‌کردن مدال‌ها</h3>
      <p>
        مدال روزانهٔ مصطفی برای دیروز، مدال هفتگی میرزاخانی برای هفتهٔ گذشته و مدال‌های کل
        (فیلدز، نوبل و آبل) با این دکمه بررسی و ثبت می‌شوند. این کار خودکار هم هنگام باز شدن
        چند چند و مدیریت حساب انجام می‌شود و تکرارش مدال تکراری نمی‌سازد.
      </p>
      <ul className="privacy-list">
        <li><Icon name="trophy" size={16} /> جایزه مصطفی، روزانه: حداقل امتیاز رتبه‌های اول تا سوم ۱۰۰، ۶۰ و ۴۰</li>
        <li><Icon name="trophy" size={16} /> جایزه میرزاخانی، هفتگی: حداقل ۵۰۰، ۳۰۰ و ۲۰۰</li>
        <li><Icon name="trophy" size={16} /> مدال فیلدز و جایزه نوبل، کل ریاضی و فیزیک: حداقل ۱۰۰۰، ۶۰۰ و ۴۰۰</li>
        <li><Icon name="trophy" size={16} /> جایزه آبل، امتیاز عمر: برنز ۵۰۰۰، نقره ۱۵۰۰۰، طلا ۴۰۰۰۰</li>
      </ul>
      {message && <div className="form-alert success-alert" role="status">{message}</div>}
      {error && <div className="form-alert error-alert" role="alert">{error}</div>}
      <div className="admin-form-actions">
        <button type="button" className="button primary-button" disabled={busy} onClick={() => void finalize()}>
          {busy ? 'در حال بررسی…' : 'قطعی‌کردن مدال‌ها'}
        </button>
      </div>
    </div>
  );
}
