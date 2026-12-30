import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { formatFaNumber } from '../lib/dates';
import type { Chapter, Exam, ExamAttempt, ExamSessionSummary, RandomQuestion, Subject, SubmitAnswerResult, Topic } from '../lib/types';
import Icon from './Icon';
import MathText from './MathText';
import StructuredExam from './StructuredExam';
import DuelPanel from './DuelPanel';
import { MistakeReview } from './MistakeNotebook';

export type ExamsSubsection = 'exam' | 'onebyone' | 'duel' | 'mistakes';

interface ExamsPageProps {
  user: User;
  subjects: Subject[];
  chapters: Chapter[];
  topics: Topic[];
  subsection: ExamsSubsection;
  onSubsectionChange: (subsection: ExamsSubsection) => void;
  selectedTopicId: string | null;
  onPointsChanged: () => void;
}

export default function ExamsPage({
  user, subjects, chapters, topics, subsection, onSubsectionChange, selectedTopicId, onPointsChanged,
}: ExamsPageProps) {
  const [active, setActive] = useState<ExamsSubsection>(subsection);

  useEffect(() => {
    setActive(subsection);
  }, [subsection]);

  const choose = (next: ExamsSubsection) => {
    setActive(next);
    onSubsectionChange(next);
  };

  return (
    <section className="exams-page">
      <div className="page-title-row">
        <div>
          <span className="eyebrow">سنجش و تمرین</span>
          <h1>آزمونک‌ها</h1>
          <p>آزمونک‌های تعاملی و سؤال‌های یکی‌یکی؛ هر موفقیت، امتیازش را به حسابت می‌آورد.</p>
        </div>
      </div>

      <div className="subsection-tabs" role="tablist" aria-label="بخش‌های آزمونک‌ها">
        <button type="button" role="tab" aria-selected={active === 'exam'} className={active === 'exam' ? 'active' : ''} onClick={() => choose('exam')}>
          <Icon name="target" size={17} /> آزمونک
        </button>
        <button type="button" role="tab" aria-selected={active === 'onebyone'} className={active === 'onebyone' ? 'active' : ''} onClick={() => choose('onebyone')}>
          <Icon name="puzzle" size={17} /> یکی یکی
        </button>
        <button type="button" role="tab" aria-selected={active === 'duel'} className={active === 'duel' ? 'active' : ''} onClick={() => choose('duel')}>
          <Icon name="flame" size={17} /> هم‌آورد
        </button>
        <button type="button" role="tab" aria-selected={active === 'mistakes'} className={active === 'mistakes' ? 'active' : ''} onClick={() => choose('mistakes')}>
          <Icon name="book" size={17} /> دفتر اشتباه‌ها
        </button>
      </div>

      {active === 'exam' ? (
        <ExamList user={user} onPointsChanged={onPointsChanged} />
      ) : active === 'duel' ? (
        <DuelPanel user={user} subjects={subjects} chapters={chapters} topics={topics} onPointsChanged={onPointsChanged} />
      ) : active === 'mistakes' ? (
        <MistakeReview onPointsChanged={onPointsChanged} />
      ) : (
        <OneByOne
          subjects={subjects}
          chapters={chapters}
          topics={topics}
          selectedTopicId={selectedTopicId}
          onPointsChanged={onPointsChanged}
        />
      )}
    </section>
  );
}

function ExamList({ user, onPointsChanged }: { user: User; onPointsChanged: () => void }) {
  const [exams, setExams] = useState<Exam[]>([]);
  const [attempts, setAttempts] = useState<ExamAttempt[]>([]);
  const [sessions, setSessions] = useState<ExamSessionSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [openExamId, setOpenExamId] = useState<string | null>(null);
  const [result, setResult] = useState<string>('');
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const submittingRef = useRef(false);

  const load = useCallback(async () => {
    if (!supabase) return;
    setLoading(true);
    setError('');
    // Expired exams move their questions into the bank and deactivate first.
    await supabase.rpc('transfer_expired_exams').then(() => undefined, () => undefined);
    const [examResult, attemptResult, sessionResult] = await Promise.all([
      supabase.from('exams').select('*').eq('is_active', true).order('created_at', { ascending: false }),
      supabase.from('exam_attempts').select('*').eq('user_id', user.id),
      supabase.from('exam_sessions').select('exam_id, phase, final_score, points_awarded').eq('user_id', user.id),
    ]);
    setLoading(false);
    if (examResult.error) {
      setError('بارگذاری آزمونک‌ها انجام نشد. دوباره امتحان کن.');
      return;
    }
    setExams((examResult.data ?? []) as Exam[]);
    setAttempts((attemptResult.data ?? []) as ExamAttempt[]);
    setSessions((sessionResult.data ?? []) as ExamSessionSummary[]);
  }, [user.id]);

  useEffect(() => {
    void load();
  }, [load]);

  const openExam = exams.find((exam) => exam.id === openExamId) ?? null;
  const attemptByExam = useMemo(
    () => new Map(attempts.map((attempt) => [attempt.exam_id, attempt])),
    [attempts],
  );
  const sessionByExam = useMemo(
    () => new Map(sessions.map((session) => [session.exam_id, session])),
    [sessions],
  );

  useEffect(() => {
    if (!openExam || openExam.kind !== 'html') return;
    const onMessage = async (event: MessageEvent) => {
      if (!iframeRef.current || event.source !== iframeRef.current.contentWindow) return;
      const data = event.data as { type?: unknown; score?: unknown } | null;
      if (!data || data.type !== 'rahnama-exam-score' || typeof data.score !== 'number') return;
      if (!supabase || submittingRef.current) return;
      submittingRef.current = true;
      const score = Math.round(data.score);
      const { data: rpcData, error: rpcError } = await supabase.rpc('submit_exam_score', {
        p_exam_id: openExam.id,
        p_score: score,
      });
      submittingRef.current = false;
      if (rpcError) {
        setResult('ثبت نمره انجام نشد. دوباره امتحان کن.');
        return;
      }
      const awarded = (rpcData as { points_awarded?: number } | null)?.points_awarded ?? 0;
      setResult(
        awarded > 0
          ? `آفرین! نمره‌ات ثبت شد و ${formatFaNumber(awarded)} امتیاز به حسابت اضافه شد.`
          : 'نمره‌ات ثبت شد. برای امتیاز بیشتر، رکورد قبلی‌ات را بشکن!',
      );
      onPointsChanged();
      void load();
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [openExam, load, onPointsChanged]);

  if (loading && exams.length === 0) {
    return <div className="surface-card"><p className="empty-inline">در حال بارگذاری آزمونک‌ها…</p></div>;
  }

  return (
    <div className="exam-section">
      {error && <div className="form-alert error-alert" role="alert">{error}</div>}
      {exams.length === 0 ? (
        <div className="surface-card coming-soon-card">
          <div className="empty-illustration"><Icon name="target" size={30} /></div>
          <h3>هنوز آزمونکی فعال نشده است</h3>
          <p>مدیران رهنما آزمونک‌ها را همین‌جا منتشر می‌کنند؛ وقتی آزمونکی فعال شد، بالای همین بخش یک نقطهٔ قرمز می‌بینی.</p>
        </div>
      ) : (
        <div className="exam-list">
          {exams.map((exam) => {
            const attempt = attemptByExam.get(exam.id);
            const session = sessionByExam.get(exam.id);
            const structured = exam.kind === 'structured';
            const started = structured ? Boolean(session) : Boolean(attempt);
            const finished = structured ? session?.phase === 'finished' : Boolean(attempt);
            const isOpen = openExamId === exam.id;
            return (
              <article className="surface-card exam-card" key={exam.id}>
                <div className="exam-card-head">
                  <div>
                    <h3>{exam.title}</h3>
                    {exam.description && <p>{exam.description}</p>}
                    <small>
                      سقف امتیاز: {formatFaNumber(exam.max_points)}
                      {structured && session?.phase === 'finished'
                        ? ` · نمرهٔ نهایی تو: ${formatFaNumber(session.final_score ?? 0)} از ${formatFaNumber(exam.max_points)}`
                        : structured && session
                          ? ' · آزمونک تو در جریان است'
                          : !structured && attempt
                            ? ` · بهترین نمرهٔ تو: ${formatFaNumber(attempt.score)} از ${formatFaNumber(exam.max_points)}`
                            : ' · هنوز شرکت نکرده‌ای'}
                    </small>
                  </div>
                  {!started && <span className="new-exam-badge">جدید</span>}
                  <button
                    type="button"
                    className="button primary-button"
                    onClick={() => {
                      setResult('');
                      setOpenExamId(isOpen ? null : exam.id);
                    }}
                  >
                    {isOpen ? 'بستن آزمونک' : finished ? (structured ? 'مشاهدهٔ کارنامه' : 'تلاش دوباره') : started ? 'ادامهٔ آزمونک' : 'شروع آزمونک'}
                  </button>
                </div>
                {isOpen && structured && (
                  <div className="exam-runner">
                    <StructuredExam
                      exam={exam}
                      onPointsChanged={onPointsChanged}
                      onFinished={() => void load()}
                    />
                  </div>
                )}
                {isOpen && !structured && (
                  <div className="exam-runner">
                    <iframe
                      ref={iframeRef}
                      title={exam.title}
                      sandbox="allow-scripts"
                      srcDoc={exam.html_content ?? ''}
                      className="exam-frame"
                    />
                    {result && <div className="form-alert success-alert" role="status">{result}</div>}
                    <p className="soft-note">نمره در پایان آزمونک به‌صورت خودکار ثبت می‌شود؛ فقط بهبود رکوردت امتیاز تازه می‌آورد.</p>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

interface OneByOneProps {
  subjects: Subject[];
  chapters: Chapter[];
  topics: Topic[];
  selectedTopicId: string | null;
  onPointsChanged: () => void;
}

function OneByOne({ subjects, chapters, topics, selectedTopicId, onPointsChanged }: OneByOneProps) {
  const initialTopic = topics.find((topic) => topic.id === selectedTopicId) ?? null;
  const initialChapter = initialTopic ? chapters.find((chapter) => chapter.id === initialTopic.chapter_id) : null;
  const [subjectId, setSubjectId] = useState<string>(initialChapter?.subject_id ?? subjects[0]?.id ?? '');
  const [topicId, setTopicId] = useState<string>(initialTopic?.id ?? '');
  const [question, setQuestion] = useState<RandomQuestion | null>(null);
  const [choice, setChoice] = useState<number | null>(null);
  const [correctIndex, setCorrectIndex] = useState<number | null>(null);
  const [feedback, setFeedback] = useState('');
  const [loading, setLoading] = useState(false);
  const [empty, setEmpty] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!selectedTopicId) return;
    const topic = topics.find((item) => item.id === selectedTopicId);
    const chapter = topic ? chapters.find((item) => item.id === topic.chapter_id) : null;
    if (topic && chapter) {
      setSubjectId(chapter.subject_id);
      setTopicId(topic.id);
    }
  }, [selectedTopicId, topics, chapters]);

  const subjectTopics = useMemo(() => {
    const chapterIds = new Set(chapters.filter((chapter) => chapter.subject_id === subjectId).map((chapter) => chapter.id));
    return topics.filter((topic) => chapterIds.has(topic.chapter_id));
  }, [chapters, topics, subjectId]);

  const fetchQuestion = useCallback(async (forTopicId: string) => {
    if (!supabase || !forTopicId) return;
    setLoading(true);
    setError('');
    setFeedback('');
    setChoice(null);
    setCorrectIndex(null);
    const { data, error: rpcError } = await supabase.rpc('get_random_question', { p_topic_id: forTopicId });
    setLoading(false);
    if (rpcError) {
      setError('بارگذاری سؤال انجام نشد. دوباره امتحان کن.');
      setQuestion(null);
      return;
    }
    const rows = (data ?? []) as RandomQuestion[];
    if (rows.length === 0) {
      setQuestion(null);
      setEmpty(true);
      return;
    }
    setEmpty(false);
    setQuestion(rows[0]);
  }, []);

  useEffect(() => {
    if (topicId) void fetchQuestion(topicId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [topicId]);

  const answer = async (index: number) => {
    if (!supabase || !question || choice !== null) return;
    setChoice(index);
    const { data, error: rpcError } = await supabase.rpc('submit_answer', {
      p_question_id: question.id,
      p_choice: index,
    });
    if (rpcError) {
      setError('ثبت پاسخ انجام نشد. دوباره امتحان کن.');
      setChoice(null);
      return;
    }
    const result = data as SubmitAnswerResult;
    setCorrectIndex(result.correct_index);
    if (result.correct) {
      setFeedback(
        result.mistake_resolved
          ? `درست گفتی و اشتباه قبلی را جبران کردی! ${formatFaNumber(result.points_awarded)} امتیاز گرفتی. 🎉`
          : result.points_awarded > 0
            ? 'درست گفتی! یک امتیاز گرفتی. 🎉'
            : 'درست گفتی! امتیاز این سؤال را قبلاً گرفته بودی.',
      );
      if (result.points_awarded > 0) onPointsChanged();
    } else {
      setFeedback('این گزینه درست نبود؛ گزینهٔ درست را ببین. این سؤال وارد دفتر اشتباه‌هایت شد؛ فردا اولین مرور ابینگهاوسش می‌رسد.');
    }
  };

  return (
    <div className="surface-card onebyone-card">
      <div className="onebyone-selectors">
        <label className="field-label">
          درس
          <select
            value={subjectId}
            onChange={(event) => {
              setSubjectId(event.target.value);
              setTopicId('');
              setQuestion(null);
              setEmpty(false);
            }}
          >
            {subjects.map((subject) => (
              <option key={subject.id} value={subject.id}>{subject.name}</option>
            ))}
          </select>
        </label>
        <label className="field-label">
          مبحث
          <select value={topicId} onChange={(event) => setTopicId(event.target.value)}>
            <option value="">یک مبحث انتخاب کن…</option>
            {subjectTopics.map((topic) => (
              <option key={topic.id} value={topic.id}>{topic.title}</option>
            ))}
          </select>
        </label>
      </div>

      {error && <div className="form-alert error-alert" role="alert">{error}</div>}

      {!topicId ? (
        <p className="empty-inline">درس و مبحث را انتخاب کن تا سؤال‌ها یکی‌یکی بیایند. هر پاسخ درست یک امتیاز دارد و محدودیت زمانی نداری.</p>
      ) : loading ? (
        <p className="empty-inline">در حال آوردن سؤال…</p>
      ) : empty ? (
        <div className="leaderboard-empty">
          <div className="empty-illustration"><Icon name="puzzle" size={30} /></div>
          <strong>هنوز سؤالی برای این مبحث ثبت نشده است</strong>
          <p>مدیران رهنما بانک سؤال هر مبحث را به‌تدریج کامل می‌کنند.</p>
        </div>
      ) : question ? (
        <div className="question-box">
          <p className="question-statement"><MathText text={question.statement} /></p>
          <div className="question-options">
            {question.options.map((option, index) => {
              let className = 'question-option';
              if (choice !== null && correctIndex !== null) {
                if (index === correctIndex) className += ' is-correct';
                else if (index === choice) className += ' is-wrong';
              }
              return (
                <button
                  key={index}
                  type="button"
                  className={className}
                  disabled={choice !== null}
                  onClick={() => void answer(index)}
                >
                  <span className="option-letter">{['الف', 'ب', 'ج', 'د'][index]}</span>
                  <MathText text={option} />
                </button>
              );
            })}
          </div>
          {feedback && <div className="form-alert info-alert" role="status">{feedback}</div>}
          {choice !== null && (
            <button type="button" className="button primary-button one-more-button" onClick={() => void fetchQuestion(topicId)}>
              یکی دیگه!
            </button>
          )}
        </div>
      ) : null}
    </div>
  );
}
