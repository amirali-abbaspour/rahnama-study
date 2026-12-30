import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';
import { formatFaNumber } from '../lib/dates';
import { CHAIN_MILESTONES, computeChain } from '../lib/chain';
import type { ChainStatus, ClaimChainResult, StudyLog } from '../lib/types';
import Icon from './Icon';

interface StudyChainProps {
  logs: StudyLog[];
  onPointsChanged: () => void;
}

function dayLabel(dateKey: string): string {
  return new Intl.DateTimeFormat('fa-IR', {
    timeZone: 'Asia/Tehran',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date(`${dateKey}T12:00:00.000Z`));
}

export default function StudyChain({ logs, onPointsChanged }: StudyChainProps) {
  const chain = useMemo(() => computeChain(logs), [logs]);
  const [claimed, setClaimed] = useState<number[]>([]);
  const [statusError, setStatusError] = useState(false);
  const [claiming, setClaiming] = useState<number | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const loadClaimed = useCallback(async () => {
    if (!supabase) return;
    const { data, error: rpcError } = await supabase.rpc('get_chain_status');
    if (rpcError) {
      setStatusError(true);
      return;
    }
    setStatusError(false);
    setClaimed(((data as ChainStatus | null)?.claimed ?? []) as number[]);
  }, []);

  useEffect(() => {
    void loadClaimed();
  }, [loadClaimed]);

  const claim = async (milestone: number) => {
    if (!supabase) return;
    setClaiming(milestone);
    setMessage('');
    setError('');
    const { data, error: rpcError } = await supabase.rpc('claim_chain_reward', { p_milestone: milestone });
    setClaiming(null);
    if (rpcError) {
      setError(rpcError.message || 'دریافت جایزهٔ زنجیره انجام نشد. دوباره امتحان کن.');
      return;
    }
    const result = data as ClaimChainResult;
    setMessage(
      result.already_claimed
        ? 'جایزهٔ این مرحله را قبلاً گرفته‌ای.'
        : `آفرین! ${formatFaNumber(result.points_awarded)} امتیاز جایزهٔ زنجیرهٔ ${formatFaNumber(milestone)} روزه به حسابت اضافه شد.`,
    );
    await loadClaimed();
    onPointsChanged();
  };

  const claimable = CHAIN_MILESTONES.filter(
    (milestone) => chain.streak >= milestone.days && !claimed.includes(milestone.days),
  );
  const next = chain.nextMilestone;
  const progressPercent = next ? Math.min(100, Math.round((chain.streak / next.days) * 100)) : 100;

  return (
    <section className="surface-card chain-card">
      <div className="section-heading compact-heading">
        <div>
          <span className="eyebrow">عادت روزانه</span>
          <h3>زنجیرهٔ مطالعه</h3>
        </div>
        <span className="chain-flame" aria-hidden="true"><Icon name="flame" size={20} /></span>
      </div>

      <div className="chain-headline">
        <strong>{formatFaNumber(chain.streak)}</strong>
        <span>روز زنجیرهٔ فعلی</span>
        <small>
          {chain.todayLogged
            ? 'امروز ثبت شده؛ زنجیره‌ات امن است.'
            : chain.streak > 0
              ? 'امروز هنوز ثبت نکرده‌ای؛ با یک ثبت کوچک زنجیره ادامه پیدا می‌کند.'
              : 'با اولین ثبت مطالعه، زنجیره‌ات شروع می‌شود.'}
        </small>
      </div>

      <div className="chain-dots" aria-label="چهارده روز اخیر">
        {chain.days.map((day) => (
          <span
            key={day.date}
            className={`chain-dot is-${day.state}`}
            title={`${dayLabel(day.date)}: ${
              day.state === 'logged'
                ? 'مطالعه ثبت شده'
                : day.state === 'freeze'
                  ? 'روز استراحت بخشیده‌شده'
                  : day.state === 'pending'
                    ? 'امروز، هنوز ثبت نشده'
                    : 'بدون ثبت'
            }`}
          >
            {day.state === 'logged' ? <Icon name="check" size={12} /> : day.state === 'freeze' ? '❄' : ''}
          </span>
        ))}
      </div>
      <p className="chain-note">
        در هر زنجیره یک روز استراحت بخشیده می‌شود و زنجیره را نمی‌شکند؛ دو روز پشت سر هم بدون ثبت، زنجیره را از نو شروع می‌کند.
        {chain.freezeUsed && ' استراحت این زنجیره استفاده شده است.'}
      </p>

      {next ? (
        <div className="chain-next">
          <div className="chain-next-label">
            <span>مرحلهٔ بعد: {formatFaNumber(next.days)} روز</span>
            <span>{formatFaNumber(next.days - chain.streak)} روز مانده · {formatFaNumber(next.points)} امتیاز</span>
          </div>
          <div className="progress-track"><i style={{ width: `${progressPercent}%` }} /></div>
        </div>
      ) : (
        <p className="chain-note">همهٔ مرحله‌های زنجیره را رد کرده‌ای؛ همین ریتم را نگه دار.</p>
      )}

      <div className="chain-milestones">
        {CHAIN_MILESTONES.map((milestone) => {
          const isClaimed = claimed.includes(milestone.days);
          const reached = chain.streak >= milestone.days;
          return (
            <span
              key={milestone.days}
              className={`chain-milestone ${isClaimed ? 'is-claimed' : reached ? 'is-reached' : ''}`}
              title={`${formatFaNumber(milestone.days)} روز · ${formatFaNumber(milestone.points)} امتیاز${isClaimed ? ' · گرفته شده' : ''}`}
            >
              {formatFaNumber(milestone.days)} روز
              <small>{isClaimed ? 'گرفته شد' : `${formatFaNumber(milestone.points)} امتیاز`}</small>
            </span>
          );
        })}
      </div>

      {message && <div className="form-alert success-alert" role="status">{message}</div>}
      {error && <div className="form-alert error-alert" role="alert">{error}</div>}
      {statusError && !error && (
        <p className="chain-note">جایزه‌های زنجیره بعد از به‌روزرسانی دیتابیس فعال می‌شوند.</p>
      )}

      {claimable.length > 0 && (
        <div className="chain-claim-row">
          {claimable.map((milestone) => (
            <button
              key={milestone.days}
              type="button"
              className="button primary-button"
              disabled={claiming !== null}
              onClick={() => void claim(milestone.days)}
            >
              {claiming === milestone.days
                ? 'در حال دریافت…'
                : `دریافت جایزهٔ ${formatFaNumber(milestone.days)} روزه (${formatFaNumber(milestone.points)} امتیاز)`}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
