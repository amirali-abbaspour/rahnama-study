import { lastDays, tehranDate, formatFaNumber } from '../lib/dates';
import type { StudyLog } from '../lib/types';

export default function StreakGrid({ logs }: { logs: StudyLog[] }) {
  const today = tehranDate();
  const days = lastDays(30, today);
  const active = new Set(logs.map((log) => log.log_date));
  const activeCount = days.filter((day) => active.has(day)).length;

  return (
    <section className="surface-card streak-card">
      <div className="section-heading compact-heading">
        <div>
          <span className="eyebrow">حضور تو در مسیر</span>
          <h3>۳۰ روز گذشته</h3>
        </div>
        <div className="streak-count"><strong>{formatFaNumber(activeCount)}</strong><span>روز ثبت‌شده</span></div>
      </div>
      <div className="streak-grid" aria-label="تقویم فعالیت ۳۰ روز گذشته">
        {days.map((day) => {
          const isToday = day === today;
          const hasLog = active.has(day);
          return (
            <div
              key={day}
              className={`streak-cell ${hasLog ? 'is-active' : ''} ${isToday ? 'is-today' : ''}`}
              title={`${day}${hasLog ? ' · ثبت مطالعه' : ' · روز استراحت یا بدون ثبت'}`}
              aria-label={`${day}، ${hasLog ? 'ثبت مطالعه' : 'بدون ثبت'}`}
            />
          );
        })}
      </div>
      <div className="streak-legend">
        <span><i className="legend-dot active-dot" /> روز ثبت‌شده</span>
        <span><i className="legend-dot" /> روز استراحت یا بدون ثبت</span>
        <span><i className="legend-outline" /> امروز</span>
      </div>
      <p className="soft-note">{active.has(today) ? 'امروز هم برای خودت وقت گذاشتی؛ همین قدم ارزشمند است.' : 'اگر امروز روز استراحتت بود، اشکالی ندارد؛ فردا ادامه بده. روزهای استراحت هم بخشی از مسیرند.'}</p>
    </section>
  );
}
