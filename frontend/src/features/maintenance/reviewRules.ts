import type { User, WorkOrder } from '../../types/domain';

/** Mirrors the server rules of the closure review (C-27); the server stays the authority. */
export const REVIEWER_ROLES = ['SUPERVISOR', 'WORKSHOP_MANAGER'] as const;
const SELFIE_VIEWER_ROLES = ['ADMIN', 'SUPERVISOR', 'WORKSHOP_MANAGER'] as const;

type HasRole = (code: string) => boolean;

/** An active SUPERVISOR or WORKSHOP_MANAGER who is not the assigned technician. */
export function canReviewOrder(user: User | null, order: WorkOrder, hasRole: HasRole): boolean {
  if (!user || order.technician_id === user.id) return false;
  return REVIEWER_ROLES.some((code) => hasRole(code));
}

/** Only the assigned technician says the work is done. */
export function isAssignedTechnician(user: User | null, order: WorkOrder): boolean {
  return !!user && order.technician_id === user.id;
}

/** Selfies: owner, ADMIN, SUPERVISOR and WORKSHOP_MANAGER. */
export function canSeeSelfies(permissions: { isOwner: boolean; hasRole: HasRole }): boolean {
  return permissions.isOwner || SELFIE_VIEWER_ROLES.some((code) => permissions.hasRole(code));
}

/** Closure without a camera: the owner or an active ADMIN (same rule as the audit trail). */
export function canCloseByException(permissions: { canViewAudit: boolean }): boolean {
  return permissions.canViewAudit;
}

const DISPATCHER_ROLES = ['ADMIN', 'SUPERVISOR', 'WORKSHOP_MANAGER'] as const;

/**
 * Who may reassign, cancel, change the priority or edit an order: the owner or an active
 * ADMIN, SUPERVISOR or WORKSHOP_MANAGER. The technician only takes notes and starts own orders (C-30).
 */
export function canDispatchOrders(permissions: { isOwner: boolean; hasRole: HasRole }): boolean {
  return permissions.isOwner || DISPATCHER_ROLES.some((code) => permissions.hasRole(code));
}

/** Signatures are taken by the assigned technician while the order is in progress (C-30). */
export function canSignOrder(user: User | null, order: WorkOrder): boolean {
  return isAssignedTechnician(user, order) && order.status === 'IN_PROGRESS';
}
