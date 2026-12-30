import { useMemo, useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';
import { formatFaNumber } from '../lib/dates';
import type { Chapter, Profile, Subject, SubjectSlug, Topic } from '../lib/types';
import Icon from './Icon';

interface QuickLogFormProps {
  subjects: Subject[];
  chapters: Chapter[];
  topics: Topic[];
  profile: Profile | null;
  initialTopicId?: string;
  onSaved: () => void;
  onCancel: () => void;
}

export default function QuickLogForm({ subjects, chapters, topics, profile, initialTopicId, onSaved, onCancel }: QuickLogFormProps) {
  const savedSubject = (() => {
    try { return window.localStorage.getItem('rahnama-last-subject') as SubjectSlug | null; }
    catch { return null; }
  })();
  const initialTopic = topics.find((topic) => topic.id === initialTopicId);
  const initialChapter = initialTopic ? chapters.find((chapter) => chapter.id === initialTopic.chapter_id) : undefined;
  const initialSubject = initialChapter ? subjects.find((item) => item.id === initialChapter.subject_id) : undefined;
  const [subjectSlug, setSubjectSlug] = useState<SubjectSlug>(initialSubject?.slug ?? (savedSubject === 'math' ? 'math' : 'physics'));
  const [chapterId, setChapterId] = useState(initialChapter?.id ?? '');
  const [topicId, setTopicId] = useState(initialTopicId ?? '');
  const [questionCount, setQuestionCount] = useState('0');
  const [studyMinutes, setStudyMinutes] = useState('25');
  const [practiceMinutes, setPracticeMinutes] = useState('0');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const [pointsAwarded, setPointsAwarded] = useState(10);

  const subject = subjects.find((item) => item.slug === subjectSlug);
  const filteredChapters = useMemo(() => chapters.filter((item) => item.subject_id === subject?.id), [chapters, subject?.id]);
  const effectiveChapterId = filteredChapters.some((item) => item.id === chapterId) ? chapterId : filteredChapters[0]?.id ?? '';
  const filteredTopics = useMemo(() => topics.filter((item) => item.chapter_id === effectiveChapterId), [topics, effectiveChapterId]);
  const effectiveTopicId = filteredTopics.some((item) => item.id === topicId) ? topicId : filteredTopics[0]?.id ?? '';

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!supabase || !effectiveTopicId) return;
    const questions = Number(questionCount || 0);
    const study = Number(studyMinutes || 0);
    const practice = Number(practiceMinutes || 0);
    if (![questions, study, practice].every((value) => Number.isInteger(value) && value >= 0)) {
      setError('لطفاً فقط عدد صحیح و غیرمنفی وارد کن.');
      return;
    }
    if (questions + study + practice === 0) {
      setError('حداقل یکی از تعداد سؤال یا زمان‌ها باید بیشتر از صفر باشد.');
      return;
    }

    setBusy(true);
    setError('');
    setSuccess(false);
    const { data: logResult, error: saveError } = await supabase.rpc('log_study', {
      p_topic_id: effectiveTopicId,
      p_question_count: questions,
      p_study_minutes: study,
      p_practice_minutes: practice,
      p_daily_goal: profile?.daily_goal ?? null,
    });
    setBusy(false);
    if (saveError) {
      setError(saveError.message.includes('احراز هویت') ? 'نشستت منقضی شده؛ دوباره وارد شو.' : saveError.message);
      return;
    }
    try { window.localStorage.setItem('rahnama-last-subject', subjectSlug); } catch { /* local preference is optional */ }
    const awarded = Number((logResult as { points_added?: number } | null)?.points_added ?? 10);
    setPointsAwarded(awarded);
    setSuccess(true);
    setQuestionCount('0');
    setStudyMinutes('25');
    setPracticeMinutes('0');
    onSaved();
  };

  return (
    <section className="log-page">
      <div className="page-title-row">
        <div>
          <span className="eyebrow">ثبت کوتاه و بی‌دردسر</span>
          <h1>امروز چقدر پیشرفت کردی؟</h1>
          <p>همین چند فیلد کافی است؛ لازم نیست چیزی را کامل و بی‌نقص انجام بدهی.</p>
        </div>
        <button className="icon-button" type="button" onClick={onCancel} aria-label="بازگشت"><Icon name="close" /></button>
      </div>

      <form className="surface-card quick-log-card" onSubmit={handleSubmit}>
        <div className="form-step-heading"><span className="step-number">۱</span><div><strong>درس را انتخاب کن</strong><small>از کدام مسیر جلو رفتی؟</small></div></div>
        <div className="subject-choice">
          {(['physics', 'math'] as const).map((slug) => {
            const item = subjects.find((subjectItem) => subjectItem.slug === slug);
            if (!item) return null;
            return (
              <button type="button" key={slug} onClick={() => { setSubjectSlug(slug); setChapterId(''); setTopicId(''); }} className={`subject-choice-button ${subjectSlug === slug ? 'selected' : ''}`}>
                <span className={`subject-symbol ${slug}`}>{slug === 'physics' ? 'Φ' : '∑'}</span>
                <span>{item.name}</span>
                {subjectSlug === slug && <i className="selected-check"><Icon name="check" size={14} /></i>}
              </button>
            );
          })}
        </div>

        <div className="form-divider" />
        <div className="form-step-heading"><span className="step-number">۲</span><div><strong>مبحث را مشخص کن</strong><small>فصل و مبحثی که امروز روی آن کار کردی.</small></div></div>
        <div className="form-two-columns">
          <label className="field-label">فصل / دسته
            <select value={effectiveChapterId} onChange={(event) => { setChapterId(event.target.value); setTopicId(''); }} required>
              {filteredChapters.map((chapter) => <option value={chapter.id} key={chapter.id}>{chapter.order_index}. {chapter.title}</option>)}
            </select>
          </label>
          <label className="field-label">مبحث
            <select value={effectiveTopicId} onChange={(event) => setTopicId(event.target.value)} required>
              {filteredTopics.map((topic) => <option value={topic.id} key={topic.id}>{topic.title}</option>)}
            </select>
          </label>
        </div>

        <div className="form-divider" />
        <div className="form-step-heading"><span className="step-number">۳</span><div><strong>میزان فعالیت</strong><small>زمان مطالعه و حل تمرین جداگانه ثبت می‌شوند.</small></div></div>
        <div className="form-three-columns">
          <label className="field-label"><span className="field-with-icon"><Icon name="target" size={16} /> تعداد سؤال</span>
            <div className="number-input-wrap"><input type="number" min="0" max="10000" step="1" inputMode="numeric" value={questionCount} onChange={(event) => setQuestionCount(event.target.value)} /><span>سؤال</span></div>
          </label>
          <label className="field-label"><span className="field-with-icon"><Icon name="book" size={16} /> زمان مطالعه</span>
            <div className="number-input-wrap"><input type="number" min="0" max="1440" step="1" inputMode="numeric" value={studyMinutes} onChange={(event) => setStudyMinutes(event.target.value)} /><span>دقیقه</span></div>
          </label>
          <label className="field-label"><span className="field-with-icon"><Icon name="clock" size={16} /> زمان حل تمرین</span>
            <div className="number-input-wrap"><input type="number" min="0" max="1440" step="1" inputMode="numeric" value={practiceMinutes} onChange={(event) => setPracticeMinutes(event.target.value)} /><span>دقیقه</span></div>
          </label>
        </div>

        {error && <div className="form-alert error-alert" role="alert">{error}</div>}
        {success && <div className="form-alert success-alert" role="status"><Icon name="sparkles" size={17} /> ثبت شد؛ {formatFaNumber(pointsAwarded)} امتیاز به مسیرت اضافه شد. همین قدم هم ارزشمند است.</div>}
        <div className="log-form-footer">
          <p><Icon name="lock" size={15} /> این ثبت فقط در حساب خودت ذخیره می‌شود.</p>
          <button className="button primary-button" type="submit" disabled={busy || !effectiveTopicId}>
            {busy ? 'در حال ثبت…' : 'ثبت مطالعه'} <Icon name="check" size={18} />
          </button>
        </div>
      </form>
    </section>
  );
}
