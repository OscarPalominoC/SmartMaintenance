import { useAuth } from '../../app/providers/AuthProvider';

export type PermissionAction = 'read' | 'write' | 'delete' | 'approve';

export const usePermissions = () => {
  const { user } = useAuth();

  const isOwner = !!user?.is_owner;

  const hasPermission = (module: string, action: PermissionAction = 'read'): boolean => {
    if (!user) return false;
    // Owner has absolute authority within tenant company
    if (isOwner) return true;

    const modulePerms = user.permissions?.[module];
    if (!modulePerms) return false;

    return !!modulePerms[action];
  };

  return {
    isOwner,
    hasPermission,
    can: hasPermission,
    canRead: (module: string) => hasPermission(module, 'read'),
    canWrite: (module: string) => hasPermission(module, 'write'),
    canDelete: (module: string) => hasPermission(module, 'delete'),
    canApprove: (module: string) => hasPermission(module, 'approve'),
  };
};
