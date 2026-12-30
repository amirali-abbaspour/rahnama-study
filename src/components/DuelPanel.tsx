import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { formatFaNumber } from '../lib/dates';
import type {
  Chapter, CreateDuelError, DuelLeaderboardEntry, DuelState, OpenDuel,
  Subject, SubmitDuelAnswerResult, Topic,
} from '../lib/types';
import Avatar from './Avatar';
import Icon from './Icon';
import MathText from './MathText';

interface DuelPanelProps {
  user: User;
  subjects: Subject[];
  chapters: Chapter[];
  topics: Topic[];
  onPointsChanged: () => void;
}

const LETTERS = ['الف', 'ب', 'ج', 'د'];

function statusLabel(duel: DuelState): string {
  if (duel.status === 'waiting') return 'در انتظار حریف';
  if (duel.status === 'active') return 'در جریان';
  if (duel.status === 'cancelled') return 'لغوشده';
  if (duel.is_draw) return 'مساوی';
  return duel.my_points_awarded === 20 ? 'بردی! 🏆' : 'تمام شد';
}

export default function DuelPanel({ user, subjects, chapters, topics, onPointsChanged }: DuelPanelProps) {
  const [subjectId, setSubjectId] = useState('');
  const [topicId, setTopicId] = useState('');
  const [openDuels, setOpenDuels] = useState<OpenDuel[]>([]);
  const [myDuels, setMyDuels] = useState<DuelState[]>([]);
  const [leaderboard, setLeaderboard] = useState<DuelLeaderboardEntry[]>([]);
  const [activeDuel, setActiveDuel] = useState<DuelState | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const activeIdRef = useRef<string | null>(null);
  activeIdRef.current = activeDuel?.id ?? null;

  const subjectTopics = useMemo(() => {
    if (!subjectId) return topics;
    const chapterIds = new Set(chapters.filter((c) => c.subject_id === subjectId).map((c) => c.id));
    return topics.filter((t) => chapterIds.has(t.chapter_id));
  }, [chapters, topics, subjectId]);

  const load = useCallback(async () => {
    if (!supabase) return;
    const [openResult, mineResult, boardResult] = await Promise.all([
      supabase.rpc('list_open_duels'),
      supabase.rpc('get_my_duels'),
      supabase.rpc('get_duel_leaderboard'),
    ]);
    setLoading(false);
    if (openResult.error || mineResult.error) {
      setError('بارگذاری هم‌آورد‌ها انجام نشد. دوباره امتحان کن.');
      return;
    }
    setOpenDuels((openResult.data ?? []) as OpenDuel[]);
    const mine = (mineResult.data ?? []) as DuelState[];
    setMyDuels(mine);
    setLeaderboard((boardResult.data ?? []) as DuelLeaderboardEntry[]);
    if (activeIdRef.current) {
      const fresh = mine.find((d) => d.id === activeIdRef.current);
      if (fresh) setActiveDuel(fresh);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // Poll while a duel is open and unfinished so opponent progress appears.
  useEffect(() => {
    if (!activeDuel || activeDuel.status === 'finished' || activeDuel.status === 'cancelled') return;
    const timer = window.setInterval(async () => {
      if (!supabase || !activeIdRef.current) return;
      const { data, error: rpcError } = await supabase.rpc('get_duel', { p_duel_id: activeIdRef.current });
      if (!rpcError && data) {
        const fresh = data as DuelState;
        setActiveDuel(fresh);
        if (fresh.status === 'finished') {
          onPointsChanged();
          void load();
        }
      }
    }, 5000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeDuel?.id, activeDuel?.status]);

  const createDuel = async () => {
    if (!supabase || busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    const { data, error: rpcError } = await supabase.rpc('create_duel', {
      p_subject_id: subjectId || null,
      p_topic_id: topicId || null,
    });
    setBusy(false);
    if (rpcError) {
      setError('ساختن هم‌آورد انجام نشد. دوباره امتحان کن.');
      return;
    }
    const result = data as DuelState | CreateDuelError;
    if ('error' in result) {
      setNotice(
        `برای هم‌آورد ۱۰ سؤال فعال لازم است، اما در این انتخاب فقط ${formatFaNumber(result.available)} سؤال هست. مدیران رهنما بانک سؤال را کامل می‌کنند؛ درس یا مبحث دیگری را امتحان کن.`,
      );
      return;
    }
    setActiveDuel(result);
    void load();
  };

  const joinDuel = async (duelId: string) => {
    if (!supabase || busy) return;
    setBusy(true);
    setError('');
    const { data, error: rpcError } = await supabase.rpc('join_duel', { p_duel_id: duelId });
    setBusy(false);
    if (rpcError) {
      setError('پیوستن به هم‌آورد انجام نشد؛ شاید حریف دیگری زودتر رسیده باشد.');
      void load();
      return;
    }
    setActiveDuel(data as DuelState);
    void load();
  };

  const cancelDuel = async (duelId: string) => {
    if (!supabase || busy) return;
    setBusy(true);
    const { error: rpcError } = await supabase.rpc('cancel_duel', { p_duel_id: duelId });
    setBusy(false);
    if (rpcError) {
      setError('لغو هم‌آورد انجام نشد.');
      return;
    }
    if (activeDuel?.id === duelId) setActiveDuel(null);
    void load();
  };

  if (activeDuel) {
    return (
      <DuelPlay
        duel={activeDuel}
        userId={user.id}
        onDuelChange={(duel) => {
          setActiveDuel(duel);
          if (duel.status === 'finished') {
            onPointsChanged();
            void load();
          }
        }}
        onBack={() => {
          setActiveDuel(null);
          void load();
        }}
        onCancel={() => void cancelDuel(activeDuel.id)}
      />
    );
  }

  return (
    <div className="duel-section">
      {error && <div className="form-alert error-alert" role="alert">{error}</div>}
      {notice && <div className="form-alert info-alert" role="status">{notice}</div>}

      <section className="surface-card duel-create-card">
        <div className="section-heading compact-heading">
          <div>
            <span className="eyebrow">رقابت یکی‌یکی</span>
            <h3>هم‌آورد تازه بساز</h3>
          </div>
          <span className="duel-versus" aria-hidden="true">⚔️</span>
        </div>
        <p className="soft-note">
          ۱۰ سؤال یکسان برای تو و حریفت انتخاب می‌شود؛ هر دو با ریتم خودتان جواب می‌دهید.
          برنده ۲۰ امتیاز، بازنده ۵ امتیاز و در تساوی هر نفر ۱۰ امتیاز می‌گیرد. پاسخ‌های غلط وارد دفتر اشتباه‌هایت می‌شوند.
        </p>
        <div className="onebyone-selectors">
          <label className="field-label">
            درس
            <select
              value={subjectId}
              onChange={(event) => {
                setSubjectId(event.target.value);
                setTopicId('');
              }}
            >
              <option value="">همهٔ درس‌ها</option>
              {subjects.map((subject) => (
                <option key={subject.id} value={subject.id}>{subject.name}</option>
              ))}
            </select>
          </label>
          <label className="field-label">
            مبحث
            <select value={topicId} onChange={(event) => setTopicId(event.target.value)}>
              <option value="">همهٔ مباحث</option>
              {subjectTopics.map((topic) => (
                <option key={topic.id} value={topic.id}>{topic.title}</option>
              ))}
            </select>
          </label>
        </div>
        <button type="button" className="button primary-button duel-create-button" disabled={busy} onClick={() => void createDuel()}>
          {busy ? 'در حال ساختن…' : 'ساختن هم‌آورد و شروع پاسخ‌ها'}
        </button>
      </section>

      {loading ? (
        <div className="surface-card"><p className="empty-inline">در حال بارگذاری هم‌آورد‌ها…</p></div>
      ) : (
        <>
          <section className="surface-card duel-list-card">
            <h3>هم‌آورد‌های باز</h3>
            {openDuels.length === 0 ? (
              <p className="empty-inline">فعلاً کسی منتظر حریف نیست. اولین هم‌آورد را تو بساز!</p>
            ) : (
              <ul className="duel-list">
                {openDuels.map((duel) => (
                  <li key={duel.id} className="duel-row">
                    <Avatar avatarId={duel.challenger_avatar_id} size={38} />
                    <span className="duel-row-copy">
                      <strong>{duel.challenger_name}</strong>
                      <small>
                        {duel.topic_title ?? duel.subject_name ?? 'همهٔ مباحث'}
                        {' · '}حریف تا اینجا به {formatFaNumber(duel.challenger_answered_count)} از ۱۰ سؤال پاسخ داده
                      </small>
                    </span>
                    <button type="button" className="button primary-button" disabled={busy} onClick={() => void joinDuel(duel.id)}>
                      قبول هم‌آورد
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="surface-card duel-list-card">
            <h3>هم‌آورد‌های من</h3>
            {myDuels.length === 0 ? (
              <p className="empty-inline">هنوز هم‌آوردی نداری.</p>
            ) : (
              <ul className="duel-list">
                {myDuels.map((duel) => {
                  const rival = duel.is_challenger ? duel.opponent : duel.challenger;
                  return (
                    <li key={duel.id} className="duel-row">
                      <Avatar avatarId={rival?.avatar_id} size={38} />
                      <span className="duel-row-copy">
                        <strong>{rival ? `در برابر ${rival.display_name}` : 'منتظر حریف…'}</strong>
                        <small>
                          {duel.topic_title ?? duel.subject_name ?? 'همهٔ مباحث'}
                          {' · '}{statusLabel(duel)}
                          {' · '}پاسخ‌های تو: {formatFaNumber(duel.my_answered_count)} از {formatFaNumber(duel.question_count)}
                          {duel.status === 'finished' && duel.my_score !== null && duel.opponent_score !== null
                            ? ` · نتیجه ${formatFaNumber(duel.my_score)} به ${formatFaNumber(duel.opponent_score)}`
                            : ''}
                        </small>
                      </span>
                      {duel.status === 'waiting' && duel.is_challenger && (
                        <button type="button" className="button secondary-button" disabled={busy} onClick={() => void cancelDuel(duel.id)}>
                          لغو
                        </button>
                      )}
                      <button type="button" className="button secondary-button" onClick={() => setActiveDuel(duel)}>
                        {duel.status === 'finished' || duel.status === 'cancelled' ? 'مشاهده' : 'ادامه'}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="surface-card duel-list-card">
            <h3>برترین‌های هم‌آورد</h3>
            {leaderboard.length === 0 ? (
              <p className="empty-inline">هنوز هم‌آورد تمام‌شده‌ای نیست تا رتبه‌ای ساخته شود.</p>
            ) : (
              <ol className="duel-board">
                {leaderboard.map((entry, index) => (
                  <li key={entry.user_id} className="duel-row">
                    <strong className="duel-board-rank">{formatFaNumber(index + 1)}</strong>
                    <Avatar avatarId={entry.avatar_id} size={34} />
                    <span className="duel-row-copy">
                      <strong>{entry.display_name}</strong>
                      <small>
                        {formatFaNumber(entry.wins)} برد از {formatFaNumber(entry.duels_played)} هم‌آورد
                        {' · '}{formatFaNumber(entry.duel_points)} امتیاز هم‌آورد
                      </small>
                    </span>
                    {index === 0 && <Icon name="trophy" size={18} />}
                  </li>
                ))}
              </ol>
            )}
          </section>
        </>
      )}
    </div>
  );
}

interface DuelPlayProps {
  duel: DuelState;
  userId: string;
  onDuelChange: (duel: DuelState) => void;
  onBack: () => void;
  onCancel: () => void;
}

function DuelPlay({ duel, userId, onDuelChange, onBack, onCancel }: DuelPlayProps) {
  const [feedback, setFeedback] = useState('');
  const [lastChoice, setLastChoice] = useState<{ questionId: string; choice: number; correctIndex: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const answeredIds = useMemo(() => new Set(duel.my_answers.map((a) => a.question_id)), [duel.my_answers]);
  const current = lastChoice
    ? duel.questions.find((q) => q.id === lastChoice.questionId) ?? null
    : duel.questions.find((q) => !answeredIds.has(q.id)) ?? null;
  const rival = duel.is_challenger ? duel.opponent : duel.challenger;
  const finished = duel.status === 'finished';
  const cancelled = duel.status === 'cancelled';
  const iWon = finished && duel.winner_id === userId;

  const answer = async (choice: number) => {
    if (!supabase || !current || busy || lastChoice) return;
    setBusy(true);
    setError('');
    const { data, error: rpcError } = await supabase.rpc('submit_duel_answer', {
      p_duel_id: duel.id,
      p_question_id: current.id,
      p_choice: choice,
    });
    setBusy(false);
    if (rpcError) {
      setError('ثبت پاسخ انجام نشد. دوباره امتحان کن.');
      return;
    }
    const result = data as SubmitDuelAnswerResult;
    setLastChoice({ questionId: current.id, choice, correctIndex: result.correct_index });
    setFeedback(result.correct ? 'درست گفتی! 🎉' : 'این گزینه درست نبود؛ این سؤال وارد دفتر اشتباه‌هایت شد؛ فردا اولین مرور ابینگهاوسش می‌رسد.');
    onDuelChange(result.duel);
  };

  return (
    <div className="surface-card duel-play-card">
      <div className="duel-play-head">
        <button type="button" className="text-button" onClick={onBack}>بازگشت به هم‌آورد‌ها</button>
        <span className="exam-chip">{duel.topic_title ?? duel.subject_name ?? 'همهٔ مباحث'}</span>
        <span className="exam-chip">{statusLabel(duel)}</span>
      </div>

      <div className="duel-scoreboard">
        <div className="duel-player">
          <Avatar avatarId={(duel.is_challenger ? duel.challenger : duel.opponent)?.avatar_id} size={44} />
          <strong>تو</strong>
          <small>{formatFaNumber(duel.my_answered_count)} از {formatFaNumber(duel.question_count)} پاسخ</small>
          {finished && <b className="duel-final-score">{formatFaNumber(duel.my_score ?? 0)}</b>}
        </div>
        <span className="duel-versus" aria-hidden="true">⚔️</span>
        <div className="duel-player">
          <Avatar avatarId={rival?.avatar_id} size={44} />
          <strong>{rival?.display_name ?? 'منتظر حریف…'}</strong>
          <small>
            {rival
              ? `${formatFaNumber(duel.opponent_answered_count)} از ${formatFaNumber(duel.question_count)} پاسخ`
              : 'هر وقت حریف بیاید، پاسخ‌هایش را می‌بینی'}
          </small>
          {finished && <b className="duel-final-score">{formatFaNumber(duel.opponent_score ?? 0)}</b>}
        </div>
      </div>
      <div className="exam-progress" aria-hidden="true">
        <span style={{ width: `${(duel.my_answered_count / Math.max(duel.question_count, 1)) * 100}%` }} />
      </div>

      {error && <div className="form-alert error-alert" role="alert">{error}</div>}

      {cancelled ? (
        <p className="empty-inline">این هم‌آورد لغو شده است.</p>
      ) : finished ? (
        <div className="duel-result">
          <h3>{duel.is_draw ? 'مساوی شد! 🤝' : iWon ? 'بردی! 🏆' : 'این بار حریف برد'}</h3>
          <p>
            نتیجه {formatFaNumber(duel.my_score ?? 0)} به {formatFaNumber(duel.opponent_score ?? 0)} شد
            و {formatFaNumber(duel.my_points_awarded ?? 0)} امتیاز گرفتی.
          </p>
          <button type="button" className="button primary-button" onClick={onBack}>هم‌آورد بعدی</button>
        </div>
      ) : current ? (
        <div className="question-box">
          <small className="soft-note">
            سؤال {formatFaNumber(duel.my_answered_count + 1)} از {formatFaNumber(duel.question_count)}
            {current.topic_title ? ` · ${current.topic_title}` : ''}
          </small>
          <p className="question-statement"><MathText text={current.statement} /></p>
          <div className="question-options">
            {current.options.map((option, index) => {
              let className = 'question-option';
              if (lastChoice && lastChoice.questionId === current.id) {
                if (index === lastChoice.correctIndex) className += ' is-correct';
                else if (index === lastChoice.choice) className += ' is-wrong';
              }
              return (
                <button
                  key={index}
                  type="button"
                  className={className}
                  disabled={busy || Boolean(lastChoice)}
                  onClick={() => void answer(index)}
                >
                  <span className="option-letter">{LETTERS[index]}</span>
                  <MathText text={option} />
                </button>
              );
            })}
          </div>
          {feedback && <div className="form-alert info-alert" role="status">{feedback}</div>}
          {lastChoice && (
            <button
              type="button"
              className="button primary-button one-more-button"
              onClick={() => {
                setLastChoice(null);
                setFeedback('');
              }}
            >
              {duel.my_answered_count >= duel.question_count ? 'دیدن وضعیت هم‌آورد' : 'سؤال بعدی'}
            </button>
          )}
        </div>
      ) : (
        <div className="duel-waiting">
          <p className="empty-inline">
            پاسخ‌های تو تمام شد. {rival
              ? `منتظر ${rival.display_name} هستیم؛ همین صفحه هر چند ثانیه خودش تازه می‌شود.`
              : 'منتظر حریف هستیم؛ هم‌آوردت در فهرست هم‌آورد‌های باز دیده می‌شود.'}
          </p>
          {duel.status === 'waiting' && duel.is_challenger && (
            <button type="button" className="button secondary-button" onClick={onCancel}>لغو هم‌آورد</button>
          )}
        </div>
      )}
    </div>
  );
}
