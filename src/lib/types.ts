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
  // Stable five-digit topic code (10000+); null only before the topic-codes
  // migration has been applied.
  code?: number | null;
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
  html_content: string | null;
  kind: 'html' | 'structured';
  duration_minutes: number;
  correct_points: number;
  wrong_points: number;
  remedial: boolean;
  remedial_seconds_per_question: number;
  max_points: number;
  is_active: boolean;
  // Configured active window in days; null/0 means no expiry. active_until is
  // set from activation time, after which questions move to the question bank.
  active_days?: number | null;
  active_until?: string | null;
  bank_transferred_at?: string | null;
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

// Structured (server-graded) exams
export interface StructuredQuestion {
  position: number;
  topic: string | null;
  level: string | null;
  statement: string;
  options: string[];
}

export interface ExamTopicStat {
  topic: string;
  total: number;
  correct: number;
}

export interface StartExamResult {
  exam_id: string;
  title: string;
  phase: 'main' | 'remedial' | 'finished';
  finished: boolean;
  question_count: number;
  duration_minutes: number;
  correct_points: number;
  wrong_points: number;
  remedial: boolean;
  remedial_seconds_per_question: number;
  max_points: number;
  main_deadline: string | null;
  remedial_deadline: string | null;
  main_score: number | null;
  final_score: number | null;
  points_awarded: number;
  remedial_positions: number[];
  questions: StructuredQuestion[];
}

export interface SubmitExamResult {
  phase: 'remedial' | 'finished';
  score: number;
  correct: number;
  wrong: number;
  blank: number;
  wrong_positions: number[];
  topic_stats: ExamTopicStat[];
  main_score: number | null;
  remedial_positions?: number[];
  remedial_deadline?: string;
  final_score?: number;
  points_awarded?: number;
  total_points_awarded?: number;
  mistakes_recorded?: number;
}

export interface ExamSolution extends StructuredQuestion {
  correct_index: number;
  solution: string | null;
  main_answer: number | null;
  final_answer: number | null;
}

export interface ExamSessionSummary {
  exam_id: string;
  phase: 'main' | 'remedial' | 'finished';
  final_score: number | null;
  points_awarded: number;
}

// Phase 3: duels + mistake notebook
export type DuelStatus = 'waiting' | 'active' | 'finished' | 'cancelled';

export interface DuelPlayer {
  user_id: string;
  display_name: string;
  avatar_id: string | null;
}

export interface DuelQuestion {
  id: string;
  statement: string;
  options: string[];
  topic_id: string;
  topic_title: string;
}

export interface DuelAnswer {
  question_id: string;
  choice: number;
  is_correct: boolean;
  correct_index: number;
  answered_at: string;
}

export interface DuelState {
  id: string;
  status: DuelStatus;
  subject_id: string | null;
  subject_name: string | null;
  topic_id: string | null;
  topic_title: string | null;
  created_at: string;
  expires_at: string;
  finished_at: string | null;
  is_challenger: boolean;
  challenger: DuelPlayer;
  opponent: DuelPlayer | null;
  questions: DuelQuestion[];
  my_answers: DuelAnswer[];
  opponent_answers: DuelAnswer[];
  my_answered_count: number;
  opponent_answered_count: number;
  question_count: number;
  my_score: number | null;
  opponent_score: number | null;
  winner_id: string | null;
  is_draw: boolean;
  my_points_awarded: number | null;
}

export interface OpenDuel {
  id: string;
  challenger_id: string;
  challenger_name: string;
  challenger_avatar_id: string | null;
  subject_id: string | null;
  subject_name: string | null;
  topic_id: string | null;
  topic_title: string | null;
  created_at: string;
  expires_at: string;
  challenger_answered_count: number;
}

export interface DuelLeaderboardEntry {
  user_id: string;
  display_name: string;
  avatar_id: string | null;
  wins: number;
  duels_played: number;
  duel_points: number;
}

export interface CreateDuelError {
  error: 'not_enough_questions';
  available: number;
  needed: number;
}

export interface SubmitDuelAnswerResult {
  correct: boolean;
  correct_index: number;
  finished: boolean;
  duel: DuelState;
}

export interface MistakeQuestion {
  id: string;
  kind: 'question' | 'exam';
  statement: string;
  options: string[];
  subject_id: string | null;
  topic_id: string | null;
  topic_title: string;
  subject_name: string;
  exam_title: string | null;
  wrong_count: number;
  source: 'question' | 'duel' | 'exam';
  stage?: number;
  interval_days?: number;
  last_wrong_at: string;
  due_at: string;
  mastered_at?: string | null;
}

export interface DueMistakesResult {
  due_count: number;
  total_unresolved: number;
  mastered_count?: number;
  next_due_at: string | null;
  questions: MistakeQuestion[];
}

export interface SubmitAnswerResult {
  correct: boolean;
  correct_index: number;
  points_awarded: number;
  base_points?: number;
  mistake_bonus?: number;
  mistake_resolved?: boolean;
  mistake_mastered?: boolean;
  mistake_advanced?: boolean;
  mistake_stage?: number | null;
  mistake_next_due_at?: string | null;
  mistake_interval_days?: number | null;
  mistake_recorded?: boolean;
  kind?: 'question' | 'exam';
  solution?: string | null;
}

// Phase 5: smart review + weekly mentor (client-side from existing data)
export interface PointEvent {
  id: string;
  user_id: string;
  points: number;
  source: string;
  subject_id: string | null;
  topic_id: string | null;
  ref_id: string | null;
  created_at: string;
}

export interface MistakeRow {
  user_id: string;
  question_id: string | null;
  exam_question_id?: string | null;
  source: string;
  wrong_count: number;
  stage?: number;
  last_wrong_at: string;
  due_at: string;
  resolved_at: string | null;
  mastered_at?: string | null;
}

// Ebbinghaus spaced repetition
export interface DueTopicReview {
  topic_id: string;
  topic_title: string;
  chapter_id: string;
  chapter_title: string;
  subject_id: string;
  subject_name: string;
  stage: number;
  interval_days: number;
  due_at: string;
  last_reviewed_at: string | null;
}

export interface DueReviewsResult {
  due_count: number;
  total_scheduled: number;
  next_due_at: string | null;
  reviews: DueTopicReview[];
}

export interface CompleteTopicReviewResult {
  advanced: boolean;
  reset: boolean;
  stage: number;
  interval_days: number;
  due_at: string;
  next_due_at: string;
  last_reviewed_at: string | null;
}

// Phase 6: team league + study chain
export interface TeamMember {
  user_id: string;
  display_name: string;
  avatar_id: string | null;
  weekly_points: number;
  total_points: number;
  is_me: boolean;
}

export interface MyTeam {
  id: string;
  name: string;
  invite_code: string;
  created_by: string;
  is_creator: boolean;
  member_count: number;
  max_members: number;
  members: TeamMember[];
}

export interface TeamLeaderboardEntry {
  team_id: string;
  name: string;
  member_count: number;
  points: number;
  is_my_team: boolean;
}

export interface ChainStatus {
  streak: number;
  freeze_used: boolean;
  freeze_date: string | null;
  today_logged: boolean;
  claimed: number[];
}

export interface ClaimChainResult {
  milestone: number;
  points_awarded: number;
  already_claimed: boolean;
  streak: number;
}
