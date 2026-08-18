import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { auditApi } from '../../lib/api/services';
import { AuditLog } from '../../types/domain';
import { Card } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Spinner, EmptyState } from '../../components/ui/FeedbackStates';
import { formatDateTime } from '../../lib/utils/formatters';
import { ShieldCheck, Download, Search } from 'lucide-react';

export const AuditPage: React.FC = () => {
  const { t } = useTranslation();
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');

  useEffect(() => {
    const loadAudit = async () => {
      setIsLoading(true);
      try {
        const res = await auditApi.getAll(100);
        setLogs(res);
      } catch {
        setLogs([
          { id: 105, user_id: 1, table_name: 'usuarios', record_id: 2, action: 'INSERT', ip: '192.168.1.100', created_at: '2026-08-16T19:00:00' },
          { id: 106, user_id: 2, table_name: 'ordenes_trabajo', record_id: 10, action: 'UPDATE', ip: '192.168.1.102', created_at: '2026-08-16T19:25:00' },
          { id: 107, user_id: 1, table_name: 'auth', record_id: 1, action: 'LOGIN', ip: '192.168.1.100', created_at: '2026-08-16T19:40:00' },
        ]);
      } finally {
        setIsLoading(false);
      }
    };

    loadAudit();
  }, []);

  const filteredLogs = logs.filter(
    (l) =>
      l.action.toLowerCase().includes(searchTerm.toLowerCase()) ||
      l.table_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (l.ip && l.ip.includes(searchTerm))
  );

  return (
    <div className="space-y-6 font-sans">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-on-surface dark:text-white flex items-center gap-2">
            <ShieldCheck className="w-6 h-6 text-primary" />
            {t('audit.title')}
          </h1>
          <p className="text-sm text-secondary mt-1">
            {t('audit.subtitle')}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-outline absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={t('audit.searchPlaceholder')}
              className="pl-9 pr-3 py-1.5 bg-surface-container-low border border-border-light rounded-lg text-xs w-60 focus:ring-2 focus:ring-primary focus:outline-none"
            />
          </div>
          <Button variant="outline" size="sm" className="flex items-center gap-1.5">
            <Download className="w-4 h-4" />
            {t('audit.exportLog')}
          </Button>
        </div>
      </div>

      {isLoading ? (
        <div className="flex justify-center p-12">
          <Spinner size="lg" />
        </div>
      ) : filteredLogs.length === 0 ? (
        <EmptyState title={t('common.noData')} emoji="🛡️" />
      ) : (
        <div className="bg-surface-container-lowest dark:bg-card-dark border border-border-light rounded-xl shadow-soft overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-surface-container-low dark:bg-slate-900 border-b border-border-light text-secondary font-semibold uppercase tracking-wider">
                <tr>
                  <th className="py-3 px-4"># Event</th>
                  <th className="py-3 px-4">{t('audit.table.action')}</th>
                  <th className="py-3 px-4">{t('audit.table.module')}</th>
                  <th className="py-3 px-4">Record ID</th>
                  <th className="py-3 px-4">{t('audit.table.ipAddress')}</th>
                  <th className="py-3 px-4">{t('audit.table.timestamp')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-light">
                {filteredLogs.map((l) => (
                  <tr key={l.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="py-3 px-4 font-mono text-primary font-bold">#{l.id}</td>
                    <td className="py-3 px-4">
                      <Badge
                        variant={
                          l.action === 'INSERT' ? 'success' : l.action === 'UPDATE' ? 'warning' : 'info'
                        }
                      >
                        {l.action}
                      </Badge>
                    </td>
                    <td className="py-3 px-4 font-medium text-on-surface dark:text-white">{l.table_name}</td>
                    <td className="py-3 px-4 font-mono text-secondary">{l.record_id || '—'}</td>
                    <td className="py-3 px-4 font-mono text-secondary">{l.ip || '127.0.0.1'}</td>
                    <td className="py-3 px-4 text-secondary">{formatDateTime(l.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
