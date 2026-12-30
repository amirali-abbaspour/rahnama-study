import { formatFaNumber } from './dates';

export const EBBINGHAUS_INTERVALS = [1, 3, 7, 14, 30] as const;

export function ebbinghausIntervalDays(stage: number | null | undefined): number {
  const safeStage = Math.min(4, Math.max(0, Math.trunc(stage ?? 0)));
  return EBBINGHAUS_INTERVALS[safeStage];
}

export function ebbinghausStageLabel(stage: number | null | undefined): string {
  return `مرور ${formatFaNumber(ebbinghausIntervalDays(stage))} روزه`;
}

export function formatReviewDate(value: string | null | undefined): string {
  if (!value) return '';
  return new Intl.DateTimeFormat('fa-IR', {
    timeZone: 'Asia/Tehran',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date(value));
}
