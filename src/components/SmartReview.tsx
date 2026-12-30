import { useEffect, useMemo, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { addDays, formatDuration, formatFaNumber, tehranDate } from '../lib/dates';
import { supabase } from '../lib/supabase';
import {
  buildSmartPack,
  buildWeeklyReport,
  emptyExtra,
  type ExtraData,
  type PackAction,
  type PackItem,
} from '../lib/smartReview';
import { ebbinghausStageLabel, formatReviewDate } from '../lib/ebbinghaus';
import type {
  CompleteTopicReviewResult,
  DueReviewsResult,
  MistakeRow,
  PointEvent,
  StudyData,
} from '../lib/types';
import Icon from './Icon';

interface SmartReviewProps {
  user: User;
  data: StudyData;
  onOpenMistakes: () => void;
  onOneByOne: (topicId: string) => void;
  onLogTopic: (topicId: string) => void;
  onOpenExams: (subsection: 'exam' | 'duel') => void;
  onGoPath: () => void;
}

const WEEKDAY_FA = ['یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه', 'شنبه'];

function weekdayFa(dateKey: string): string {
  return WEEKDAY_FA[new Date(`${dateKey}T12:00:00.000Z`).getUTCDay()];
}

function deltaText(current: number, previous: number, unit: string): string {
  const diff = current - previous;
  if (diff === 0) return `مثل هفتهٔ قبل (${formatFaNumber(current)} ${unit})`;
  return diff > 0
    ? `${formatFaNumber(diff)} ${unit} بیشتر از هفتهٔ قبل`
    : `${formatFaNumber(Math.abs(diff))} ${unit} کمتر از هفتهٔ قبل`;
}

export default function SmartReview({
  user,
  data,
  onOpenMistakes,
  onOneByOne,
  onLogTopic,
  onOpenExams,
  onGoPath,
}: SmartReviewProps) {
  const [extra, setExtra] = useState<ExtraData>(emptyExtra);
  const [extraReady, setExtraReady] = useState(false);
  const [packOpen, setPackOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [completedReviewIds, setCompletedReviewIds] = useState<string[]>([]);
  const [pendingReviewId, setPendingReviewId] = useState<string | null>(null);
  const [reviewMessage, setReviewMessage] = useState('');
  const today = tehranDate();
  const [manualDone, setManualDone] = useState<string[]>(() => {
    try {
      const raw = window.localStorage.getItem(`rahnama-pack-${today}`);
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    if (!supabase) return;
    let cancelled = false;
    const since = addDays(today, -13);
    void (async () => {
      const [events, mistakes, exams, attempts, duels, dueReviews] = await Promise.all([
        supabase
          .from('point_events')
          .select('*')
          .eq('user_id', user.id)
          .gte('created_at', `${since}T00:00:00.000Z`)
          .order('created_at', { ascending: false })
          .limit(2000),
        supabase.from('mistake_notebook').select('*').eq('user_id', user.id),
        supabase.from('exams').select('id').eq('is_active', true),
        supabase.from('exam_attempts').select('exam_id,created_at').eq('user_id', user.id),
        supabase.rpc('list_open_duels'),
        supabase.rpc('get_due_reviews'),
      ]);
      if (cancelled) return;
      const attemptRows = (attempts.data ?? []) as Array<{ exam_id: string; created_at: string }>;
      const attempted = new Set(attemptRows.map((row) => row.exam_id));
      const examRows = (exams.data ?? []) as Array<{ id: string }>;
      setExtra({
        pointEvents: (events.error ? [] : events.data ?? []) as PointEvent[],
        mistakes: (mistakes.error ? [] : mistakes.data ?? []) as MistakeRow[],
        dueTopicReviews: dueReviews.error
          ? []
          : ((dueReviews.data as DueReviewsResult | null)?.reviews ?? []),
        availableExams: exams.error ? 0 : examRows.filter((exam) => !attempted.has(exam.id)).length,
        examAttemptedToday: attemptRows.some((row) => tehranDate(new Date(row.created_at)) === today),
        openDuels: duels.error ? 0 : ((duels.data ?? []) as unknown[]).length,
      });
      setExtraReady(true);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.id, data.logs.length, data.points?.total_points]);

  const pack = useMemo(
    () =>
      buildSmartPack(
        data,
        {
          ...extra,
          dueTopicReviews: extra.dueTopicReviews.filter(
            (review) => !completedReviewIds.includes(review.topic_id),
          ),
        },
        today,
      ),
    [data, extra, today, completedReviewIds],
  );
  const report = useMemo(() => buildWeeklyReport(data, extra, today), [data, extra, today]);

  const toggleManual = (item: PackItem) => {
    if (item.done) return;
    setManualDone((current) => {
      const next = current.includes(item.id)
        ? current.filter((id) => id !== item.id)
        : [...current, item.id];
      try {
        window.localStorage.setItem(`rahnama-pack-${today}`, JSON.stringify(next));
      } catch {
        /* manual checks are optional */
      }
      return next;
    });
  };

  const completeTopicReview = async (item: PackItem, recalled: boolean) => {
    if (!supabase || !item.topicReview || pendingReviewId) return;
    setPendingReviewId(item.topicReview.topic_id);
    setReviewMessage('');
    const { data: result, error } = await supabase.rpc('complete_topic_review', {
      p_topic_id: item.topicReview.topic_id,
      p_recalled: recalled,
    });
    setPendingReviewId(null);
    if (error || !result) {
      setReviewMessage('ثبت نتیجهٔ مرور انجام نشد. دوباره امتحان کن.');
      return;
    }
    const outcome = result as CompleteTopicReviewResult;
    setCompletedReviewIds((current) =>
      current.includes(item.topicReview!.topic_id)
        ? current
        : [...current, item.topicReview!.topic_id],
    );
    setReviewMessage(
      recalled
        ? `آفرین! «${item.topicReview.topic_title}» به ${ebbinghausStageLabel(outcome.stage)} رفت؛ مرور بعدی ${formatReviewDate(outcome.next_due_at)} است.`
        : `اشکالی ندارد؛ «${item.topicReview.topic_title}» از اول شروع می‌شود و فردا دوباره برای مرور برمی‌گردد.`,
    );
  };

  const runAction = (action: PackAction) => {
    setPackOpen(false);
    if (action.kind === 'mistakes') onOpenMistakes();
    else if (action.kind === 'onebyone') onOneByOne(action.topicId);
    else if (action.kind === 'log') onLogTopic(action.topicId);
    else if (action.kind === 'exam') onOpenExams('exam');
    else if (action.kind === 'duel') onOpenExams('duel');
    else onGoPath();
  };

  const doneCount = pack.items.filter((item) => item.done || manualDone.includes(item.id)).length;
  const maxDayMinutes = Math.max(1, ...report.days.map((day) => day.minutes));

  const packList = (
    <div className="pack-list">
      {reviewMessage && <div className="form-alert info-alert" role="status">{reviewMessage}</div>}
      {pack.items.map((item) => {
        const done = item.done || manualDone.includes(item.id);
        return (
          <div className={`pack-item ${done ? 'is-done' : ''}`} key={item.id}>
            <button
              type="button"
              className="pack-check"
              aria-label={done ? 'انجام شده' : 'علامت‌زدن به‌عنوان انجام‌شده'}
              aria-pressed={done}
              onClick={() => toggleManual(item)}
            >
              {done && <Icon name="check" size={15} />}
            </button>
            <div className="pack-item-copy">
              <strong>{item.title}</strong>
              <small>{item.detail}</small>
            </div>
            {!done && item.topicReview ? (
              <div className="pack-actions">
                <button
                  type="button"
                  className="button primary-button pack-action"
                  disabled={pendingReviewId === item.topicReview.topic_id}
                  onClick={() => void completeTopicReview(item, true)}
                >
                  یادم بود
                </button>
                <button
                  type="button"
                  className="button secondary-button pack-action"
                  disabled={pendingReviewId === item.topicReview.topic_id}
                  onClick={() => void completeTopicReview(item, false)}
                >
                  یادم نبود
                </button>
                <button type="button" className="button secondary-button pack-action" onClick={() => onLogTopic(item.topicReview!.topic_id)}>
                  ثبت مطالعه
                </button>
                <button type="button" className="button secondary-button pack-action" onClick={() => onOneByOne(item.topicReview!.topic_id)}>
                  یکی‌یکی
                </button>
              </div>
            ) : !done ? (
              <button type="button" className="button secondary-button pack-action" onClick={() => runAction(item.action)}>
                {item.actionLabel}
                <Icon name="arrow" size={14} />
              </button>
            ) : null}
          </div>
        );
      })}
      {pack.items.length === 0 && (
        <p className="empty-inline">
          برای امروز پیشنهاد خاصی نیست؛ اشتباه سررسیده‌ای نداری و مسیرت به‌روز است. یک ثبت مطالعهٔ کوتاه زنجیره‌ات را نگه می‌دارد.
        </p>
      )}
    </div>
  );

  const narrative: string[] = [];
  if (report.hasData) {
    narrative.push(
      `این هفته ${formatDuration(report.current.minutes)} مطالعه و تمرین ثبت کرده‌ای؛ ${deltaText(report.current.minutes, report.previous.minutes, 'دقیقه')}.`,
    );
    narrative.push(
      `${formatFaNumber(report.current.questions)} سؤال حل کرده‌ای و ${formatFaNumber(report.current.points)} امتیاز گرفته‌ای (${deltaText(report.current.points, report.previous.points, 'امتیاز')}).`,
    );
    narrative.push(
      report.current.activeDays > 0
        ? `در ${formatFaNumber(report.current.activeDays)} روز از ۷ روز گذشته فعال بوده‌ای${report.bestDay ? ` و بهترین روزت ${weekdayFa(report.bestDay.dateKey)} با ${formatDuration(report.bestDay.minutes)} بوده` : ''}.`
        : 'این هفته هنوز ثبت مطالعه‌ای نداری؛ یک شروع کوچک، هفته را برمی‌گرداند.',
    );
    if (report.strongestSubject) {
      narrative.push(
        `قوی‌ترین درس این هفته‌ات ${report.strongestSubject.name} بوده${report.strongestTopic ? ` و بیشتر روی «${report.strongestTopic.topic.title}» وقت گذاشته‌ای` : ''}.`,
      );
    }
    if (report.neglectedTopic) {
      narrative.push(`«${report.neglectedTopic.topic.title}» در جریان مانده و مدتی است سراغش نرفته‌ای.`);
    }
    if (report.mistakesFixed > 0) {
      narrative.push(`${formatFaNumber(report.mistakesFixed)} مرور موفق در دفتر اشتباه‌ها انجام داده‌ای.`);
    }
    if (report.closestDegree) {
      const { context, next, remainingMinutes, remainingQuestions } = report.closestDegree;
      narrative.push(
        `نزدیک‌ترین مدرک بعدی‌ات ${next.title}ِ «${context.topic.title}» است؛ ${remainingMinutes > 0 ? `${formatDuration(remainingMinutes)} مطالعه` : 'مطالعه‌اش کامل است'}${remainingQuestions > 0 ? ` و ${formatFaNumber(remainingQuestions)} سؤال` : ''} تا آن فاصله داری.`,
      );
    }
  }

  const suggestions: string[] = [];
  if (report.hasData) {
    const focus = report.neglectedTopic ?? pack.weakestTopic ?? pack.nextTopic;
    if (focus) suggestions.push(`تمرکز هفتهٔ بعد را روی «${focus.topic.title}» بگذار و تمامش کن.`);
    suggestions.push(
      `هدف روزانه‌ات را ${formatDuration(report.dailyTargetMinutes)} بگذار؛ کمی بیشتر از میانگین این هفته‌ات است.`,
    );
    suggestions.push(
      pack.dueMistakes > 0
        ? `${formatFaNumber(pack.dueMistakes)} اشتباه سررسیده داری؛ در موعد ابینگهاوس مرورشان کن تا به مرحلهٔ بعد بروند.`
        : 'هر روز دست‌کم ۵ سؤال یکی‌یکی حل کن تا دفتر اشتباه‌ها و مرور فاصله‌دارت زنده بماند.',
    );
  }

  const reportBody = !report.hasData ? (
    <p className="empty-inline">
      هنوز داده‌ای برای گزارش نیست. اولین مطالعه‌ات را ثبت کن؛ از همان روز، گزارش هفتگی استاد راهنما با عددهای واقعی خودت ساخته می‌شود.
    </p>
  ) : (
    <>
      <div className="mentor-stats">
        <div><strong>{formatDuration(report.current.minutes)}</strong><small>مطالعه و تمرین</small></div>
        <div><strong>{formatFaNumber(report.current.questions)}</strong><small>سؤال حل‌شده</small></div>
        <div><strong>{formatFaNumber(report.current.points)}</strong><small>امتیاز هفته</small></div>
        <div><strong>{formatFaNumber(report.current.activeDays)} از ۷</strong><small>روز فعال</small></div>
      </div>
      <div className="mentor-chart" role="img" aria-label="نمودار دقیقه‌های مطالعهٔ ۷ روز اخیر">
        {report.days.map((day) => (
          <div className="mentor-bar-col" key={day.dateKey}>
            <span className="mentor-bar-value">{day.minutes > 0 ? formatFaNumber(day.minutes) : ''}</span>
            <div className="mentor-bar-track">
              <i style={{ height: `${Math.max(3, Math.round((day.minutes / maxDayMinutes) * 100))}%` }} />
            </div>
            <small>{weekdayFa(day.dateKey)}</small>
          </div>
        ))}
      </div>
      <div className="mentor-narrative">
        {narrative.map((sentence) => (
          <p key={sentence}>{sentence}</p>
        ))}
      </div>
      <div className="mentor-suggestions">
        <strong>پیشنهاد هفتهٔ بعد</strong>
        <ol>
          {suggestions.map((suggestion) => (
            <li key={suggestion}>{suggestion}</li>
          ))}
        </ol>
      </div>
    </>
  );

  return (
    <>
      <section className="surface-card smart-review-card">
        <div className="section-heading compact-heading">
          <div>
            <span className="eyebrow">بستهٔ روزانهٔ تو</span>
            <h3>مرور هوشمند امروز</h3>
          </div>
          <span className="smart-review-progress">
            {formatFaNumber(doneCount)} از {formatFaNumber(pack.items.length)} انجام شده
          </span>
        </div>
        {!extraReady && pack.items.length === 0 ? (
          <p className="empty-inline">داریم بستهٔ امروزت را از روی داده‌هایت می‌سازیم…</p>
        ) : (
          packList
        )}
        <button type="button" className="text-button" onClick={() => setPackOpen(true)}>
          چرا این پیشنهادها؟ <Icon name="arrow" size={14} />
        </button>
      </section>

      <section className="surface-card mentor-card">
        <div className="section-heading compact-heading">
          <div>
            <span className="eyebrow">نگاه استاد راهنما</span>
            <h3>گزارش هفتگی</h3>
          </div>
          <span className="mistake-card-icon"><Icon name="chart" size={19} /></span>
        </div>
        {report.hasData ? (
          <p className="mentor-summary">
            این هفته {formatDuration(report.current.minutes)} خوانده‌ای، {formatFaNumber(report.current.questions)} سؤال حل کرده‌ای و{' '}
            {formatFaNumber(report.current.points)} امتیاز گرفته‌ای؛ {deltaText(report.current.minutes, report.previous.minutes, 'دقیقه')} نسبت به هفتهٔ قبل.
          </p>
        ) : (
          <p className="mentor-summary">با اولین ثبت مطالعه، گزارش هفتگی‌ات اینجا ساخته می‌شود.</p>
        )}
        <button type="button" className="button secondary-button" onClick={() => setReportOpen(true)}>
          دیدن گزارش کامل <Icon name="arrow" size={15} />
        </button>
      </section>

      {packOpen && (
        <div className="certificate-backdrop" role="dialog" aria-modal="true" aria-label="مرور هوشمند امروز">
          <div className="smart-modal surface-card">
            <button type="button" className="certificate-close" onClick={() => setPackOpen(false)} aria-label="بستن">
              <Icon name="close" size={17} />
            </button>
            <span className="eyebrow">بستهٔ روزانهٔ تو</span>
            <h3>مرور هوشمند امروز</h3>
            <p className="soft-note">
              این بسته بر اساس منحنی فراموشی ابینگهاوس چیده شده است: مطلب تازه‌خوانده‌شده اول
              فردا، بعد ۳، ۷، ۱۴ و ۳۰ روز بعد برای مرور برمی‌گردد. اگر در موعد یادت بود، به
              فاصلهٔ بعدی می‌رود؛ اگر یادت نبود، از مرور فردا دوباره شروع می‌شود. اشتباه‌ها هم
              همین چرخه را دارند و موفقیت در مرور ۳۰ روزه یعنی آن سؤال کاملاً یاد گرفته شده است.
              بعد از مرورهای سررسیده، مبحث رهاشده، درس کم‌تمرین هفته و مبحث بعدی مسیر می‌آیند.
            </p>
            {packList}
          </div>
        </div>
      )}

      {reportOpen && (
        <div className="certificate-backdrop" role="dialog" aria-modal="true" aria-label="گزارش هفتگی استاد راهنما">
          <div className="smart-modal surface-card">
            <button type="button" className="certificate-close" onClick={() => setReportOpen(false)} aria-label="بستن">
              <Icon name="close" size={17} />
            </button>
            <span className="eyebrow">نگاه استاد راهنما</span>
            <h3>گزارش هفتگی</h3>
            {reportBody}
          </div>
        </div>
      )}
    </>
  );
}
