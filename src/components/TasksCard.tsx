import { useCallback, useEffect, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { formatFaNumber } from '../lib/dates';
import Icon from './Icon';

interface TaskItem {
  id: string;
  title: string;
  description: string | null;
  points: number;
}

interface TasksCardProps {
  user: User;
  kind: 'challenge' | 'recommended';
  onPointsChanged: () => void;
}

const CONFIG = {
  challenge: {
    table: 'challenges',
    completionsTable: 'challenge_completions',
    completionKey: 'challenge_id',
    rpc: 'complete_challenge',
    rpcArg: 'p_challenge_id',
    eyebrow: 'با هم جلو می‌رویم',
    title: 'چالش‌ها',
    emptyText: 'چالش فعالی نیست؛ مدیران رهنما چالش‌ها را همین‌جا منتشر می‌کنند.',
    icon: 'flame' as const,
  },
  recommended: {
    table: 'recommended_tasks',
    completionsTable: 'recommended_task_completions',
    completionKey: 'task_id',
    rpc: 'complete_recommended_task',
    rpcArg: 'p_task_id',
    eyebrow: 'از طرف مدیران رهنما',
    title: 'پیشنهادی از بالا!',
    emptyText: 'برنامهٔ پیشنهادی فعالی نیست؛ وقتی مدیران برنامه‌ای بگذارند، همین‌جا می‌بینی.',
    icon: 'sparkles' as const,
  },
};

export default function TasksCard({ user, kind, onPointsChanged }: TasksCardProps) {
  const config = CONFIG[kind];
  const [items, setItems] = useState<TaskItem[]>([]);
  const [doneIds, setDoneIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!supabase) return;
    setLoading(true);
    const [itemsResult, doneResult] = await Promise.all([
      supabase.from(config.table).select('*').eq('is_active', true).order('created_at', { ascending: false }),
      supabase.from(config.completionsTable).select(config.completionKey).eq('user_id', user.id),
    ]);
    setLoading(false);
    if (itemsResult.error) {
      setError('بارگذاری انجام نشد. دوباره امتحان کن.');
      return;
    }
    const rows = (itemsResult.data ?? []) as Array<TaskItem & { points?: number }>;
    setItems(rows.map((row) => ({ ...row, points: kind === 'recommended' ? 10 : row.points ?? 0 })));
    const done = new Set<string>(
      ((doneResult.data ?? []) as unknown as Array<Record<string, string>>).map((row) => row[config.completionKey]),
    );
    setDoneIds(done);
  }, [config, kind, user.id]);

  useEffect(() => {
    void load();
  }, [load]);

  const complete = async (item: TaskItem) => {
    if (!supabase || doneIds.has(item.id)) return;
    setBusyId(item.id);
    setMessage('');
    setError('');
    const { data, error: rpcError } = await supabase.rpc(config.rpc, { [config.rpcArg]: item.id });
    setBusyId(null);
    if (rpcError) {
      setError('ثبت انجام کار نشد. دوباره امتحان کن.');
      return;
    }
    const awarded = (data as { points_awarded?: number } | null)?.points_awarded ?? 0;
    setDoneIds((previous) => new Set(previous).add(item.id));
    setMessage(
      awarded > 0
        ? `آفرین! ${formatFaNumber(awarded)} امتیاز گرفتی.`
        : 'این مورد قبلاً برای تو ثبت شده بود.',
    );
    if (awarded > 0) onPointsChanged();
  };

  return (
    <section className="surface-card tasks-card">
      <div className="section-heading compact-heading">
        <div>
          <span className="eyebrow">{config.eyebrow}</span>
          <h3>{config.title}</h3>
        </div>
        <span className="settings-icon"><Icon name={config.icon} size={18} /></span>
      </div>
      {message && <div className="form-alert success-alert" role="status">{message}</div>}
      {error && <div className="form-alert error-alert" role="alert">{error}</div>}
      {loading && items.length === 0 ? (
        <p className="empty-inline">در حال بارگذاری…</p>
      ) : items.length === 0 ? (
        <div className="challenges-empty">
          <div className="empty-illustration"><Icon name={config.icon} size={28} /></div>
          <p>{config.emptyText}</p>
        </div>
      ) : (
        <ul className="task-list">
          {items.map((item) => {
            const done = doneIds.has(item.id);
            return (
              <li key={item.id} className={`task-row ${done ? 'is-done' : ''}`}>
                <label className="task-check">
                  <input
                    type="checkbox"
                    checked={done}
                    disabled={done || busyId === item.id}
                    onChange={() => void complete(item)}
                    aria-label={`انجام شد: ${item.title}`}
                  />
                  <span className="task-check-box">{done && <Icon name="check" size={13} />}</span>
                </label>
                <div className="task-copy">
                  <strong>{item.title}</strong>
                  {item.description && <small>{item.description}</small>}
                </div>
                <span className="task-points">{formatFaNumber(item.points)} امتیاز</span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
