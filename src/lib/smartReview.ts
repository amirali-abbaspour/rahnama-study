import { addDays, lastDays, tehranDate } from './dates';
import { DEGREE_LEVELS, degreeForTotals, topicTotals, type DegreeLevel } from './degrees';
import { ebbinghausStageLabel, formatReviewDate } from './ebbinghaus';
import type { DueTopicReview, MistakeRow, PointEvent, StudyData, Subject, Topic } from './types';

export interface TopicContext {
  topic: Topic;
  chapterTitle: string;
  subject: Subject | null;
}

export type PackAction =
  | { kind: 'mistakes' }
  | { kind: 'onebyone'; topicId: string }
  | { kind: 'log'; topicId: string }
  | { kind: 'exam' }
  | { kind: 'duel' }
  | { kind: 'path' };

export interface PackItem {
  id: string;
  title: string;
  detail: string;
  actionLabel: string;
  action: PackAction;
  done: boolean;
  topicReview?: DueTopicReview;
}

export interface SmartPack {
  items: PackItem[];
  isNewUser: boolean;
  dueTopicReviews: DueTopicReview[];
  dueMistakes: number;
  staleTopics: TopicContext[];
  nextTopic: TopicContext | null;
  weakestSubject: Subject | null;
  weakestTopic: TopicContext | null;
  availableExams: number;
  openDuels: number;
}

export interface ExtraData {
  pointEvents: PointEvent[];
  mistakes: MistakeRow[];
  dueTopicReviews: DueTopicReview[];
  availableExams: number;
  examAttemptedToday: boolean;
  openDuels: number;
}

export const emptyExtra: ExtraData = {
  pointEvents: [],
  mistakes: [],
  dueTopicReviews: [],
  availableExams: 0,
  examAttemptedToday: false,
  openDuels: 0,
};

function orderedTopics(data: StudyData): TopicContext[] {
  const chapters = [...data.chapters].sort((a, b) => a.order_index - b.order_index);
  const subjectsById = new Map(data.subjects.map((subject) => [subject.id, subject]));
  const result: TopicContext[] = [];
  for (const chapter of chapters) {
    const topics = data.topics
      .filter((topic) => topic.chapter_id === chapter.id)
      .sort((a, b) => a.order_index - b.order_index);
    for (const topic of topics) {
      result.push({ topic, chapterTitle: chapter.title, subject: subjectsById.get(chapter.subject_id) ?? null });
    }
  }
  return result;
}

const logMinutes = (log: StudyData['logs'][number]) => log.study_minutes + log.practice_minutes;

export function buildSmartPack(data: StudyData, extra: ExtraData, today = tehranDate()): SmartPack {
  const excluded = new Set(data.excludedTopics.map((item) => item.topic_id));
  const progressById = new Map(data.progress.map((item) => [item.topic_id, item]));
  const ordered = orderedTopics(data).filter((item) => !excluded.has(item.topic.id));
  const lastLogByTopic = new Map<string, string>();
  const minutesTodayByTopic = new Map<string, number>();
  for (const log of data.logs) {
    const previous = lastLogByTopic.get(log.topic_id);
    if (!previous || log.log_date > previous) lastLogByTopic.set(log.topic_id, log.log_date);
    if (log.log_date === today) {
      minutesTodayByTopic.set(log.topic_id, (minutesTodayByTopic.get(log.topic_id) ?? 0) + logMinutes(log));
    }
  }

  const now = Date.now();
  const dueMistakes = extra.mistakes.filter(
    (mistake) => !mistake.resolved_at && new Date(mistake.due_at).getTime() <= now,
  ).length;
  const resolvedToday = extra.pointEvents.filter(
    (event) => event.source === 'mistake_fixed' && tehranDate(new Date(event.created_at)) === today,
  ).length;

  const staleCutoff = addDays(today, -7);
  const staleTopics = ordered.filter((item) => {
    if (progressById.get(item.topic.id)?.status !== 'in_progress') return false;
    const last = lastLogByTopic.get(item.topic.id);
    return !last || last <= staleCutoff;
  });

  const nextTopic =
    ordered.find(
      (item) => !progressById.has(item.topic.id) && !lastLogByTopic.has(item.topic.id),
    ) ?? null;

  // Weakest subject over the last 7 days: fewest study minutes, points as tiebreak.
  const weekStart = addDays(today, -6);
  const subjectMinutes = new Map<string, number>();
  const topicMinutesWeek = new Map<string, number>();
  const subjectByTopic = new Map(ordered.map((item) => [item.topic.id, item.subject?.id ?? null]));
  for (const log of data.logs) {
    if (log.log_date < weekStart || log.log_date > today) continue;
    topicMinutesWeek.set(log.topic_id, (topicMinutesWeek.get(log.topic_id) ?? 0) + logMinutes(log));
    const subjectId = subjectByTopic.get(log.topic_id);
    if (subjectId) subjectMinutes.set(subjectId, (subjectMinutes.get(subjectId) ?? 0) + logMinutes(log));
  }
  const subjectPoints = new Map<string, number>();
  for (const event of extra.pointEvents) {
    const day = tehranDate(new Date(event.created_at));
    if (day < weekStart || day > today || !event.subject_id) continue;
    subjectPoints.set(event.subject_id, (subjectPoints.get(event.subject_id) ?? 0) + event.points);
  }
  const hasWeekActivity = data.logs.some((log) => log.log_date >= weekStart && log.log_date <= today);
  let weakestSubject: Subject | null = null;
  if (hasWeekActivity && data.subjects.length > 0) {
    weakestSubject = [...data.subjects].sort((a, b) => {
      const minutesDiff = (subjectMinutes.get(a.id) ?? 0) - (subjectMinutes.get(b.id) ?? 0);
      if (minutesDiff !== 0) return minutesDiff;
      return (subjectPoints.get(a.id) ?? 0) - (subjectPoints.get(b.id) ?? 0);
    })[0];
  }
  let weakestTopic: TopicContext | null = null;
  if (weakestSubject) {
    const candidates = ordered.filter(
      (item) => item.subject?.id === weakestSubject!.id && progressById.get(item.topic.id)?.status !== 'done',
    );
    const started = candidates.filter((item) => lastLogByTopic.has(item.topic.id) || progressById.has(item.topic.id));
    const pool = started.length > 0 ? started : candidates;
    weakestTopic =
      [...pool].sort(
        (a, b) => (topicMinutesWeek.get(a.topic.id) ?? 0) - (topicMinutesWeek.get(b.topic.id) ?? 0),
      )[0] ?? null;
  }

  const dueTopicReviews = [...extra.dueTopicReviews]
    .filter((review) => !excluded.has(review.topic_id))
    .sort((a, b) => new Date(a.due_at).getTime() - new Date(b.due_at).getTime());

  const isNewUser = data.logs.length === 0 && data.progress.length === 0;
  const items: PackItem[] = [];

  if (isNewUser) {
    if (nextTopic) {
      items.push({
        id: 'first-topic',
        title: `از «${nextTopic.topic.title}» شروع کن`,
        detail: `${nextTopic.subject?.name ?? ''} · ${nextTopic.chapterTitle}؛ اولین مبحث مسیر توست.`,
        actionLabel: 'دیدن مسیر',
        action: { kind: 'path' },
        done: false,
      });
    }
    items.push({
      id: 'first-log',
      title: 'اولین مطالعه‌ات را ثبت کن',
      detail: 'حتی ۲۵ دقیقه کافی است؛ از همین ثبت، مرور هوشمند و گزارش هفتگی‌ات ساخته می‌شود.',
      actionLabel: 'ثبت مطالعه',
      action: nextTopic ? { kind: 'log', topicId: nextTopic.topic.id } : { kind: 'path' },
      done: false,
    });
    return {
      items,
      isNewUser,
      dueTopicReviews,
      dueMistakes,
      staleTopics,
      nextTopic,
      weakestSubject,
      weakestTopic,
      availableExams: extra.availableExams,
      openDuels: extra.openDuels,
    };
  }

  // Ebbinghaus topic reviews come first: they are due today precisely because
  // the forgetting curve says this is the moment to recall them.
  for (const review of dueTopicReviews.slice(0, 3)) {
    items.push({
      id: `topic-review-${review.topic_id}`,
      title: `مرور ابینگهاوس «${review.topic_title}»`,
      detail: `${review.subject_name} · ${review.chapter_title} · ${ebbinghausStageLabel(review.stage)} · موعد ${formatReviewDate(review.due_at)}. اول بدون نگاه‌کردن به یاد بیاور، بعد نتیجه را بگو.`,
      actionLabel: 'ثبت مطالعه',
      action: { kind: 'log', topicId: review.topic_id },
      done: false,
      topicReview: review,
    });
  }

  if (dueMistakes > 0 || resolvedToday > 0) {
    items.push({
      id: 'mistakes',
      title: dueMistakes > 0 ? `${dueMistakes} اشتباه سررسیده را مرور کن` : 'مرور اشتباه‌های امروز را انجام دادی',
      detail:
        dueMistakes > 0
          ? 'در دفتر اشتباه‌ها با فاصله‌های ۱، ۳، ۷، ۱۴ و ۳۰ روز منتظر مرورند؛ هر مرور درست ۲ امتیاز دارد و به مرحلهٔ بعد می‌رود.'
          : `امروز ${resolvedToday} مرور اشتباه را با موفقیت انجام داده‌ای.`,
      actionLabel: 'دفتر اشتباه‌ها',
      action: { kind: 'mistakes' },
      done: dueMistakes === 0 && resolvedToday > 0,
    });
  }

  const stale = staleTopics[0];
  if (stale) {
    const last = lastLogByTopic.get(stale.topic.id);
    items.push({
      id: `stale-${stale.topic.id}`,
      title: `«${stale.topic.title}» را تمام کن`,
      detail: last
        ? `در جریان است ولی از ${last} مطالعه‌ای برایش ثبت نشده.`
        : 'شروعش کرده‌ای ولی هنوز مطالعه‌ای برایش ثبت نشده.',
      actionLabel: 'ثبت مطالعه',
      action: { kind: 'log', topicId: stale.topic.id },
      done: (minutesTodayByTopic.get(stale.topic.id) ?? 0) > 0,
    });
  }

  if (weakestTopic && weakestSubject) {
    const correctToday = extra.pointEvents.filter(
      (event) =>
        event.source === 'question' &&
        event.topic_id === weakestTopic!.topic.id &&
        tehranDate(new Date(event.created_at)) === today,
    ).length;
    items.push({
      id: `onebyone-${weakestTopic.topic.id}`,
      title: `۵ سؤال یکی‌یکی از «${weakestTopic.topic.title}»`,
      detail: `${weakestSubject.name} این هفته کمتر از بقیه تمرین شده؛ این مبحث نقطهٔ شروع خوبی است.`,
      actionLabel: 'یکی‌یکی',
      action: { kind: 'onebyone', topicId: weakestTopic.topic.id },
      done: correctToday >= 5,
    });
  }

  if (nextTopic) {
    const minutesToday = minutesTodayByTopic.get(nextTopic.topic.id) ?? 0;
    items.push({
      id: `next-${nextTopic.topic.id}`,
      title: `۲۵ دقیقه «${nextTopic.topic.title}» بخوان`,
      detail: `${nextTopic.subject?.name ?? ''} · ${nextTopic.chapterTitle}؛ مبحث بعدی مسیر توست.`,
      actionLabel: 'ثبت مطالعه',
      action: { kind: 'log', topicId: nextTopic.topic.id },
      done: minutesToday >= 25,
    });
  }

  const duelToday = extra.pointEvents.some(
    (event) => event.source === 'duel' && tehranDate(new Date(event.created_at)) === today,
  );
  if (extra.availableExams > 0 || extra.examAttemptedToday) {
    items.push({
      id: 'exam',
      title: extra.examAttemptedToday ? 'آزمونک امروز را داده‌ای' : 'یک آزمونک تازه داری',
      detail: extra.examAttemptedToday
        ? 'نتیجه‌اش در امتیازهایت نشسته است.'
        : `${extra.availableExams} آزمونک فعال هنوز نداده‌ای.`,
      actionLabel: 'آزمونک‌ها',
      action: { kind: 'exam' },
      done: extra.examAttemptedToday,
    });
  } else if (extra.openDuels > 0 || duelToday) {
    items.push({
      id: 'duel',
      title: duelToday ? 'هم‌آورد امروز را بازی کرده‌ای' : 'یک هم‌آورد باز منتظر حریف است',
      detail: duelToday ? 'امتیاز هم‌آورد در دفتر امتیازهایت ثبت شده.' : `${extra.openDuels} هم‌آورد باز برای ملحق‌شدن هست.`,
      actionLabel: 'هم‌آورد',
      action: { kind: 'duel' },
      done: duelToday,
    });
  }

  return {
    items: items.slice(0, 5),
    isNewUser,
    dueTopicReviews,
    dueMistakes,
    staleTopics,
    nextTopic,
    weakestSubject,
    weakestTopic,
    availableExams: extra.availableExams,
    openDuels: extra.openDuels,
  };
}

// ---------------------------------------------------------------------------
// Weekly mentor report
// ---------------------------------------------------------------------------

export interface WeekStats {
  minutes: number;
  questions: number;
  points: number;
  activeDays: number;
}

export interface ClosestDegree {
  context: TopicContext;
  next: DegreeLevel;
  remainingMinutes: number;
  remainingQuestions: number;
}

export interface WeeklyReport {
  current: WeekStats;
  previous: WeekStats;
  days: { dateKey: string; minutes: number }[];
  bestDay: { dateKey: string; minutes: number } | null;
  strongestSubject: Subject | null;
  strongestTopic: TopicContext | null;
  neglectedTopic: TopicContext | null;
  mistakesFixed: number;
  closestDegree: ClosestDegree | null;
  dailyTargetMinutes: number;
  hasData: boolean;
}

export function buildWeeklyReport(data: StudyData, extra: ExtraData, today = tehranDate()): WeeklyReport {
  const currentDays = lastDays(7, today);
  const previousDays = lastDays(7, addDays(today, -7));
  const inDays = (dateKey: string, days: string[]) => days.includes(dateKey);

  const statsFor = (days: string[]): WeekStats => {
    const logs = data.logs.filter((log) => inDays(log.log_date, days));
    return {
      minutes: logs.reduce((sum, log) => sum + logMinutes(log), 0),
      questions: logs.reduce((sum, log) => sum + log.question_count, 0),
      points: extra.pointEvents
        .filter((event) => inDays(tehranDate(new Date(event.created_at)), days))
        .reduce((sum, event) => sum + event.points, 0),
      activeDays: new Set(logs.map((log) => log.log_date)).size,
    };
  };
  const current = statsFor(currentDays);
  const previous = statsFor(previousDays);

  const days = currentDays.map((dateKey) => ({
    dateKey,
    minutes: data.logs
      .filter((log) => log.log_date === dateKey)
      .reduce((sum, log) => sum + logMinutes(log), 0),
  }));
  const bestDay = days.reduce<{ dateKey: string; minutes: number } | null>(
    (best, day) => (day.minutes > 0 && (!best || day.minutes > best.minutes) ? day : best),
    null,
  );

  const ordered = orderedTopics(data);
  const contextByTopic = new Map(ordered.map((item) => [item.topic.id, item]));
  const weekLogs = data.logs.filter((log) => inDays(log.log_date, currentDays));
  const minutesBySubject = new Map<string, number>();
  const minutesByTopic = new Map<string, number>();
  for (const log of weekLogs) {
    minutesByTopic.set(log.topic_id, (minutesByTopic.get(log.topic_id) ?? 0) + logMinutes(log));
    const subjectId = contextByTopic.get(log.topic_id)?.subject?.id;
    if (subjectId) minutesBySubject.set(subjectId, (minutesBySubject.get(subjectId) ?? 0) + logMinutes(log));
  }
  const strongestSubject =
    [...data.subjects]
      .filter((subject) => (minutesBySubject.get(subject.id) ?? 0) > 0)
      .sort((a, b) => (minutesBySubject.get(b.id) ?? 0) - (minutesBySubject.get(a.id) ?? 0))[0] ?? null;
  const strongestTopicId = [...minutesByTopic.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  const strongestTopic = strongestTopicId ? contextByTopic.get(strongestTopicId) ?? null : null;

  const excluded = new Set(data.excludedTopics.map((item) => item.topic_id));
  const progressById = new Map(data.progress.map((item) => [item.topic_id, item]));
  const lastLogByTopic = new Map<string, string>();
  for (const log of data.logs) {
    const prev = lastLogByTopic.get(log.topic_id);
    if (!prev || log.log_date > prev) lastLogByTopic.set(log.topic_id, log.log_date);
  }
  const neglectedTopic =
    ordered
      .filter(
        (item) =>
          !excluded.has(item.topic.id) &&
          progressById.get(item.topic.id)?.status === 'in_progress',
      )
      .sort((a, b) => {
        const lastA = lastLogByTopic.get(a.topic.id) ?? '0000-00-00';
        const lastB = lastLogByTopic.get(b.topic.id) ?? '0000-00-00';
        return lastA < lastB ? -1 : lastA > lastB ? 1 : 0;
      })[0] ?? null;

  const mistakesFixed = extra.pointEvents.filter(
    (event) => event.source === 'mistake_fixed' && inDays(tehranDate(new Date(event.created_at)), currentDays),
  ).length;

  let closestDegree: ClosestDegree | null = null;
  for (const context of ordered) {
    const totals = topicTotals(data.logs, context.topic.id);
    if (totals.minutes === 0 && totals.questions === 0) continue;
    const earned = degreeForTotals(totals.minutes, totals.questions);
    const next = DEGREE_LEVELS.find(
      (level) => !earned || DEGREE_LEVELS.indexOf(level) > DEGREE_LEVELS.indexOf(earned),
    );
    if (!next) continue;
    const remainingMinutes = Math.max(0, next.minutes - totals.minutes);
    const remainingQuestions = Math.max(0, next.questions - totals.questions);
    const score = remainingMinutes + remainingQuestions * 2;
    const bestScore = closestDegree
      ? closestDegree.remainingMinutes + closestDegree.remainingQuestions * 2
      : Number.POSITIVE_INFINITY;
    if (score < bestScore) closestDegree = { context, next, remainingMinutes, remainingQuestions };
  }

  const averageDaily = current.minutes / 7;
  const dailyTargetMinutes = Math.min(240, Math.max(25, Math.round((averageDaily + 15) / 5) * 5));

  return {
    current,
    previous,
    days,
    bestDay,
    strongestSubject,
    strongestTopic,
    neglectedTopic,
    mistakesFixed,
    closestDegree,
    dailyTargetMinutes,
    hasData: data.logs.length > 0 || extra.pointEvents.length > 0,
  };
}
