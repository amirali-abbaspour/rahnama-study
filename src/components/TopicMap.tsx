import { useEffect, useMemo, useState } from 'react';
import type { Chapter, ExcludedTopic, StudyLog, Subject, SubjectSlug, Topic, TopicProgress } from '../lib/types';
import { formatFaNumber, formatDuration } from '../lib/dates';
import { degreeForTotals, topicTotals } from '../lib/degrees';
import Icon from './Icon';
import MathText from './MathText';
import { supabase } from '../lib/supabase';

interface TopicMapProps {
  subjects: Subject[];
  chapters: Chapter[];
  topics: Topic[];
  progress: TopicProgress[];
  logs: StudyLog[];
  excludedTopics: ExcludedTopic[];
  onStatusChange: (topicId: string, status: 'done' | 'in_progress') => Promise<void>;
  onLogTopic: (topicId: string) => void;
  onOneByOne: (topicId: string) => void;
  onToggleExcluded: (topicIds: string[], exclude: boolean) => Promise<void>;
}

export default function TopicMap({
  subjects, chapters, topics, progress, logs, excludedTopics,
  onStatusChange, onLogTopic, onOneByOne, onToggleExcluded,
}: TopicMapProps) {
  const [subjectSlug, setSubjectSlug] = useState<SubjectSlug>('physics');
  const [search, setSearch] = useState('');
  const [openChapterId, setOpenChapterId] = useState<string | null>(null);
  const [menuTopicId, setMenuTopicId] = useState<string | null>(null);
  const [savingTopic, setSavingTopic] = useState<string | null>(null);
  const [actionError, setActionError] = useState('');
  const [treasures, setTreasures] = useState<Set<string>>(new Set());
  const [bossDefeated, setBossDefeated] = useState<Set<string>>(new Set());
  const [claiming, setClaiming] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [bossChapter, setBossChapter] = useState<Chapter | null>(null);
  const [bossState, setBossState] = useState<'intro' | 'loading' | 'playing' | 'result' | 'error'>('intro');
  const [bossQuestions, setBossQuestions] = useState<{ id: string; statement: string; options: string[] }[]>([]);
  const [bossNeeded, setBossNeeded] = useState(4);
  const [bossAnswers, setBossAnswers] = useState<Record<string, number>>({});
  const [bossResult, setBossResult] = useState<{ correct: number; total: number; needed: number; defeated: boolean; points: number } | null>(null);
  const [bossError, setBossError] = useState('');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!supabase) return;
      const [treasureRows, bossRows] = await Promise.all([
        supabase.from('chapter_treasures').select('chapter_id'),
        supabase.from('boss_attempts').select('chapter_id, defeated_at'),
      ]);
      if (cancelled) return;
      if (treasureRows.data) setTreasures(new Set(treasureRows.data.map((row) => row.chapter_id as string)));
      if (bossRows.data) {
        setBossDefeated(new Set(bossRows.data.filter((row) => row.defeated_at).map((row) => row.chapter_id as string)));
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const claimTreasure = async (chapter: Chapter) => {
    if (!supabase) return;
    setClaiming(chapter.id);
    setActionError('');
    const { data, error } = await supabase.rpc('claim_chapter_treasure', { p_chapter_id: chapter.id });
    setClaiming(null);
    if (error || !data?.claimed) {
      setActionError('باز کردن گنج انجام نشد. همهٔ مباحث فصل باید تمام شده باشند.');
      return;
    }
    setTreasures((prev) => new Set(prev).add(chapter.id));
    setNotice(data.points_awarded > 0
      ? `گنج فصل «${chapter.title}» باز شد و ${formatFaNumber(data.points_awarded)} امتیاز گرفتی.`
      : 'این گنج قبلاً باز شده بود.');
  };

  const openBoss = (chapter: Chapter) => {
    setBossChapter(chapter);
    setBossState('intro');
    setBossQuestions([]);
    setBossAnswers({});
    setBossResult(null);
    setBossError('');
  };

  const startBoss = async () => {
    if (!bossChapter || !supabase) return;
    setBossState('loading');
    setBossError('');
    const { data, error } = await supabase.rpc('start_boss', { p_chapter_id: bossChapter.id });
    if (error || !data || data.error) {
      setBossState('error');
      setBossError(data?.error === 'not_enough_questions'
        ? `برای غول این فصل حداقل ۳ سؤال لازم است و الان ${formatFaNumber(data.available ?? 0)} سؤال در بانک هست. مدیرها باید سؤال اضافه کنند.`
        : 'شروع نبرد با غول انجام نشد. اول همهٔ مباحث فصل را تمام کن.');
      return;
    }
    setBossQuestions(data.questions ?? []);
    setBossNeeded(data.needed_correct ?? 4);
    setBossAnswers({});
    setBossState('playing');
  };

  const submitBoss = async () => {
    if (!bossChapter || !supabase) return;
    setBossState('loading');
    const { data, error } = await supabase.rpc('submit_boss', {
      p_chapter_id: bossChapter.id,
      p_answers: bossAnswers,
    });
    if (error || !data || data.error) {
      setBossState('error');
      setBossError('ثبت نتیجهٔ نبرد انجام نشد. دوباره امتحان کن.');
      return;
    }
    setBossResult({
      correct: data.correct, total: data.total, needed: data.needed_correct,
      defeated: data.defeated, points: data.points_awarded,
    });
    if (data.defeated) setBossDefeated((prev) => new Set(prev).add(bossChapter.id));
    setBossState('result');
  };

  const subject = subjects.find((item) => item.slug === subjectSlug);
  const subjectChapters = useMemo(
    () => chapters.filter((chapter) => chapter.subject_id === subject?.id),
    [chapters, subject?.id],
  );
  const progressMap = useMemo(() => new Map(progress.map((item) => [item.topic_id, item])), [progress]);
  const excludedSet = useMemo(() => new Set(excludedTopics.map((item) => item.topic_id)), [excludedTopics]);
  const query = search.trim().toLocaleLowerCase('fa');

  const handleStatus = async (topicId: string, status: 'done' | 'in_progress') => {
    setSavingTopic(topicId);
    setActionError('');
    try {
      await onStatusChange(topicId, status);
    } catch {
      setActionError('تغییر وضعیت مبحث انجام نشد. دوباره امتحان کن.');
    }
    setSavingTopic(null);
  };

  const handleToggleExcluded = async (topicIds: string[], exclude: boolean) => {
    setActionError('');
    try {
      await onToggleExcluded(topicIds, exclude);
    } catch {
      setActionError('تغییر وضعیت بودجه‌بندی انجام نشد. دوباره امتحان کن.');
    }
  };

  return (
    <section className="topics-page">
      <div className="page-title-row">
        <div>
          <span className="eyebrow">نقشهٔ مسیر یادگیری</span>
          <h1>مسیر</h1>
          <p>ایستگاه‌های هر فصل را باز کن؛ برای هر مبحث می‌توانی مطالعه ثبت کنی، سؤال حل کنی یا آن را از بودجه‌بندی کنار بگذاری.</p>
        </div>
      </div>

      <div className="topic-toolbar surface-card">
        <div className="subject-tabs">
          {(['physics', 'math'] as const).map((slug) => {
            const item = subjects.find((subjectItem) => subjectItem.slug === slug);
            return item ? (
              <button
                key={slug}
                className={subjectSlug === slug ? 'active' : ''}
                onClick={() => { setSubjectSlug(slug); setOpenChapterId(null); setMenuTopicId(null); }}
                type="button"
              >
                {item.name}
              </button>
            ) : null;
          })}
        </div>
        <label className="search-box">
          <Icon name="search" size={17} />
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="جست‌وجوی مبحث…" aria-label="جست‌وجوی مبحث" />
        </label>
      </div>

      {actionError && <div className="form-alert error-alert" role="alert">{actionError}</div>}
      {notice && <div className="form-alert success-alert" role="status">{notice}</div>}

      <div className={`path-track ${subjectSlug === 'physics' ? 'path-spring' : 'path-wave'}`}>
        {subjectChapters.map((chapter, index) => {
          const chapterTopics = topics.filter((topic) => topic.chapter_id === chapter.id);
          const visibleTopics = query
            ? chapterTopics.filter((topic) => topic.title.toLocaleLowerCase('fa').includes(query))
            : chapterTopics;
          if (query && visibleTopics.length === 0 && !chapter.title.toLocaleLowerCase('fa').includes(query)) return null;
          const shownTopics = query && visibleTopics.length === 0 ? chapterTopics : visibleTopics;
          const doneCount = chapterTopics.filter((topic) => progressMap.get(topic.id)?.status === 'done').length;
          const allExcluded = chapterTopics.length > 0 && chapterTopics.every((topic) => excludedSet.has(topic.id));
          const activeTopics = chapterTopics.filter((topic) => !excludedSet.has(topic.id));
          const activeDone = activeTopics.filter((topic) => progressMap.get(topic.id)?.status === 'done').length;
          const chapterComplete = activeTopics.length > 0 && activeDone === activeTopics.length;
          const prevChapters = subjectChapters.slice(0, index);
          const prevComplete = prevChapters.every((prev) => {
            const prevTopics = topics.filter((topic) => topic.chapter_id === prev.id && !excludedSet.has(topic.id));
            return prevTopics.length === 0 || prevTopics.every((topic) => progressMap.get(topic.id)?.status === 'done');
          });
          const fogged = !prevComplete && !chapterComplete;
          const isCurrent = prevComplete && !chapterComplete;
          const treasureClaimed = treasures.has(chapter.id);
          const bossDone = bossDefeated.has(chapter.id);
          const progressPct = activeTopics.length ? Math.round((activeDone / activeTopics.length) * 100) : 0;
          const isOpen = openChapterId === chapter.id || Boolean(query);
          const offset = subjectSlug === 'physics'
            ? (index % 2 === 0 ? 'station-right' : 'station-left')
            : ['station-center', 'station-left', 'station-center', 'station-right'][index % 4];

          return (
            <div className={`path-station-row ${offset}`} key={chapter.id}>
              <button
                type="button"
                className={`path-station ${allExcluded ? 'is-excluded' : ''} ${isOpen ? 'is-open' : ''} ${fogged ? 'is-fogged' : ''} ${isCurrent ? 'is-current' : ''} ${chapterComplete ? 'is-complete' : ''}`}
                onClick={() => setOpenChapterId(isOpen && !query ? null : chapter.id)}
                aria-expanded={isOpen}
                aria-label={`فصل ${formatFaNumber(chapter.order_index)}: ${chapter.title}`}
              >
                {fogged ? <Icon name="lock" size={20} /> : <span className="station-number">{formatFaNumber(chapter.order_index)}</span>}
              </button>
              <div className={`path-chapter-card surface-card ${allExcluded ? 'is-excluded' : ''} ${fogged ? 'is-fogged' : ''} ${isCurrent ? 'is-current' : ''}`}>
                <button
                  type="button"
                  className="path-chapter-heading"
                  onClick={() => setOpenChapterId(isOpen && !query ? null : chapter.id)}
                  aria-expanded={isOpen}
                >
                  <span>
                    <strong>{chapter.title}</strong>
                    <small>{formatFaNumber(doneCount)} از {formatFaNumber(chapterTopics.length)} مبحث تکمیل‌شده{allExcluded ? ' · حذف‌شده از بودجه‌بندی' : ''}</small>
                  </span>
                  <Icon name="chevron" size={17} />
                </button>
                {isCurrent && <span className="current-marker">تو اینجایی</span>}
                <div className="chapter-progress" aria-hidden="true"><span style={{ width: `${progressPct}%` }} /></div>
                {fogged && <p className="fog-note"><Icon name="lock" size={13} /> فصل قبلی را کامل کن تا مه این جزیره کنار برود. مطالعه و ثبت آن همچنان باز است.</p>}
                {chapterComplete && (
                  <div className="treasure-row">
                    {treasureClaimed ? (
                      <span className="treasure-claimed"><Icon name="check" size={15} /> گنج این فصل باز شده است</span>
                    ) : (
                      <button type="button" className="button treasure-button" disabled={claiming === chapter.id}
                        onClick={() => void claimTreasure(chapter)}>
                        <Icon name="trophy" size={15} /> {claiming === chapter.id ? 'در حال باز کردن…' : 'باز کردن گنج (+۵۰ امتیاز)'}
                      </button>
                    )}
                    <button type="button" className="button secondary-button boss-button" onClick={() => openBoss(chapter)}>
                      <Icon name="target" size={15} /> {bossDone ? 'غول فصل شکست خورده است' : 'غول فصل (+۱۰۰ امتیاز)'}
                    </button>
                  </div>
                )}

                {isOpen && (
                  <div className="path-chapter-body">
                    <button
                      type="button"
                      className="text-button chapter-exclude-toggle"
                      onClick={() => void handleToggleExcluded(chapterTopics.map((topic) => topic.id), !allExcluded)}
                    >
                      {allExcluded ? 'بازگرداندن کل فصل به بودجه‌بندی' : 'حذف کل فصل از بودجه‌بندی'}
                    </button>
                    <div className="path-topic-list">
                      {shownTopics.map((topic) => {
                        const state = progressMap.get(topic.id)?.status ?? 'not_started';
                        const excluded = excludedSet.has(topic.id);
                        const menuOpen = menuTopicId === topic.id;
                        const totals = topicTotals(logs, topic.id);
                        const topicMinutes = totals.minutes;
                        const degree = degreeForTotals(totals.minutes, totals.questions);
                        return (
                          <div className={`path-topic ${excluded ? 'is-excluded' : ''}`} key={topic.id}>
                            <button
                              type="button"
                              className={`topic-card ${state} ${menuOpen ? 'selected-topic' : ''}`}
                              onClick={() => setMenuTopicId(menuOpen ? null : topic.id)}
                              aria-expanded={menuOpen}
                            >
                              <span className="topic-state-icon">
                                {state === 'done' ? <Icon name="check" size={14} /> : state === 'in_progress' ? <span className="state-dot" /> : <span className="state-empty" />}
                              </span>
                              <span className="path-topic-title">{topic.title}</span>
                              {degree && <span className="degree-badge">🎓 {degree.title}</span>}
                              {excluded && <span className="excluded-badge">حذف‌شده از بودجه‌بندی</span>}
                            </button>

                            {menuOpen && (
                              <div className="topic-menu">
                                <div className="topic-menu-actions">
                                  <button type="button" className="button primary-button" onClick={() => onLogTopic(topic.id)}>
                                    <Icon name="plus" size={15} /> ثبت مطالعه
                                  </button>
                                  <button
                                    type="button"
                                    className="button secondary-button"
                                    onClick={() => onOneByOne(topic.id)}
                                  >
                                    <Icon name="puzzle" size={15} /> یکی یکی
                                  </button>
                                  <button
                                    type="button"
                                    className="button secondary-button"
                                    onClick={() => void handleToggleExcluded([topic.id], !excluded)}
                                  >
                                    <Icon name="close" size={15} /> {excluded ? 'بازگرداندن به بودجه‌بندی' : 'حذف شده از بودجه‌بندی'}
                                  </button>
                                </div>
                                <div className="topic-menu-meta">
                                  <span>
                                    وضعیت: {state === 'done' ? 'تکمیل‌شده' : state === 'in_progress' ? 'در حال یادگیری' : 'هنوز شروع نشده'}
                                    {topicMinutes > 0 && <> · {formatDuration(topicMinutes)} مطالعه</>}
                                  </span>
                                  <button
                                    type="button"
                                    className="text-button"
                                    disabled={savingTopic === topic.id}
                                    onClick={() => void handleStatus(topic.id, state === 'done' ? 'in_progress' : 'done')}
                                  >
                                    {savingTopic === topic.id
                                      ? 'در حال ذخیره…'
                                      : state === 'done'
                                        ? 'بازگرداندن به در حال یادگیری'
                                        : 'علامت‌گذاری به‌عنوان تمام‌شده'}
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          );
        })}
        {subjectChapters.length === 0 && <div className="empty-card">فهرست مباحث هنوز بارگذاری نشده است.</div>}
      </div>

      {bossChapter && (
        <div className="certificate-backdrop" role="dialog" aria-modal="true" aria-label={`غول فصل ${bossChapter.title}`}>
          <div className="boss-modal surface-card">
            <button type="button" className="certificate-close" onClick={() => setBossChapter(null)} aria-label="بستن">
              <Icon name="close" size={16} />
            </button>
            <span className="eyebrow">غول فصل</span>
            <h2>{bossChapter.title}</h2>
            {bossState === 'intro' && (
              <>
                <p>غول این فصل با حداکثر ۵ سؤال از مباحث همین فصل جلوی توست. برای شکستش باید دست‌کم ۸۰٪ سؤال‌ها را درست جواب بدهی؛ جایزه‌اش ۱۰۰ امتیاز است و فقط یک بار داده می‌شود. اگر شکست خوردی، می‌توانی دوباره تلاش کنی.</p>
                <button type="button" className="button primary-button" onClick={() => void startBoss()}>شروع نبرد</button>
              </>
            )}
            {bossState === 'loading' && <p>در حال آماده‌سازی نبرد…</p>}
            {bossState === 'error' && (
              <>
                <div className="form-alert error-alert" role="alert">{bossError}</div>
                <button type="button" className="button secondary-button" onClick={() => setBossChapter(null)}>بستن</button>
              </>
            )}
            {bossState === 'playing' && (
              <>
                <p>از {formatFaNumber(bossQuestions.length)} سؤال، دست‌کم {formatFaNumber(bossNeeded)} پاسخ درست لازم است.</p>
                <div className="boss-questions">
                  {bossQuestions.map((question, qIndex) => (
                    <div className="boss-question" key={question.id}>
                      <strong>سؤال {formatFaNumber(qIndex + 1)}</strong>
                      <p><MathText text={question.statement} /></p>
                      <div className="boss-options">
                        {question.options.map((option, oIndex) => (
                          <button key={oIndex} type="button"
                            className={bossAnswers[question.id] === oIndex ? 'selected' : ''}
                            onClick={() => setBossAnswers((prev) => ({ ...prev, [question.id]: oIndex }))}>
                            <span>{['الف', 'ب', 'ج', 'د'][oIndex]}</span>
                            <MathText text={option} />
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
                <button type="button" className="button primary-button"
                  disabled={Object.keys(bossAnswers).length < bossQuestions.length}
                  onClick={() => void submitBoss()}>
                  ثبت پاسخ‌ها
                </button>
              </>
            )}
            {bossState === 'result' && bossResult && (
              <>
                <p className="boss-result">
                  {bossResult.defeated
                    ? `غول فصل شکست خورد! ${formatFaNumber(bossResult.correct)} از ${formatFaNumber(bossResult.total)} پاسخ درست بود${bossResult.points > 0 ? ` و ${formatFaNumber(bossResult.points)} امتیاز گرفتی` : ''}.`
                    : `این بار نشد: ${formatFaNumber(bossResult.correct)} از ${formatFaNumber(bossResult.total)} درست بود و ${formatFaNumber(bossResult.needed)} لازم داشتی. دوباره تلاش کن.`}
                </p>
                <div className="boss-result-actions">
                  {!bossResult.defeated && (
                    <button type="button" className="button primary-button" onClick={() => void startBoss()}>تلاش دوباره</button>
                  )}
                  <button type="button" className="button secondary-button" onClick={() => setBossChapter(null)}>بستن</button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      <div className="topic-status-legend">
        <span><i className="status-swatch done" /> تکمیل‌شده</span>
        <span><i className="status-swatch progress" /> در حال یادگیری</span>
        <span><i className="status-swatch idle" /> شروع‌نشده</span>
        <span><i className="status-swatch excluded" /> حذف‌شده از بودجه‌بندی</span>
      </div>
    </section>
  );
}
