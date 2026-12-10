import type { Equipment } from '@repair/api';
import type { AdminUser } from '@repair/core';

export type UserSearch = { q?: string; role?: string; department?: string; branch?: string; active?: string };
export type EquipmentSearch = { q?: string; type?: string; status?: string; branch?: string; department?: string };

const textMatches = (q: string | undefined, values: (string | null | undefined)[]) => {
  const text = q?.trim().toLowerCase();
  return !text || values.some((v) => v?.toLowerCase().includes(text));
};
const idMatches = (filter: string | undefined, id: number | null) => !filter || id === Number(filter);

export const isFiltered = (search: Record<string, string | undefined>) => Object.values(search).some((v) => v?.trim());

export function filterUsers(users: AdminUser[], s: UserSearch) {
  return users.filter(
    (u) =>
      textMatches(s.q, [u.displayName, u.username, u.email]) &&
      (!s.role || u.role === s.role) &&
      idMatches(s.department, u.departmentId) &&
      // a staff profile without a branch is the central team
      (s.branch === 'none' ? u.branchId === null : idMatches(s.branch, u.branchId)) &&
      (!s.active || u.isActive === (s.active === 'active')),
  );
}

export function filterEquipment(items: Equipment[], s: EquipmentSearch) {
  return items.filter(
    (e) =>
      textMatches(s.q, [e.assetTag, e.name, e.serialNo, e.monitorSerialNo, e.hostName, e.brand, e.model, e.userName]) &&
      idMatches(s.type, e.typeId) &&
      (!s.status || e.status === s.status) &&
      idMatches(s.branch, e.branchId) &&
      idMatches(s.department, e.departmentId),
  );
}
