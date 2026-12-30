import { useEffect, useMemo, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { formatFaDate, formatFaNumber } from '../lib/dates';
import { earnedDegrees, type TopicDegree } from '../lib/degrees';
import type { Chapter, MedalAward, MedalId, MedalTier, StudyData, Subject } from '../lib/types';
import Icon from './Icon';

export const MEDAL_NAMES: Record<MedalId, string> = {
  fields: 'نشان فیلدز',
  nobel: 'جایزه نوبل',
  mirzakhani: 'جایزه میرزاخانی',
  mostafa: 'جایزه مصطفی',
};

export const MEDAL_DESCRIPTIONS: Record<MedalId, string> = {
  fields: 'رتبهٔ کل ریاضی',
  nobel: 'رتبهٔ کل فیزیک',
  mirzakhani: 'رتبهٔ هفتگی',
  mostafa: 'رتبهٔ روزانه',
};

export const TIER_NAMES: Record<MedalTier, string> = {
  gold: 'طلا',
  silver: 'نقره',
  bronze: 'برنز',
};

const MEDAL_ORDER: MedalId[] = ['fields', 'nobel', 'mirzakhani', 'mostafa'];
const TIER_ORDER: MedalTier[] = ['gold', 'silver', 'bronze'];

export function MedalIcon({ medal, tier, locked }: { medal: MedalId; tier: MedalTier; locked?: boolean }) {
  return (
    <span className={`medal-icon medal-${tier} ${locked ? 'is-locked' : ''}`} aria-hidden="true">
      <img src={`${import.meta.env.BASE_URL}medals/${medal}.jpg?v=1`} alt="" loading="lazy" />
    </span>
  );
}

interface MedalsDegreesProps {
  user: User;
  data: StudyData;
  displayName: string;
}

export default function MedalsDegrees({ user, data, displayName }: MedalsDegreesProps) {
  const [medals, setMedals] = useState<MedalAward[]>([]);
  const [openDegree, setOpenDegree] = useState<TopicDegree | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!supabase) return;
      await supabase.rpc('finalize_medals').then(() => undefined, () => undefined);
      const { data: rows } = await supabase
        .from('medal_awards')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false });
      if (!cancelled) setMedals((rows ?? []) as MedalAward[]);
    })();
    return () => {
      cancelled = true;
    };
  }, [user.id]);

  const degrees = useMemo(() => earnedDegrees(data.logs), [data.logs]);
  const topicsById = useMemo(() => new Map(data.topics.map((topic) => [topic.id, topic])), [data.topics]);
  const chaptersById = useMemo(() => new Map(data.chapters.map((chapter) => [chapter.id, chapter])), [data.chapters]);
  const subjectsById = useMemo(() => new Map(data.subjects.map((subject) => [subject.id, subject])), [data.subjects]);

  const subjectOf = (topicId: string): Subject | null => {
    const topic = topicsById.get(topicId);
    const chapter: Chapter | undefined = topic ? chaptersById.get(topic.chapter_id) : undefined;
    return chapter ? subjectsById.get(chapter.subject_id) ?? null : null;
  };

  return (
    <>
      <section className="surface-card settings-card">
        <div className="settings-section-heading">
          <span className="settings-icon"><Icon name="trophy" /></span>
          <div>
            <h3>نشان‌های من</h3>
            <p>نشان‌ها سخت به دست می‌آیند و وقتی گرفتی، برای همیشه مال توست.</p>
          </div>
        </div>
        <div className="medal-grid">
          {MEDAL_ORDER.map((medalId) => {
            const awards = medals.filter((medal) => medal.medal === medalId);
            return (
              <div className="medal-slot" key={medalId}>
                <strong>{MEDAL_NAMES[medalId]}</strong>
                <small>{MEDAL_DESCRIPTIONS[medalId]}</small>
                <div className="medal-tiers">
                  {TIER_ORDER.map((tier) => {
                    const tierAwards = awards.filter((award) => award.tier === tier);
                    return (
                      <span
                        key={tier}
                        className="medal-tier"
                        title={
                          tierAwards.length
                            ? `${TIER_NAMES[tier]}: ${formatFaNumber(tierAwards.length)} بار`
                            : `${TIER_NAMES[tier]}: هنوز نگرفته‌ای`
                        }
                      >
                        <MedalIcon medal={medalId} tier={tier} locked={tierAwards.length === 0} />
                        <small>
                          {TIER_NAMES[tier]}
                          {tierAwards.length > 0 && ` ×${formatFaNumber(tierAwards.length)}`}
                        </small>
                      </span>
                    );
                  })}
                </div>
                {awards.length > 0 && (
                  <small className="medal-latest">
                    آخرین: {TIER_NAMES[awards[0].tier]}
                    {awards[0].rank ? ` · رتبهٔ ${formatFaNumber(awards[0].rank)}` : ''}
                    {` · ${formatFaNumber(awards[0].points)} امتیاز`}
                  </small>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <section className="surface-card settings-card">
        <div className="settings-section-heading">
          <span className="settings-icon"><Icon name="book" /></span>
          <div>
            <h3>مدرک‌های من</h3>
            <p>برای هر مبحث، بر اساس زمان مطالعه و سؤال‌هایی که حل کرده‌ای مدرک می‌گیری.</p>
          </div>
        </div>
        {degrees.length === 0 ? (
          <p className="empty-inline">
            هنوز مدرکی نگرفته‌ای. نخستین مدرک، دیپلم هر مبحث است: یک ساعت مطالعه و ۲۰ سؤال در همان مبحث.
          </p>
        ) : (
          <ul className="degree-list">
            {degrees.map((item) => {
              const topic = topicsById.get(item.topicId);
              const subject = subjectOf(item.topicId);
              return (
                <li key={item.topicId}>
                  <button type="button" className="degree-row" onClick={() => setOpenDegree(item)}>
                    <span className="degree-seal"><Icon name="sparkles" size={17} /></span>
                    <span className="degree-copy">
                      <strong>{item.degree.title} {topic?.title ?? 'مبحث'}</strong>
                      <small>{subject?.name ?? ''} · برای دیدن مدرک بزن</small>
                    </span>
                    <Icon name="arrow" size={15} />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {openDegree && (
        <div className="certificate-backdrop" role="dialog" aria-modal="true" aria-label="مدرک">
          <div className="certificate" style={{ backgroundImage: `url(${import.meta.env.BASE_URL}certificate-bg.jpg)` }}>
            <button type="button" className="certificate-close" onClick={() => setOpenDegree(null)} aria-label="بستن">
              <Icon name="close" size={17} />
            </button>
            <div className="certificate-frame">
              <span className="certificate-brand">رهنما · همراه مطالعه</span>
              <h2>مدرک {openDegree.degree.title}</h2>
              <p className="certificate-line">بدین‌وسیله گواهی می‌شود</p>
              <p className="certificate-name">{displayName}</p>
              <p className="certificate-line">
                در مبحث «{topicsById.get(openDegree.topicId)?.title ?? ''}»
                {subjectOf(openDegree.topicId) ? ` از درس ${subjectOf(openDegree.topicId)?.name}` : ''}
                {' '}به درجهٔ {openDegree.degree.title} رسیده است.
              </p>
              <div className="certificate-meta">
                <span>تاریخ صدور: {formatFaDate()}</span>
                <span className="certificate-seal" aria-hidden="true">✦</span>
                <span>امضای رهنما</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
