/**
 * Security Rule Verification Scenarios for Apps Miles ("Dirty Dozen").
 * Run against Firebase Rules Emulator when @firebase/rules-unit-testing is configured.
 */

export interface SecurityTestCase {
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  authUid: string | null;
  emailVerified?: boolean;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED' | 'ALLOW';
}

export const dirtyDozenCases: SecurityTestCase[] = [
  {
    name: '01. Unauthenticated read on trips',
    operation: 'get',
    path: '/users/uid1/trips/trip1',
    authUid: null,
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '02. Unverified email write on trips',
    operation: 'create',
    path: '/users/uid1/trips/trip1',
    authUid: 'uid1',
    emailVerified: false,
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '03. Cross-user get on trips',
    operation: 'get',
    path: '/users/uid1/trips/trip1',
    authUid: 'uid2',
    emailVerified: true,
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '04. Cross-user list on trips',
    operation: 'list',
    path: '/users/uid1/trips',
    authUid: 'uid2',
    emailVerified: true,
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '05. Identity spoofing ownerId on create',
    operation: 'create',
    path: '/users/uid1/trips/trip1',
    authUid: 'uid1',
    emailVerified: true,
    payload: { ownerId: 'uid2' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '06. Shadow field injection on create',
    operation: 'create',
    path: '/users/uid1/trips/trip1',
    authUid: 'uid1',
    emailVerified: true,
    payload: { ownerId: 'uid1', isAdmin: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '07. Shadow field injection on update',
    operation: 'update',
    path: '/users/uid1/trips/trip1',
    authUid: 'uid1',
    emailVerified: true,
    payload: { ghostField: 'hack' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '08. ID poisoning on tripId',
    operation: 'create',
    path: '/users/uid1/trips/bad$id!with*chars',
    authUid: 'uid1',
    emailVerified: true,
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '09. Oversized string DoS on perkara',
    operation: 'create',
    path: '/users/uid1/trips/trip1',
    authUid: 'uid1',
    emailVerified: true,
    payload: { perkara: 'A'.repeat(500) },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '10. Immutable createdAt tampering on update',
    operation: 'update',
    path: '/users/uid1/trips/trip1',
    authUid: 'uid1',
    emailVerified: true,
    payload: { createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '11. Forged client timestamp on create',
    operation: 'create',
    path: '/users/uid1/trips/trip1',
    authUid: 'uid1',
    emailVerified: true,
    payload: { createdAt: '2025-01-01T00:00:00Z', updatedAt: '2025-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '12. Negative numeric poisoning on baseDistanceKm',
    operation: 'create',
    path: '/users/uid1/trips/trip1',
    authUid: 'uid1',
    emailVerified: true,
    payload: { baseDistanceKm: -50 },
    expected: 'PERMISSION_DENIED',
  },
];
