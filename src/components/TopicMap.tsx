import { useMemo, useState } from 'react';
import type { Chapter, StudyLog, Subject, SubjectSlug, Topic, TopicProgress } from '../lib/types';
import { formatFaNumber, formatDuration } from '../lib/dates';
import Icon from './Icon';

interface TopicMapProps {
  subjects: Subject[];
  chapters: Chapter[];
  topics: Topic[];
  progress: TopicProgress[];
  logs: StudyLog[];
  onStatusChange: (topicId: string, status: 'done' | 'in_progress') => Promise<void>;
}

export default function TopicMap({ subjects, chapters, topics, progress, logs, onStatusChange }: TopicMapProps) {
  const [subjectSlug, setSubjectSlug] = useState<SubjectSlug>('physics');
  const [search, setSearch] = useState('');
  const [selectedTopicId, setSelectedTopicId] = useState<string | null>(null);
  const [savingTopic, setSavingTopic] = useState<string | null>(null);
  const [actionError, setActionError] = useState('');
  const subject = subjects.find((item) => item.slug === subjectSlug);
  const filteredChapters = useMemo(() => chapters.filter((chapter) => chapter.subject_id === subject?.id), [chapters, subject?.id]);
  const progressMap = new Map(progress.map((item) => [item.topic_id, item]));
  const selectedTopic = topics.find((topic) => topic.id === selectedTopicId) ?? null;
  const selectedChapter = selectedTopic ? chapters.find((chapter) => chapter.id === selectedTopic.chapter_id) : null;
  const selectedLogs = selectedTopic ? logs.filter((log) => log.topic_id === selectedTopic.id).slice(0, 8) : [];
  const query = search.trim().toLocaleLowerCase('fa');

  const handleStatus = async (topicId: string, status: 'done' | 'in_progress') => {
    setSavingTopic(topicId);
    setActionError('');
    try {
      await onStatusChange(topicId, status);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'تغییر وضعیت انجام نشد.');
    }
    setSavingTopic(null);
  };

  return (
    <section className="topics-page">
      <div className="page-title-row">
        <div>
          <span className="eyebrow">نقشهٔ مسیر یادگیری</span>
          <h1>قدم‌به‌قدم جلو برو</h1>
          <p>مبحث‌هایی را که به پایان رسانده‌ای روشن کن؛ لازم نیست همه‌چیز را یک‌باره تمام کنی.</p>
        </div>
      </div>

      <div className="topic-toolbar surface-card">
        <div className="subject-tabs">
          {(['physics', 'math'] as const).map((slug) => {
            const item = subjects.find((subjectItem) => subjectItem.slug === slug);
            return item ? <button key={slug} className={subjectSlug === slug ? 'active' : ''} onClick={() => { setSubjectSlug(slug); setSelectedTopicId(null); }} type="button">{item.name}</button> : null;
          })}
        </div>
        <label className="search-box"><Icon name="search" size={17} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="جست‌وجوی مبحث…" aria-label="جست‌وجوی مبحث" /></label>
      </div>

      {actionError && <div className="form-alert error-alert">{actionError}</div>}
      <div className="topic-map-layout">
        <div className="chapter-list">
          {filteredChapters.map((chapter, index) => {
            const chapterTopics = topics.filter((topic) => topic.chapter_id === chapter.id && (!query || topic.title.toLocaleLowerCase('fa').includes(query)));
            if (query && chapterTopics.length === 0 && !chapter.title.toLocaleLowerCase('fa').includes(query)) return null;
            const doneCount = topics.filter((topic) => topic.chapter_id === chapter.id && progressMap.get(topic.id)?.status === 'done').length;
            const originalCount = topics.filter((topic) => topic.chapter_id === chapter.id).length;
            const chapterMatches = query && chapter.title.toLocaleLowerCase('fa').includes(query);
            const visibleTopics = chapterMatches && chapterTopics.length === 0
              ? topics.filter((topic) => topic.chapter_id === chapter.id)
              : chapterTopics;
            return (
              <details className="chapter-accordion" key={chapter.id} open={index === 0 || Boolean(query)}>
                <summary>
                  <span className="chapter-index">{formatFaNumber(chapter.order_index)}</span>
                  <span className="chapter-summary-copy"><strong>{chapter.title}</strong><small>{formatFaNumber(doneCount)} از {formatFaNumber(originalCount)} مبحث تکمیل‌شده</small></span>
                  <span className="chapter-mini-progress"><i style={{ width: `${originalCount ? (doneCount / originalCount) * 100 : 0}%` }} /></span>
                  <Icon name="chevron" size={17} />
                </summary>
                <div className="topic-cards-grid">
                  {visibleTopics.map((topic) => {
                    const state = progressMap.get(topic.id)?.status ?? 'not_started';
                    return (
                      <button key={topic.id} type="button" className={`topic-card ${state} ${selectedTopicId === topic.id ? 'selected-topic' : ''}`} onClick={() => setSelectedTopicId(topic.id)}>
                        <span className="topic-state-icon">{state === 'done' ? <Icon name="check" size={14} /> : state === 'in_progress' ? <span className="state-dot" /> : <span className="state-empty" />}</span>
                        <span>{topic.title}</span>
                      </button>
                    );
                  })}
                </div>
              </details>
            );
          })}
          {filteredChapters.length === 0 && <div className="empty-card">فهرست مباحث هنوز بارگذاری نشده است.</div>}
        </div>

        <aside className="surface-card topic-detail-card">
          {selectedTopic ? (
            <>
              <div className="detail-topline"><span className="eyebrow">جزئیات مبحث</span><button type="button" className="icon-button small" aria-label="بستن جزئیات" onClick={() => setSelectedTopicId(null)}><Icon name="close" size={17} /></button></div>
              <h3>{selectedTopic.title}</h3>
              <p className="detail-parent">{selectedChapter?.title}</p>
              <div className={`status-pill ${progressMap.get(selectedTopic.id)?.status ?? 'not_started'}`}>
                {progressMap.get(selectedTopic.id)?.status === 'done' ? 'تکمیل‌شده' : progressMap.get(selectedTopic.id)?.status === 'in_progress' ? 'در حال یادگیری' : 'هنوز شروع نشده'}
              </div>
              <button
                className={`button ${progressMap.get(selectedTopic.id)?.status === 'done' ? 'secondary-button' : 'primary-button'} full-button`}
                type="button"
                disabled={savingTopic === selectedTopic.id}
                onClick={() => void handleStatus(selectedTopic.id, progressMap.get(selectedTopic.id)?.status === 'done' ? 'in_progress' : 'done')}
              >
                {savingTopic === selectedTopic.id ? 'در حال ذخیره…' : progressMap.get(selectedTopic.id)?.status === 'done' ? 'بازگرداندن به در حال یادگیری' : 'علامت‌گذاری به‌عنوان تمام‌شده'}
                {progressMap.get(selectedTopic.id)?.status === 'done' ? <Icon name="refresh" size={17} /> : <Icon name="check" size={17} />}
              </button>
              <div className="detail-divider" />
              <h4>تاریخچهٔ مطالعه</h4>
              {selectedLogs.length === 0 ? (
                <p className="empty-detail">هنوز برای این مبحث ثبتی نداری. اولین ثبت می‌تواند همین امروز باشد.</p>
              ) : (
                <div className="topic-history">
                  {selectedLogs.map((log) => <div className="history-row" key={log.id}>
                    <span>{log.log_date}</span>
                    <span>{formatFaNumber(log.question_count)} سؤال</span>
                    <span>{formatDuration(log.study_minutes + log.practice_minutes)}</span>
                  </div>)}
                </div>
              )}
            </>
          ) : (
            <div className="topic-detail-empty">
              <div className="empty-illustration"><Icon name="book" size={30} /></div>
              <strong>یک مبحث را انتخاب کن</strong>
              <p>با انتخاب هر مبحث، وضعیت و تاریخچهٔ مطالعه‌اش را می‌بینی.</p>
            </div>
          )}
        </aside>
      </div>
      <div className="topic-status-legend"><span><i className="status-swatch done" /> تکمیل‌شده</span><span><i className="status-swatch progress" /> در حال یادگیری</span><span><i className="status-swatch idle" /> شروع‌نشده</span></div>
    </section>
  );
}
