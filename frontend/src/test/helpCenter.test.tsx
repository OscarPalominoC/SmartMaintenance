import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import { BrowserRouter, MemoryRouter } from 'react-router-dom';
import { HelpCenterPage } from '../features/help/HelpCenterPage';
import { ContextualHelpDrawer } from '../features/help/components/ContextualHelpDrawer';
import { faqsData, helpCategories } from '../features/help/data/helpData';
import '../lib/i18n';

describe('Help Center & FAQ System (TDD)', () => {
  it('renders Help Center hero, search input, 11 categories and FAQ accordion section', () => {
    render(
      <BrowserRouter>
        <HelpCenterPage />
      </BrowserRouter>
    );

    // Hero title & search input
    expect(screen.getByTestId('help-search-input')).toBeInTheDocument();
    expect(screen.getByTestId('help-categories-grid')).toBeInTheDocument();

    // Verify 11 categories are rendered
    expect(helpCategories.length).toBe(11);
    expect(screen.getByTestId('category-card-getting-started')).toBeInTheDocument();
    expect(screen.getByTestId('category-card-equipment')).toBeInTheDocument();
    expect(screen.getByTestId('category-card-work-orders')).toBeInTheDocument();
    expect(screen.getByTestId('category-card-roles-permissions')).toBeInTheDocument();
    expect(screen.getByTestId('category-card-reports')).toBeInTheDocument();
    expect(screen.getByTestId('category-card-audit')).toBeInTheDocument();

    // Verify 25 FAQs data exist
    expect(faqsData.length).toBe(25);
  });

  it('filters FAQs and articles dynamically when searching', () => {
    render(
      <BrowserRouter>
        <HelpCenterPage />
      </BrowserRouter>
    );

    const searchInput = screen.getByTestId('help-search-input');
    fireEvent.change(searchInput, { target: { value: 'propietario' } });

    // Should show FAQs or articles matching owner / propietario
    expect(screen.getByTestId('faq-item-4')).toBeInTheDocument();
  });

  it('expands and collapses FAQ items when clicked', () => {
    render(
      <BrowserRouter>
        <HelpCenterPage />
      </BrowserRouter>
    );

    const faqButton = screen.getByTestId('faq-toggle-1');
    fireEvent.click(faqButton);

    // Answer should now be visible
    expect(screen.getByTestId('faq-answer-1')).toBeInTheDocument();
    expect(screen.getByTestId('faq-answer-1').textContent).toContain('SmartMaintenance Lite');
  });

  it('opens contact support modal when contact support button is clicked', () => {
    render(
      <BrowserRouter>
        <HelpCenterPage />
      </BrowserRouter>
    );

    const contactBtn = screen.getByTestId('contact-support-btn');
    fireEvent.click(contactBtn);

    expect(screen.getByTestId('contact-support-modal')).toBeInTheDocument();
    expect(screen.getByTestId('support-message-input')).toBeInTheDocument();
  });

  it('renders correctly in Spanish when language is switched to es', async () => {
    const i18next = (await import('../lib/i18n')).default;
    await i18next.changeLanguage('es');

    render(
      <BrowserRouter>
        <HelpCenterPage />
      </BrowserRouter>
    );

    expect(screen.getByText('¿Cómo podemos ayudarte?')).toBeInTheDocument();
    expect(screen.getByText('Preguntas Frecuentes')).toBeInTheDocument();
  });
});

describe('Contextual Help Drawer (TDD)', () => {
  it('provides contextual work order guide when on /work-orders route', () => {
    render(
      <MemoryRouter initialEntries={['/work-orders']}>
        <ContextualHelpDrawer isOpen={true} onClose={() => {}} />
      </MemoryRouter>
    );

    expect(screen.getByTestId('contextual-help-drawer')).toBeInTheDocument();
    expect(screen.getByTestId('contextual-topic-title')).toBeInTheDocument();
    // Contextual topic should mention work orders / órdenes
    expect(screen.getByTestId('contextual-topic-title').textContent).toMatch(/Order|[oó]rden/i);
  });

  it('provides contextual reports and equipment selection guide when on /reports route', () => {
    render(
      <MemoryRouter initialEntries={['/reports']}>
        <ContextualHelpDrawer isOpen={true} onClose={() => {}} />
      </MemoryRouter>
    );

    expect(screen.getByTestId('contextual-topic-title')).toBeInTheDocument();
    expect(screen.getByTestId('contextual-topic-title').textContent).toMatch(/Report|Reporte/i);
  });

  it('provides contextual roles and permissions matrix guide when on /roles route', () => {
    render(
      <MemoryRouter initialEntries={['/roles']}>
        <ContextualHelpDrawer isOpen={true} onClose={() => {}} />
      </MemoryRouter>
    );

    expect(screen.getByTestId('contextual-topic-title')).toBeInTheDocument();
    expect(screen.getByTestId('contextual-topic-title').textContent).toMatch(/Role|Rol|Permission|Permiso/i);
  });
});
