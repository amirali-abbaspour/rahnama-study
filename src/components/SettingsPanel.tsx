import { useEffect, useState, type FormEvent } from 'react';
import type { User } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import type { Profile, StudyData } from '../lib/types';
import Icon from './Icon';
import Avatar from './Avatar';
import { AVATARS, avatarUrl } from '../lib/avatars';
import MedalsDegrees from './MedalsDegrees';
import ShareCard from './ShareCard';
import { useAmbientMusic } from '../lib/ambientMusic';
import InstallButton from './InstallButton';

interface SettingsPanelProps {
  user: User;
  profile: Profile | null;
  data: StudyData;
  isAdmin: boolean;
  onOpenAdmin: () => void;
  dark: boolean;
  onToggleDark: () => void;
  onProfileSaved: () => void;
}

export default function SettingsPanel({ user, profile, data, isAdmin, onOpenAdmin, dark, onToggleDark, onProfileSaved }: SettingsPanelProps) {
  const [name, setName] = useState(profile?.display_name ?? '');
  const [goal, setGoal] = useState(profile?.daily_goal ?? '');
  const [group, setGroup] = useState(profile?.dorm_group ?? '');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteText, setDeleteText] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState<string | null>(null);
  const music = useAmbientMusic();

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
      avatar_id: profile?.avatar_id ?? null,
    });
    setBusy(false);
    if (saveError) setError(saveError.message);
    else {
      setMessage('اطلاعات حسابت ذخیره شد. هدف، انتخاب خودت است و هر وقت خواستی می‌توانی عوضش کنی.');
      onProfileSaved();
    }
  };

  const chooseAvatar = async (avatarId: string) => {
    if (!supabase) return;
    setAvatarBusy(avatarId);
    setMessage('');
    setError('');
    const { error: avatarError } = await supabase.from('profiles').upsert({
      id: user.id,
      display_name: profile?.display_name ?? null,
      daily_goal: profile?.daily_goal ?? null,
      dorm_group: profile?.dorm_group ?? null,
      avatar_id: avatarId,
    });
    setAvatarBusy(null);
    if (avatarError) setError('ذخیرهٔ تصویر کاربری انجام نشد. دوباره امتحان کن.');
    else {
      setMessage('تصویر کاربری‌ات ذخیره شد؛ در چند چند هم با همین دیده می‌شوی.');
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
          <h1>مدیریت حساب</h1>
          <p>این فضا متعلق به توست؛ هر چیزی را مطابق نیازت تغییر بده.</p>
        </div>
      </div>


      {isAdmin && (
        <section className="surface-card settings-card admin-entry-card">
          <div className="settings-section-heading">
            <span className="settings-icon"><Icon name="settings" /></span>
            <div><h3>مدیریت رهنما</h3><p>تو مدیر هستی؛ آزمونک، سؤال، چالش و برنامهٔ پیشنهادی را از صفحهٔ مدیریت منتشر کن.</p></div>
          </div>
          <button type="button" className="button primary-button" onClick={onOpenAdmin}>
            ورود به صفحهٔ مدیریت <Icon name="arrow" size={16} />
          </button>
        </section>
      )}

      <MedalsDegrees user={user} data={data} displayName={profile?.display_name?.trim() || user.email?.split('@')[0] || 'کاربر رهنما'} />

      <ShareCard user={user} data={data} displayName={profile?.display_name?.trim() || user.email?.split('@')[0] || 'کاربر رهنما'} />

      <form className="surface-card settings-card" onSubmit={saveProfile}>
        <div className="settings-section-heading"><span className="settings-icon"><Icon name="user" /></span><div><h3>اطلاعات و هدف</h3><p>هدف روزانه باید به انتخاب خودت باشد.</p></div></div>
        <label className="field-label">نام نمایشی<input value={name} onChange={(event) => setName(event.target.value)} placeholder="نام دلخواه" /></label>
        <label className="field-label">هدف روزانهٔ من<input value={goal} onChange={(event) => setGoal(event.target.value)} placeholder="مثلاً: امروز ۱۰ سؤال ریاضی حل کنم" maxLength={140} /></label>
        <label className="field-label">خوابگاه / گروه (اختیاری)<input value={group} onChange={(event) => setGroup(event.target.value)} placeholder="نام خوابگاه یا گروه" maxLength={80} /></label>
        <div className="settings-note"><Icon name="lock" size={16} /> نام گروه فقط در پروفایل خصوصی تو ذخیره می‌شود و برای دیگران نمایش داده نمی‌شود.</div>
        {message && <div className="form-alert success-alert" role="status">{message}</div>}
        {error && <div className="form-alert error-alert" role="alert">{error}</div>}
        <div className="settings-actions"><span className="subtle-caption">حساب: {user.email}</span><button className="button primary-button" type="submit" disabled={busy}>{busy ? 'در حال ذخیره…' : 'ذخیرهٔ تغییرات'} <Icon name="check" size={17} /></button></div>
      </form>

      <section className="surface-card settings-card">
        <div className="settings-section-heading">
          <Avatar avatarId={profile?.avatar_id} size={43} />
          <div><h3>تصویر کاربری من</h3><p>یکی از چهره‌های علمی را برای حسابت انتخاب کن؛ در چند چند هم با همین دیده می‌شوی.</p></div>
        </div>
        {(['ایرانی', 'خارجی'] as const).map((groupName) => (
          <div className="avatar-group" key={groupName}>
            <h4>دانشمندان {groupName}</h4>
            <div className="avatar-picker-grid">
              {AVATARS.filter((avatar) => avatar.group === groupName).map((avatar) => (
                <button
                  key={avatar.id}
                  type="button"
                  className={`avatar-choice ${profile?.avatar_id === avatar.id ? 'selected' : ''}`}
                  onClick={() => void chooseAvatar(avatar.id)}
                  disabled={avatarBusy !== null}
                  aria-pressed={profile?.avatar_id === avatar.id}
                  title={avatar.name}
                >
                  <img src={avatarUrl(avatar)} alt={avatar.name} width={64} height={64} loading="lazy" />
                  <span>{avatar.name}</span>
                  {profile?.avatar_id === avatar.id && <i className="selected-check"><Icon name="check" size={13} /></i>}
                </button>
              ))}
            </div>
          </div>
        ))}
      </section>

      <section className="surface-card settings-card">
        <div className="settings-section-heading"><span className="settings-icon"><Icon name={dark ? 'moon' : 'sun'} /></span><div><h3>ظاهر برنامه</h3><p>نمایی را انتخاب کن که مطالعه با آن برایت راحت‌تر است.</p></div></div>
        <div className="theme-row"><div><strong>{dark ? 'حالت تیره' : 'حالت روشن'}</strong><small>این انتخاب فقط روی همین مرورگر ذخیره می‌شود.</small></div><button type="button" className={`toggle-switch ${dark ? 'on' : ''}`} onClick={onToggleDark} aria-label="تغییر حالت روشن و تیره"><i /></button></div>
      </section>

      <section className="surface-card settings-card">
        <div className="settings-section-heading"><span className="settings-icon"><Icon name="music" /></span><div><h3>موسیقی پس‌زمینهٔ آرام</h3><p>یک موسیقی ملایم هنگام مطالعه پخش می‌شود؛ هر وقت خواستی قطعش کن.</p></div></div>
        <div className="theme-row"><div><strong>{music.enabled ? 'موسیقی روشن است' : 'موسیقی خاموش است'}</strong><small>این انتخاب فقط روی همین مرورگر ذخیره می‌شود و با دکمهٔ شناور موسیقی همگام است.</small></div><button type="button" className={`toggle-switch ${music.enabled ? 'on' : ''}`} onClick={music.toggle} aria-label="موسیقی پس‌زمینهٔ آرام" aria-pressed={music.enabled}><i /></button></div>
      </section>

      <section className="surface-card settings-card">
        <div className="settings-section-heading"><span className="settings-icon"><Icon name="sparkles" /></span><div><h3>نصب رهنما</h3><p>رهنما را مثل یک برنامه روی گوشی یا رایانه‌ات نصب کن تا سریع‌تر باز شود.</p></div></div>
        <InstallButton />
      </section>

      <section className="surface-card settings-card privacy-card">
        <div className="settings-section-heading"><span className="settings-icon"><Icon name="lock" /></span><div><h3>حریم خصوصی</h3><p>داده‌ها به‌صورت پیش‌فرض فقط برای خودت قابل مشاهده‌اند.</p></div></div>
        <ul className="privacy-list">
          <li><Icon name="check" size={17} /> دانشجوی دیگر نمی‌تواند ثبت‌ها یا پیشرفت تو را بخواند؛ فقط نام نمایشی، تصویر کاربری و مجموع امتیازت در چند چند دیده می‌شود.</li>
          <li><Icon name="check" size={17} /> معلم یا مسئول آموزشی دسترسی پیش‌فرض ندارد.</li>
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
