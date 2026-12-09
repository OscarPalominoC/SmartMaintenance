import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import i18n from '../i18n';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * The label of an enum code (status, priority, urgency, criticality, signature type) in
 * the active language; an unknown code is shown as is, never a catalog key.
 */
export function enumLabel(value: string | null | undefined): string {
  if (!value) return '';
  return i18n.t(`common.status.${value}`, { defaultValue: value });
}

/** UI language -> Intl locale (C-22). Colombia for Spanish, US for English. */
const LOCALES: Record<string, string> = { es: 'es-CO', en: 'en-US' };
const EMPTY = '—';

/** The Intl locale of a language code, by default the one the UI shows now. */
export function resolveLocale(lang: string = i18n.language): string {
  return LOCALES[(lang || 'es').split('-')[0]] ?? LOCALES.es;
}

/** A bare YYYY-MM-DD is a calendar day: read it in local time, not as UTC midnight. */
const DAY_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

function toDate(value: string): Date | null {
  const day = DAY_ONLY.exec(value);
  const d = day ? new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3])) : new Date(value);
  return isNaN(d.getTime()) ? null : d;
}

export function formatDate(dateString?: string | null, lang?: string): string {
  if (!dateString) return EMPTY;
  const d = toDate(dateString);
  if (!d) return dateString;
  return new Intl.DateTimeFormat(resolveLocale(lang), { year: 'numeric', month: 'short', day: 'numeric' }).format(d);
}

export function formatDateTime(dateString?: string | null, lang?: string): string {
  if (!dateString) return EMPTY;
  const d = toDate(dateString);
  if (!d) return dateString;
  return new Intl.DateTimeFormat(resolveLocale(lang), {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export function formatTime(dateString?: string | null, lang?: string): string {
  if (!dateString) return EMPTY;
  const d = toDate(dateString);
  if (!d) return dateString;
  return new Intl.DateTimeFormat(resolveLocale(lang), { hour: '2-digit', minute: '2-digit' }).format(d);
}

export function formatNumber(value: number | null | undefined, lang?: string, maxFractionDigits = 1): string {
  if (value === null || value === undefined || Number.isNaN(value)) return EMPTY;
  return new Intl.NumberFormat(resolveLocale(lang), { maximumFractionDigits: maxFractionDigits }).format(value);
}

/** A "YYYY-MM" month key as a short month name and year in the active language ("jul 2026"). */
export function formatMonth(month: string | null | undefined, lang?: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(month ?? '');
  if (!match) return month || EMPTY;
  const d = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, 1));
  return new Intl.DateTimeFormat(resolveLocale(lang), { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(d);
}

/** A 0..1 fraction as a percentage (availability 0.973 -> 97.3% / 97,3 %). */
export function formatPercent(fraction: number | null | undefined, lang?: string, digits = 1): string {
  if (fraction === null || fraction === undefined || Number.isNaN(fraction)) return EMPTY;
  return new Intl.NumberFormat(resolveLocale(lang), {
    style: 'percent',
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(fraction);
}

/** Colors of a status badge; the label comes from i18n (`common.status.*`, C-22). */
export function getStatusBadgeVariant(status: string): { bg: string; text: string } {
  switch (status) {
    case 'ACTIVE':
    case 'COMPLETED':
      return { bg: 'bg-emerald-500/10 dark:bg-emerald-500/20', text: 'text-emerald-700 dark:text-emerald-400 border-emerald-300 dark:border-emerald-700/50' };
    case 'MAINTENANCE':
    case 'IN_PROGRESS':
      return { bg: 'bg-amber-500/10 dark:bg-amber-500/20', text: 'text-amber-700 dark:text-amber-400 border-amber-300 dark:border-amber-700/50' };
    case 'OUT_OF_SERVICE':
    case 'OVERDUE':
    case 'CRITICAL':
    case 'HIGH':
      return { bg: 'bg-rose-500/10 dark:bg-rose-500/20', text: 'text-rose-700 dark:text-rose-400 border-rose-300 dark:border-rose-700/50' };
    case 'OPEN':
    case 'PENDING':
      return { bg: 'bg-blue-500/10 dark:bg-blue-500/20', text: 'text-blue-700 dark:text-blue-400 border-blue-300 dark:border-blue-700/50' };
    case 'DECOMMISSIONED':
    case 'CANCELLED':
      return { bg: 'bg-slate-500/10 dark:bg-slate-500/20', text: 'text-slate-600 dark:text-slate-400 border-slate-300 dark:border-slate-700/50' };
    default:
      return { bg: 'bg-slate-100 dark:bg-slate-800', text: 'text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700' };
  }
}

export function formatBytes(bytes: number, decimals: number = 1): string {
  if (!bytes || bytes === 0) return '0 B';
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(dm))} ${sizes[i]}`;
}


