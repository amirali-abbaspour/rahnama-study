import type { Achievement, UserAchievement } from '../lib/types';
import { formatFaNumber } from '../lib/dates';
import Icon from './Icon';

const achievementIcons: Record<string, 'leaf' | 'flame' | 'puzzle' | 'atom' | 'sigma'> = {
  first_log: 'leaf',
  streak_7: 'flame',
  questions_100: 'puzzle',
  physics_done: 'atom',
  math_done: 'sigma',
};

export default function Achievements({ achievements, earned }: { achievements: Achievement[]; earned: UserAchievement[] }) {
  const earnedMap = new Map(earned.map((item) => [item.achievement_id, item.earned_at]));
  const sorted = [...achievements].sort((a, b) => Number(earnedMap.has(b.id)) - Number(earnedMap.has(a.id)));

  return (
    <section className="surface-card achievements-card">
      <div className="section-heading compact-heading">
        <div>
          <span className="eyebrow">نشانه‌های مسیر</span>
          <h3>نشان‌های تو</h3>
        </div>
        <div className="achievement-total"><Icon name="trophy" size={16} /> {formatFaNumber(earned.length)} / {formatFaNumber(achievements.length)}</div>
      </div>
      {sorted.length === 0 ? (
        <div className="empty-inline">نشان‌ها پس از اولین قدم‌ها اینجا ظاهر می‌شوند.</div>
      ) : (
        <div className="achievement-list">
          {sorted.map((item) => {
            const date = earnedMap.get(item.id);
            return (
              <div className={`achievement-item ${date ? 'earned' : 'locked'}`} key={item.id}>
                <div className="achievement-icon">{date ? <Icon name={achievementIcons[item.code] ?? 'leaf'} size={21} /> : <Icon name="lock" size={19} />}</div>
                <div className="achievement-copy"><strong>{item.title}</strong><span>{item.description}</span></div>
                {date && <span className="earned-mark"><Icon name="check" size={15} /></span>}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
