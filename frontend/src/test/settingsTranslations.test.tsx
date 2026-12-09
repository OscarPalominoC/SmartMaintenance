import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import i18n from '../lib/i18n';
import { SettingsPage } from '../features/settings/SettingsPage';
import { ToastProvider } from '../app/providers/ToastProvider';
import { ThemeProvider } from '../app/providers/ThemeProvider';
import * as authProvider from '../app/providers/AuthProvider';

const renderWithProviders = (ui: React.ReactElement) => {
  return render(
    <ThemeProvider>
      <ToastProvider>
        <MemoryRouter>{ui}</MemoryRouter>
      </ToastProvider>
    </ThemeProvider>
  );
};

describe('SettingsPage Bilingual i18n Translations (ES & EN)', () => {
  beforeEach(() => {
    vi.spyOn(authProvider, 'useAuth').mockReturnValue({
      user: {
        id: 1,
        company_id: 1,
        email: 'owner@empresa.com',
        first_name: 'Owner',
        is_owner: true,
        active: true,
        created_at: '2026-08-01T00:00:00Z',
        last_login: null,
        permissions: {},
      },
      company: {
        id: 1,
        name: 'SmartMaintenance Test Corp',
        nit: '900.123.456-7',
        address: 'Calle 100',
        phone: '1234567',
        email: 'info@test.com',
        logo: '',
        active: true,
        created_at: '2026-08-01T00:00:00Z',
      },
      isAuthenticated: true,
      isLoading: false,
      login: vi.fn(),
      logout: vi.fn(),
      refreshUserData: vi.fn(),
      sessionError: false,
      sessionExpired: false,
      acknowledgeSessionExpired: vi.fn(),
      retrySession: vi.fn(),
    replaceUser: vi.fn(),
    });
  });

  it('renders SettingsPage in Spanish by default with all sections translated', async () => {
    await i18n.changeLanguage('es');
    renderWithProviders(<SettingsPage />);

    expect(screen.getByRole('heading', { level: 1, name: 'Configuración del Sistema' })).toBeInTheDocument();
    expect(screen.getByText('Preferencias y Apariencia')).toBeInTheDocument();
    expect(screen.getByText('Perfil de Empresa')).toBeInTheDocument();
    expect(screen.getByText('Seguridad y Contraseña')).toBeInTheDocument();
    expect(screen.getByText('Preferencias del Sistema')).toBeInTheDocument();
    expect(screen.getByText('Idioma del Sistema')).toBeInTheDocument();
    expect(screen.getByText('Guardar Preferencias')).toBeInTheDocument();

    // Switch to company tab
    const companyTab = screen.getByTestId('tab-company-profile');
    fireEvent.click(companyTab);

    expect(await screen.findByText('Información de la Organización (Tenant)')).toBeInTheDocument();
    expect(screen.getByText('Razón Social / Nombre Comercial *')).toBeInTheDocument();
    expect(screen.getByText('Identificación Tributaria (NIT / RUC / CIF)')).toBeInTheDocument();
    expect(screen.getByText('Guardar Datos de Empresa')).toBeInTheDocument();
  });

  it('renders SettingsPage in English when language is switched to en', async () => {
    await i18n.changeLanguage('en');
    renderWithProviders(<SettingsPage />);

    expect(screen.getByRole('heading', { level: 1, name: 'System Settings' })).toBeInTheDocument();
    expect(screen.getByText('Preferences & Appearance')).toBeInTheDocument();
    expect(screen.getByText('Company Profile')).toBeInTheDocument();
    expect(screen.getByText('Security & Password')).toBeInTheDocument();
    expect(screen.getByText('System Preferences')).toBeInTheDocument();
    expect(screen.getByText('System Language')).toBeInTheDocument();
    expect(screen.getByText('Save Preferences')).toBeInTheDocument();

    // Switch to company tab
    const companyTab = screen.getByTestId('tab-company-profile');
    fireEvent.click(companyTab);

    expect(await screen.findByText('Organization Details (Tenant)')).toBeInTheDocument();
    expect(screen.getByText('Company Name / Business Name *')).toBeInTheDocument();
    expect(screen.getByText('Tax Identification (NIT / Tax ID / CIF)')).toBeInTheDocument();
    expect(screen.getByText('Save Company Details')).toBeInTheDocument();
  });
});
