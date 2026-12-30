import { addDays, formatDuration, formatFaNumber, relativeDelta, tehranDate } from '../lib/dates';
import type { StudyLog, TopicProgress } from '../lib/types';
import Icon from './Icon';

interface WeeklyCardProps {
  logs: StudyLog[];
  progress: TopicProgress[];
}

export default function WeeklyCard({ logs, progress }: WeeklyCardProps) {
  const today = tehranDate();
  const currentStart = addDays(today, -6);
  const previousStart = addDays(today, -13);
  const inRange = (date: string, start: string, end: string) => date >= start && date <= end;
  const currentLogs = logs.filter((log) => inRange(log.log_date, currentStart, today));
  const previousLogs = logs.filter((log) => inRange(log.log_date, previousStart, addDays(currentStart, -1)));
  const currentDone = progress.filter((item) => item.status === 'done' && item.completed_at && inRange(tehranDate(new Date(item.completed_at)), currentStart, today)).length;
  const previousDone = progress.filter((item) => item.status === 'done' && item.completed_at && inRange(tehranDate(new Date(item.completed_at)), previousStart, addDays(currentStart, -1))).length;

  const totalQuestions = (rows: StudyLog[]) => rows.reduce((sum, item) => sum + item.question_count, 0);
  const totalMinutes = (rows: StudyLog[]) => rows.reduce((sum, item) => sum + item.study_minutes + item.practice_minutes, 0);
  const currentQuestions = totalQuestions(currentLogs);
  const previousQuestions = totalQuestions(previousLogs);
  const currentMinutes = totalMinutes(currentLogs);
  const previousMinutes = totalMinutes(previousLogs);
  const currentDays = new Set(currentLogs.map((item) => item.log_date)).size;

  return (
    <section className="surface-card weekly-card">
      <div className="section-heading compact-heading">
        <div>
          <span className="eyebrow">نگاهی به مسیرت</span>
          <h3>خلاصه ۷ روز اخیر</h3>
        </div>
        <div className="weekly-icon"><Icon name="calendar" size={21} /></div>
      </div>
      <div className="weekly-stats">
        <div className="weekly-stat">
          <span className="stat-label">تعداد سؤال</span>
          <strong>{formatFaNumber(currentQuestions)}</strong>
          <small>{relativeDelta(currentQuestions, previousQuestions)} نسبت به ۷ روز قبل</small>
        </div>
        <div className="weekly-stat">
          <span className="stat-label">زمان یادگیری</span>
          <strong>{formatDuration(currentMinutes)}</strong>
          <small>{relativeDelta(currentMinutes, previousMinutes)} نسبت به ۷ روز قبل</small>
        </div>
        <div className="weekly-stat">
          <span className="stat-label">مبحث‌های تکمیل‌شده</span>
          <strong>{formatFaNumber(currentDone)}</strong>
          <small>{relativeDelta(currentDone, previousDone)} نسبت به ۷ روز قبل</small>
        </div>
      </div>
      <div className="weekly-footer"><span><i className="legend-dot active-dot" /> {formatFaNumber(currentDays)} روز همراهی در این هفته</span><span>هفتهٔ قبل، مبنای مقایسه است.</span></div>
    </section>
  );
}
