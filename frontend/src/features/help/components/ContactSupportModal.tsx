import React, { useState, useId } from 'react';
import { useTranslation } from 'react-i18next';
import { X, Send, CheckCircle2, HelpCircle, LifeBuoy } from 'lucide-react';
import { useDialog } from '../../../lib/ui/useDialog';

interface ContactSupportModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ContactSupportModal: React.FC<ContactSupportModalProps> = ({ isOpen, onClose }) => {
  const { i18n } = useTranslation();
  const isEn = i18n.language.startsWith('en');

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [category, setCategory] = useState('general');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);

  // Escape, focus trap and focus return shared with every dialog (C-23).
  const dialogTitleId = useId();
  const dialogRef = useDialog<HTMLDivElement>(isOpen, onClose);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setTimeout(() => {
      setIsSubmitting(false);
      setIsSuccess(true);
      setTimeout(() => {
        setIsSuccess(false);
        onClose();
        setName('');
        setEmail('');
        setSubject('');
        setMessage('');
      }, 2500);
    }, 600);
  };

  return (
    <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby={dialogTitleId}
      data-testid="contact-support-modal"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200"
    >
      <div className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="px-6 py-5 bg-gradient-to-r from-blue-600 to-indigo-700 text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-white/10 rounded-xl backdrop-blur-md">
              <LifeBuoy className="w-6 h-6 text-white" />
            </div>
            <div>
              <h3 id={dialogTitleId} className="font-bold text-lg leading-tight">
                {isEn ? 'Contact Technical Support' : 'Contactar a Soporte Técnico'}
              </h3>
              <p className="text-xs text-blue-100 mt-0.5">
                {isEn
                  ? 'Our engineering team is ready to assist you'
                  : 'Nuestro equipo de ingeniería responderá a tu solicitud'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-xl text-white/80 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content / Form */}
        <div className="p-6">
          {isSuccess ? (
            <div className="py-8 text-center space-y-3">
              <div className="inline-flex p-3 rounded-2xl bg-emerald-100 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="w-10 h-10" />
              </div>
              <h4 className="text-base font-bold text-slate-800 dark:text-slate-100">
                {isEn ? 'Ticket Submitted Successfully!' : '¡Solicitud Enviada con Éxito!'}
              </h4>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                {isEn
                  ? 'We have received your ticket. A support engineer will get back to you shortly.'
                  : 'Hemos recibido tu consulta. Un especialista de soporte se comunicará contigo a la brevedad.'}
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    {isEn ? 'Full Name' : 'Nombre Completo'}
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={isEn ? 'John Doe' : 'Carlos Mendoza'}
                    className="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    {isEn ? 'Corporate Email' : 'Correo Corporativo'}
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="usuario@empresa.com"
                    className="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    {isEn ? 'Category' : 'Categoría de Consulta'}
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="general">{isEn ? 'General Question' : 'Consulta General'}</option>
                    <option value="work_orders">{isEn ? 'Work Orders' : 'Órdenes de Trabajo'}</option>
                    <option value="roles">{isEn ? 'Roles & Permissions' : 'Roles y Permisos'}</option>
                    <option value="reports">{isEn ? 'Reports & Exports' : 'Reportes y Exportación'}</option>
                    <option value="equipment">{isEn ? 'Equipment Inventory' : 'Inventario de Equipos'}</option>
                    <option value="bug">{isEn ? 'Technical Bug' : 'Reporte de Error'}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    {isEn ? 'Subject' : 'Asunto'}
                  </label>
                  <input
                    type="text"
                    required
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder={isEn ? 'Brief topic' : 'Breve resumen'}
                    className="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  {isEn ? 'Detailed Description' : 'Descripción Detallada'}
                </label>
                <textarea
                  required
                  rows={4}
                  data-testid="support-message-input"
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder={
                    isEn
                      ? 'Explain what you were doing, what error or question arose, and any relevant details...'
                      : 'Describe con claridad la situación, qué acción intentabas realizar o cuál es tu consulta...'
                  }
                  className="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-bold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition"
                >
                  {isEn ? 'Cancel' : 'Cancelar'}
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-xl shadow-lg shadow-blue-500/20 flex items-center gap-2 transition cursor-pointer"
                >
                  {isSubmitting ? (
                    <span>{isEn ? 'Sending...' : 'Enviando...'}</span>
                  ) : (
                    <>
                      <Send className="w-3.5 h-3.5" />
                      <span>{isEn ? 'Submit Ticket' : 'Enviar Solicitud'}</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
