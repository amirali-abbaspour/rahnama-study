import { useCallback, useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import type { User } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { formatFaNumber } from '../lib/dates';
import type { Challenge, Chapter, Exam, Question, RecommendedTask, Subject, Topic } from '../lib/types';
import Icon from './Icon';

interface AdminPanelProps {
  user: User;
  subjects: Subject[];
  chapters: Chapter[];
  topics: Topic[];
  onBack: () => void;
  onChanged: () => void;
}

type AdminSection = 'exams' | 'questions' | 'challenges' | 'recommended' | 'medals';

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

      {section === 'exams' && <AdminExams user={user} onChanged={onChanged} />}
      {section === 'questions' && (
        <AdminQuestions user={user} subjects={subjects} chapters={chapters} topics={topics} />
      )}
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

function AdminExams({ user, onChanged }: { user: User; onChanged: () => void }) {
  const { items: exams, loading, error, setError, load } = useAdminList<Exam>('exams');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [html, setHtml] = useState('');
  const [maxPoints, setMaxPoints] = useState('100');
  const [isActive, setIsActive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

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
    setHtml(exam.html_content);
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
    await supabase.from('exams').update({ is_active: !exam.is_active }).eq('id', exam.id);
    void load();
    onChanged();
  };

  return (
    <div className="admin-section">
      <form className="surface-card admin-form" onSubmit={save}>
        <h3>{editingId ? 'ویرایش آزمونک' : 'آزمونک تازه'}</h3>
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
                    <small>{exam.is_active ? 'فعال' : 'غیرفعال'} · سقف {formatFaNumber(exam.max_points)} امتیاز</small>
                  </div>
                  <button type="button" className="text-button" onClick={() => void toggleActive(exam)}>
                    {exam.is_active ? 'غیرفعال کن' : 'فعال کن'}
                  </button>
                  <button type="button" className="text-button" onClick={() => startEdit(exam)}>ویرایش</button>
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
