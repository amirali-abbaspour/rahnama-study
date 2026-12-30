import { useEffect, useMemo, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { formatFaNumber } from '../lib/dates';
import { avatarUrl, findAvatar } from '../lib/avatars';
import { DEGREE_LEVELS, earnedDegrees } from '../lib/degrees';
import { computeChain } from '../lib/chain';
import type { LeaderboardPeriodEntry, MedalAward, StudyData } from '../lib/types';
import Avatar from './Avatar';
import Icon from './Icon';

interface ShareCardProps {
  user: User;
  data: StudyData;
  displayName: string;
}

interface CardStats {
  totalPoints: number;
  rank: number | null;
  gold: number;
  silver: number;
  bronze: number;
  degreeCount: number;
  highestDegree: string | null;
  streak: number;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export default function ShareCard({ user, data, displayName }: ShareCardProps) {
  const [medals, setMedals] = useState<MedalAward[]>([]);
  const [rank, setRank] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!supabase) return;
      const [medalResult, boardResult] = await Promise.all([
        supabase.from('medal_awards').select('*').eq('user_id', user.id),
        supabase.rpc('get_leaderboard_period', { p_period: 'all' }),
      ]);
      if (cancelled) return;
      setMedals(((medalResult.data ?? []) as MedalAward[]).filter((medal) => (medal.medal as string) !== 'abel'));
      const entries = (boardResult.data ?? []) as LeaderboardPeriodEntry[];
      const index = entries.findIndex((entry) => entry.user_id === user.id);
      setRank(index >= 0 ? index + 1 : null);
    })();
    return () => {
      cancelled = true;
    };
  }, [user.id]);

  const stats = useMemo<CardStats>(() => {
    const degrees = earnedDegrees(data.logs);
    const highest = degrees.reduce<string | null>((best, item) => {
      const bestIndex = best ? DEGREE_LEVELS.findIndex((level) => level.title === best) : -1;
      const index = DEGREE_LEVELS.findIndex((level) => level.id === item.degree.id);
      return index > bestIndex ? item.degree.title : best;
    }, null);
    return {
      totalPoints: data.points?.total_points ?? 0,
      rank,
      gold: medals.filter((medal) => medal.tier === 'gold').length,
      silver: medals.filter((medal) => medal.tier === 'silver').length,
      bronze: medals.filter((medal) => medal.tier === 'bronze').length,
      degreeCount: degrees.length,
      highestDegree: highest,
      streak: computeChain(data.logs).streak,
    };
  }, [data.logs, data.points, medals, rank]);

  const avatar = findAvatar(data.profile?.avatar_id);

  const summaryText = [
    `ورق رهنمای ${displayName}`,
    `امتیاز کل: ${formatFaNumber(stats.totalPoints)}${stats.rank ? ` · رتبهٔ ${formatFaNumber(stats.rank)} چند چند` : ''}`,
    `نشان‌ها: ${formatFaNumber(stats.gold)} طلا، ${formatFaNumber(stats.silver)} نقره، ${formatFaNumber(stats.bronze)} برنز`,
    `مدرک‌ها: ${formatFaNumber(stats.degreeCount)}${stats.highestDegree ? ` · بالاترین: ${stats.highestDegree}` : ''}`,
    `زنجیرهٔ مطالعه: ${formatFaNumber(stats.streak)} روز`,
    'رهنما · همراه مطالعه — rahnama-study.github.io',
  ].join('\n');

  const copySummary = async () => {
    try {
      await navigator.clipboard.writeText(summaryText);
      setMessage('از متن ورق رونوشت گرفته شد؛ هر جا خواستی بچسبانش.');
    } catch {
      setMessage('رونوشت خودکار انجام نشد؛ متن ورق را از پیش‌نمایش بردار.');
    }
  };

  const downloadPng = async () => {
    setBusy(true);
    setMessage('');
    try {
      const width = 1080;
      const height = 1350;
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('canvas unavailable');

      const gradient = ctx.createLinearGradient(0, 0, width, height);
      gradient.addColorStop(0, '#2b3170');
      gradient.addColorStop(0.55, '#5665c9');
      gradient.addColorStop(1, '#8b5cf6');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, width, height);

      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      for (const [x, y, r] of [[120, 140, 190], [980, 260, 240], [900, 1180, 280], [90, 1120, 170]] as const) {
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.fillStyle = 'rgba(255,255,255,0.97)';
      roundRect(ctx, 70, 80, width - 140, height - 160, 48);
      ctx.fill();

      ctx.direction = 'rtl';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#5665c9';
      ctx.font = '700 34px Vazirmatn, Tahoma, sans-serif';
      ctx.fillText('رهنما · همراه مطالعه', width / 2, 175);

      // Avatar (circle-clipped) or initial fallback.
      const avatarSize = 300;
      const avatarX = width / 2 - avatarSize / 2;
      const avatarY = 225;
      let drewAvatar = false;
      if (avatar) {
        try {
          const image = new Image();
          image.crossOrigin = 'anonymous';
          image.src = avatarUrl(avatar);
          await image.decode();
          ctx.save();
          ctx.beginPath();
          ctx.arc(width / 2, avatarY + avatarSize / 2, avatarSize / 2, 0, Math.PI * 2);
          ctx.clip();
          ctx.drawImage(image, avatarX, avatarY, avatarSize, avatarSize);
          ctx.restore();
          drewAvatar = true;
        } catch {
          drewAvatar = false;
        }
      }
      if (!drewAvatar) {
        ctx.fillStyle = '#edf0ff';
        ctx.beginPath();
        ctx.arc(width / 2, avatarY + avatarSize / 2, avatarSize / 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#5665c9';
        ctx.font = '800 130px Vazirmatn, Tahoma, sans-serif';
        ctx.fillText(displayName.trim().charAt(0) || 'ر', width / 2, avatarY + avatarSize / 2 + 48);
      }
      ctx.strokeStyle = '#f2c94c';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.arc(width / 2, avatarY + avatarSize / 2, avatarSize / 2 + 6, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = '#242943';
      ctx.font = '800 64px Vazirmatn, Tahoma, sans-serif';
      ctx.fillText(displayName, width / 2, 640);
      ctx.fillStyle = '#858aa2';
      ctx.font = '500 32px Vazirmatn, Tahoma, sans-serif';
      ctx.fillText(
        stats.rank ? `رتبهٔ ${formatFaNumber(stats.rank)} در چند چند` : 'در مسیر یادگیری با رهنما',
        width / 2,
        700,
      );

      const cells: Array<{ value: string; label: string }> = [
        { value: formatFaNumber(stats.totalPoints), label: 'امتیاز کل' },
        { value: `${formatFaNumber(stats.streak)} روز`, label: 'زنجیرهٔ مطالعه' },
        {
          value: `${formatFaNumber(stats.gold)} طلا · ${formatFaNumber(stats.silver)} نقره · ${formatFaNumber(stats.bronze)} برنز`,
          label: 'نشان‌ها',
        },
        {
          value: stats.highestDegree ?? '—',
          label: `بالاترین مدرک (${formatFaNumber(stats.degreeCount)} مدرک)`,
        },
      ];
      cells.forEach((cell, index) => {
        const col = index % 2;
        const row = Math.floor(index / 2);
        const cellW = (width - 140 - 90) / 2;
        const cellH = 150;
        // RTL: first cell on the right.
        const cellX = col === 0 ? width - 70 - 45 - cellW : 70 + 45;
        const cellY = 770 + row * (cellH + 28);
        ctx.fillStyle = '#f0f2ff';
        roundRect(ctx, cellX, cellY, cellW, cellH, 28);
        ctx.fill();
        ctx.fillStyle = '#242943';
        ctx.font = '800 40px Vazirmatn, Tahoma, sans-serif';
        ctx.fillText(cell.value, cellX + cellW / 2, cellY + 68);
        ctx.fillStyle = '#858aa2';
        ctx.font = '500 27px Vazirmatn, Tahoma, sans-serif';
        ctx.fillText(cell.label, cellX + cellW / 2, cellY + 116);
      });

      ctx.fillStyle = '#a4a8ba';
      ctx.font = '500 28px Vazirmatn, Tahoma, sans-serif';
      ctx.fillText('rahnama-study.github.io', width / 2, height - 145);

      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error('png failed');
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'rahnama-card.png';
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
      setMessage('تصویر ورق دانلود شد.');
    } catch {
      setMessage('ساخت تصویر انجام نشد؛ از متن ورق رونوشت بگیر.');
    } finally {
      setBusy(false);
    }
  };

  const cardPreview = (
    <div className="share-card-preview">
      <span className="share-card-brand">رهنما · همراه مطالعه</span>
      <Avatar avatarId={data.profile?.avatar_id} size={92} className="share-card-avatar" />
      <strong className="share-card-name">{displayName}</strong>
      <small className="share-card-rank">
        {stats.rank ? `رتبهٔ ${formatFaNumber(stats.rank)} در چند چند` : 'در مسیر یادگیری با رهنما'}
      </small>
      <div className="share-card-stats">
        <div><strong>{formatFaNumber(stats.totalPoints)}</strong><small>امتیاز کل</small></div>
        <div><strong>{formatFaNumber(stats.streak)} روز</strong><small>زنجیرهٔ مطالعه</small></div>
        <div>
          <strong>
            {formatFaNumber(stats.gold)} طلا · {formatFaNumber(stats.silver)} نقره · {formatFaNumber(stats.bronze)} برنز
          </strong>
          <small>نشان‌ها</small>
        </div>
        <div>
          <strong>{stats.highestDegree ?? '—'}</strong>
          <small>بالاترین مدرک ({formatFaNumber(stats.degreeCount)} مدرک)</small>
        </div>
      </div>
      <small className="share-card-footer" dir="ltr">rahnama-study.github.io</small>
    </div>
  );

  const actions = (
    <div className="share-card-actions">
      <button type="button" className="button primary-button" disabled={busy} onClick={() => void downloadPng()}>
        {busy ? 'در حال ساخت تصویر…' : 'دانلود تصویر ورق'}
      </button>
      <button type="button" className="button secondary-button" onClick={() => void copySummary()}>
        رونوشت از متن ورق
      </button>
    </div>
  );

  return (
    <section className="surface-card settings-card">
      <div className="settings-section-heading">
        <span className="settings-icon"><Icon name="sparkles" /></span>
        <div>
          <h3>ورق من</h3>
          <p>ورق پیشرفتت با تصویر کاربری، رتبه، نشان‌ها و مدرک‌ها؛ برای اشتراک‌گذاری با دوستان.</p>
        </div>
      </div>

      {cardPreview}
      {message && <div className="form-alert success-alert" role="status">{message}</div>}
      <div className="share-card-actions">
        <button type="button" className="button secondary-button" onClick={() => setOpen(true)}>
          مشاهدهٔ بزرگ
        </button>
        {actions}
      </div>

      {open && (
        <div className="certificate-backdrop" role="dialog" aria-modal="true" aria-label="ورق من">
          <div className="share-card-modal">
            <button type="button" className="certificate-close" onClick={() => setOpen(false)} aria-label="بستن">
              <Icon name="close" size={17} />
            </button>
            {cardPreview}
            {actions}
          </div>
        </div>
      )}
    </section>
  );
}
