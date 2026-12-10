import type { Equipment } from '@repair/api';
import type { AdminUser } from '@repair/core';
import { describe, expect, it } from 'vitest';
import { filterEquipment, filterUsers, isFiltered } from './directory';

const user = (over: Partial<AdminUser>): AdminUser => ({
  id: 'u',
  email: 'a@helpdesk.test',
  username: null,
  displayName: 'สมชาย',
  role: 'reporter',
  departmentId: null,
  branchId: null,
  isActive: true,
  ...over,
});

const users = [
  user({ id: '1', displayName: 'กิตติพงษ์', email: 'kittipong@helpdesk.test', role: 'technician', departmentId: 1 }),
  user({ id: '2', displayName: 'ณัฐวุฒิ', email: 'nattawut@helpdesk.test', departmentId: 2, branchId: 5 }),
  user({ id: '3', displayName: 'วาริน', email: 'warin@helpdesk.test', isActive: false, branchId: 5 }),
];
const ids = (list: { id: string | number }[]) => list.map((x) => x.id);

describe('filterUsers', () => {
  it('also finds a username', () => {
    expect(ids(filterUsers([user({ id: 'a', username: 'somchai.k' }), user({ id: 'b' })], { q: 'SOMCHAI.K' }))).toEqual(['a']);
  });

  it('returns everyone without a search', () => {
    expect(ids(filterUsers(users, {}))).toEqual(['1', '2', '3']);
  });

  it('matches name or email ignoring case and spaces', () => {
    expect(ids(filterUsers(users, { q: ' NATTA ' }))).toEqual(['2']);
    expect(ids(filterUsers(users, { q: 'กิตติ' }))).toEqual(['1']);
  });

  it('filters by role, department, branch and status together', () => {
    expect(ids(filterUsers(users, { role: 'technician' }))).toEqual(['1']);
    expect(ids(filterUsers(users, { department: '2' }))).toEqual(['2']);
    expect(ids(filterUsers(users, { branch: '5', active: 'inactive' }))).toEqual(['3']);
    expect(ids(filterUsers(users, { active: 'active' }))).toEqual(['1', '2']);
  });

  it('treats branch none as the central team', () => {
    expect(ids(filterUsers(users, { branch: 'none' }))).toEqual(['1']);
  });
});

const item = (over: Partial<Equipment>) => ({ id: 1, assetTag: 'AST-00001', name: 'PC', status: 'active', ...over }) as Equipment;
const items = [
  item({ id: 1, assetTag: 'AC-0001', name: 'แอร์ห้องประชุม', typeId: 1, departmentId: 1 }),
  item({ id: 2, assetTag: 'PC-0002', name: 'คอมบัญชี', monitorSerialNo: 'MON-77', typeId: 2, departmentId: 2, branchId: 5, status: 'defect' }),
];

describe('filterEquipment', () => {
  it('matches the asset tag and the monitor serial', () => {
    expect(ids(filterEquipment(items, { q: 'ac-0001' }))).toEqual([1]);
    expect(ids(filterEquipment(items, { q: 'mon-77' }))).toEqual([2]);
  });

  it('filters by type, status, branch and department', () => {
    expect(ids(filterEquipment(items, { type: '2' }))).toEqual([2]);
    expect(ids(filterEquipment(items, { status: 'defect', branch: '5', department: '2' }))).toEqual([2]);
    expect(ids(filterEquipment(items, { department: '1', status: 'defect' }))).toEqual([]);
  });
});

describe('isFiltered', () => {
  it('ignores blank values', () => {
    expect(isFiltered({ q: '  ', role: '' })).toBe(false);
    expect(isFiltered({ role: 'admin' })).toBe(true);
  });
});
