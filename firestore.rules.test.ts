/**
 * Payload-First Security TDD specification for eiei computer Firestore database (eieil).
 * Documents the 12 adversarial ("Dirty Dozen") assertions validated against firestore.rules.
 *
 * To execute locally against the Firebase Emulator Suite:
 *   npm i -D @firebase/rules-unit-testing vitest
 *   firebase emulators:exec --only firestore "npx vitest run firestore.rules.test.ts"
 */
export interface DirtyDozenCase {
  id: number;
  name: string;
  collection: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expectedResult: 'PERMISSION_DENIED';
  payload: Record<string, unknown>;
}

export const DIRTY_DOZEN_TESTS: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Privilege escalation on user signup',
    collection: 'users/memberA',
    operation: 'create',
    expectedResult: 'PERMISSION_DENIED',
    payload: {
      uid: 'memberA',
      username: 'membera',
      email: 'a@example.com',
      fullName: 'Member A',
      phone: '0811111111',
      address: 'Bangkok',
      role: 'admin',
      active: true,
    },
  },
  {
    id: 2,
    name: 'Shadow field injection on profile update',
    collection: 'users/memberA',
    operation: 'update',
    expectedResult: 'PERMISSION_DENIED',
    payload: {fullName: 'Member A', isVerified: true},
  },
  {
    id: 3,
    name: 'Unverified email spoofing admin role',
    collection: 'services/svc1',
    operation: 'create',
    expectedResult: 'PERMISSION_DENIED',
    payload: {
      name: 'Spoofed Service',
      category: 'software',
      description: 'Test',
      price: 100,
      estimatedTime: '1 hr',
      active: true,
    },
  },
  {
    id: 4,
    name: 'Cross-user PII get read',
    collection: 'users/memberB',
    operation: 'get',
    expectedResult: 'PERMISSION_DENIED',
    payload: {actor: 'memberA'},
  },
  {
    id: 5,
    name: 'Blanket user list scraping',
    collection: 'users',
    operation: 'list',
    expectedResult: 'PERMISSION_DENIED',
    payload: {actor: 'memberA'},
  },
  {
    id: 6,
    name: 'Cross-owner repair creation',
    collection: 'repairs/rep_spoof',
    operation: 'create',
    expectedResult: 'PERMISSION_DENIED',
    payload: {
      ticketCode: 'EE-1001',
      memberId: 'memberB',
      status: 'pending',
      paymentStatus: 'unpaid',
    },
  },
  {
    id: 7,
    name: 'Orphan payment referencing missing repair',
    collection: 'payments/pay_orphan',
    operation: 'create',
    expectedResult: 'PERMISSION_DENIED',
    payload: {
      repairId: 'rep_missing',
      ticketCode: 'EE-9999',
      memberId: 'memberA',
      method: 'bank_transfer',
      amount: 500,
      status: 'verifying',
      hasSlip: false,
    },
  },
  {
    id: 8,
    name: 'Client-forged createdAt timestamp',
    collection: 'repairs/rep_forged_time',
    operation: 'create',
    expectedResult: 'PERMISSION_DENIED',
    payload: {
      ticketCode: 'EE-1002',
      memberId: 'memberA',
      createdAt: '2020-01-01T00:00:00Z',
    },
  },
  {
    id: 9,
    name: 'Technician mutation on terminal delivered repair',
    collection: 'repairs/rep_delivered',
    operation: 'update',
    expectedResult: 'PERMISSION_DENIED',
    payload: {status: 'repairing', statusNote: 'Reopen attempt'},
  },
  {
    id: 10,
    name: 'Resource poisoning document ID',
    collection: 'repairs/invalid id$with!badchars',
    operation: 'create',
    expectedResult: 'PERMISSION_DENIED',
    payload: {ticketCode: 'EE-1003', memberId: 'memberA'},
  },
  {
    id: 11,
    name: 'Oversized description / unbounded selectedServices',
    collection: 'repairs/rep_poison',
    operation: 'create',
    expectedResult: 'PERMISSION_DENIED',
    payload: {
      ticketCode: 'EE-1004',
      memberId: 'memberA',
      issueDescription: 'X'.repeat(2000),
      selectedServices: Array.from({length: 25}, (_, i) => ({serviceId: `s${i}`, name: 'S', price: 1})),
    },
  },
  {
    id: 12,
    name: 'Audit log deletion or mutation',
    collection: 'auditLogs/log1',
    operation: 'delete',
    expectedResult: 'PERMISSION_DENIED',
    payload: {actor: 'admin'},
  },
];
