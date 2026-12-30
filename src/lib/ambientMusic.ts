import { useEffect, useState } from 'react';

/**
 * موسیقی پس‌زمینهٔ آرام رهنما — بدون هیچ پرونده صوتی یا کتابخانه‌ای.
 * یک حلقهٔ محیطی با WebAudio ساخته می‌شود: پدهای نرم با حمله و رهایش آهسته
 * روی توالی آکورد Cmaj7 ← Am7 ← Fmaj7 ← G و نت‌های پراکندهٔ شبیه پیانو،
 * با پژواک ملایم (تأخیر + بازخورد) و حجم خیلی کم.
 *
 * مرورگرها پخش خودکار را مسدود می‌کنند؛ پس موسیقی با اولین تعامل کاربر
 * (pointerdown / keydown) شروع می‌شود، مگر اینکه کاربر آن را خاموش کرده باشد.
 * انتخاب کاربر در localStorage با کلید 'rahnama-music' ذخیره می‌شود
 * (پیش‌فرض: روشن) و تغییر آن با رویداد 'rahnama-music-change' همگام می‌شود.
 */

export const MUSIC_STORAGE_KEY = 'rahnama-music';
export const MUSIC_CHANGE_EVENT = 'rahnama-music-change';

export interface MusicState {
  /** انتخاب کاربر: موسیقی روشن باشد یا نه (پیش‌فرض روشن) */
  enabled: boolean;
  /** آیا همین حالا واقعاً در حال پخش است */
  playing: boolean;
}

type Listener = (state: MusicState) => void;

const MASTER_VOLUME = 0.05;
const CHORD_SECONDS = 8;

/** فرکانس نت‌ها (هرتز) برای هر آکورد: [پدهای بم..., نت‌های ملودی...] */
const PROGRESSION: { pad: number[]; melody: number[] }[] = [
  // Cmaj7
  { pad: [130.81, 196.0, 246.94, 329.63], melody: [523.25, 659.25, 783.99, 987.77] },
  // Am7
  { pad: [110.0, 164.81, 196.0, 261.63], melody: [440.0, 523.25, 659.25, 783.99] },
  // Fmaj7
  { pad: [87.31, 130.81, 164.81, 220.0], melody: [349.23, 440.0, 523.25, 659.25] },
  // G
  { pad: [98.0, 146.83, 196.0, 246.94], melody: [392.0, 493.88, 587.33, 783.99] },
];

let enabled = readPreference();
let playing = false;
let started = false; // کاربر دست‌کم یک بار تعامل کرده و موتور راه افتاده است
let initialized = false;

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let dryBus: GainNode | null = null;
let wetBus: GainNode | null = null;
let schedulerTimer: number | null = null;
let nextChordTime = 0;
let chordIndex = 0;
let stopTimer: number | null = null;

const listeners = new Set<Listener>();

function readPreference(): boolean {
  try {
    return window.localStorage.getItem(MUSIC_STORAGE_KEY) !== 'off';
  } catch {
    return true;
  }
}

function snapshot(): MusicState {
  return { enabled, playing };
}

function emit() {
  const state = snapshot();
  listeners.forEach((listener) => listener(state));
  try {
    window.dispatchEvent(new CustomEvent<MusicState>(MUSIC_CHANGE_EVENT, { detail: state }));
  } catch {
    /* رویداد اختیاری است */
  }
}

export function getMusicState(): MusicState {
  return snapshot();
}

export function subscribeMusic(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** هوک ری‌اکت برای دکمهٔ شناور و کلید تنظیمات؛ هر دو با یک وضعیت همگام‌اند. */
export function useAmbientMusic(): MusicState & { toggle: () => void; setEnabled: (value: boolean) => void } {
  const [state, setState] = useState<MusicState>(() => snapshot());
  useEffect(() => {
    initAmbientMusic();
    setState(snapshot());
    return subscribeMusic(setState);
  }, []);
  return {
    ...state,
    toggle: () => setMusicEnabled(!enabled),
    setEnabled: (value: boolean) => setMusicEnabled(value),
  };
}

function ensureGraph(): AudioContext | null {
  if (ctx && master && dryBus && wetBus) return ctx;
  const AudioCtor: typeof AudioContext | undefined =
    window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtor) return null;

  ctx = new AudioCtor();

  master = ctx.createGain();
  master.gain.value = 0;

  // کمپرسور ملایم تا روی هم افتادن نت‌ها هیچ‌وقت بلند نشود
  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.value = -24;
  compressor.knee.value = 24;
  compressor.ratio.value = 4;
  compressor.attack.value = 0.05;
  compressor.release.value = 0.4;
  master.connect(compressor);
  compressor.connect(ctx.destination);

  dryBus = ctx.createGain();
  dryBus.gain.value = 0.85;
  dryBus.connect(master);

  // پژواک ملایم بدون convolver: تأخیر + بازخورد + فیلتر پایین‌گذر
  const delay = ctx.createDelay(1.5);
  delay.delayTime.value = 0.42;
  const feedback = ctx.createGain();
  feedback.gain.value = 0.34;
  const dampen = ctx.createBiquadFilter();
  dampen.type = 'lowpass';
  dampen.frequency.value = 1400;
  wetBus = ctx.createGain();
  wetBus.gain.value = 0.3;
  wetBus.connect(delay);
  delay.connect(dampen);
  dampen.connect(feedback);
  feedback.connect(delay);
  delay.connect(master);

  ctx.onstatechange = () => {
    // اگر مرورگر/سیستم‌عامل صدا را معلق کرد و کاربر موسیقی را می‌خواهد، برگردان
    if (ctx && ctx.state === 'suspended' && enabled && playing && !document.hidden) {
      void ctx.resume().catch(() => undefined);
    }
  };

  return ctx;
}

function schedulePadNote(freq: number, startAt: number, duration: number) {
  if (!ctx || !dryBus || !wetBus) return;
  const osc = ctx.createOscillator();
  osc.type = 'triangle';
  osc.frequency.value = freq;
  // کوک بسیار جزئی برای حس زنده و گرم
  osc.detune.value = (Math.random() - 0.5) * 6;

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0, startAt);
  gain.gain.linearRampToValueAtTime(0.16, startAt + 2.8); // حملهٔ آهسته
  gain.gain.setValueAtTime(0.16, startAt + duration - 2.8);
  gain.gain.linearRampToValueAtTime(0, startAt + duration + 1.5); // رهایش آهسته و هم‌پوشان با آکورد بعدی

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 900;

  osc.connect(filter);
  filter.connect(gain);
  gain.connect(dryBus);
  gain.connect(wetBus);
  osc.start(startAt);
  osc.stop(startAt + duration + 2);
}

function schedulePianoNote(freq: number, startAt: number, velocity: number) {
  if (!ctx || !dryBus || !wetBus) return;
  // نت شبیه پیانو: سینوسی اصلی + هارمونیک‌های ضعیف‌تر، با محو نمایی
  const partials: [number, number][] = [
    [1, 1],
    [2, 0.28],
    [3, 0.07],
  ];
  partials.forEach(([multiple, amount]) => {
    if (!ctx || !dryBus || !wetBus) return;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = freq * multiple;
    const gain = ctx.createGain();
    const peak = velocity * amount;
    gain.gain.setValueAtTime(0, startAt);
    gain.gain.linearRampToValueAtTime(peak, startAt + 0.015);
    gain.gain.exponentialRampToValueAtTime(Math.max(peak * 0.001, 0.0001), startAt + 3.6);
    osc.connect(gain);
    gain.connect(dryBus);
    gain.connect(wetBus);
    osc.start(startAt);
    osc.stop(startAt + 3.8);
  });
}

function scheduleChord(index: number, startAt: number) {
  const chord = PROGRESSION[index % PROGRESSION.length];
  chord.pad.forEach((freq) => schedulePadNote(freq, startAt, CHORD_SECONDS));

  // ملودی پراکنده: ۳ تا ۵ نت در هر آکورد، با فاصله‌های نامنظم و آرام
  const noteCount = 3 + Math.floor(Math.random() * 3);
  let cursor = startAt + 0.6 + Math.random() * 0.8;
  let lastPick = -1;
  for (let i = 0; i < noteCount; i += 1) {
    let pick = Math.floor(Math.random() * chord.melody.length);
    if (pick === lastPick) pick = (pick + 1) % chord.melody.length;
    lastPick = pick;
    schedulePianoNote(chord.melody[pick], cursor, 0.1 + Math.random() * 0.06);
    cursor += 1.4 + Math.random() * 1.3;
    if (cursor > startAt + CHORD_SECONDS - 0.8) break;
  }
}

function schedulerTick() {
  if (!ctx || !playing) return;
  // زمان‌بندی جلوتر از پخش برای حلقهٔ یکدست و بدون مکث
  while (nextChordTime < ctx.currentTime + CHORD_SECONDS + 1) {
    scheduleChord(chordIndex, nextChordTime);
    chordIndex += 1;
    nextChordTime += CHORD_SECONDS;
  }
}

async function startPlayback() {
  const audio = ensureGraph();
  if (!audio || !master) return;
  if (stopTimer !== null) {
    window.clearTimeout(stopTimer);
    stopTimer = null;
  }
  try {
    await audio.resume();
  } catch {
    return;
  }
  if (!enabled) return;
  started = true;
  if (!playing) {
    playing = true;
    chordIndex = 0;
    nextChordTime = audio.currentTime + 0.15;
    schedulerTick();
    if (schedulerTimer !== null) window.clearInterval(schedulerTimer);
    schedulerTimer = window.setInterval(schedulerTick, 500);
  }
  const now = audio.currentTime;
  master.gain.cancelScheduledValues(now);
  master.gain.setValueAtTime(master.gain.value, now);
  master.gain.linearRampToValueAtTime(MASTER_VOLUME, now + 1.6);
  emit();
}

function stopPlayback() {
  if (schedulerTimer !== null) {
    window.clearInterval(schedulerTimer);
    schedulerTimer = null;
  }
  playing = false;
  if (ctx && master) {
    const now = ctx.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setValueAtTime(master.gain.value, now);
    master.gain.linearRampToValueAtTime(0, now + 0.35);
    // بعد از محو شدن صدا، زمینه را معلق کن تا باتری و پردازنده آزاد شوند
    if (stopTimer !== null) window.clearTimeout(stopTimer);
    const context = ctx;
    stopTimer = window.setTimeout(() => {
      stopTimer = null;
      if (!playing && context.state === 'running') void context.suspend().catch(() => undefined);
    }, 600);
  }
  emit();
}

/** روشن/خاموش کردن موسیقی؛ انتخاب کاربر ذخیره و همهٔ کنترل‌ها همگام می‌شوند. */
export function setMusicEnabled(value: boolean) {
  enabled = value;
  try {
    window.localStorage.setItem(MUSIC_STORAGE_KEY, value ? 'on' : 'off');
  } catch {
    /* ذخیرهٔ انتخاب اختیاری است */
  }
  if (value) {
    void startPlayback();
  } else {
    stopPlayback();
  }
  emit();
}

function onFirstInteraction() {
  if (enabled && !playing) void startPlayback();
}

/**
 * راه‌اندازی یک‌باره: با اولین تعامل کاربر موسیقی شروع می‌شود (اگر روشن باشد)،
 * هنگام پنهان شدن برگه معلق و با برگشت، از سر گرفته می‌شود.
 */
export function initAmbientMusic() {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;
  enabled = readPreference();

  const interactionEvents: (keyof WindowEventMap)[] = ['pointerdown', 'keydown', 'touchstart'];
  const handleInteraction = () => {
    if (started) {
      interactionEvents.forEach((event) => window.removeEventListener(event, handleInteraction));
      return;
    }
    onFirstInteraction();
  };
  interactionEvents.forEach((event) => window.addEventListener(event, handleInteraction, { passive: true }));

  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.hidden) {
      if (ctx.state === 'running') void ctx.suspend().catch(() => undefined);
    } else if (enabled && playing && ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined);
    }
  });

  // همگام‌سازی بین برگه‌های باز سایت
  window.addEventListener('storage', (event) => {
    if (event.key !== MUSIC_STORAGE_KEY) return;
    const next = event.newValue !== 'off';
    if (next === enabled) return;
    enabled = next;
    if (next && started) void startPlayback();
    else if (!next) stopPlayback();
    emit();
  });
}
