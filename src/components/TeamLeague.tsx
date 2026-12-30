import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';
import { formatFaNumber } from '../lib/dates';
import type { MyTeam, TeamLeaderboardEntry } from '../lib/types';
import Avatar from './Avatar';
import Icon from './Icon';

type TeamPeriod = 'weekly' | 'all';

const PERIODS: Array<{ id: TeamPeriod; label: string }> = [
  { id: 'weekly', label: 'هفتگی' },
  { id: 'all', label: 'کل' },
];

export default function TeamLeague() {
  const [team, setTeam] = useState<MyTeam | null>(null);
  const [entries, setEntries] = useState<TeamLeaderboardEntry[]>([]);
  const [period, setPeriod] = useState<TeamPeriod>('weekly');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [teamName, setTeamName] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [copied, setCopied] = useState(false);

  const load = useCallback(async (forPeriod: TeamPeriod) => {
    if (!supabase) return;
    setLoading(true);
    const [teamResult, boardResult] = await Promise.all([
      supabase.rpc('get_my_team'),
      supabase.rpc('get_team_leaderboard', { p_period: forPeriod }),
    ]);
    setLoading(false);
    if (teamResult.error || boardResult.error) {
      setError('بارگذاری مسابقات تیمی انجام نشد. دوباره امتحان کن.');
      return;
    }
    setError('');
    setTeam((teamResult.data ?? null) as MyTeam | null);
    setEntries((boardResult.data ?? []) as TeamLeaderboardEntry[]);
  }, []);

  useEffect(() => {
    void load(period);
  }, [load, period]);

  const run = async (action: () => PromiseLike<{ error: { message: string } | null }>, success: string) => {
    setBusy(true);
    setError('');
    setMessage('');
    const { error: rpcError } = await action();
    setBusy(false);
    if (rpcError) {
      setError(rpcError.message || 'انجام نشد. دوباره امتحان کن.');
      return;
    }
    setMessage(success);
    await load(period);
  };

  const createTeam = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!supabase || !teamName.trim()) return;
    const client = supabase;
    await run(
      () => client.rpc('create_team', { p_name: teamName.trim() }),
      'تیمت ساخته شد؛ کد دعوت را برای هم‌تیمی‌هایت بفرست.',
    );
    setTeamName('');
  };

  const joinTeam = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!supabase || !inviteCode.trim()) return;
    const client = supabase;
    await run(
      () => client.rpc('join_team', { p_code: inviteCode.trim() }),
      'به تیم ملحق شدی؛ حالا امتیازهایتان با هم جمع می‌شود.',
    );
    setInviteCode('');
  };

  const leaveTeam = async () => {
    if (!supabase || !team) return;
    if (!window.confirm(`از تیم «${team.name}» خارج می‌شوی؟ امتیازهای فردی‌ات سر جایش می‌ماند.`)) return;
    const client = supabase;
    await run(() => client.rpc('leave_team'), 'از تیم خارج شدی.');
  };

  const copyCode = async () => {
    if (!team) return;
    try {
      await navigator.clipboard.writeText(team.invite_code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setMessage(`کد دعوت تیم: ${team.invite_code}`);
    }
  };

  return (
    <div className="team-league">
      {error && <div className="form-alert error-alert" role="alert">{error}</div>}
      {message && <div className="form-alert success-alert" role="status">{message}</div>}

      {loading && !team && entries.length === 0 ? (
        <p className="empty-inline">در حال بارگذاری مسابقات تیمی…</p>
      ) : team ? (
        <section className="surface-card team-card">
          <div className="team-card-head">
            <div>
              <span className="eyebrow">تیم من</span>
              <h3>{team.name}</h3>
              <small>
                {formatFaNumber(team.member_count)} از {formatFaNumber(team.max_members)} عضو
                {team.member_count < team.max_members && ' · هنوز جا برای هم‌تیمی هست'}
              </small>
            </div>
            <div className="team-invite">
              <span>کد دعوت</span>
              <strong dir="ltr">{team.invite_code}</strong>
              <button type="button" className="button secondary-button" onClick={() => void copyCode()}>
                {copied ? 'رونوشت گرفته شد' : 'رونوشت کد'}
              </button>
            </div>
          </div>

          <ol className="team-members">
            {team.members.map((member) => (
              <li key={member.user_id} className={member.is_me ? 'is-me' : ''}>
                <Avatar avatarId={member.avatar_id} size={38} />
                <span className="team-member-name">
                  {member.display_name}
                  {member.is_me && <small>تو</small>}
                </span>
                <span className="team-member-points">
                  {formatFaNumber(member.weekly_points)} <small>این هفته</small>
                </span>
                <span className="team-member-points is-total">
                  {formatFaNumber(member.total_points)} <small>کل</small>
                </span>
              </li>
            ))}
          </ol>

          <button type="button" className="text-button danger-text" disabled={busy} onClick={() => void leaveTeam()}>
            خروج از تیم
          </button>
        </section>
      ) : (
        <section className="surface-card team-card">
          <div className="team-empty">
            <div className="empty-illustration"><Icon name="trophy" size={28} /></div>
            <strong>هنوز تیمی نداری</strong>
            <p>تیم‌های حداکثر ۴ نفره بسازید؛ مجموع امتیاز اعضا در مسابقات تیمی رتبه‌بندی می‌شود.</p>
          </div>
          <div className="team-forms">
            <form onSubmit={(event) => void createTeam(event)}>
              <label className="field-label">
                نام تیم تازه
                <input
                  value={teamName}
                  onChange={(event) => setTeamName(event.target.value)}
                  placeholder="مثلاً: تیم انتگرال"
                  maxLength={40}
                />
              </label>
              <button type="submit" className="button primary-button" disabled={busy || teamName.trim().length < 2}>
                ساخت تیم
              </button>
            </form>
            <form onSubmit={(event) => void joinTeam(event)}>
              <label className="field-label">
                کد دعوت
                <input
                  value={inviteCode}
                  onChange={(event) => setInviteCode(event.target.value.toUpperCase())}
                  placeholder="مثلاً: K7M2QX"
                  maxLength={6}
                  dir="ltr"
                  autoComplete="off"
                />
              </label>
              <button type="submit" className="button secondary-button" disabled={busy || inviteCode.trim().length !== 6}>
                پیوستن به تیم
              </button>
            </form>
          </div>
        </section>
      )}

      <section className="surface-card team-board-card">
        <div className="team-board-head">
          <h3>جدول مسابقات تیمی</h3>
          <div className="subsection-tabs team-period-tabs" role="tablist" aria-label="بازهٔ مسابقات تیمی">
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
        </div>
        <p className="team-board-hint">
          {period === 'weekly'
            ? 'مجموع امتیاز اعضای هر تیم از شنبهٔ این هفته.'
            : 'مجموع همهٔ امتیازهای اعضای هر تیم.'}
        </p>
        {entries.length === 0 ? (
          <p className="empty-inline">هنوز تیمی ساخته نشده است؛ اولین تیم را تو بساز.</p>
        ) : (
          <ol className="team-board">
            {entries.map((entry, index) => (
              <li key={entry.team_id} className={entry.is_my_team ? 'is-my-team' : ''}>
                <span className="team-board-rank">{formatFaNumber(index + 1)}</span>
                <span className="team-board-name">
                  {entry.name}
                  {entry.is_my_team && <small>تیم تو</small>}
                </span>
                <span className="team-board-members">{formatFaNumber(entry.member_count)} عضو</span>
                <span className="team-board-points">{formatFaNumber(entry.points)} <small>امتیاز</small></span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
