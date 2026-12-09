import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** A bare YYYY-MM-DD is a calendar day: read it in local time, not as UTC midnight. */
const DAY_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

export function formatDate(dateString?: string | null): string {
  if (!dateString) return '—';
  try {
    const day = DAY_ONLY.exec(dateString);
    const d = day ? new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3])) : new Date(dateString);
    if (isNaN(d.getTime())) return dateString;
    return new Intl.DateTimeFormat('es-CO', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }).format(d);
  } catch {
    return dateString;
  }
}

export function formatDateTime(dateString?: string | null): string {
  if (!dateString) return '—';
  try {
    const d = new Date(dateString);
    if (isNaN(d.getTime())) return dateString;
    return new Intl.DateTimeFormat('es-CO', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(d);
  } catch {
    return dateString;
  }
}

export function getStatusBadgeVariant(status: string): { bg: string; text: string; label: string } {
  switch (status) {
    case 'ACTIVE':
    case 'COMPLETED':
      return { bg: 'bg-emerald-500/10 dark:bg-emerald-500/20', text: 'text-emerald-700 dark:text-emerald-400 border-emerald-300 dark:border-emerald-700/50', label: 'Activo / Completado' };
    case 'MAINTENANCE':
    case 'IN_PROGRESS':
      return { bg: 'bg-amber-500/10 dark:bg-amber-500/20', text: 'text-amber-700 dark:text-amber-400 border-amber-300 dark:border-amber-700/50', label: 'En Mantenimiento' };
    case 'OUT_OF_SERVICE':
    case 'OVERDUE':
    case 'CRITICAL':
    case 'HIGH':
      return { bg: 'bg-rose-500/10 dark:bg-rose-500/20', text: 'text-rose-700 dark:text-rose-400 border-rose-300 dark:border-rose-700/50', label: 'Crítico / Fuera de Servicio' };
    case 'OPEN':
    case 'PENDING':
      return { bg: 'bg-blue-500/10 dark:bg-blue-500/20', text: 'text-blue-700 dark:text-blue-400 border-blue-300 dark:border-blue-700/50', label: 'Abierto / Pendiente' };
    case 'DECOMMISSIONED':
    case 'CANCELLED':
      return { bg: 'bg-slate-500/10 dark:bg-slate-500/20', text: 'text-slate-600 dark:text-slate-400 border-slate-300 dark:border-slate-700/50', label: 'Decomisionado / Cancelado' };
    default:
      return { bg: 'bg-slate-100 dark:bg-slate-800', text: 'text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700', label: status };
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


