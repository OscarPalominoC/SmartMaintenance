import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router-dom';
import { alertsApi } from '../../lib/api/services';
import { AlertNotification } from '../../types/domain';
import { Card, CardContent } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Spinner, EmptyState } from '../../components/ui/FeedbackStates';
import { Modal } from '../../components/ui/Modal';
import { Bell, AlertTriangle, Clock, Filter, Download, CheckCircle2, ShieldAlert } from 'lucide-react';

export const AlertsPage: React.FC = () => {
  const { t } = useTranslation();
  const location = useLocation();
  const [alerts, setAlerts] = useState<AlertNotification[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const [selectedAlert, setSelectedAlert] = useState<AlertNotification | null>(null);

  useEffect(() => {
    const loadAlerts = async () => {
      setIsLoading(true);
      try {
        const res = await alertsApi.getAll();
        setAlerts(res);
      } catch {
        const mockAlerts: AlertNotification[] = [
          {
            id: 1,
            title: 'CNC Lathe Unit A-12 - Spindle Bearing Failure',
            message: 'Critical machine shutdown detected. Down for 4h 12m. Immediate technician dispatch required.',
            type: 'CRITICAL',
            scheduled_date: '2026-08-16',
            equipment_code: 'CNC-A12',
            equipment_name: 'CNC Lathe Unit A-12',
          },
          {
            id: 2,
            title: 'Main Conveyor Line 2 - Motor Overheat Trip',
            message: 'Temperature exceeded safety limits. Operational downtime: 1h 45m.',
            type: 'OVERDUE',
            scheduled_date: '2026-08-16',
            equipment_code: 'CNV-002',
            equipment_name: 'Main Conveyor Line 2',
          },
          {
            id: 3,
            title: 'PUMP-44A - Quarterly Lubrication Overdue',
            message: 'Scheduled preventive maintenance is overdue by 14 days.',
            type: 'UPCOMING',
            scheduled_date: '2026-08-02',
            equipment_code: 'PUMP-44A',
            equipment_name: 'Hydraulic Pump Unit 44A',
          },
        ];
        setAlerts(mockAlerts);
      } finally {
        setIsLoading(false);
      }
    };

    loadAlerts();
  }, []);

  useEffect(() => {
    if (alerts.length > 0 && location.state && (location.state as any).selectedAlertId) {
      const targetId = (location.state as any).selectedAlertId;
      const found = alerts.find((a) => a.id === targetId);
      if (found) {
        setSelectedAlert(found);
      }
    }
  }, [alerts, location.state]);

  const handleDismiss = (id: number) => {
    setAlerts(alerts.filter((a) => a.id !== id));
    if (selectedAlert?.id === id) setSelectedAlert(null);
  };

  const handleMarkAllRead = () => {
    setAlerts([]);
    setSelectedAlert(null);
  };

  return (
    <div className="space-y-6 font-sans">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-on-surface dark:text-white flex items-center gap-2">
            <Bell className="w-6 h-6 text-primary" />
            {t('alerts.title')}
          </h1>
          <p className="text-sm text-secondary mt-1">
            {t('alerts.subtitle')}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={handleMarkAllRead} className="flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4" />
            {t('alerts.markAllRead')}
          </Button>
          <Button variant="outline" size="sm" className="flex items-center gap-1.5">
            <Filter className="w-4 h-4" />
            {t('alerts.filter')}
          </Button>
        </div>
      </div>

      {isLoading ? (
        <div className="flex justify-center p-12">
          <Spinner size="lg" />
        </div>
      ) : alerts.length === 0 ? (
        <EmptyState title={t('common.noData')} emoji="✅" />
      ) : (
        <div className="space-y-3">
          {alerts.map((al) => (
            <Card
              key={al.id}
              className={
                al.type === 'OVERDUE'
                  ? 'border-error/40 bg-error-container/10 dark:bg-rose-950/20 cursor-pointer hover:shadow-md transition-all'
                  : 'border-warning/40 bg-amber-50/40 dark:bg-amber-950/20 cursor-pointer hover:shadow-md transition-all'
              }
              onClick={() => setSelectedAlert(al)}
            >
              <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div className="p-2.5 rounded-xl bg-surface-container-lowest dark:bg-slate-800 shadow-xs mt-0.5">
                    {al.type === 'OVERDUE' ? (
                      <AlertTriangle className="w-5 h-5 text-error" />
                    ) : (
                      <Clock className="w-5 h-5 text-warning" />
                    )}
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h4 className="text-sm font-bold text-on-surface dark:text-white">{al.title}</h4>
                      <Badge variant={al.type === 'OVERDUE' ? 'danger' : 'warning'}>
                        {al.type === 'OVERDUE' ? t('alerts.critical') : t('alerts.warning')}
                      </Badge>
                    </div>
                    <p className="text-xs text-secondary">{al.message}</p>
                    <p className="text-[11px] font-mono font-semibold text-outline">
                      {al.equipment_code} — {al.equipment_name}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0" onClick={(e) => e.stopPropagation()}>
                  <Button variant="outline" size="sm" onClick={() => handleDismiss(al.id)}>
                    {t('common.archive')}
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Details Modal */}
      <Modal
        isOpen={!!selectedAlert}
        onClose={() => setSelectedAlert(null)}
        title="Detalles de Alerta Crítica / Notificación"
      >
        {selectedAlert && (
          <div className="space-y-4 font-sans">
            <div className="flex items-center justify-between">
              <span className={`px-2.5 py-1 rounded text-xs font-bold ${selectedAlert.type === 'OVERDUE' ? 'bg-red-100 text-red-800' : 'bg-yellow-100 text-yellow-800'}`}>
                {selectedAlert.type === 'OVERDUE' ? 'CRÍTICO' : 'ADVERTENCIA'}
              </span>
              <span className="text-xs text-secondary font-mono">{selectedAlert.scheduled_date}</span>
            </div>
            <h3 className="text-base font-bold text-on-surface dark:text-white">{selectedAlert.title}</h3>
            <div className="p-3 bg-surface-container-low rounded-lg text-xs text-on-surface-variant leading-relaxed">
              {selectedAlert.message}
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs border-t border-border-light pt-3">
              <div>
                <span className="block text-[10px] uppercase font-bold text-secondary">Código Equipo</span>
                <span className="font-mono text-on-surface dark:text-white">{selectedAlert.equipment_code}</span>
              </div>
              <div>
                <span className="block text-[10px] uppercase font-bold text-secondary">Nombre Equipo</span>
                <span className="text-on-surface dark:text-white">{selectedAlert.equipment_name}</span>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-3">
              <Button variant="outline" onClick={() => setSelectedAlert(null)}>
                {t('common.close') || 'Cerrar'}
              </Button>
              <Button variant="danger" onClick={() => handleDismiss(selectedAlert.id)}>
                {t('common.archive')}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
