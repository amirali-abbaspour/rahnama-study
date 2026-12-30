import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import { formatFaNumber } from '../lib/dates';
import type {
  Exam, ExamSolution, StartExamResult, StructuredQuestion, SubmitExamResult,
} from '../lib/types';
import MathText from './MathText';

const LETTERS = ['الف', 'ب', 'ج', 'د'];

type Stage =
  | 'intro' | 'loading' | 'main' | 'main-result' | 'remedial' | 'final' | 'solutions';

interface StructuredExamProps {
  exam: Exam;
  onPointsChanged: () => void;
  onFinished: () => void;
}

export default function StructuredExam({ exam, onPointsChanged, onFinished }: StructuredExamProps) {
  const [stage, setStage] = useState<Stage>('intro');
  const [session, setSession] = useState<StartExamResult | null>(null);
  const [mainResult, setMainResult] = useState<SubmitExamResult | null>(null);
  const [finalResult, setFinalResult] = useState<SubmitExamResult | null>(null);
  const [solutions, setSolutions] = useState<ExamSolution[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const questionCount = exam.correct_points > 0
    ? Math.round(exam.max_points / exam.correct_points)
    : null;

  const start = useCallback(async () => {
    if (!supabase) return;
    setBusy(true);
    setError('');
    setStage('loading');
    const { data, error: rpcError } = await supabase.rpc('start_exam', { p_exam_id: exam.id });
    setBusy(false);
    if (rpcError || !data) {
      setError('شروع آزمونک انجام نشد. دوباره امتحان کن.');
      setStage('intro');
      return;
    }
    const result = data as StartExamResult;
    setSession(result);
    if (result.phase === 'finished') setStage('final');
    else if (result.phase === 'remedial') setStage('remedial');
    else setStage('main');
  }, [exam.id]);

  const submitMain = async (answers: Record<number, number>) => {
    if (!supabase || busy) return;
    setBusy(true);
    setError('');
    const { data, error: rpcError } = await supabase.rpc('submit_main_answers', {
      p_exam_id: exam.id,
      p_answers: answers,
    });
    setBusy(false);
    if (rpcError || !data) {
      setError('ثبت پاسخ‌ها انجام نشد. اتصال را بررسی کن و دوباره امتحان کن.');
      return;
    }
    const result = data as SubmitExamResult;
    setMainResult(result);
    if (result.phase === 'finished') {
      setFinalResult(result);
      setStage('final');
      if ((result.points_awarded ?? 0) > 0) onPointsChanged();
      onFinished();
    } else {
      setStage('main-result');
    }
  };

  const submitRemedial = async (answers: Record<number, number>) => {
    if (!supabase || busy) return;
    setBusy(true);
    setError('');
    const { data, error: rpcError } = await supabase.rpc('submit_remedial_answers', {
      p_exam_id: exam.id,
      p_answers: answers,
    });
    setBusy(false);
    if (rpcError || !data) {
      setError('ثبت پاسخ‌های اصلاحی انجام نشد. اتصال را بررسی کن و دوباره امتحان کن.');
      return;
    }
    const result = data as SubmitExamResult;
    setFinalResult(result);
    setStage('final');
    if ((result.points_awarded ?? 0) > 0) onPointsChanged();
    onFinished();
  };

  const loadSolutions = async () => {
    if (!supabase) return;
    setBusy(true);
    setError('');
    const { data, error: rpcError } = await supabase.rpc('get_exam_solutions', { p_exam_id: exam.id });
    setBusy(false);
    if (rpcError || !data) {
      setError('بارگذاری پاسخ‌نامه انجام نشد. دوباره امتحان کن.');
      return;
    }
    setSolutions(data as ExamSolution[]);
    setStage('solutions');
  };

  const remedialQuestions = session
    ? session.questions.filter((question) =>
        (mainResult?.remedial_positions ?? session.remedial_positions).includes(question.position))
    : [];
  const remedialDeadline = mainResult?.remedial_deadline ?? session?.remedial_deadline ?? null;

  return (
    <div className="structured-exam">
      {error && <div className="form-alert error-alert" role="alert">{error}</div>}

      {stage === 'intro' && (
        <div className="structured-intro">
          <div className="exam-meta-pills">
            {questionCount !== null && <span>{formatFaNumber(questionCount)} سؤال چهارگزینه‌ای</span>}
            <span>{formatFaNumber(exam.duration_minutes)} دقیقه</span>
            <span>{formatFaNumber(exam.correct_points)}+ صحیح</span>
            <span>{formatFaNumber(exam.wrong_points)} غلط</span>
            <span>۰ بی‌پاسخ</span>
            {exam.remedial && <span>مرحلهٔ اصلاحی دارد</span>}
          </div>
          <p>
            سؤال‌ها با ترتیب تصادفی می‌آیند و پس از رفتن به سؤال بعدی، بازگشت ممکن نیست.
            {exam.remedial
              ? ' بعد از مرحلهٔ اصلی، سؤال‌های غلط و نزده یک بار دیگر برای یادگیری و اصلاح نمایش داده می‌شوند و نمرهٔ نهایی از همان مرحله حساب می‌شود.'
              : ''}
          </p>
          <p className="soft-note">
            هر کاربر برای این آزمونک یک تلاش دارد؛ تلاش دوباره فقط با بازنشانی مدیر ممکن است.
            نمره سمت سرور حساب می‌شود و پاسخ‌های درست تا پایان آزمون نمایش داده نمی‌شوند.
          </p>
          <button type="button" className="button primary-button" disabled={busy} onClick={() => void start()}>
            شروع آزمونک
          </button>
        </div>
      )}

      {stage === 'loading' && <p className="empty-inline">در حال آماده‌کردن سؤال‌ها…</p>}

      {stage === 'main' && session && (
        <QuestionRunner
          key="main"
          questions={session.questions}
          deadline={session.main_deadline}
          busy={busy}
          submitLabel="پایان مرحلهٔ اصلی"
          onSubmit={(answers) => void submitMain(answers)}
        />
      )}

      {stage === 'main-result' && mainResult && (
        <div className="structured-result">
          <h4>نتیجهٔ مرحلهٔ اصلی</h4>
          <ResultStats result={mainResult} score={mainResult.main_score ?? mainResult.score} maxPoints={exam.max_points} />
          <TopicReport result={mainResult} />
          <p>
            {formatFaNumber((mainResult.remedial_positions ?? []).length)} سؤال غلط یا نزده داری.
            در مرحلهٔ اصلاحی فقط همین سؤال‌ها دوباره می‌آیند؛ برای هر سؤال
            {' '}{formatFaNumber(Math.round(exam.remedial_seconds_per_question / 60 * 10) / 10)} دقیقه وقت داری.
          </p>
          {(mainResult.mistakes_recorded ?? 0) > 0 && (
            <p className="soft-note">
              سؤال‌های غلط و نزده در دفتر اشتباه‌ها ثبت شد
              ({formatFaNumber(mainResult.mistakes_recorded ?? 0)} سؤال)؛
              هرکدام را در مرحلهٔ اصلاحی درست کنی از دفتر حذف می‌شود.
            </p>
          )}
          <button type="button" className="button primary-button" onClick={() => setStage('remedial')}>
            ادامه برای یادگیری و اصلاح پاسخ‌ها
          </button>
        </div>
      )}

      {stage === 'remedial' && session && (
        <QuestionRunner
          key="remedial"
          questions={remedialQuestions}
          deadline={remedialDeadline}
          busy={busy}
          remedial
          submitLabel="پایان آزمون اصلاحی"
          onSubmit={(answers) => void submitRemedial(answers)}
        />
      )}

      {stage === 'final' && (
        <div className="structured-result">
          <h4>کارنامهٔ نهایی</h4>
          {finalResult ? (
            <>
              <ResultStats
                result={finalResult}
                score={finalResult.final_score ?? finalResult.score}
                maxPoints={exam.max_points}
              />
              <TopicReport result={finalResult} />
              {(finalResult.mistakes_recorded ?? 0) > 0 && (
                <p className="soft-note">
                  سؤال‌های غلط و نزده در دفتر اشتباه‌ها ثبت شد
                  ({formatFaNumber(finalResult.mistakes_recorded ?? 0)} سؤال)؛
                  فردا اولین مرور ابینگهاوسشان می‌رسد و بعد با فاصله‌های ۳، ۷، ۱۴ و ۳۰ روز ادامه پیدا می‌کند.
                </p>
              )}
              {(finalResult.points_awarded ?? 0) > 0 ? (
                <div className="form-alert success-alert" role="status">
                  {formatFaNumber(finalResult.points_awarded ?? 0)} امتیاز به حسابت اضافه شد.
                </div>
              ) : (
                <p className="soft-note">امتیاز این آزمونک قبلاً به حسابت اضافه شده بود یا نمره‌ات امتیازی نداشت.</p>
              )}
            </>
          ) : session ? (
            <>
              <p className="structured-final-score">
                نمرهٔ نهایی تو: <strong>{formatFaNumber(session.final_score ?? 0)}</strong>
                {' '}از {formatFaNumber(exam.max_points)}
              </p>
              <p className="soft-note">
                امتیاز گرفته‌شده از این آزمونک: {formatFaNumber(session.points_awarded)}
              </p>
            </>
          ) : null}
          <button type="button" className="button secondary-button" disabled={busy} onClick={() => void loadSolutions()}>
            مشاهدهٔ پاسخ‌نامهٔ تشریحی
          </button>
        </div>
      )}

      {stage === 'solutions' && solutions && (
        <SolutionsViewer solutions={solutions} onBack={() => setStage('final')} />
      )}
    </div>
  );
}

function ResultStats({ result, score, maxPoints }: { result: SubmitExamResult; score: number; maxPoints: number }) {
  return (
    <>
      <p className="structured-final-score">
        امتیاز: <strong>{formatFaNumber(score)}</strong> از {formatFaNumber(maxPoints)}
      </p>
      <div className="exam-stats">
        <div><b>{formatFaNumber(result.correct)}</b><span>پاسخ صحیح</span></div>
        <div><b>{formatFaNumber(result.wrong)}</b><span>پاسخ غلط</span></div>
        <div><b>{formatFaNumber(result.blank)}</b><span>بی‌پاسخ</span></div>
      </div>
    </>
  );
}

function TopicReport({ result }: { result: SubmitExamResult }) {
  if (!result.topic_stats?.length) return null;
  return (
    <div className="exam-topic-report">
      <h5>کارنامهٔ مبحثی</h5>
      {result.topic_stats.map((stat) => {
        const percent = stat.total > 0 ? Math.round((stat.correct / stat.total) * 100) : 0;
        return (
          <div className="exam-topic-row" key={stat.topic}>
            <div>
              <strong>{stat.topic}</strong>
              <span>{formatFaNumber(stat.correct)} از {formatFaNumber(stat.total)} · {formatFaNumber(percent)}٪</span>
            </div>
            <div className="exam-topic-bar"><i style={{ width: `${percent}%` }} /></div>
          </div>
        );
      })}
    </div>
  );
}

interface RunnerProps {
  questions: StructuredQuestion[];
  deadline: string | null;
  busy: boolean;
  remedial?: boolean;
  submitLabel: string;
  onSubmit: (answers: Record<number, number>) => void;
}

function QuestionRunner({ questions, deadline, busy, remedial, submitLabel, onSubmit }: RunnerProps) {
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [selected, setSelected] = useState<number | null>(null);
  const [remaining, setRemaining] = useState<number | null>(null);
  const submittedRef = useRef(false);
  const answersRef = useRef(answers);
  answersRef.current = answers;
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  const indexRef = useRef(index);
  indexRef.current = index;

  const finish = useCallback(() => {
    if (submittedRef.current) return;
    submittedRef.current = true;
    const finalAnswers = { ...answersRef.current };
    const current = questions[indexRef.current];
    if (current && selectedRef.current !== null) {
      finalAnswers[current.position] = selectedRef.current;
    }
    onSubmit(finalAnswers);
  }, [onSubmit, questions]);

  useEffect(() => {
    if (!deadline) return;
    const deadlineMs = new Date(deadline).getTime();
    const tick = () => {
      const left = Math.max(0, Math.round((deadlineMs - Date.now()) / 1000));
      setRemaining(left);
      if (left <= 0) finish();
    };
    tick();
    const timer = window.setInterval(tick, 500);
    return () => window.clearInterval(timer);
  }, [deadline, finish]);

  const question = questions[index];
  if (!question) {
    return <p className="empty-inline">سؤالی برای این مرحله نیست.</p>;
  }

  const advance = (skip: boolean) => {
    if (!skip && selected === null) return;
    if (!skip && selected !== null) {
      setAnswers((previous) => ({ ...previous, [question.position]: selected }));
      answersRef.current = { ...answersRef.current, [question.position]: selected };
    }
    if (index >= questions.length - 1) {
      finish();
      return;
    }
    setIndex(index + 1);
    setSelected(null);
  };

  const timerText = remaining === null
    ? null
    : `${formatFaNumber(Math.floor(remaining / 60))}:${formatFaNumber(remaining % 60).padStart(2, '۰')}`;

  return (
    <div className="structured-runner">
      <div className="structured-runner-head">
        <span>
          {remedial ? 'اصلاح سؤال' : 'سؤال'} {formatFaNumber(index + 1)} از {formatFaNumber(questions.length)}
        </span>
        {question.topic && <span className="exam-chip">{question.topic}</span>}
        {question.level && <span className="exam-chip">{question.level}</span>}
        {timerText && (
          <span className={remaining !== null && remaining < 60 ? 'exam-timer is-low' : 'exam-timer'} dir="ltr">
            {timerText}
          </span>
        )}
      </div>
      <div className="exam-progress">
        <span style={{ width: `${((index + 1) / questions.length) * 100}%` }} />
      </div>
      <p className="question-statement"><MathText text={question.statement} /></p>
      <div className="question-options">
        {question.options.map((option, optionIndex) => (
          <button
            key={optionIndex}
            type="button"
            className={selected === optionIndex ? 'question-option is-selected' : 'question-option'}
            onClick={() => setSelected(optionIndex)}
          >
            <span className="option-letter">{LETTERS[optionIndex]}</span>
            <MathText text={option} />
          </button>
        ))}
      </div>
      <div className="structured-runner-actions">
        <button type="button" className="button secondary-button" disabled={busy} onClick={() => advance(true)}>
          رد کردن سؤال
        </button>
        <button
          type="button"
          className="button primary-button"
          disabled={busy || selected === null}
          onClick={() => advance(false)}
        >
          {index >= questions.length - 1 ? submitLabel : 'ثبت و سؤال بعدی'}
        </button>
      </div>
      <p className="soft-note">پس از ثبت و رفتن به سؤال بعدی، امکان بازگشت وجود ندارد.</p>
    </div>
  );
}

function SolutionsViewer({ solutions, onBack }: { solutions: ExamSolution[]; onBack: () => void }) {
  const [index, setIndex] = useState(0);
  const solution = solutions[index];
  if (!solution) return null;

  const status = solution.final_answer === solution.correct_index
    ? (solution.main_answer === solution.correct_index ? 'درست' : 'اصلاح‌شده')
    : solution.final_answer === null ? 'نزده' : 'غلط';
  const statusClass = status === 'درست' ? 'is-good'
    : status === 'اصلاح‌شده' ? 'is-fixed'
    : status === 'نزده' ? 'is-blank' : 'is-bad';

  return (
    <div className="structured-solutions">
      <div className="structured-runner-head">
        <span>پاسخ‌نامهٔ سؤال {formatFaNumber(index + 1)} از {formatFaNumber(solutions.length)}</span>
        {solution.topic && <span className="exam-chip">{solution.topic}</span>}
        <span className={`solution-status ${statusClass}`}>{status}</span>
        <button type="button" className="text-button" onClick={onBack}>بازگشت به کارنامه</button>
      </div>
      <p className="question-statement"><MathText text={solution.statement} /></p>
      <div className="question-options">
        {solution.options.map((option, optionIndex) => {
          let className = 'question-option';
          if (optionIndex === solution.correct_index) className += ' is-correct';
          else if (optionIndex === solution.final_answer) className += ' is-wrong';
          return (
            <div key={optionIndex} className={className}>
              <span className="option-letter">{LETTERS[optionIndex]}</span>
              <MathText text={option} />
              {optionIndex === solution.correct_index && <span className="solution-mark">✓</span>}
            </div>
          );
        })}
      </div>
      {solution.solution && (
        <div className="solution-box">
          <h5>روش حل تشریحی</h5>
          <p><MathText text={solution.solution} /></p>
        </div>
      )}
      <div className="structured-runner-actions">
        <button
          type="button"
          className="button secondary-button"
          disabled={index === 0}
          onClick={() => setIndex(index - 1)}
        >
          سؤال قبلی
        </button>
        <button
          type="button"
          className="button primary-button"
          disabled={index >= solutions.length - 1}
          onClick={() => setIndex(index + 1)}
        >
          سؤال بعدی
        </button>
      </div>
    </div>
  );
}
