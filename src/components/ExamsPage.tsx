import { useEffect, useState } from 'react';
import Icon from './Icon';

export type ExamsSubsection = 'exam' | 'onebyone';

interface ExamsPageProps {
  subsection: ExamsSubsection;
  onSubsectionChange: (subsection: ExamsSubsection) => void;
  selectedTopicLabel: string | null;
}

export default function ExamsPage({ subsection, onSubsectionChange, selectedTopicLabel }: ExamsPageProps) {
  const [active, setActive] = useState<ExamsSubsection>(subsection);

  useEffect(() => {
    setActive(subsection);
  }, [subsection]);

  const choose = (next: ExamsSubsection) => {
    setActive(next);
    onSubsectionChange(next);
  };

  return (
    <section className="exams-page">
      <div className="page-title-row">
        <div>
          <span className="eyebrow">سنجش و تمرین</span>
          <h1>آزمونک‌ها</h1>
          <p>اینجا قرار است آزمونک‌ها و سؤال‌های تمرینی منتشر شوند.</p>
        </div>
      </div>

      <div className="subsection-tabs" role="tablist" aria-label="بخش‌های آزمونک‌ها">
        <button type="button" role="tab" aria-selected={active === 'exam'} className={active === 'exam' ? 'active' : ''} onClick={() => choose('exam')}>
          <Icon name="target" size={17} /> آزمونک
        </button>
        <button type="button" role="tab" aria-selected={active === 'onebyone'} className={active === 'onebyone' ? 'active' : ''} onClick={() => choose('onebyone')}>
          <Icon name="puzzle" size={17} /> یکی یکی
        </button>
      </div>

      {active === 'exam' ? (
        <div className="surface-card coming-soon-card">
          <span className="coming-soon-badge">به‌زودی</span>
          <div className="empty-illustration"><Icon name="target" size={30} /></div>
          <h3>آزمونک‌ها در راه‌اند</h3>
          <p>
            مدیران رهنما آزمونک‌های تعاملی را همین‌جا منتشر می‌کنند. وقتی آزمونکی فعال شود،
            می‌توانی آن را همین‌جا حل کنی و امتیازش به حساب تو اضافه می‌شود.
          </p>
        </div>
      ) : (
        <div className="surface-card coming-soon-card">
          <span className="coming-soon-badge">به‌زودی</span>
          <div className="empty-illustration"><Icon name="puzzle" size={30} /></div>
          <h3>یکی یکی در راه است</h3>
          {selectedTopicLabel && (
            <p className="selected-topic-note">
              مبحث انتخاب‌شده: <strong>{selectedTopicLabel}</strong>
            </p>
          )}
          <p>
            در این بخش، از بانک سؤال هر درس و مبحث، سؤال‌ها یکی‌یکی نمایش داده می‌شوند؛
            هر پاسخ درست یک امتیاز دارد. مدیران سؤال‌ها را به‌زودی همین‌جا منتشر می‌کنند.
          </p>
        </div>
      )}
    </section>
  );
}
