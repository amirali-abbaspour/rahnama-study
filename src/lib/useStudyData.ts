import { useCallback, useEffect, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { supabase } from './supabase';
import type { StudyData } from './types';

const emptyData: StudyData = {
  subjects: [],
  chapters: [],
  topics: [],
  logs: [],
  progress: [],
  profile: null,
  points: null,
  achievements: [],
  userAchievements: [],
  weeklyGoals: [],
  excludedTopics: [],
};

export function useStudyData(user: User | null) {
  const [data, setData] = useState<StudyData>(emptyData);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!supabase || !user) {
      setData(emptyData);
      return;
    }

    setLoading(true);
    setError(null);
    const results = await Promise.all([
      supabase.from('subjects').select('*').order('slug'),
      supabase.from('chapters').select('*').order('order_index'),
      supabase.from('topics').select('*').order('order_index'),
      supabase.from('study_logs').select('*').eq('user_id', user.id).order('log_date', { ascending: false }).order('created_at', { ascending: false }).limit(1500),
      supabase.from('topic_progress').select('*').eq('user_id', user.id),
      supabase.from('profiles').select('*').eq('id', user.id).maybeSingle(),
      supabase.from('user_points').select('*').eq('user_id', user.id).maybeSingle(),
      supabase.from('achievements').select('*'),
      supabase.from('user_achievements').select('achievement_id,earned_at').eq('user_id', user.id),
      supabase.from('weekly_goals').select('*').eq('user_id', user.id).order('created_at'),
      supabase.from('excluded_topics').select('*').eq('user_id', user.id),
    ]);

    const failed = results.slice(0, 9).find((result) => result.error);
    if (failed?.error) {
      setError(failed.error.message);
      setLoading(false);
      return;
    }

    setData({
      subjects: (results[0].data ?? []) as StudyData['subjects'],
      chapters: (results[1].data ?? []) as StudyData['chapters'],
      topics: (results[2].data ?? []) as StudyData['topics'],
      logs: (results[3].data ?? []) as StudyData['logs'],
      progress: (results[4].data ?? []) as StudyData['progress'],
      profile: (results[5].data ?? null) as StudyData['profile'],
      points: (results[6].data ?? null) as StudyData['points'],
      achievements: (results[7].data ?? []) as StudyData['achievements'],
      userAchievements: (results[8].data ?? []) as StudyData['userAchievements'],
      weeklyGoals: (results[9].error ? [] : results[9].data ?? []) as StudyData['weeklyGoals'],
      excludedTopics: (results[10].error ? [] : results[10].data ?? []) as StudyData['excludedTopics'],
    });
    setLoading(false);
  }, [user]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { data, loading, error, refresh };
}
