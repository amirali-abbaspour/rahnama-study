export type SubjectSlug = 'physics' | 'math';

export interface Subject {
  id: string;
  name: string;
  slug: SubjectSlug;
}

export interface Chapter {
  id: string;
  subject_id: string;
  title: string;
  order_index: number;
}

export interface Topic {
  id: string;
  chapter_id: string;
  title: string;
  order_index: number;
}

export interface StudyLog {
  id: string;
  user_id: string;
  topic_id: string;
  log_date: string;
  question_count: number;
  study_minutes: number;
  practice_minutes: number;
  daily_goal: string | null;
  created_at: string;
}

export interface TopicProgress {
  user_id: string;
  topic_id: string;
  status: 'in_progress' | 'done';
  completed_at: string | null;
  updated_at: string;
}

export interface Profile {
  id: string;
  display_name: string | null;
  daily_goal: string | null;
  dorm_group: string | null;
  avatar_id: string | null;
}

export interface WeeklyGoal {
  id: string;
  user_id: string;
  weekday: number;
  title: string;
  is_done: boolean;
  created_at: string;
}

export interface ExcludedTopic {
  user_id: string;
  topic_id: string;
  created_at: string;
}

export interface LeaderboardEntry {
  display_name: string | null;
  avatar_id: string | null;
  total_points: number;
}

export interface UserPoints {
  user_id: string;
  total_points: number;
  current_streak: number;
  longest_streak: number;
  last_log_date: string | null;
}

export interface Achievement {
  id: string;
  code: string;
  title: string;
  description: string;
  icon: string;
}

export interface UserAchievement {
  achievement_id: string;
  earned_at: string;
}

export interface StudyData {
  subjects: Subject[];
  chapters: Chapter[];
  topics: Topic[];
  logs: StudyLog[];
  progress: TopicProgress[];
  profile: Profile | null;
  points: UserPoints | null;
  achievements: Achievement[];
  userAchievements: UserAchievement[];
  weeklyGoals: WeeklyGoal[];
  excludedTopics: ExcludedTopic[];
}

export type TabId = 'exams' | 'leaderboard' | 'account' | 'home' | 'path';

// Phase 2
export interface Exam {
  id: string;
  title: string;
  description: string | null;
  html_content: string;
  max_points: number;
  is_active: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface ExamAttempt {
  id: string;
  user_id: string;
  exam_id: string;
  score: number;
  points_awarded: number;
  created_at: string;
}

export interface Question {
  id: string;
  subject_id: string;
  topic_id: string;
  statement: string;
  options: string[];
  correct_index: number;
  is_active: boolean;
  created_by: string | null;
  created_at: string;
}

export interface RandomQuestion {
  id: string;
  statement: string;
  options: string[];
}

export interface Challenge {
  id: string;
  title: string;
  description: string | null;
  points: number;
  is_active: boolean;
  created_by: string | null;
  created_at: string;
}

export interface RecommendedTask {
  id: string;
  title: string;
  description: string | null;
  is_active: boolean;
  created_by: string | null;
  created_at: string;
}

export type MedalId = 'mostafa' | 'mirzakhani' | 'fields' | 'nobel' | 'abel';
export type MedalTier = 'gold' | 'silver' | 'bronze';

export interface MedalAward {
  id: string;
  user_id: string;
  medal: MedalId;
  tier: MedalTier;
  period_key: string;
  rank: number | null;
  points: number;
  created_at: string;
}

export interface LeaderboardPeriodEntry {
  user_id: string;
  display_name: string | null;
  avatar_id: string | null;
  points: number;
  medal_count: number;
}
