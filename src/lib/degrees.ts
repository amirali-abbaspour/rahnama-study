import type { StudyLog } from './types';

export interface DegreeLevel {
  id: string;
  title: string;
  minutes: number;
  questions: number;
}

// Highest first when searching; thresholds require BOTH minutes and questions.
export const DEGREE_LEVELS: DegreeLevel[] = [
  { id: 'diploma', title: 'دیپلم', minutes: 60, questions: 20 },
  { id: 'associate', title: 'کاردانی', minutes: 180, questions: 60 },
  { id: 'bachelor', title: 'کارشناسی', minutes: 360, questions: 120 },
  { id: 'master', title: 'کارشناسی ارشد', minutes: 720, questions: 250 },
  { id: 'phd', title: 'دکتری', minutes: 1200, questions: 450 },
  { id: 'postdoc', title: 'پسادکتری', minutes: 1800, questions: 700 },
];

export interface TopicDegree {
  topicId: string;
  degree: DegreeLevel;
  minutes: number;
  questions: number;
}

export function topicTotals(logs: StudyLog[], topicId: string): { minutes: number; questions: number } {
  let minutes = 0;
  let questions = 0;
  for (const log of logs) {
    if (log.topic_id !== topicId) continue;
    minutes += log.study_minutes + log.practice_minutes;
    questions += log.question_count;
  }
  return { minutes, questions };
}

export function degreeForTotals(minutes: number, questions: number): DegreeLevel | null {
  let earned: DegreeLevel | null = null;
  for (const level of DEGREE_LEVELS) {
    if (minutes >= level.minutes && questions >= level.questions) earned = level;
  }
  return earned;
}

export function earnedDegrees(logs: StudyLog[]): TopicDegree[] {
  const byTopic = new Map<string, { minutes: number; questions: number }>();
  for (const log of logs) {
    const current = byTopic.get(log.topic_id) ?? { minutes: 0, questions: 0 };
    current.minutes += log.study_minutes + log.practice_minutes;
    current.questions += log.question_count;
    byTopic.set(log.topic_id, current);
  }
  const result: TopicDegree[] = [];
  for (const [topicId, totals] of byTopic) {
    const degree = degreeForTotals(totals.minutes, totals.questions);
    if (degree) result.push({ topicId, degree, ...totals });
  }
  return result.sort((a, b) => b.minutes - a.minutes);
}
