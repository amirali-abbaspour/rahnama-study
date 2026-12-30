import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { formatFaNumber } from '../lib/dates';
import type { LeaderboardEntry } from '../lib/types';
import Avatar from './Avatar';
import Icon from './Icon';

interface LeaderboardProps {
  onGoExams: () => void;
}

function rankClass(rank: number): string {
  if (rank <= 3) return 'rank-purple';
  if (rank <= 8) return 'rank-gold';
  if (rank <= 18) return 'rank-silver';
  if (rank <= 33) return 'rank-bronze';
  return 'rank-white';
}

export default function Leaderboard({ onGoExams }: LeaderboardProps) {
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!supabase) return;
    setLoading(true);
    setError('');
    const { data, error: rpcError } = await supabase.rpc('get_leaderboard');
    setLoading(false);
    if (rpcError) {
      setError('بارگذاری جدول رتبه‌بندی انجام نشد. دوباره امتحان کن.');
      return;
    }
    setEntries((data ?? []) as LeaderboardEntry[]);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <section className="leaderboard-page">
      <div className="page-title-row">
        <div>
          <span className="eyebrow">رقابت دوستانه</span>
          <h1>چند چند</h1>
          <p>پنجاه نفر اول بر اساس مجموع امتیازها.</p>
        </div>
        <button type="button" className="button secondary-button" onClick={() => void load()} disabled={loading}>
          <Icon name="refresh" size={16} /> {loading ? 'در حال به‌روزرسانی…' : 'به‌روزرسانی'}
        </button>
      </div>

      {error && <div className="form-alert error-alert" role="alert">{error}</div>}

      <div className="surface-card leaderboard-card">
        {loading && entries.length === 0 ? (
          <p className="empty-inline">در حال بارگذاری رتبه‌ها…</p>
        ) : entries.length === 0 ? (
          <div className="leaderboard-empty">
            <div className="empty-illustration"><Icon name="trophy" size={30} /></div>
            <strong>هنوز رتبه‌ای ثبت نشده است</strong>
            <p>با اولین ثبت مطالعه، نام و امتیاز تو اینجا دیده می‌شود.</p>
          </div>
        ) : (
          <ol className="leaderboard-list">
            {entries.map((entry, index) => {
              const rank = index + 1;
              return (
                <li key={`${entry.display_name ?? 'user'}-${rank}`} className={`leaderboard-row ${rankClass(rank)}`}>
                  <span className="leaderboard-rank">{formatFaNumber(rank)}</span>
                  <Avatar avatarId={entry.avatar_id} size={42} />
                  <span className="leaderboard-name">{entry.display_name?.trim() || 'کاربر رهنما'}</span>
                  <span className="leaderboard-points">{formatFaNumber(entry.total_points)} <small>امتیاز</small></span>
                </li>
              );
            })}
          </ol>
        )}
      </div>

      <button type="button" className="button primary-button leaderboard-cta" onClick={onGoExams}>
        امتیازت کمه؟ بزن بریم آزمونک <Icon name="arrow" size={17} />
      </button>
    </section>
  );
}
