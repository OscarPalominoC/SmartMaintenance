import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ShieldAlert, ArrowLeft } from 'lucide-react';
import { useTranslation } from 'react-i18next';

export const Forbidden403Page: React.FC = () => {
  const navigate = useNavigate();
  const { t } = useTranslation();

  return (
    <div
      className="min-h-[70vh] flex flex-col items-center justify-center p-6 text-center"
      data-testid="forbidden-403-page"
    >
      <div className="w-20 h-20 rounded-3xl bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 flex items-center justify-center mb-6 shadow-sm border border-red-200 dark:border-red-900/50">
        <ShieldAlert className="w-10 h-10" />
      </div>
      <span className="text-xs font-bold uppercase tracking-wider text-red-600 dark:text-red-400 mb-2">
        Error 403 Forbidden
      </span>
      <h1 className="text-3xl font-black text-slate-900 dark:text-white tracking-tight mb-3">
        Acceso Denegado
      </h1>
      <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md mb-8 leading-relaxed">
        No tienes permisos suficientes para acceder a este recurso. La navegación y acciones están restringidas según los permisos configurados para tu rol.
      </p>
      <button
        type="button"
        onClick={() => navigate('/dashboard')}
        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-md hover:shadow-lg transition-all"
        data-testid="return-dashboard-btn"
      >
        <ArrowLeft className="w-4 h-4" />
        Volver al Dashboard
      </button>
    </div>
  );
};
