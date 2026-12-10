import { useEffect, useMemo, useState } from 'react';
import { maintenanceApi } from '../../lib/api/services';
import { isForbidden, useApiErrorToast } from '../../lib/api/apiErrors';
import type { CalendarEvent, MaintenancePlan } from '../../types/domain';

/**
 * Each equipment's next pending preventive date (YYYY-MM-DD), from the real plans and
 * calendar. A role without MAINTENANCE read access just gets an empty map.
 */
export function useNextMaintenance(): Map<number, string> {
  const showApiError = useApiErrorToast();
  const [plans, setPlans] = useState<MaintenancePlan[]>([]);
  const [calendar, setCalendar] = useState<CalendarEvent[]>([]);

  useEffect(() => {
    let alive = true;
    Promise.all([maintenanceApi.getPlans(), maintenanceApi.getCalendar()])
      .then(([loadedPlans, loadedCalendar]) => {
        if (!alive) return;
        setPlans(loadedPlans);
        setCalendar(loadedCalendar);
      })
      .catch((err: unknown) => {
        if (alive && !isForbidden(err)) showApiError(err);
      });
    return () => {
      alive = false;
    };
  }, [showApiError]);

  return useMemo(() => {
    const equipmentOfPlan = new Map(plans.map((p) => [p.id, p.equipment_id]));
    const next = new Map<number, string>();
    for (const ev of calendar) {
      if (ev.status !== 'PENDING' && ev.status !== 'OVERDUE') continue;
      const equipmentId = equipmentOfPlan.get(ev.plan_id);
      if (equipmentId === undefined) continue;
      const current = next.get(equipmentId);
      if (current === undefined || ev.scheduled_date < current) next.set(equipmentId, ev.scheduled_date);
    }
    return next;
  }, [plans, calendar]);
}
