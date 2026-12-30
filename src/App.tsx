import { useEffect, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import AuthScreen from './components/AuthScreen';
import Dashboard from './components/Dashboard';
import QuickLogForm from './components/QuickLogForm';
import TopicMap from './components/TopicMap';
import SettingsPanel from './components/SettingsPanel';
import ExamsPage, { type ExamsSubsection } from './components/ExamsPage';
import Leaderboard from './components/Leaderboard';
import AdminPanel from './components/AdminPanel';
import Avatar from './components/Avatar';
import Icon from './components/Icon';
import { isSupabaseConfigured, supabase } from './lib/supabase';
import { useStudyData } from './lib/useStudyData';
import { formatFaDate } from './lib/dates';
import { useAmbientMusic } from './lib/ambientMusic';
import type { TabId } from './lib/types';

/** دکمهٔ شناور موسیقی پس‌زمینه؛ در همهٔ بخش‌ها دیده می‌شود و بالای ناوبری موبایل می‌نشیند. */
function MusicToggle() {
  const { enabled, playing, toggle } = useAmbientMusic();
  return (
    <button
      type="button"
      className={`music-toggle ${enabled ? 'is-on' : 'is-off'} ${playing ? 'is-playing' : ''}`}
      onClick={toggle}
      aria-label="موسیقی پس‌زمینه"
      aria-pressed={enabled}
      title={enabled ? 'قطع موسیقی پس‌زمینه' : 'پخش موسیقی پس‌زمینه'}
    >
      <Icon name="music" size={19} />
      {!enabled && <i className="music-toggle-slash" aria-hidden="true" />}
      <span className="music-toggle-label">{enabled ? 'موسیقی روشن' : 'موسیقی خاموش'}</span>
    </button>
  );
}

const navigation: { id: TabId; label: string; icon: 'home' | 'target' | 'book' | 'trophy' | 'user' }[] = [
  { id: 'home', label: 'خانه', icon: 'home' },
  { id: 'path', label: 'مسیر', icon: 'book' },
  { id: 'exams', label: 'آزمونک‌ها', icon: 'target' },
  { id: 'leaderboard', label: 'چند چند', icon: 'trophy' },
  { id: 'account', label: 'مدیریت حساب', icon: 'user' },
];

function ConfigurationScreen() {
  return (
    <main className="config-page">
      <section className="surface-card config-card">
        <div className="brand-mark large-mark"><Icon name="book" size={27} /></div>
        <span className="eyebrow">یک تنظیم کوتاه تا شروع</span>
        <h1>اتصال رهنما به Supabase</h1>
        <p>برای فعال‌شدن ورود و ذخیرهٔ امن اطلاعات، آدرس پروژه و کلید عمومی Supabase را در پرونده محیطی قرار بده.</p>
        <ol className="config-steps">
          <li>در پوشهٔ پروژه، پرونده <code>.env.example</code> را به <code>.env.local</code> تغییر نام بده.</li>
          <li>مقادیر <code>VITE_SUPABASE_URL</code> و <code>VITE_SUPABASE_PUBLISHABLE_KEY</code> را از صفحهٔ Connect پروژه بردار و جای‌گذاری کن.</li>
          <li>مهاجرت SQL و پرونده Seed را طبق README در Supabase اجرا کن؛ سپس برنامه را دوباره اجرا کن.</li>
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
  const [logOpen, setLogOpen] = useState(false);
  const [examsSubsection, setExamsSubsection] = useState<ExamsSubsection>('exam');
  const [oneByOneTopicId, setOneByOneTopicId] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const [hasNewExam, setHasNewExam] = useState(false);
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

  useEffect(() => {
    if (!supabase || !user) {
      setIsAdmin(false);
      setAdminOpen(false);
      return;
    }
    let cancelled = false;
    supabase.rpc('is_admin').then(({ data: adminData }) => {
      if (!cancelled) setIsAdmin(adminData === true);
    }, () => undefined);
    return () => { cancelled = true; };
  }, [user]);

  const checkNewExam = async () => {
    if (!supabase || !user) return;
    const [examsResult, attemptsResult] = await Promise.all([
      supabase.from('exams').select('id').eq('is_active', true),
      supabase.from('exam_attempts').select('exam_id').eq('user_id', user.id),
    ]);
    if (examsResult.error) return;
    const attempted = new Set(((attemptsResult.data ?? []) as Array<{ exam_id: string }>).map((row) => row.exam_id));
    setHasNewExam(((examsResult.data ?? []) as Array<{ id: string }>).some((exam) => !attempted.has(exam.id)));
  };

  useEffect(() => {
    void checkNewExam();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, activeTab]);

  const changeTopicStatus = async (topicId: string, status: 'done' | 'in_progress') => {
    if (!supabase) throw new Error('اتصال به پایگاه داده برقرار نیست.');
    const { error: updateError } = await supabase.rpc('set_topic_status', { p_topic_id: topicId, p_status: status });
    if (updateError) throw new Error(updateError.message);
    await refresh();
  };

  const toggleExcluded = async (topicIds: string[], exclude: boolean) => {
    if (!supabase || !user) throw new Error('اتصال به پایگاه داده برقرار نیست.');
    if (exclude) {
      const rows = topicIds.map((topicId) => ({ user_id: user.id, topic_id: topicId }));
      const { error: insertError } = await supabase
        .from('excluded_topics')
        .upsert(rows, { onConflict: 'user_id,topic_id', ignoreDuplicates: true });
      if (insertError) throw new Error(insertError.message);
    } else {
      const { error: deleteError } = await supabase
        .from('excluded_topics')
        .delete()
        .eq('user_id', user.id)
        .in('topic_id', topicIds);
      if (deleteError) throw new Error(deleteError.message);
    }
    await refresh();
  };

  const openLog = (topicId?: string) => {
    setPreferredTopicId(topicId);
    setLogOpen(true);
  };

  const goTab = (tab: TabId) => {
    setLogOpen(false);
    setAdminOpen(false);
    setActiveTab(tab);
  };

  if (!isSupabaseConfigured) return <ConfigurationScreen />;
  if (!authReady) return <LoadingScreen />;
  if (!user) return <AuthScreen />;
  if (loading && data.subjects.length === 0) return <LoadingScreen />;

  return (
    <div className="app-shell">
      <header className="app-header">
        <button type="button" className="brand-lockup" onClick={() => goTab('home')} aria-label="رفتن به خانه">
          <span className="brand-mark"><Icon name="book" size={21}/></span>
          <span><strong>رهنما</strong><small>همراه مطالعه</small></span>
        </button>
        <nav className="desktop-nav" aria-label="ناوبری اصلی">
          {navigation.map((item) => <button key={item.id} type="button" className={activeTab === item.id && !logOpen && !adminOpen ? 'active' : ''} onClick={() => goTab(item.id)}><span className="nav-icon-wrap"><Icon name={item.icon} size={17}/>{item.id === 'exams' && hasNewExam && <i className="new-dot" aria-label="آزمونک تازه" />}</span>{item.label}</button>)}
        </nav>
        <div className="header-user">
          <span className="today-chip"><Icon name="calendar" size={15}/>{formatFaDate()}</span>
          {isAdmin && <button type="button" className="button secondary-button admin-header-button" onClick={() => { setLogOpen(false); setAdminOpen(true); }}><Icon name="settings" size={15}/> مدیریت</button>}
          <button type="button" className="avatar-button" onClick={() => goTab('account')} title="مدیریت حساب" aria-label="مدیریت حساب"><Avatar avatarId={data.profile?.avatar_id} size={34} /></button>
        </div>
      </header>

      <main className="app-main">
        {loading && data.subjects.length === 0 ? <LoadingScreen /> : null}
        {error && <div className="data-error"><span>{error}</span><button type="button" onClick={() => void refresh()}><Icon name="refresh" size={15}/> تلاش دوباره</button></div>}
        {adminOpen && isAdmin ? (
          <AdminPanel
            user={user}
            subjects={data.subjects}
            chapters={data.chapters}
            topics={data.topics}
            onBack={() => goTab('account')}
            onChanged={() => { void refresh(); void checkNewExam(); }}
          />
        ) : logOpen ? (
          <QuickLogForm
            subjects={data.subjects}
            chapters={data.chapters}
            topics={data.topics}
            profile={data.profile}
            initialTopicId={preferredTopicId ?? data.logs[0]?.topic_id}
            onSaved={() => { setPreferredTopicId(undefined); void refresh(); }}
            onCancel={() => { setPreferredTopicId(undefined); setLogOpen(false); }}
          />
        ) : (
          <>
            {activeTab === 'home' && (
              <Dashboard
                user={user}
                data={data}
                onNavigate={goTab}
                onRefresh={() => void refresh()}
                onReviewTopic={(topicId) => openLog(topicId)}
                onLog={() => openLog()}
                onOpenMistakes={() => { setExamsSubsection('mistakes'); goTab('exams'); }}
                onOneByOne={(topicId) => {
                  setOneByOneTopicId(topicId);
                  setExamsSubsection('onebyone');
                  goTab('exams');
                }}
                onOpenExams={(subsection) => { setExamsSubsection(subsection); goTab('exams'); }}
              />
            )}
            {activeTab === 'exams' && (
              <ExamsPage
                user={user}
                subjects={data.subjects}
                chapters={data.chapters}
                topics={data.topics}
                subsection={examsSubsection}
                onSubsectionChange={setExamsSubsection}
                selectedTopicId={oneByOneTopicId}
                onPointsChanged={() => { void refresh(); void checkNewExam(); }}
              />
            )}
            {activeTab === 'leaderboard' && (
              <Leaderboard isAdmin={isAdmin} onGoExams={() => { setExamsSubsection('exam'); goTab('exams'); }} />
            )}
            {activeTab === 'path' && (
              <TopicMap
                subjects={data.subjects}
                chapters={data.chapters}
                topics={data.topics}
                progress={data.progress}
                logs={data.logs}
                excludedTopics={data.excludedTopics}
                onStatusChange={changeTopicStatus}
                onLogTopic={(topicId) => openLog(topicId)}
                onOneByOne={(topicId) => {
                  setOneByOneTopicId(topicId);
                  setExamsSubsection('onebyone');
                  goTab('exams');
                }}
                onToggleExcluded={toggleExcluded}
              />
            )}
            {activeTab === 'account' && (
              <SettingsPanel
                user={user}
                profile={data.profile}
                data={data}
                isAdmin={isAdmin}
                onOpenAdmin={() => setAdminOpen(true)}
                dark={dark}
                onToggleDark={() => setDark((value) => !value)}
                onProfileSaved={() => void refresh()}
              />
            )}
          </>
        )}
      </main>

      <nav className="mobile-nav" aria-label="ناوبری اصلی">
        {navigation.map((item) => <button key={item.id} type="button" className={activeTab === item.id && !logOpen && !adminOpen ? 'active' : ''} onClick={() => goTab(item.id)}><span className="nav-icon-wrap"><Icon name={item.icon} size={20}/>{item.id === 'exams' && hasNewExam && <i className="new-dot" aria-label="آزمونک تازه" />}</span><span>{item.label}</span></button>)}
      </nav>
      <footer className="app-footer"><span>رهنما · قدم‌های کوچک، مسیرهای بزرگ</span><span><Icon name="lock" size={13}/> فضای شخصی تو</span></footer>
      <MusicToggle />
    </div>
  );
}
