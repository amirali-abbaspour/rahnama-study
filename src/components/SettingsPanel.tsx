import { useEffect, useState, type FormEvent } from 'react';
import type { User } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import type { Profile } from '../lib/types';
import Icon from './Icon';

interface SettingsPanelProps {
  user: User;
  profile: Profile | null;
  dark: boolean;
  onToggleDark: () => void;
  onProfileSaved: () => void;
}

export default function SettingsPanel({ user, profile, dark, onToggleDark, onProfileSaved }: SettingsPanelProps) {
  const [name, setName] = useState(profile?.display_name ?? '');
  const [goal, setGoal] = useState(profile?.daily_goal ?? '');
  const [group, setGroup] = useState(profile?.dorm_group ?? '');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteText, setDeleteText] = useState('');
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    setName(profile?.display_name ?? '');
    setGoal(profile?.daily_goal ?? '');
    setGroup(profile?.dorm_group ?? '');
  }, [profile]);

  const saveProfile = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!supabase) return;
    setBusy(true);
    setMessage('');
    setError('');
    const { error: saveError } = await supabase.from('profiles').upsert({
      id: user.id,
      display_name: name.trim() || null,
      daily_goal: goal.trim() || null,
      dorm_group: group.trim() || null,
    });
    setBusy(false);
    if (saveError) setError(saveError.message);
    else {
      setMessage('تنظیماتت ذخیره شد. هدف، انتخاب خودت است و هر وقت خواستی می‌توانی عوضش کنی.');
      onProfileSaved();
    }
  };

  const deleteAccount = async () => {
    if (!supabase || deleteText.trim() !== 'حذف') return;
    setDeleting(true);
    setError('');
    const { error: deleteError } = await supabase.functions.invoke('delete-account', { body: {} });
    if (deleteError) {
      setError('حذف حساب انجام نشد. بررسی کن تابع delete-account در Supabase مستقر شده باشد.');
      setDeleting(false);
      return;
    }
    await supabase.auth.signOut();
  };

  return (
    <section className="settings-page">
      <div className="page-title-row">
        <div>
          <span className="eyebrow">فضای شخصی تو</span>
          <h1>تنظیمات</h1>
          <p>این فضا متعلق به توست؛ هر چیزی را مطابق نیازت تغییر بده.</p>
        </div>
      </div>

      <form className="surface-card settings-card" onSubmit={saveProfile}>
        <div className="settings-section-heading"><span className="settings-icon"><Icon name="user" /></span><div><h3>اطلاعات و هدف</h3><p>هدف روزانه باید به انتخاب خودت باشد.</p></div></div>
        <label className="field-label">نام نمایشی<input value={name} onChange={(event) => setName(event.target.value)} placeholder="نام دلخواه" /></label>
        <label className="field-label">هدف روزانهٔ من<input value={goal} onChange={(event) => setGoal(event.target.value)} placeholder="مثلاً: امروز ۱۰ سؤال ریاضی حل کنم" maxLength={140} /></label>
        <label className="field-label">خوابگاه / گروه (اختیاری)<input value={group} onChange={(event) => setGroup(event.target.value)} placeholder="نام خوابگاه یا گروه" maxLength={80} /></label>
        <div className="settings-note"><Icon name="lock" size={16} /> نام گروه فقط در پروفایل خصوصی تو ذخیره می‌شود؛ در این نسخه رتبه‌بندی یا نمایش گروهی فعال نیست.</div>
        {message && <div className="form-alert success-alert" role="status">{message}</div>}
        {error && <div className="form-alert error-alert" role="alert">{error}</div>}
        <div className="settings-actions"><span className="subtle-caption">حساب: {user.email}</span><button className="button primary-button" type="submit" disabled={busy}>{busy ? 'در حال ذخیره…' : 'ذخیرهٔ تغییرات'} <Icon name="check" size={17} /></button></div>
      </form>

      <section className="surface-card settings-card">
        <div className="settings-section-heading"><span className="settings-icon"><Icon name={dark ? 'moon' : 'sun'} /></span><div><h3>ظاهر برنامه</h3><p>نمایی را انتخاب کن که مطالعه با آن برایت راحت‌تر است.</p></div></div>
        <div className="theme-row"><div><strong>{dark ? 'حالت تیره' : 'حالت روشن'}</strong><small>این انتخاب فقط روی همین مرورگر ذخیره می‌شود.</small></div><button type="button" className={`toggle-switch ${dark ? 'on' : ''}`} onClick={onToggleDark} aria-label="تغییر حالت روشن و تیره"><i /></button></div>
      </section>

      <section className="surface-card settings-card privacy-card">
        <div className="settings-section-heading"><span className="settings-icon"><Icon name="lock" /></span><div><h3>حریم خصوصی</h3><p>داده‌ها به‌صورت پیش‌فرض فقط برای خودت قابل مشاهده‌اند.</p></div></div>
        <ul className="privacy-list">
          <li><Icon name="check" size={17} /> دانشجوی دیگر نمی‌تواند ثبت‌ها یا پیشرفت تو را بخواند.</li>
          <li><Icon name="check" size={17} /> معلم یا مسئول آموزشی دسترسی پیش‌فرض ندارد.</li>
          <li><Icon name="check" size={17} /> هیچ جدول رتبه‌بندی فردی در این نسخه وجود ندارد.</li>
        </ul>
      </section>

      <section className="surface-card settings-card account-card">
        <div className="settings-section-heading"><span className="settings-icon muted-icon"><Icon name="logout" /></span><div><h3>خروج از حساب</h3><p>از حساب خودت خارج شو؛ داده‌هایت در Supabase باقی می‌مانند.</p></div></div>
        <button type="button" className="button secondary-button" onClick={() => void supabase?.auth.signOut()}>خروج از حساب <Icon name="logout" size={17} /></button>
      </section>

      <section className="danger-zone">
        <div><strong>حذف حساب و داده‌ها</strong><p>این کار برگشت‌پذیر نیست و تمام ثبت‌ها، امتیازها و پیشرفت‌هایت حذف می‌شوند.</p></div>
        {!deleteOpen ? (
          <button type="button" className="button danger-button" onClick={() => { setDeleteOpen(true); setDeleteText(''); }}>حذف حساب <Icon name="trash" size={17} /></button>
        ) : (
          <div className="delete-confirm-panel">
            <label className="field-label">برای تأیید، کلمهٔ «حذف» را وارد کن<input value={deleteText} onChange={(event) => setDeleteText(event.target.value)} /></label>
            <div className="delete-confirm-actions"><button type="button" className="button secondary-button" onClick={() => setDeleteOpen(false)}>انصراف</button><button type="button" className="button danger-button" disabled={deleteText.trim() !== 'حذف' || deleting} onClick={() => void deleteAccount()}>{deleting ? 'در حال حذف…' : 'تأیید حذف حساب'}</button></div>
          </div>
        )}
      </section>
    </section>
  );
}
