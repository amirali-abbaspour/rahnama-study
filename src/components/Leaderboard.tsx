import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { formatFaNumber } from '../lib/dates';
import type { LeaderboardPeriodEntry } from '../lib/types';
import Avatar from './Avatar';
import Icon from './Icon';
import TeamLeague from './TeamLeague';

interface LeaderboardProps {
  isAdmin: boolean;
  onGoExams: () => void;
}

type Period = 'daily' | 'weekly' | 'all';
type BoardView = 'individual' | 'teams';

const PERIODS: Array<{ id: Period; label: string; hint: string }> = [
  { id: 'daily', label: 'روزانه', hint: 'امتیازهای امروز؛ جایزه مصطفی در پایان روز قطعی می‌شود.' },
  { id: 'weekly', label: 'هفتگی', hint: 'امتیازهای این هفته از شنبه؛ جایزه میرزاخانی در پایان هفته قطعی می‌شود.' },
  { id: 'all', label: 'کل', hint: 'پنجاه نفر اول بر اساس مجموع همهٔ امتیازها.' },
];

function rankClass(rank: number): string {
  if (rank <= 3) return 'rank-purple';
  if (rank <= 8) return 'rank-gold';
  if (rank <= 18) return 'rank-silver';
  if (rank <= 33) return 'rank-bronze';
  return 'rank-white';
}

export default function Leaderboard({ isAdmin, onGoExams }: LeaderboardProps) {
  const [period, setPeriod] = useState<Period>('all');
  const [view, setView] = useState<BoardView>('individual');
  const [entries, setEntries] = useState<LeaderboardPeriodEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async (forPeriod: Period) => {
    if (!supabase) return;
    setLoading(true);
    setError('');
    await supabase.rpc('finalize_medals').then(() => undefined, () => undefined);
    const { data, error: rpcError } = await supabase.rpc('get_leaderboard_period', { p_period: forPeriod });
    setLoading(false);
    if (rpcError) {
      setError('بارگذاری جدول رتبه‌بندی انجام نشد. دوباره امتحان کن.');
      return;
    }
    setEntries((data ?? []) as LeaderboardPeriodEntry[]);
  }, []);

  useEffect(() => {
    void load(period);
  }, [load, period]);

  const activeHint = PERIODS.find((item) => item.id === period)?.hint ?? '';

  return (
    <section className="leaderboard-page">
      <div className="page-title-row">
        <div>
          <span className="eyebrow">رقابت دوستانه</span>
          <h1>چند چند</h1>
          <p>{view === 'teams' ? 'تیم‌های حداکثر ۴ نفره؛ مجموع امتیاز اعضا رتبهٔ تیم را می‌سازد.' : activeHint}</p>
        </div>
        {view === 'individual' && (
          <button type="button" className="button secondary-button" onClick={() => void load(period)} disabled={loading}>
            <Icon name="refresh" size={16} /> {loading ? 'در حال به‌روزرسانی…' : 'به‌روزرسانی'}
          </button>
        )}
      </div>

      <div className="subsection-tabs" role="tablist" aria-label="نوع رتبه‌بندی">
        <button type="button" role="tab" aria-selected={view === 'individual'} className={view === 'individual' ? 'active' : ''} onClick={() => setView('individual')}>
          رتبهٔ فردی
        </button>
        <button type="button" role="tab" aria-selected={view === 'teams'} className={view === 'teams' ? 'active' : ''} onClick={() => setView('teams')}>
          مسابقات تیمی
        </button>
      </div>

      {view === 'teams' ? (
        <TeamLeague />
      ) : (
        <>
      <div className="subsection-tabs" role="tablist" aria-label="بازهٔ رتبه‌بندی">
        {PERIODS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={period === item.id}
            className={period === item.id ? 'active' : ''}
            onClick={() => setPeriod(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {error && <div className="form-alert error-alert" role="alert">{error}</div>}

      <div className="surface-card leaderboard-card">
        {loading && entries.length === 0 ? (
          <p className="empty-inline">در حال بارگذاری رتبه‌ها…</p>
        ) : entries.length === 0 ? (
          <div className="leaderboard-empty">
            <div className="empty-illustration"><Icon name="trophy" size={30} /></div>
            <strong>هنوز رتبه‌ای در این بازه ثبت نشده است</strong>
            <p>با اولین امتیاز، نامت اینجا دیده می‌شود.</p>
          </div>
        ) : (
          <ol className="leaderboard-list">
            {entries.map((entry, index) => {
              const rank = index + 1;
              return (
                <li key={entry.user_id} className={`leaderboard-row ${rankClass(rank)}`}>
                  <span className="leaderboard-rank">{formatFaNumber(rank)}</span>
                  <Avatar avatarId={entry.avatar_id} size={42} />
                  <span className="leaderboard-name">
                    {entry.display_name?.trim() || 'کاربر رهنما'}
                    {entry.medal_count > 0 && (
                      <small className="leaderboard-medals">🏅 {formatFaNumber(entry.medal_count)} نشان</small>
                    )}
                  </span>
                  <span className="leaderboard-points">{formatFaNumber(entry.points)} <small>امتیاز</small></span>
                  {isAdmin && rank <= 10 && (
                    <button type="button" className="button secondary-button verify-button" disabled title="به‌زودی">
                      بررسی
                    </button>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </div>

      <button type="button" className="button primary-button leaderboard-cta" onClick={onGoExams}>
        امتیازت کمه؟ بزن بریم آزمونک <Icon name="arrow" size={17} />
      </button>
        </>
      )}
    </section>
  );
}
