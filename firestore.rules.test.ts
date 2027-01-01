/**
 * Firestore Security Rules Verification Suite (Phase 0 — Dirty Dozen TDD)
 *
 * Run against Firebase Emulator Suite with @firebase/rules-unit-testing when testing locally.
 * Each test case verifies one of the 12 adversarial payloads from security_spec.md
 * MUST fail with PERMISSION_DENIED.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  actor: { uid: string; email?: string; email_verified?: boolean } | null;
  path: string;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Unauthenticated profile read',
    operation: 'get',
    actor: null,
    path: '/users/userA',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Cross-user PII leak',
    operation: 'get',
    actor: { uid: 'userB', email: 'b@example.com', email_verified: true },
    path: '/users/userA',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Users collection enumeration',
    operation: 'list',
    actor: { uid: 'userA', email: 'a@example.com', email_verified: true },
    path: '/users',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Unverified email profile creation',
    operation: 'create',
    actor: { uid: 'userA', email: 'a@example.com', email_verified: false },
    path: '/users/userA',
    payload: {
      uid: 'userA',
      email: 'a@example.com',
      displayName: 'User A',
      createdAt: 'SERVER_TIMESTAMP',
      updatedAt: 'SERVER_TIMESTAMP',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Email spoofing on profile create',
    operation: 'create',
    actor: { uid: 'userA', email: 'a@example.com', email_verified: true },
    path: '/users/userA',
    payload: {
      uid: 'userA',
      email: 'spoofed@example.com',
      displayName: 'User A',
      createdAt: 'SERVER_TIMESTAMP',
      updatedAt: 'SERVER_TIMESTAMP',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Shadow field (ghost privilege field) injection',
    operation: 'create',
    actor: { uid: 'userA', email: 'a@example.com', email_verified: true },
    path: '/users/userA',
    payload: {
      uid: 'userA',
      email: 'a@example.com',
      displayName: 'User A',
      isAdmin: true,
      createdAt: 'SERVER_TIMESTAMP',
      updatedAt: 'SERVER_TIMESTAMP',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'ID poisoning with illegal characters',
    operation: 'create',
    actor: { uid: 'userA', email: 'a@example.com', email_verified: true },
    path: '/users/userA/enterprises/bad$id!chars',
    payload: {
      id: 'bad$id!chars',
      ownerId: 'userA',
      name: 'Poison Farm',
      sheetId: '1DcLfPMBDavVdnaqRgT5XQFmWDcOCtnWrVmpSRD7EEa4',
      sheetName: 'data',
      createdAt: 'SERVER_TIMESTAMP',
      updatedAt: 'SERVER_TIMESTAMP',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Orphaned enterprise write without parent user profile',
    operation: 'create',
    actor: { uid: 'userOrphan', email: 'orphan@example.com', email_verified: true },
    path: '/users/userOrphan/enterprises/ent-1',
    payload: {
      id: 'ent-1',
      ownerId: 'userOrphan',
      name: 'Orphan Farm',
      sheetId: '1DcLfPMBDavVdnaqRgT5XQFmWDcOCtnWrVmpSRD7EEa4',
      sheetName: 'data',
      createdAt: 'SERVER_TIMESTAMP',
      updatedAt: 'SERVER_TIMESTAMP',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Ownership spoofing on enterprise create',
    operation: 'create',
    actor: { uid: 'userA', email: 'a@example.com', email_verified: true },
    path: '/users/userA/enterprises/ent-1',
    payload: {
      id: 'ent-1',
      ownerId: 'userB',
      name: 'Spoofed Farm',
      sheetId: '1DcLfPMBDavVdnaqRgT5XQFmWDcOCtnWrVmpSRD7EEa4',
      sheetName: 'data',
      createdAt: 'SERVER_TIMESTAMP',
      updatedAt: 'SERVER_TIMESTAMP',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Immutable createdAt tampering on enterprise update',
    operation: 'update',
    actor: { uid: 'userA', email: 'a@example.com', email_verified: true },
    path: '/users/userA/enterprises/ent-1',
    payload: {
      name: 'Renamed Farm',
      createdAt: '2020-01-01T00:00:00Z',
      updatedAt: 'SERVER_TIMESTAMP',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Value poisoning with oversized name and invalid sheetId',
    operation: 'update',
    actor: { uid: 'userA', email: 'a@example.com', email_verified: true },
    path: '/users/userA/enterprises/ent-1',
    payload: {
      name: 'X'.repeat(500),
      sheetId: 'short',
      updatedAt: 'SERVER_TIMESTAMP',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Cross-tenant station write and parent enterprise mismatch',
    operation: 'create',
    actor: { uid: 'userB', email: 'b@example.com', email_verified: true },
    path: '/users/userA/enterprises/ent-1/stations/st_1',
    payload: {
      ownerId: 'userB',
      enterpriseId: 'ent-2',
      sensorKey: 'Датчик вологості №1',
      stationId: '1',
      isSelected: true,
      preIrrigationThreshold: 60,
      model: 'SEN0308',
      mode: 'agronomic',
      createdAt: 'SERVER_TIMESTAMP',
      updatedAt: 'SERVER_TIMESTAMP',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 13,
    name: 'Non-admin loginActivity collection enumeration',
    operation: 'list',
    actor: { uid: 'userB', email: 'b@example.com', email_verified: true },
    path: '/loginActivity',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 14,
    name: 'Login count tampering on create',
    operation: 'create',
    actor: { uid: 'userA', email: 'a@example.com', email_verified: true },
    path: '/loginActivity/userA',
    payload: {
      uid: 'userA',
      displayName: 'User A',
      email: 'a@example.com',
      loginCount: 500,
      lastLoginDay: '2026-12-25',
      firstLoginAt: 'SERVER_TIMESTAMP',
      lastLoginAt: 'SERVER_TIMESTAMP',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 15,
    name: 'Daily login document ID forgery for another user',
    operation: 'create',
    actor: { uid: 'userA', email: 'a@example.com', email_verified: true },
    path: '/dailyLogins/2026-12-25_userB',
    payload: {
      uid: 'userA',
      dayKey: '2026-12-25',
      loggedInAt: 'SERVER_TIMESTAMP',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 16,
    name: 'Custom crop array poisoning with invalid stages length and shadow field',
    operation: 'create',
    actor: { uid: 'userA', email: 'a@example.com', email_verified: true },
    path: '/users/userA/customCrops/custom_berry',
    payload: {
      id: 'custom_berry',
      ownerId: 'userA',
      name: 'Полуниця',
      baseP: 0.3,
      defaultVegetationDays: 90,
      defaultNurseryDays: 30,
      stageFractions: [0.2, 0.4, 1.0],
      stages: [{ id: 's1', name: 'Bad', p: 99, kc: 50, rootDepthCm: 9999 }],
      ghostRole: 'admin',
      createdAt: 'SERVER_TIMESTAMP',
      updatedAt: 'SERVER_TIMESTAMP',
    },
    expected: 'PERMISSION_DENIED',
  },
];

