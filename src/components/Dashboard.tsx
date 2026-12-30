import { useEffect, useMemo, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { addDays, greeting, formatFaNumber, formatDuration, tehranDate } from '../lib/dates';
import { supabase } from '../lib/supabase';
import type { StudyData, TabId } from '../lib/types';
import Icon from './Icon';
import StreakGrid from './StreakGrid';
import WeeklyCard from './WeeklyCard';
import Achievements from './Achievements';
import WeeklyGoals from './WeeklyGoals';
import TasksCard from './TasksCard';
import { MistakeCard } from './MistakeNotebook';
import SmartReview from './SmartReview';
import StudyChain from './StudyChain';

interface DashboardProps {
  user: User;
  data: StudyData;
  onNavigate: (tab: TabId) => void;
  onRefresh: () => void;
  onReviewTopic: (topicId: string) => void;
  onLog: () => void;
  onOpenMistakes: () => void;
  onOneByOne: (topicId: string) => void;
  onOpenExams: (subsection: 'exam' | 'duel') => void;
}

export default function Dashboard({ user, data, onNavigate, onRefresh, onReviewTopic, onLog, onOpenMistakes, onOneByOne, onOpenExams }: DashboardProps) {
  const [goal, setGoal] = useState(data.profile?.daily_goal ?? '');
  const [goalEditing, setGoalEditing] = useState(!data.profile?.daily_goal);
  const [goalBusy, setGoalBusy] = useState(false);
  const [goalMessage, setGoalMessage] = useState('');

  useEffect(() => {
    setGoal(data.profile?.daily_goal ?? '');
    if (data.profile?.daily_goal) setGoalEditing(false);
  }, [data.profile?.daily_goal]);

  const topicsById = useMemo(() => new Map(data.topics.map((topic) => [topic.id, topic])), [data.topics]);
  const chaptersById = useMemo(() => new Map(data.chapters.map((chapter) => [chapter.id, chapter])), [data.chapters]);
  const progressById = useMemo(() => new Map(data.progress.map((item) => [item.topic_id, item.status])), [data.progress]);
  const recentLogs = data.logs.slice(0, 4);
  const todayKey = tehranDate();
  const reviewSuggestions = data.progress.flatMap((item) => {
    if (item.status !== 'done' || !item.completed_at) return [];
    const completedDay = tehranDate(new Date(item.completed_at));
    if (todayKey < addDays(completedDay, 3)) return [];
    const reviewedAfterCompletion = data.logs.some((log) => log.topic_id === item.topic_id && new Date(log.created_at).getTime() > new Date(item.completed_at!).getTime());
    const topic = topicsById.get(item.topic_id);
    return reviewedAfterCompletion || !topic ? [] : [{ topic, completedDay }];
  }).slice(0, 2);

  const saveGoal = async () => {
    if (!supabase) return;
    setGoalBusy(true);
    setGoalMessage('');
    const { error } = await supabase.from('profiles').update({ daily_goal: goal.trim() || null }).eq('id', user.id);
    setGoalBusy(false);
    if (error) setGoalMessage('ذخیرهٔ هدف انجام نشد. دوباره امتحان کن.');
    else {
      setGoalEditing(false);
      setGoalMessage('هدف دلخواهت ذخیره شد.');
      onRefresh();
    }
  };

  const subjectStats = data.subjects.map((subject) => {
    const subjectChapters = data.chapters.filter((chapter) => chapter.subject_id === subject.id);
    const subjectTopics = data.topics.filter((topic) => subjectChapters.some((chapter) => chapter.id === topic.chapter_id));
    const done = subjectTopics.filter((topic) => progressById.get(topic.id) === 'done').length;
    return { ...subject, total: subjectTopics.length, done, percent: subjectTopics.length ? Math.round((done / subjectTopics.length) * 100) : 0 };
  });

  const displayName = data.profile?.display_name || user.user_metadata?.display_name || user.email?.split('@')[0] || 'دوست من';

  return (
    <div className="dashboard-page">
      <section className="welcome-row">
        <div>
          <span className="eyebrow">{greeting()}، {displayName}</span>
          <h1>امروز چقدر پیشرفت کردی؟</h1>
          <p>با یک قدم کوچک، مسیرت را دوباره می‌سازی.</p>
        </div>
        <div className="welcome-bubble"><span>✦</span><small>پیشرفت، نه کمال</small></div>
      </section>

      <section className="hero-panel">
        <div className="hero-panel-copy">
          <span className="hero-tag"><Icon name="sparkles" size={14} /> مسیر خودت، با ریتم خودت</span>
          <h2>{goal ? 'هدف امروزت را به یاد داشته باش' : 'برای امروز یک نیت کوچک انتخاب کن'}</h2>
          {goalEditing ? (
            <div className="goal-edit-row">
              <input value={goal} onChange={(event) => setGoal(event.target.value)} placeholder="مثلاً: ۱۰ سؤال ریاضی حل کنم" maxLength={140} aria-label="هدف روزانهٔ من" />
              <button type="button" className="button hero-save-button" disabled={goalBusy} onClick={() => void saveGoal()}>{goalBusy ? '…' : 'ذخیره'}</button>
            </div>
          ) : (
            <div className="goal-display-row"><p>{goal}</p><button type="button" className="text-button" onClick={() => setGoalEditing(true)}>ویرایش هدف</button></div>
          )}
          {goalMessage && <small className="goal-message">{goalMessage}</small>}
        </div>
        <div className="hero-panel-art" aria-hidden="true"><div className="art-circle circle-a"/><div className="art-circle circle-b"/><div className="art-book"><Icon name="book" size={43}/></div><span className="art-star star-a">✦</span><span className="art-star star-b">✧</span></div>
        <button type="button" className="button hero-log-button" onClick={onLog}><Icon name="plus" size={19} /> ثبت مطالعه</button>
      </section>

      <SmartReview
        user={user}
        data={data}
        onOpenMistakes={onOpenMistakes}
        onOneByOne={onOneByOne}
        onLogTopic={onReviewTopic}
        onOpenExams={onOpenExams}
        onGoPath={() => onNavigate('path')}
      />

      <div className="home-frames">
        <StreakGrid logs={data.logs} subjects={data.subjects} chapters={data.chapters} topics={data.topics} />
        <TasksCard user={user} kind="challenge" onPointsChanged={onRefresh} />
        <WeeklyGoals user={user} goals={data.weeklyGoals} onChanged={onRefresh} />
        <div className="recommended-frame"><TasksCard user={user} kind="recommended" onPointsChanged={onRefresh} /></div>
        <MistakeCard onOpen={onOpenMistakes} />
        <StudyChain logs={data.logs} onPointsChanged={onRefresh} />
      </div>

      <div className="dashboard-grid">
        <div className="dashboard-main-column">
          {reviewSuggestions.length > 0 && <section className="surface-card review-card">
            <div className="section-heading compact-heading"><div><span className="eyebrow">مرور فاصله‌دار</span><h3>وقت یک مرور کوتاه رسیده</h3></div><span className="review-spark">✦</span></div>
            <p>چند روز از تکمیل این مبحث گذشته؛ دو سؤال مرور می‌تواند کمک کند آموخته‌هایت ماندگارتر شوند.</p>
            {reviewSuggestions.map(({ topic, completedDay }) => <div className="review-row" key={topic.id}><div><strong>{topic.title}</strong><small>تکمیل‌شده در {completedDay}</small></div><button type="button" className="button secondary-button" onClick={() => onReviewTopic(topic.id)}>۲ سؤال مرور کن <Icon name="arrow" size={15}/></button></div>)}
          </section>}
          <section className="surface-card subject-progress-card">
            <div className="section-heading compact-heading"><div><span className="eyebrow">نقشهٔ کلی یادگیری</span><h3>مسیر درس‌ها</h3></div><button type="button" className="text-button" onClick={() => onNavigate('path')}>دیدن همهٔ مباحث <Icon name="arrow" size={15}/></button></div>
            <div className="subject-progress-list">
              {subjectStats.map((subject) => (
                <div className="subject-progress-row" key={subject.id}>
                  <div className={`subject-symbol ${subject.slug}`}>{subject.slug === 'physics' ? 'Φ' : '∑'}</div>
                  <div className="subject-progress-content"><div className="subject-progress-label"><strong>{subject.name}</strong><span>{formatFaNumber(subject.done)} از {formatFaNumber(subject.total)} مبحث</span></div><div className="progress-track"><i className={subject.slug} style={{ width: `${subject.percent}%` }} /></div></div>
                  <strong className="percent-label">{formatFaNumber(subject.percent)}٪</strong>
                </div>
              ))}
              {subjectStats.length === 0 && <p className="empty-inline">فهرست درس‌ها هنوز بارگذاری نشده است.</p>}
            </div>
          </section>
          <WeeklyCard logs={data.logs} progress={data.progress} />
        </div>

        <div className="dashboard-side-column">
          <section className="surface-card points-card">
            <div className="points-orb"><Icon name="sparkles" size={27}/></div>
            <span className="eyebrow">امتیازهای تو</span>
            <strong className="points-value">{formatFaNumber(data.points?.total_points ?? 0)}</strong>
            <span className="points-caption">هر ثبت مطالعه = ۱۰ امتیاز</span>
            <div className="points-divider" />
            <div className="streak-metrics"><div><strong>{formatFaNumber(data.points?.current_streak ?? 0)}</strong><small>زنجیرهٔ فعلی</small></div><div><strong>{formatFaNumber(data.points?.longest_streak ?? 0)}</strong><small>بهترین زنجیره</small></div></div>
            <p className="soft-note">استراحت بخشی از مسیر است؛ زنجیره فقط یک نشانه است، نه معیار ارزش تو.</p>
          </section>

          <section className="surface-card recent-card">
            <div className="section-heading compact-heading"><div><span className="eyebrow">قدم‌های اخیر</span><h3>آخرین ثبت‌ها</h3></div><Icon name="clock" size={19}/></div>
            {recentLogs.length === 0 ? (
              <div className="recent-empty"><span>☀</span><strong>شروع مسیر با توست</strong><p>اولین ثبتت را انجام بده؛ قرار نیست از همان اول همه‌چیز کامل باشد.</p><button className="text-button" type="button" onClick={onLog}>ثبت اولین مطالعه <Icon name="arrow" size={15}/></button></div>
            ) : (
              <div className="recent-list">{recentLogs.map((log) => {
                const topic = topicsById.get(log.topic_id);
                const chapter = topic ? chaptersById.get(topic.chapter_id) : null;
                return <div className="recent-item" key={log.id}><span className="recent-bullet"/><div><strong>{topic?.title ?? 'مبحث'}</strong><small>{chapter?.title ?? 'درس'} · {log.log_date}</small></div><span className="recent-duration">{formatDuration(log.study_minutes + log.practice_minutes)}</span></div>;
              })}</div>
            )}
          </section>
          <Achievements achievements={data.achievements} earned={data.userAchievements} />
        </div>
      </div>
    </div>
  );
}
