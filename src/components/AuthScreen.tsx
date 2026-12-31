import { useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';
import Icon from './Icon';

const inAppBrowser = /Instagram|FBAN|FBAV|Telegram/i.test(navigator.userAgent)
  || 'TelegramWebviewProxy' in window
  || 'TelegramWebview' in window;

export default function AuthScreen() {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!supabase) return;
    setBusy(true);
    setError('');
    setMessage('');

    const result = mode === 'signup'
      ? await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: { data: { display_name: name.trim() }, emailRedirectTo: window.location.origin },
        })
      : await supabase.auth.signInWithPassword({ email: email.trim(), password });

    if (result.error) {
      const lower = result.error.message.toLowerCase();
      if (lower.includes('invalid login credentials')) setError('ایمیل یا گذرواژه درست نیست.');
      else if (lower.includes('already registered')) setError('این ایمیل قبلاً ثبت شده است؛ وارد حساب شو.');
      else if (lower.includes('password')) setError('گذرواژه باید دست‌کم ۶ نویسه داشته باشد.');
      else if (lower.includes('rate limit') || lower.includes('email rate')) setError('سقف ارسال ایمیل موقتاً پر شده است؛ چند دقیقه صبر کن و با گذرواژه وارد شو.');
      else setError(result.error.message);
    } else if (mode === 'signup' && !result.data.session) {
      setMessage('حساب ساخته شد. برای تأیید ایمیل، پیامی که فرستادیم را بررسی کن.');
    }
    setBusy(false);
  };

  const sendMagicLink = async () => {
    if (!supabase || !email.trim()) {
      setError('اول ایمیلت را وارد کن.');
      return;
    }
    setBusy(true);
    setError('');
    setMessage('');
    const { error: magicError } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: window.location.origin },
    });
    if (magicError) {
      const lower = magicError.message.toLowerCase();
      if (lower.includes('rate limit') || lower.includes('email rate')) setError('سقف ارسال ایمیل موقتاً پر شده است؛ با گذرواژه وارد شو یا چند دقیقه بعد دوباره تلاش کن.');
      else setError(magicError.message);
    } else setMessage('لینک ورود برایت ایمیل شد. صندوق ورودی را بررسی کن.');
    setBusy(false);
  };

  return (
    <main className="auth-page">
      <div className="auth-orbit orbit-one" />
      <div className="auth-orbit orbit-two" />
      <section className="auth-card">
        <div className="brand-mark large-mark"><Icon name="book" size={27} /></div>
        <div className="eyebrow">همراه آرامِ مسیر یادگیری</div>
        <h1>رهنما</h1>
        <p className="auth-intro">قرار نیست هر روز عالی باشی؛ فقط کافی است دوباره شروع کنی.</p>
        {inAppBrowser && (
          <div className="form-alert error-alert" role="alert">
            داری رهنما را داخل تلگرام یا اینستاگرام باز می‌کنی؛ ورودت اینجا ذخیره نمی‌ماند و هر بار بیرون می‌افتی. از منوی بالا «باز کردن در مرورگر» را بزن و در کروم وارد شو.
          </div>
        )}

        <div className="auth-switch" role="tablist" aria-label="نوع ورود">
          <button type="button" className={mode === 'login' ? 'active' : ''} onClick={() => { setMode('login'); setError(''); setMessage(''); }}>ورود</button>
          <button type="button" className={mode === 'signup' ? 'active' : ''} onClick={() => { setMode('signup'); setError(''); setMessage(''); }}>ساخت حساب</button>
        </div>

        <form onSubmit={submit} className="auth-form">
          {mode === 'signup' && (
            <label className="field-label">
              نامی که دوست داری ببینی
              <input value={name} onChange={(event) => setName(event.target.value)} placeholder="مثلاً علی" autoComplete="name" />
            </label>
          )}
          <label className="field-label">
            ایمیل
            <span className="input-with-icon"><Icon name="mail" size={18} /><input type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="name@example.com" autoComplete="email" required dir="ltr" /></span>
          </label>
          <label className="field-label">
            گذرواژه
            <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="حداقل ۶ نویسه" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} minLength={6} required dir="ltr" />
          </label>
          {error && <div className="form-alert error-alert" role="alert">{error}</div>}
          {message && <div className="form-alert success-alert" role="status">{message}</div>}
          <button className="button primary-button full-button" type="submit" disabled={busy}>
            {busy ? 'در حال انجام…' : mode === 'login' ? 'ورود به رهنما' : 'ساخت حساب و شروع'}
            <Icon name="arrow" size={18} />
          </button>
        </form>
        <button type="button" className="magic-link" onClick={sendMagicLink} disabled={busy}>
          ورود با لینک یک‌بارمصرف ایمیل
        </button>
        <div className="privacy-note"><Icon name="lock" size={15} /> اطلاعات مطالعه‌ات پیش‌فرض فقط برای خودت قابل مشاهده است.</div>
      </section>
      <p className="auth-footnote">قدم‌های کوچک هم پیشرفت‌اند.</p>
    </main>
  );
}
