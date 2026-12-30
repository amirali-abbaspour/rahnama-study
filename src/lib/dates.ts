const DATE_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Tehran',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function tehranDate(date = new Date()): string {
  const parts = DATE_FORMATTER.formatToParts(date);
  const year = parts.find((part) => part.type === 'year')?.value ?? '2026';
  const month = parts.find((part) => part.type === 'month')?.value ?? '01';
  const day = parts.find((part) => part.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

export function addDays(dateKey: string, amount: number): string {
  const date = new Date(`${dateKey}T12:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + amount);
  return date.toISOString().slice(0, 10);
}

export function lastDays(count: number, today = tehranDate()): string[] {
  return Array.from({ length: count }, (_, index) => addDays(today, index - count + 1));
}

export function formatFaNumber(value: number): string {
  return new Intl.NumberFormat('fa-IR').format(value);
}

export function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  if (hours === 0) return `${formatFaNumber(remainder)} دقیقه`;
  if (remainder === 0) return `${formatFaNumber(hours)} ساعت`;
  return `${formatFaNumber(hours)} ساعت و ${formatFaNumber(remainder)} دقیقه`;
}

export function relativeDelta(current: number, previous: number): string {
  const difference = current - previous;
  if (difference === 0) return 'بدون تغییر';
  if (difference > 0) return `${formatFaNumber(difference)} بیشتر`;
  return `${formatFaNumber(Math.abs(difference))} کمتر`;
}

export function greeting(): string {
  const hour = Number(
    new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Tehran', hour: '2-digit', hourCycle: 'h23' }).format(new Date()),
  );
  if (hour < 11) return 'صبح بخیر';
  if (hour < 17) return 'روزت بخیر';
  return 'عصر بخیر';
}

export function formatFaDate(date = new Date()): string {
  return new Intl.DateTimeFormat('fa-IR', {
    timeZone: 'Asia/Tehran',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(date);
}
