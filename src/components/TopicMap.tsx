import { useMemo, useState } from 'react';
import type { Chapter, ExcludedTopic, StudyLog, Subject, SubjectSlug, Topic, TopicProgress } from '../lib/types';
import { formatFaNumber, formatDuration } from '../lib/dates';
import { degreeForTotals, topicTotals } from '../lib/degrees';
import Icon from './Icon';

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
          const isOpen = openChapterId === chapter.id || Boolean(query);
          const offset = subjectSlug === 'physics'
            ? (index % 2 === 0 ? 'station-right' : 'station-left')
            : ['station-center', 'station-left', 'station-center', 'station-right'][index % 4];

          return (
            <div className={`path-station-row ${offset}`} key={chapter.id}>
              <button
                type="button"
                className={`path-station ${allExcluded ? 'is-excluded' : ''} ${isOpen ? 'is-open' : ''}`}
                onClick={() => setOpenChapterId(isOpen && !query ? null : chapter.id)}
                aria-expanded={isOpen}
                aria-label={`فصل ${formatFaNumber(chapter.order_index)}: ${chapter.title}`}
              >
                <span className="station-number">{formatFaNumber(chapter.order_index)}</span>
              </button>
              <div className={`path-chapter-card surface-card ${allExcluded ? 'is-excluded' : ''}`}>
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

      <div className="topic-status-legend">
        <span><i className="status-swatch done" /> تکمیل‌شده</span>
        <span><i className="status-swatch progress" /> در حال یادگیری</span>
        <span><i className="status-swatch idle" /> شروع‌نشده</span>
        <span><i className="status-swatch excluded" /> حذف‌شده از بودجه‌بندی</span>
      </div>
    </section>
  );
}
