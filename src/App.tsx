import { useEffect, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import AuthScreen from './components/AuthScreen';
import Dashboard from './components/Dashboard';
import QuickLogForm from './components/QuickLogForm';
import TopicMap from './components/TopicMap';
import SettingsPanel from './components/SettingsPanel';
import StreakGrid from './components/StreakGrid';
import WeeklyCard from './components/WeeklyCard';
import Achievements from './components/Achievements';
import Icon from './components/Icon';
import { isSupabaseConfigured, supabase } from './lib/supabase';
import { useStudyData } from './lib/useStudyData';
import { tehranDate } from './lib/dates';
import type { TabId } from './lib/types';

const navigation: { id: TabId; label: string; icon: 'home' | 'plus' | 'book' | 'chart' | 'settings' }[] = [
  { id: 'home', label: 'داشبورد', icon: 'home' },
  { id: 'log', label: 'ثبت مطالعه', icon: 'plus' },
  { id: 'topics', label: 'مباحث', icon: 'book' },
  { id: 'progress', label: 'گزارش‌ها', icon: 'chart' },
  { id: 'settings', label: 'تنظیمات', icon: 'settings' },
];

function ConfigurationScreen() {
  return (
    <main className="config-page">
      <section className="surface-card config-card">
        <div className="brand-mark large-mark"><Icon name="book" size={27} /></div>
        <span className="eyebrow">یک تنظیم کوتاه تا شروع</span>
        <h1>اتصال رهنما به Supabase</h1>
        <p>برای فعال‌شدن ورود و ذخیرهٔ امن اطلاعات، آدرس پروژه و کلید عمومی Supabase را در فایل محیطی قرار بده.</p>
        <ol className="config-steps">
          <li>در پوشهٔ پروژه، فایل <code>.env.example</code> را به <code>.env.local</code> تغییر نام بده.</li>
          <li>مقادیر <code>VITE_SUPABASE_URL</code> و <code>VITE_SUPABASE_PUBLISHABLE_KEY</code> را از صفحهٔ Connect پروژه بردار و جای‌گذاری کن.</li>
          <li>مهاجرت SQL و فایل Seed را طبق README در Supabase اجرا کن؛ سپس برنامه را دوباره اجرا کن.</li>
        </ol>
        <div className="form-alert info-alert"><Icon name="lock" size={17} /> فقط کلید Publishable را در فرانت‌اند بگذار؛ هرگز Service Role Key را اینجا قرار نده.</div>
        <p className="config-command"><code>npm run dev</code></p>
      </section>
    </main>
  );
}

function LoadingScreen() {
  return <main className="loading-screen"><div className="loading-mark"><Icon name="book" size={27} /></div><div className="loading-spinner"/><p>داریم فضای مطالعه‌ات را آماده می‌کنیم…</p></main>;
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [activeTab, setActiveTab] = useState<TabId>('home');
  const [preferredTopicId, setPreferredTopicId] = useState<string | undefined>(undefined);
  const [dark, setDark] = useState(() => {
    try { return window.localStorage.getItem('rahnama-theme') === 'dark'; }
    catch { return false; }
  });

  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    try { window.localStorage.setItem('rahnama-theme', dark ? 'dark' : 'light'); } catch { /* preference is optional */ }
  }, [dark]);

  useEffect(() => {
    if (!supabase) {
      setAuthReady(true);
      return;
    }
    let mounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (mounted) {
        setSession(data.session);
        setAuthReady(true);
      }
    }).catch(() => {
      if (mounted) setAuthReady(true);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, nextSession) => {
      setSession(nextSession);
      if (event === 'SIGNED_IN' || event === 'SIGNED_OUT') setActiveTab('home');
    });
    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  const user: User | null = session?.user ?? null;
  const { data, loading, error, refresh } = useStudyData(user);

  const changeTopicStatus = async (topicId: string, status: 'done' | 'in_progress') => {
    if (!supabase) throw new Error('اتصال به پایگاه داده برقرار نیست.');
    const { error: updateError } = await supabase.rpc('set_topic_status', { p_topic_id: topicId, p_status: status });
    if (updateError) throw new Error(updateError.message);
    await refresh();
  };

  if (!isSupabaseConfigured) return <ConfigurationScreen />;
  if (!authReady) return <LoadingScreen />;
  if (!user) return <AuthScreen />;
  if (loading && data.subjects.length === 0) return <LoadingScreen />;

  return (
    <div className="app-shell">
      <header className="app-header">
        <button type="button" className="brand-lockup" onClick={() => setActiveTab('home')} aria-label="رفتن به داشبورد">
          <span className="brand-mark"><Icon name="book" size={21}/></span>
          <span><strong>رهنما</strong><small>همراه مطالعه</small></span>
        </button>
        <nav className="desktop-nav" aria-label="ناوبری اصلی">
          {navigation.map((item) => <button key={item.id} type="button" className={activeTab === item.id ? 'active' : ''} onClick={() => setActiveTab(item.id)}><Icon name={item.icon} size={17}/>{item.label}</button>)}
        </nav>
        <div className="header-user">
          <span className="today-chip"><Icon name="calendar" size={15}/>{tehranDate()}</span>
          <button type="button" className="avatar-button" onClick={() => setActiveTab('settings')} title="تنظیمات حساب"><Icon name="user" size={19}/></button>
        </div>
      </header>

      <main className="app-main">
        {loading && data.subjects.length === 0 ? <LoadingScreen /> : null}
        {error && <div className="data-error"><span>{error}</span><button type="button" onClick={() => void refresh()}><Icon name="refresh" size={15}/> تلاش دوباره</button></div>}
        {activeTab === 'home' && <Dashboard user={user} data={data} onNavigate={setActiveTab} onRefresh={() => void refresh()} onReviewTopic={(topicId) => { setPreferredTopicId(topicId); setActiveTab('log'); }} />}
        {activeTab === 'log' && <QuickLogForm subjects={data.subjects} chapters={data.chapters} topics={data.topics} profile={data.profile} initialTopicId={preferredTopicId ?? data.logs[0]?.topic_id} onSaved={() => { setPreferredTopicId(undefined); void refresh(); }} onCancel={() => { setPreferredTopicId(undefined); setActiveTab('home'); }} />}
        {activeTab === 'topics' && <TopicMap subjects={data.subjects} chapters={data.chapters} topics={data.topics} progress={data.progress} logs={data.logs} onStatusChange={changeTopicStatus} />}
        {activeTab === 'progress' && <section className="reports-page"><div className="page-title-row"><div><span className="eyebrow">به مسیرت نگاه کن</span><h1>گزارش پیشرفت</h1><p>آمار برای شناختن مسیر است، نه قضاوت‌کردن خودت.</p></div></div><StreakGrid logs={data.logs}/><WeeklyCard logs={data.logs} progress={data.progress}/><Achievements achievements={data.achievements} earned={data.userAchievements}/></section>}
        {activeTab === 'settings' && <SettingsPanel user={user} profile={data.profile} dark={dark} onToggleDark={() => setDark((value) => !value)} onProfileSaved={() => void refresh()} />}
      </main>

      <nav className="mobile-nav" aria-label="ناوبری اصلی">
        {navigation.map((item) => <button key={item.id} type="button" className={activeTab === item.id ? 'active' : ''} onClick={() => setActiveTab(item.id)}><Icon name={item.icon} size={20}/><span>{item.label}</span></button>)}
      </nav>
      <footer className="app-footer"><span>رهنما · قدم‌های کوچک، مسیرهای بزرگ</span><span><Icon name="lock" size={13}/> فضای شخصی تو</span></footer>
    </div>
  );
}
