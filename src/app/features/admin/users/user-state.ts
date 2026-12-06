import { AdminUser } from '../../../core/api/admin.models';

export type Tone = 'ok' | 'warn' | 'bad' | 'muted';

/** One status for a user, most urgent first: locked, awaiting approval, inactive, active. */
export function userState(u: Pick<AdminUser, 'isActive' | 'isLocked' | 'lastLoginAt'>): { label: string; tone: Tone } {
  if (u.isLocked) return { label: 'Locked', tone: 'bad' };
  if (!u.isActive && !u.lastLoginAt) return { label: 'Awaiting approval', tone: 'warn' };
  if (!u.isActive) return { label: 'Inactive', tone: 'muted' };
  return { label: 'Active', tone: 'ok' };
}

/** The actions an admin can take on a user; `self` is the signed-in admin's own row. */
export function userActions(u: Pick<AdminUser, 'isActive' | 'isLocked'>, self: boolean) {
  return {
    edit: true,
    activate: !u.isActive,
    deactivate: u.isActive && !self,
    unlock: u.isLocked,
    resetLink: u.isActive,
  };
}
