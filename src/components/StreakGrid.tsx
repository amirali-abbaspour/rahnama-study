import { useMemo, useState } from 'react';
import { lastDays, tehranDate, formatFaNumber, formatDuration } from '../lib/dates';
import type { Chapter, StudyLog, Subject, Topic } from '../lib/types';
import Icon from './Icon';

interface StreakGridProps {
  logs: StudyLog[];
  subjects: Subject[];
  chapters: Chapter[];
  topics: Topic[];
}

// Color stops by total minutes in a day: white -> red -> yellow -> green -> blue -> purple -> gold.
const STOPS: { minutes: number; rgb: [number, number, number] }[] = [
  { minutes: 0, rgb: [255, 255, 255] },
  { minutes: 60, rgb: [220, 68, 68] },
  { minutes: 120, rgb: [240, 197, 66] },
  { minutes: 180, rgb: [45, 168, 107] },
  { minutes: 240, rgb: [66, 110, 220] },
  { minutes: 300, rgb: [139, 92, 246] },
];

function dayColor(minutes: number): string {
  if (minutes >= 360) {
    return 'linear-gradient(135deg, #f6d365 0%, #d4af37 45%, #fff3b0 60%, #c9962e 100%)';
  }
  for (let i = 1; i < STOPS.length; i += 1) {
    const prev = STOPS[i - 1];
    const next = STOPS[i];
    if (minutes <= next.minutes) {
      const t = (minutes - prev.minutes) / (next.minutes - prev.minutes);
      const rgb = prev.rgb.map((value, channel) => Math.round(value + (next.rgb[channel] - value) * t));
      return `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
    }
  }
  const last = STOPS[STOPS.length - 1].rgb;
  return `rgb(${last[0]}, ${last[1]}, ${last[2]})`;
}

function faDateLabel(dateKey: string): string {
  try {
    return new Intl.DateTimeFormat('fa-IR', { timeZone: 'Asia/Tehran', weekday: 'long', day: 'numeric', month: 'long' })
      .format(new Date(`${dateKey}T12:00:00.000Z`));
  } catch {
    return dateKey;
  }
}

export default function StreakGrid({ logs, subjects, chapters, topics }: StreakGridProps) {
  const today = tehranDate();
  const days = lastDays(30, today);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);

  const minutesByDay = useMemo(() => {
    const map = new Map<string, number>();
    for (const log of logs) {
      map.set(log.log_date, (map.get(log.log_date) ?? 0) + log.study_minutes + log.practice_minutes);
    }
    return map;
  }, [logs]);
  const activeCount = days.filter((day) => (minutesByDay.get(day) ?? 0) > 0).length;

  const topicsById = useMemo(() => new Map(topics.map((topic) => [topic.id, topic])), [topics]);
  const chaptersById = useMemo(() => new Map(chapters.map((chapter) => [chapter.id, chapter])), [chapters]);
  const subjectsById = useMemo(() => new Map(subjects.map((subject) => [subject.id, subject])), [subjects]);

  const dayLogs = selectedDay ? logs.filter((log) => log.log_date === selectedDay) : [];
  const dayMinutes = dayLogs.reduce((sum, log) => sum + log.study_minutes + log.practice_minutes, 0);
  const dayQuestions = dayLogs.reduce((sum, log) => sum + log.question_count, 0);

  return (
    <section className="surface-card streak-card">
      <div className="section-heading compact-heading">
        <div>
          <span className="eyebrow">حضور تو در مسیر</span>
          <h3>عملکرد رنگی</h3>
        </div>
        <div className="streak-count"><strong>{formatFaNumber(activeCount)}</strong><span>روز ثبت‌شده</span></div>
      </div>
      <div className="streak-grid" aria-label="عملکرد رنگی ۳۰ روز گذشته">
        {days.map((day) => {
          const minutes = minutesByDay.get(day) ?? 0;
          const isToday = day === today;
          return (
            <button
              key={day}
              type="button"
              className={`streak-cell ${isToday ? 'is-today' : ''} ${selectedDay === day ? 'is-selected' : ''}`}
              style={{ background: dayColor(minutes) }}
              title={`${faDateLabel(day)} · ${minutes > 0 ? formatDuration(minutes) : 'بدون ثبت'}`}
              aria-label={`${faDateLabel(day)}، ${minutes > 0 ? formatDuration(minutes) : 'بدون ثبت'}؛ دیدن گزارش روز`}
              onClick={() => setSelectedDay(selectedDay === day ? null : day)}
            />
          );
        })}
      </div>
      <div className="streak-legend color-legend">
        <span><i className="legend-swatch" style={{ background: dayColor(0) }} /> بدون مطالعه</span>
        <span><i className="legend-swatch" style={{ background: dayColor(60) }} /> ۱ ساعت</span>
        <span><i className="legend-swatch" style={{ background: dayColor(120) }} /> ۲ ساعت</span>
        <span><i className="legend-swatch" style={{ background: dayColor(180) }} /> ۳ ساعت</span>
        <span><i className="legend-swatch" style={{ background: dayColor(240) }} /> ۴ ساعت</span>
        <span><i className="legend-swatch" style={{ background: dayColor(300) }} /> ۵ ساعت</span>
        <span><i className="legend-swatch" style={{ background: dayColor(360) }} /> ۶ ساعت به بالا</span>
        <span><i className="legend-outline" /> امروز</span>
      </div>
      <p className="soft-note">روی هر مربع بزن تا گزارش همان روز را ببینی. رنگ هر روز با مجموع زمان مطالعه و تمرین همان روز پررنگ‌تر می‌شود.</p>

      {selectedDay && (
        <div className="day-report" role="region" aria-label={`گزارش ${faDateLabel(selectedDay)}`}>
          <div className="day-report-heading">
            <strong>گزارش {faDateLabel(selectedDay)}</strong>
            <button type="button" className="icon-button small" aria-label="بستن گزارش روز" onClick={() => setSelectedDay(null)}>
              <Icon name="close" size={16} />
            </button>
          </div>
          {dayLogs.length === 0 ? (
            <p className="empty-detail">در این روز ثبتی نداری؛ روز استراحت هم بخشی از مسیر است.</p>
          ) : (
            <>
              <div className="day-report-summary">
                <span>مجموع زمان: <strong>{formatDuration(dayMinutes)}</strong></span>
                <span>سؤال‌های حل‌شده: <strong>{formatFaNumber(dayQuestions)}</strong></span>
                <span>امتیاز ثبت مطالعه: <strong>{formatFaNumber(dayLogs.reduce((sum, log) => sum + Math.floor((log.study_minutes + log.practice_minutes) / 15) + Math.floor(log.question_count / 3), 0))}</strong></span>
              </div>
              <ul className="day-report-list">
                {dayLogs.map((log) => {
                  const topic = topicsById.get(log.topic_id);
                  const chapter = topic ? chaptersById.get(topic.chapter_id) : undefined;
                  const subject = chapter ? subjectsById.get(chapter.subject_id) : undefined;
                  return (
                    <li key={log.id}>
                      <div>
                        <strong>{topic?.title ?? 'مبحث'}</strong>
                        <small>{[subject?.name, chapter?.title].filter(Boolean).join(' · ')}</small>
                      </div>
                      <span>
                        {formatDuration(log.study_minutes + log.practice_minutes)}
                        {log.question_count > 0 && <> · {formatFaNumber(log.question_count)} سؤال</>}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>
      )}
    </section>
  );
}
