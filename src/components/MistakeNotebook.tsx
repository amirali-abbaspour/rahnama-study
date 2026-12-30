import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { formatFaNumber } from '../lib/dates';
import type { DueMistakesResult, MistakeQuestion, SubmitAnswerResult } from '../lib/types';
import Icon from './Icon';
import MathText from './MathText';

const LETTERS = ['الف', 'ب', 'ج', 'د'];

const SOURCE_LABELS: Record<MistakeQuestion['source'], string> = {
  exam: 'آزمونک',
  question: 'یکی‌یکی',
  duel: 'هم‌آورد',
};

export function MistakeCard({ onOpen }: { onOpen: () => void }) {
  const [summary, setSummary] = useState<DueMistakesResult | null>(null);

  useEffect(() => {
    if (!supabase) return;
    let cancelled = false;
    supabase.rpc('get_due_mistakes').then(({ data, error }) => {
      if (!cancelled && !error && data) setSummary(data as DueMistakesResult);
    }, () => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const due = summary?.due_count ?? 0;
  const total = summary?.total_unresolved ?? 0;

  return (
    <section className="surface-card mistake-card">
      <div className="section-heading compact-heading">
        <div>
          <span className="eyebrow">مرور و جبران</span>
          <h3>دفتر اشتباه‌ها</h3>
        </div>
        <span className="mistake-card-icon"><Icon name="book" size={19} /></span>
      </div>
      {summary === null ? (
        <p className="empty-inline">در حال بررسی دفتر اشتباه‌ها…</p>
      ) : due > 0 ? (
        <p className="mistake-card-copy">
          <strong>{formatFaNumber(due)} سؤال</strong> وقتش رسیده دوباره حلش کنی.
          هر جبران درست، ۲ امتیاز اضافه دارد.
        </p>
      ) : total > 0 ? (
        <p className="mistake-card-copy">
          {formatFaNumber(total)} اشتباه در دفترت هست، اما هنوز وقت مرورشان نرسیده؛
          یک هفته بعد از هر اشتباه، سؤال برمی‌گردد.
        </p>
      ) : (
        <p className="mistake-card-copy">
          دفترت خالی است. هر سؤال غلط در آزمونک، یکی‌یکی و هم‌آورد اینجا ثبت می‌شود تا هفتهٔ بعد جبرانش کنی.
        </p>
      )}
      <button type="button" className="button secondary-button" onClick={onOpen}>
        {due > 0 ? 'شروع جبران اشتباه‌ها' : 'دیدن دفتر اشتباه‌ها'}
        <Icon name="arrow" size={15} />
      </button>
    </section>
  );
}

export function MistakeReview({ onPointsChanged }: { onPointsChanged: () => void }) {
  const [result, setResult] = useState<DueMistakesResult | null>(null);
  const [queue, setQueue] = useState<MistakeQuestion[]>([]);
  const [choice, setChoice] = useState<number | null>(null);
  const [correctIndex, setCorrectIndex] = useState<number | null>(null);
  const [feedback, setFeedback] = useState('');
  const [solution, setSolution] = useState<string | null>(null);
  const [resolvedCount, setResolvedCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!supabase) return;
    setLoading(true);
    setError('');
    const { data, error: rpcError } = await supabase.rpc('get_due_mistakes');
    setLoading(false);
    if (rpcError) {
      setError('بارگذاری دفتر اشتباه‌ها انجام نشد. دوباره امتحان کن.');
      return;
    }
    const parsed = data as DueMistakesResult;
    setResult(parsed);
    setQueue(parsed.questions);
    setChoice(null);
    setCorrectIndex(null);
    setFeedback('');
    setSolution(null);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const current = queue[0] ?? null;

  const answer = async (index: number) => {
    if (!supabase || !current || choice !== null) return;
    setChoice(index);
    setError('');
    const { data, error: rpcError } = current.kind === 'exam'
      ? await supabase.rpc('submit_mistake_answer', {
          p_kind: 'exam',
          p_id: current.id,
          p_choice: index,
        })
      : await supabase.rpc('submit_answer', {
          p_question_id: current.id,
          p_choice: index,
        });
    if (rpcError) {
      setError('ثبت پاسخ انجام نشد. دوباره امتحان کن.');
      setChoice(null);
      return;
    }
    const outcome = data as SubmitAnswerResult;
    setCorrectIndex(outcome.correct_index);
    setSolution(outcome.solution ?? null);
    if (outcome.correct) {
      if (outcome.mistake_resolved) {
        setResolvedCount((count) => count + 1);
        setFeedback(`جبرانش کردی! 🎉 ${formatFaNumber(outcome.points_awarded)} امتیاز گرفتی و این سؤال از دفتر اشتباه‌ها حذف شد.`);
      } else {
        setFeedback('درست گفتی! 🎉');
      }
      if (outcome.points_awarded > 0) onPointsChanged();
    } else {
      setFeedback('دوباره اشتباه شد؛ گزینهٔ درست را ببین. این سؤال یک هفتهٔ دیگر برمی‌گردد.');
    }
  };

  const next = () => {
    setQueue((items) => items.slice(1));
    setChoice(null);
    setCorrectIndex(null);
    setFeedback('');
    setSolution(null);
  };

  if (loading) {
    return <div className="surface-card"><p className="empty-inline">در حال بارگذاری دفتر اشتباه‌ها…</p></div>;
  }

  return (
    <div className="surface-card onebyone-card mistake-review-card">
      <div className="mistake-review-head">
        <div>
          <span className="eyebrow">مرور و جبران</span>
          <h3>دفتر اشتباه‌ها</h3>
        </div>
        {result && (
          <span className="exam-chip">
            {formatFaNumber(result.total_unresolved)} اشتباه حل‌نشده
            {resolvedCount > 0 ? ` · ${formatFaNumber(resolvedCount)} جبران در این نوبت` : ''}
          </span>
        )}
      </div>

      {error && <div className="form-alert error-alert" role="alert">{error}</div>}

      {!current ? (
        <div className="leaderboard-empty">
          <div className="empty-illustration"><Icon name="check" size={30} /></div>
          <strong>{resolvedCount > 0 ? 'آفرین، همهٔ اشتباه‌های سررسیده را جبران کردی! 🎉' : 'اشتباه سررسیده‌ای نداری'}</strong>
          <p>
            {result && result.total_unresolved > 0
              ? 'بقیهٔ اشتباه‌ها هنوز به موعد مرورشان نرسیده‌اند؛ یک هفته بعد از هر اشتباه، سؤال اینجا برمی‌گردد.'
              : 'دفترت خالی است. سؤال‌های غلط و نزدهٔ آزمونک و سؤال‌های غلط یکی‌یکی و هم‌آورد خودکار اینجا ثبت می‌شوند.'}
          </p>
          <button type="button" className="button secondary-button" onClick={() => void load()}>
            <Icon name="refresh" size={15} /> تازه‌سازی
          </button>
        </div>
      ) : (
        <div className="question-box">
          <small className="soft-note">
            <span className="exam-chip">{SOURCE_LABELS[current.source]}</span>
            {' '}{current.kind === 'exam' && current.exam_title ? `${current.exam_title} · ` : `${current.subject_name} · `}
            {current.topic_title}
            {' · '}{formatFaNumber(current.wrong_count)} بار اشتباه کرده‌ای
            {' · '}مانده: {formatFaNumber(queue.length)} سؤال
          </small>
          <p className="question-statement"><MathText text={current.statement} /></p>
          <div className="question-options">
            {current.options.map((option, index) => {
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
                  <span className="option-letter">{LETTERS[index]}</span>
                  <MathText text={option} />
                </button>
              );
            })}
          </div>
          {feedback && <div className="form-alert info-alert" role="status">{feedback}</div>}
          {choice !== null && solution && (
            <div className="solution-box">
              <h5>روش حل تشریحی</h5>
              <p><MathText text={solution} /></p>
            </div>
          )}
          {choice !== null && (
            <button type="button" className="button primary-button one-more-button" onClick={next}>
              {queue.length > 1 ? 'اشتباه بعدی' : 'تمامش کن'}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
