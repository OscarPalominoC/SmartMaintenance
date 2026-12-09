import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { formatDate, getStatusBadgeVariant } from '../lib/utils/formatters';

describe('Design System UI & Utilities', () => {
  it('renders Button with text and primary variant', () => {
    render(<Button>Guardar Equipo</Button>);
    expect(screen.getByRole('button', { name: /Guardar Equipo/i })).toBeInTheDocument();
  });

  it('renders Badge with custom label and status mapping', async () => {
    const { default: i18n } = await import('../lib/i18n');
    await i18n.changeLanguage('es');
    render(<Badge status="ACTIVE" />);
    expect(screen.getByText(/Activo/i)).toBeInTheDocument();
  });

  it('formats dates consistently', () => {
    expect(formatDate(null)).toBe('—');
    expect(formatDate('2026-08-16')).toContain('2026');
  });

  it('C-22: a status badge reads in the active language', async () => {
    const { default: i18n } = await import('../lib/i18n');
    await i18n.changeLanguage('en');
    const { unmount } = render(<Badge status="OVERDUE" />);
    expect(screen.getByText('Overdue')).toBeInTheDocument();
    unmount();
    await i18n.changeLanguage('es');
    render(<Badge status="PENDING" />);
    expect(screen.getByText('Pendiente')).toBeInTheDocument();
  });

  it('returns valid badge variant definitions for known states', () => {
    const active = getStatusBadgeVariant('ACTIVE');
    expect(active.bg).toContain('emerald');

    const overdue = getStatusBadgeVariant('OVERDUE');
    expect(overdue.bg).toContain('rose');
  });
});
