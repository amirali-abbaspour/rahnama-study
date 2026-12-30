import { useState, type FormEvent } from 'react';
import type { User } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import type { WeeklyGoal } from '../lib/types';
import Icon from './Icon';

const WEEKDAYS = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه'];

interface WeeklyGoalsProps {
  user: User;
  goals: WeeklyGoal[];
  onChanged: () => void;
}

export default function WeeklyGoals({ user, goals, onChanged }: WeeklyGoalsProps) {
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const addGoal = async (event: FormEvent, weekday: number) => {
    event.preventDefault();
    const title = (drafts[weekday] ?? '').trim();
    if (!supabase || !title) return;
    setBusy(true);
    setError('');
    const { error: insertError } = await supabase
      .from('weekly_goals')
      .insert({ user_id: user.id, weekday, title });
    setBusy(false);
    if (insertError) {
      setError('افزودن هدف انجام نشد. دوباره امتحان کن.');
      return;
    }
    setDrafts((current) => ({ ...current, [weekday]: '' }));
    onChanged();
  };

  const toggleGoal = async (goal: WeeklyGoal) => {
    if (!supabase) return;
    setError('');
    const { error: updateError } = await supabase
      .from('weekly_goals')
      .update({ is_done: !goal.is_done })
      .eq('id', goal.id)
      .eq('user_id', user.id);
    if (updateError) setError('تغییر وضعیت هدف انجام نشد.');
    else onChanged();
  };

  const deleteGoal = async (goal: WeeklyGoal) => {
    if (!supabase) return;
    setError('');
    const { error: deleteError } = await supabase
      .from('weekly_goals')
      .delete()
      .eq('id', goal.id)
      .eq('user_id', user.id);
    if (deleteError) setError('حذف هدف انجام نشد.');
    else onChanged();
  };

  return (
    <section className="surface-card weekly-goals-card">
      <div className="section-heading compact-heading">
        <div>
          <span className="eyebrow">برنامه هفته تو</span>
          <h3>برنامه‌های من</h3>
        </div>
        <div className="weekly-icon"><Icon name="calendar" size={21} /></div>
      </div>

      {error && <div className="form-alert error-alert" role="alert">{error}</div>}

      <div className="weekly-goals-grid">
        {WEEKDAYS.map((dayName, weekday) => {
          const dayGoals = goals.filter((goal) => goal.weekday === weekday);
          return (
            <div className="weekday-column" key={dayName}>
              <h4>{dayName}</h4>
              {dayGoals.length === 0 && <p className="weekday-empty">هدفی نیست</p>}
              <ul className="weekday-goals">
                {dayGoals.map((goal) => (
                  <li key={goal.id} className={goal.is_done ? 'is-done' : ''}>
                    <label>
                      <input
                        type="checkbox"
                        checked={goal.is_done}
                        onChange={() => void toggleGoal(goal)}
                        aria-label={`انجام شد: ${goal.title}`}
                      />
                      <span>{goal.title}</span>
                    </label>
                    <button
                      type="button"
                      className="goal-delete-button"
                      onClick={() => void deleteGoal(goal)}
                      aria-label={`حذف هدف ${goal.title}`}
                      title="حذف هدف"
                    >
                      <Icon name="trash" size={14} />
                    </button>
                  </li>
                ))}
              </ul>
              <form className="weekday-add" onSubmit={(event) => void addGoal(event, weekday)}>
                <input
                  value={drafts[weekday] ?? ''}
                  onChange={(event) => setDrafts((current) => ({ ...current, [weekday]: event.target.value }))}
                  placeholder="هدف کوچک…"
                  maxLength={140}
                  aria-label={`هدف جدید برای ${dayName}`}
                />
                <button type="submit" disabled={busy || !(drafts[weekday] ?? '').trim()} aria-label={`افزودن هدف به ${dayName}`}>
                  <Icon name="plus" size={15} />
                </button>
              </form>
            </div>
          );
        })}
      </div>
    </section>
  );
}
