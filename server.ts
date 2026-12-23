import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import dotenv from 'dotenv';
import express, {type NextFunction, type Request, type Response} from 'express';
import {createServer as createViteServer, type ViteDevServer} from 'vite';
import type {
  ActiveSessionInfo,
  AuditLog,
  AuditSeverity,
  DeliveryMode,
  ExtraCharge,
  PaymentMethod,
  PaymentRecord,
  PaymentStatus,
  PublicConfig,
  PublicUser,
  RealtimeEvent,
  RepairServiceSelection,
  RepairStatus,
  RepairTicket,
  ServiceCategory,
  ServiceItem,
  SystemSettings,
  UserRole,
} from './src/types.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

const DATA_DIR = path.resolve(__dirname, '.data');
const DB_FILE = path.resolve(DATA_DIR, 'eiei-db.json');
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

interface StoredUser extends PublicUser {
  passwordHash: string;
}

interface DatabaseSchema {
  databaseName: string;
  ticketSequence: number;
  users: StoredUser[];
  services: ServiceItem[];
  repairs: RepairTicket[];
  payments: PaymentRecord[];
  auditLogs: AuditLog[];
  settings: SystemSettings;
}

interface SessionRecord {
  id: string;
  tokenHash: string;
  userId: string;
  username: string;
  displayName: string;
  role: UserRole;
  ip: string;
  userAgent: string;
  createdAt: string;
  expiresAt: string;
}

interface LoginAttemptRecord {
  count: number;
  lockedUntil: number | null;
  lastAttemptAt: number;
}

interface AuthedRequest extends Request {
  session?: SessionRecord;
  currentUser?: StoredUser;
}

// Pre-computed salted scrypt hash for initial admin account (no plaintext secrets in source)
const SEED_HASH_ADMIN =
  '04f422f42cbbd0f9f1223c762218ce33:c522abb545bf8dc8fbfa3711ea17e5441bc26ecde99a79ff6ba7a53f7ff123b19ac815fd382d45b9fac9498d59657b33ed19379461af9f3c674c37875808b717';

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  if (!password || !storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  try {
    const keyBuf = Buffer.from(keyHex, 'hex');
    const derived = crypto.scryptSync(password, salt, keyBuf.length);
    return keyBuf.length === derived.length && crypto.timingSafeEqual(keyBuf, derived);
  } catch {
    return false;
  }
}

function safeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function createId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(8).toString('hex')}`;
}

function nowIso(): string {
  return new Date().toISOString();
}

function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || 'unknown';
}

function hasUnsafeKeys(value: unknown, depth = 0): boolean {
  if (depth > 8 || value === null || typeof value !== 'object') return false;
  if (Array.isArray(value)) {
    return value.some((item) => hasUnsafeKeys(item, depth + 1));
  }
  for (const [k, v] of Object.entries(value)) {
    if (k.startsWith('$') || k === '__proto__' || k === 'constructor' || k === 'prototype') {
      return true;
    }
    if (hasUnsafeKeys(v, depth + 1)) return true;
  }
  return false;
}

function readCleanString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function isValidSlipDataUrl(value: string): boolean {
  if (!value) return true;
  if (value.length > 2_800_000) return false;
  return /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(value);
}

function isValidHttpUrl(value: string): boolean {
  if (!value) return true;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function toPublicUser(user: StoredUser): PublicUser {
  const {passwordHash: _omit, ...rest} = user;
  void _omit;
  return rest;
}

function toCustomerTicket(ticket: RepairTicket): RepairTicket {
  return {
    ...ticket,
    technicianId: null,
    technicianName: null,
  };
}

function createInitialDatabase(): DatabaseSchema {
  const created = '2026-12-18T09:00:00.000Z';
  return {
    databaseName: 'eiei',
    ticketSequence: 0,
    users: [
      {
        id: 'usr_admin_eiei',
        username: 'eiei',
        email: 'admin@corefix.local',
        fullName: 'ผู้ดูแลระบบหลัก (eiei)',
        phone: '02-115-8890',
        address: 'สำนักงานใหญ่ eiei computer กรุงเทพมหานคร',
        role: 'admin',
        active: true,
        createdAt: created,
        updatedAt: created,
        passwordHash: SEED_HASH_ADMIN,
      },
    ],
    services: [
      {
        id: 'srv_diag',
        name: 'ตรวจเช็กอาการเสียและประเมินราคา',
        category: 'software',
        description: 'วิเคราะห์ปัญหาทั้งฮาร์ดแวร์และซอฟต์แวร์อย่างละเอียด แจ้งยอดก่อนดำเนินการซ่อม',
        price: 200,
        estimatedTime: '1–3 ชั่วโมง',
        active: true,
      },
      {
        id: 'srv_os',
        name: 'ลงระบบปฏิบัติการและไดรเวอร์ครบชุด',
        category: 'software',
        description: 'ติดตั้ง Windows / macOS / Linux พร้อมอัปเดตไดรเวอร์และตั้งค่าพื้นฐาน (ไม่รวมค่าลิขสิทธิ์)',
        price: 500,
        estimatedTime: '2–4 ชั่วโมง',
        active: true,
      },
      {
        id: 'srv_virus',
        name: 'กำจัดไวรัส มัลแวร์ และปรับความเร็วเครื่อง',
        category: 'software',
        description: 'สแกนลึก ลบซอฟต์แวร์ไม่พึงประสงค์ และปรับแต่งการทำงานให้เสถียร',
        price: 450,
        estimatedTime: '2–3 ชั่วโมง',
        active: true,
      },
      {
        id: 'srv_data',
        name: 'กู้ข้อมูลจากฮาร์ดดิสก์ / SSD',
        category: 'software',
        description: 'กู้ไฟล์เอกสารและรูปภาพจากไดรฟ์ที่อ่านไม่ได้หรือเผลอลบ (ราคาเริ่มต้น)',
        price: 1200,
        estimatedTime: '1–3 วันทำการ',
        active: true,
      },
      {
        id: 'srv_mobo',
        name: 'ซ่อมเมนบอร์ดและวงจรไฟฟ้า',
        category: 'hardware',
        description: 'ตรวจซ่อมอาการเปิดไม่ติด ไฟไม่เข้า ลัดวงจร หรือพอร์ตเชื่อมต่อเสียหาย',
        price: 1500,
        estimatedTime: '2–5 วันทำการ',
        active: true,
      },
      {
        id: 'srv_psu_gpu',
        name: 'ตรวจซ่อมและเปลี่ยนการ์ดจอ / พาวเวอร์ซัพพลาย',
        category: 'hardware',
        description: 'แก้ปัญหาภาพดับ จอฟ้า เครื่องรีสตาร์ทเอง (ไม่รวมราคาอะไหล่ใหม่)',
        price: 600,
        estimatedTime: '1–2 วันทำการ',
        active: true,
      },
      {
        id: 'srv_screen',
        name: 'เปลี่ยนหน้าจอโน้ตบุ๊ก (ค่าแรงพร้อมติดตั้ง)',
        category: 'laptop',
        description: 'แก้ไขจอแตก จอเป็นเส้น หรือภาพมืด ทดสอบความสว่างและสีหลังติดตั้ง',
        price: 800,
        estimatedTime: '1–2 วันทำการ',
        active: true,
      },
      {
        id: 'srv_battery',
        name: 'เปลี่ยนแบตเตอรี่และคีย์บอร์ดโน้ตบุ๊ก',
        category: 'laptop',
        description: 'แก้ปัญหาแบตเสื่อม บวม ชาร์จไม่เข้า หรือปุ่มกดค้าง (ค่าแรงไม่รวมอะไหล่)',
        price: 550,
        estimatedTime: '3–6 ชั่วโมง',
        active: true,
      },
      {
        id: 'srv_clean',
        name: 'ทำความสะอาดภายในและเปลี่ยนซิลิโคนระบายความร้อน',
        category: 'maintenance',
        description: 'เป่าฝุ่นพัดลม ฮีตซิงก์ และทาซิลิโคนเกรดสูงช่วยลดความร้อน CPU / GPU',
        price: 650,
        estimatedTime: '2–4 ชั่วโมง',
        active: true,
      },
      {
        id: 'srv_upgrade',
        name: 'อัปเกรดติดตั้ง SSD M.2 / แรม พร้อมย้ายข้อมูล',
        category: 'maintenance',
        description: 'ติดตั้งอุปกรณ์เพิ่มความเร็วและโคลนระบบปฏิบัติการเดิม (ไม่รวมราคาอะไหล่)',
        price: 400,
        estimatedTime: '1–2 ชั่วโมง',
        active: true,
      },
    ],
    repairs: [],
    payments: [],
    auditLogs: [
      {
        id: 'log_0001',
        timestamp: created,
        severity: 'info',
        actor: 'system',
        role: 'system',
        action: 'DB_INITIALIZED',
        detail: 'เริ่มต้นฐานข้อมูล eiei และเปิดใช้งานมาตรการตรวจสอบความปลอดภัย',
        ip: '127.0.0.1',
      },
    ],
    settings: {
      databaseName: 'eiei',
      siteName: 'eiei computer',
      contactPhone: '02-115-8890',
      contactEmail: 'support@corefix-service.th',
      shopAddress: '128 อาคารไอทีเซ็นเตอร์ ชั้น 2 ถนนรัชดาภิเษก เขตดินแดง กรุงเทพมหานคร 10400',
      openingHours: 'เปิดบริการทุกวัน 09:30 – 20:00 น.',
      bankAccount: {
        bankName: 'ธนาคารกสิกรไทย (KBank)',
        accountName: 'บริษัท คอร์ฟิกซ์ เซอร์วิส จำกัด',
        accountNumber: '142-8-90531-7',
        promptPayId: '0105568091234',
        branch: 'สาขารัชดาภิเษก',
      },
      registrationOpen: true,
      maintenanceMode: false,
      rateLimitEnabled: true,
      maxLoginAttempts: 5,
      lockoutSeconds: 60,
      blockedIps: [],
      githubRepoUrl: 'https://github.com/your-username/eiei-computer',
      githubPagesUrl: 'https://your-username.github.io/eiei-computer/',
    },
  };
}

function loadDatabase(): DatabaseSchema {
  try {
    if (fs.existsSync(DB_FILE)) {
      const raw = fs.readFileSync(DB_FILE, 'utf8');
      const parsed = JSON.parse(raw) as DatabaseSchema;
      if (parsed && Array.isArray(parsed.users) && Array.isArray(parsed.repairs)) {
        return parsed;
      }
    }
  } catch (err) {
    console.error('Failed to read existing eiei database, seeding fresh copy:', err);
  }
  const initial = createInitialDatabase();
  saveDatabase(initial);
  return initial;
}

function saveDatabase(db: DatabaseSchema): void {
  fs.mkdirSync(DATA_DIR, {recursive: true});
  const tmpFile = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpFile, DB_FILE);
}

const db: DatabaseSchema = loadDatabase();
const sessions = new Map<string, SessionRecord>();
const loginAttempts = new Map<string, LoginAttemptRecord>();

interface SseClient {
  id: string;
  res: Response;
  userId: string;
  role: UserRole;
}

const sseClients = new Set<SseClient>();

function writeSseEvent(client: SseClient, event: RealtimeEvent): void {
  try {
    client.res.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
  } catch {
    sseClients.delete(client);
  }
}

function emitRealtimeEvent(event: Omit<RealtimeEvent, 'at'>): void {
  const payload: RealtimeEvent = {...event, at: nowIso()};
  for (const client of sseClients) {
    // Scope member events strictly to the owning member (public service/settings updates go to everyone)
    if (client.role === 'member') {
      if (
        payload.type === 'service:updated' ||
        payload.type === 'settings:updated' ||
        (payload.memberId && payload.memberId === client.userId)
      ) {
        writeSseEvent(client, payload);
      }
      continue;
    }
    if (client.role === 'technician') {
      if (payload.type !== 'user:updated') {
        writeSseEvent(client, payload);
      }
      continue;
    }
    // Admin sees all events
    writeSseEvent(client, payload);
  }
}

setInterval(() => {
  for (const client of sseClients) {
    try {
      client.res.write(': ping\n\n');
    } catch {
      sseClients.delete(client);
    }
  }
}, 25000).unref();

function addAuditLog(
  severity: AuditSeverity,
  actor: string,
  role: UserRole | 'system' | 'anonymous',
  action: string,
  detail: string,
  ip: string,
): void {
  db.auditLogs.unshift({
    id: createId('log'),
    timestamp: nowIso(),
    severity,
    actor,
    role,
    action,
    detail,
    ip,
  });
  if (db.auditLogs.length > 500) {
    db.auditLogs.length = 500;
  }
  saveDatabase(db);
}

function getPublicConfig(): PublicConfig {
  return {
    siteName: db.settings.siteName,
    contactPhone: db.settings.contactPhone,
    contactEmail: db.settings.contactEmail,
    shopAddress: db.settings.shopAddress,
    openingHours: db.settings.openingHours,
    bankAccount: db.settings.bankAccount,
    registrationOpen: db.settings.registrationOpen,
    maintenanceMode: db.settings.maintenanceMode,
  };
}

function recalculateTicketTotal(ticket: RepairTicket): void {
  const base = ticket.selectedServices.reduce((sum, s) => sum + Math.max(0, Number(s.price) || 0), 0);
  const extra = ticket.extraCharges.reduce((sum, c) => sum + Math.max(0, Number(c.amount) || 0), 0);
  ticket.baseTotal = base;
  ticket.totalAmount = base + extra;
}

function pruneExpiredSessions(): void {
  const now = Date.now();
  for (const [tokenHash, session] of sessions.entries()) {
    if (new Date(session.expiresAt).getTime() <= now) {
      sessions.delete(tokenHash);
    }
  }
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  pruneExpiredSessions();
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({error: 'กรุณาเข้าสู่ระบบก่อนดำเนินการ'});
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({error: 'โทเคนยืนยันตัวตนไม่ถูกต้อง'});
    return;
  }
  const session = sessions.get(hashToken(token));
  if (!session) {
    res.status(401).json({error: 'เซสชันหมดอายุหรือไม่ถูกต้อง กรุณาเข้าสู่ระบบใหม่'});
    return;
  }
  const user = db.users.find((u) => u.id === session.userId);
  if (!user || !user.active) {
    sessions.delete(session.tokenHash);
    res.status(403).json({error: 'บัญชีผู้ใช้นี้ถูกระงับการใช้งาน'});
    return;
  }
  req.session = session;
  req.currentUser = user;
  next();
}

function requireRoles(...roles: UserRole[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    requireAuth(req, res, () => {
      if (!req.currentUser || !roles.includes(req.currentUser.role)) {
        res.status(403).json({error: 'คุณไม่มีสิทธิ์เข้าถึงส่วนนี้'});
        return;
      }
      next();
    });
  };
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);

  // Baseline security headers (omit X-Frame-Options to remain embeddable in preview iframe)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  app.use(express.json({limit: '4mb'}));

  // Block unsafe Mongo/prototype keys on all JSON payloads
  app.use('/api', (req, res, next) => {
    const ip = getClientIp(req);
    if (db.settings.blockedIps.includes(ip) && !req.path.startsWith('/auth/login')) {
      res.status(403).json({error: 'การเข้าถึงจาก IP ของคุณถูกจำกัดโดยผู้ดูแลระบบ'});
      return;
    }
    if (req.body && hasUnsafeKeys(req.body)) {
      addAuditLog('critical', 'anonymous', 'anonymous', 'UNSAFE_PAYLOAD_BLOCKED', `บล็อกคำขอที่มีคีย์ต้องห้ามที่ ${req.path}`, ip);
      res.status(400).json({error: 'รูปแบบข้อมูลไม่ถูกต้อง'});
      return;
    }
    next();
  });

  // ---------------- PUBLIC ROUTES ----------------

  app.get('/api/public/config', (_req, res) => {
    res.json(getPublicConfig());
  });

  app.get('/api/services', (_req, res) => {
    res.json(db.services.filter((s) => s.active));
  });

  // Authenticated Server-Sent Events stream for real-time cross-portal sync
  app.get('/api/events', requireAuth, (req: AuthedRequest, res) => {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const client: SseClient = {
      id: createId('sse'),
      res,
      userId: req.currentUser!.id,
      role: req.currentUser!.role,
    };
    sseClients.add(client);
    writeSseEvent(client, {type: 'connected', at: nowIso()});

    req.on('close', () => {
      sseClients.delete(client);
    });
  });

  // Privacy-safe public ticket lookup using exact ticketCode + last 4 digits of phone
  app.post('/api/repairs/track', (req, res) => {
    const ticketCode = readCleanString(req.body?.ticketCode, 32).toUpperCase();
    const phoneLast4 = readCleanString(req.body?.phoneLast4, 4).replace(/\D/g, '');
    if (!ticketCode || phoneLast4.length !== 4) {
      res.status(400).json({error: 'กรุณาระบุรหัสงานซ่อมและเลขท้ายเบอร์โทร 4 หลัก'});
      return;
    }
    const ticket = db.repairs.find((r) => r.ticketCode.toUpperCase() === ticketCode);
    const digits = ticket ? ticket.memberPhone.replace(/\D/g, '') : '';
    if (!ticket || !digits.endsWith(phoneLast4)) {
      res.status(404).json({error: 'ไม่พบข้อมูลรายการซ่อมที่ตรงกัน'});
      return;
    }
    res.json({
      ticketCode: ticket.ticketCode,
      deviceType: ticket.deviceType,
      deviceBrandModel: ticket.deviceBrandModel,
      status: ticket.status,
      statusNote: ticket.statusNote,
      paymentStatus: ticket.paymentStatus,
      totalAmount: ticket.totalAmount,
      deliveryMode: ticket.deliveryMode,
      createdAt: ticket.createdAt,
      updatedAt: ticket.updatedAt,
      selectedServices: ticket.selectedServices,
    });
  });

  // ---------------- AUTH ROUTES ----------------

  app.post('/api/auth/register', (req, res) => {
    const ip = getClientIp(req);
    if (!db.settings.registrationOpen) {
      res.status(403).json({error: 'ขณะนี้ปิดรับสมัครสมาชิกชั่วคราว'});
      return;
    }
    const fullName = readCleanString(req.body?.fullName, 120);
    const email = readCleanString(req.body?.email, 160).toLowerCase();
    const usernameInput = readCleanString(req.body?.username, 60).toLowerCase();
    const phone = readCleanString(req.body?.phone, 30);
    const address = readCleanString(req.body?.address, 400);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!fullName || !email || !phone || !address || password.length < 6) {
      res.status(400).json({error: 'กรุณากรอกข้อมูลให้ครบถ้วน และตั้งรหัสผ่านอย่างน้อย 6 ตัวอักษร'});
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({error: 'รูปแบบอีเมลไม่ถูกต้อง'});
      return;
    }
    const username = usernameInput || email.split('@')[0].replace(/[^a-z0-9._-]/g, '');
    if (!username || username.length < 3) {
      res.status(400).json({error: 'ชื่อผู้ใช้ต้องมีอย่างน้อย 3 ตัวอักษร'});
      return;
    }

    const exists = db.users.some(
      (u) => u.email.toLowerCase() === email || u.username.toLowerCase() === username,
    );
    if (exists) {
      res.status(409).json({error: 'อีเมลหรือชื่อผู้ใช้นี้ถูกใช้งานแล้ว'});
      return;
    }

    const ts = nowIso();
    const newUser: StoredUser = {
      id: createId('usr'),
      username,
      email,
      fullName,
      phone,
      address,
      role: 'member',
      active: true,
      createdAt: ts,
      updatedAt: ts,
      lastLoginAt: ts,
      passwordHash: hashPassword(password),
    };
    db.users.push(newUser);
    addAuditLog('info', newUser.username, 'member', 'MEMBER_REGISTERED', `สมัครสมาชิกใหม่ (${newUser.email})`, ip);

    const token = crypto.randomBytes(32).toString('hex');
    const tokenHash = hashToken(token);
    sessions.set(tokenHash, {
      id: createId('ses'),
      tokenHash,
      userId: newUser.id,
      username: newUser.username,
      displayName: newUser.fullName,
      role: newUser.role,
      ip,
      userAgent: readCleanString(req.headers['user-agent'], 180) || 'unknown',
      createdAt: ts,
      expiresAt: new Date(Date.now() + SESSION_TTL_MS).toISOString(),
    });

    emitRealtimeEvent({
      type: 'user:updated',
      source: 'member',
      actorName: newUser.fullName,
      summary: `สมาชิกใหม่สมัครเข้าสู่ระบบ: ${newUser.fullName}`,
    });
    res.status(201).json({token, user: toPublicUser(newUser)});
  });

  app.post('/api/auth/register-technician', (req, res) => {
    const ip = getClientIp(req);
    if (!db.settings.registrationOpen) {
      res.status(403).json({error: 'ขณะนี้ปิดรับสมัครสมาชิกชั่วคราว'});
      return;
    }
    const fullName = readCleanString(req.body?.fullName, 120);
    const username = readCleanString(req.body?.username, 60).toLowerCase().replace(/[^a-z0-9._-]/g, '');
    const email = readCleanString(req.body?.email, 160).toLowerCase();
    const phone = readCleanString(req.body?.phone, 30);
    const address = readCleanString(req.body?.address, 400);
    const specialty = readCleanString(req.body?.specialty, 200) || 'ซ่อมคอมพิวเตอร์ทั่วไป';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!fullName || !email || !phone || !address || username.length < 3 || password.length < 6) {
      res.status(400).json({error: 'กรุณากรอกข้อมูลให้ครบถ้วน ชื่อผู้ใช้ต้องมีอย่างน้อย 3 ตัวอักษร และรหัสผ่านอย่างน้อย 6 ตัวอักษร'});
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({error: 'รูปแบบอีเมลไม่ถูกต้อง'});
      return;
    }
    const exists = db.users.some(
      (u) => u.email.toLowerCase() === email || u.username.toLowerCase() === username,
    );
    if (exists) {
      res.status(409).json({error: 'ชื่อผู้ใช้หรืออีเมลนี้ถูกใช้งานแล้ว'});
      return;
    }

    const ts = nowIso();
    const newTech: StoredUser = {
      id: createId('usr_tech'),
      username,
      email,
      fullName,
      phone,
      address,
      role: 'technician',
      active: true,
      specialty,
      availability: 'available',
      createdAt: ts,
      updatedAt: ts,
      lastLoginAt: ts,
      passwordHash: hashPassword(password),
    };
    db.users.push(newTech);
    addAuditLog('info', newTech.username, 'technician', 'TECHNICIAN_REGISTERED', `สมัครบัญชีช่างซ่อมใหม่ (${newTech.email})`, ip);

    const token = crypto.randomBytes(32).toString('hex');
    const tokenHash = hashToken(token);
    sessions.set(tokenHash, {
      id: createId('ses'),
      tokenHash,
      userId: newTech.id,
      username: newTech.username,
      displayName: newTech.fullName,
      role: newTech.role,
      ip,
      userAgent: readCleanString(req.headers['user-agent'], 180) || 'unknown',
      createdAt: ts,
      expiresAt: new Date(Date.now() + SESSION_TTL_MS).toISOString(),
    });

    emitRealtimeEvent({
      type: 'user:updated',
      source: 'technician',
      actorName: newTech.fullName,
      summary: `ช่างซ่อมสมัครเข้าสู่ระบบใหม่: ${newTech.fullName}`,
    });
    res.status(201).json({token, user: toPublicUser(newTech)});
  });

  app.post('/api/auth/login', (req, res) => {
    const ip = getClientIp(req);
    const identifier = readCleanString(req.body?.identifier ?? req.body?.username ?? req.body?.email, 160).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const expectedRole = readCleanString(req.body?.role, 20) as UserRole | '';

    if (db.settings.blockedIps.includes(ip) && expectedRole !== 'admin') {
      res.status(403).json({error: 'การเข้าถึงจาก IP ของคุณถูกจำกัดโดยผู้ดูแลระบบ'});
      return;
    }

    if (!identifier || !password) {
      res.status(400).json({error: 'กรุณากรอกชื่อผู้ใช้และรหัสผ่าน'});
      return;
    }

    const attemptKey = `${ip}:${identifier}`;
    const now = Date.now();
    const attempt = loginAttempts.get(attemptKey);
    if (db.settings.rateLimitEnabled && attempt?.lockedUntil && attempt.lockedUntil > now) {
      const remainSec = Math.ceil((attempt.lockedUntil - now) / 1000);
      res.status(429).json({error: `พยายามเข้าสู่ระบบผิดเกินกำหนด กรุณารอ ${remainSec} วินาที`});
      return;
    }

    const user = db.users.find(
      (u) => u.username.toLowerCase() === identifier || u.email.toLowerCase() === identifier,
    );

    let passwordOk = false;
    if (user) {
      const envAdminUser = (process.env.ADMIN_USERNAME || '').trim().toLowerCase();
      const envAdminPass = process.env.ADMIN_PASSWORD || '';
      if (user.role === 'admin' && envAdminPass && (!envAdminUser || user.username.toLowerCase() === envAdminUser)) {
        passwordOk = safeStringEqual(password, envAdminPass);
      } else {
        passwordOk = verifyPassword(password, user.passwordHash);
      }
    }

    const roleMatches = !expectedRole || (user && user.role === expectedRole);

    if (!user || !passwordOk || !roleMatches) {
      const nextCount = (attempt && (!attempt.lockedUntil || attempt.lockedUntil <= now) ? attempt.count : 0) + 1;
      const shouldLock = db.settings.rateLimitEnabled && nextCount >= db.settings.maxLoginAttempts;
      loginAttempts.set(attemptKey, {
        count: nextCount,
        lockedUntil: shouldLock ? now + db.settings.lockoutSeconds * 1000 : null,
        lastAttemptAt: now,
      });
      addAuditLog(
        shouldLock ? 'critical' : 'warning',
        identifier,
        'anonymous',
        shouldLock ? 'LOGIN_LOCKED' : 'LOGIN_FAILED',
        shouldLock
          ? `ล็อกการเข้าสู่ระบบชั่วคราวหลังใส่รหัสผ่านผิด ${nextCount} ครั้ง (${expectedRole || 'any'})`
          : `เข้าสู่ระบบไม่สำเร็จ (${expectedRole || 'any'})`,
        ip,
      );
      res.status(401).json({error: 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง'});
      return;
    }

    if (!user.active) {
      addAuditLog('warning', user.username, user.role, 'LOGIN_SUSPENDED', 'พยายามเข้าสู่ระบบด้วยบัญชีที่ถูกระงับ', ip);
      res.status(403).json({error: 'บัญชีนี้ถูกระงับการใช้งาน กรุณาติดต่อศูนย์บริการ'});
      return;
    }

    loginAttempts.delete(attemptKey);
    const ts = nowIso();
    user.lastLoginAt = ts;
    saveDatabase(db);

    const token = crypto.randomBytes(32).toString('hex');
    const tokenHash = hashToken(token);
    sessions.set(tokenHash, {
      id: createId('ses'),
      tokenHash,
      userId: user.id,
      username: user.username,
      displayName: user.fullName,
      role: user.role,
      ip,
      userAgent: readCleanString(req.headers['user-agent'], 180) || 'unknown',
      createdAt: ts,
      expiresAt: new Date(now + SESSION_TTL_MS).toISOString(),
    });

    addAuditLog('info', user.username, user.role, 'LOGIN_SUCCESS', `เข้าสู่ระบบสำเร็จ (${user.role})`, ip);
    res.json({token, user: toPublicUser(user)});
  });

  app.post('/api/auth/logout', requireAuth, (req: AuthedRequest, res) => {
    if (req.session) {
      sessions.delete(req.session.tokenHash);
      addAuditLog('info', req.session.username, req.session.role, 'LOGOUT', 'ออกจากระบบเรียบร้อย', getClientIp(req));
    }
    res.json({ok: true});
  });

  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
    res.json({user: toPublicUser(req.currentUser!)});
  });

  app.patch('/api/profile', requireAuth, (req: AuthedRequest, res) => {
    const user = req.currentUser!;
    const fullName = readCleanString(req.body?.fullName, 120);
    const phone = readCleanString(req.body?.phone, 30);
    const address = readCleanString(req.body?.address, 400);
    const specialty = readCleanString(req.body?.specialty, 200);
    const availability = readCleanString(req.body?.availability, 20);

    if (fullName) user.fullName = fullName;
    if (phone) user.phone = phone;
    if (address) user.address = address;
    if (user.role === 'technician') {
      if (specialty) user.specialty = specialty;
      if (availability === 'available' || availability === 'busy' || availability === 'offline') {
        user.availability = availability;
      }
    }
    user.updatedAt = nowIso();
    saveDatabase(db);
    addAuditLog('info', user.username, user.role, 'PROFILE_UPDATED', 'อัปเดตข้อมูลส่วนตัวและที่อยู่', getClientIp(req));
    emitRealtimeEvent({
      type: 'user:updated',
      source: user.role,
      actorName: user.fullName,
      summary: `${user.fullName} อัปเดตข้อมูลส่วนตัวและที่อยู่`,
    });
    res.json({user: toPublicUser(user)});
  });

  // ---------------- MEMBER REPAIR & PAYMENT ROUTES ----------------

  app.get('/api/member/repairs', requireRoles('member'), (req: AuthedRequest, res) => {
    const list = db.repairs
      .filter((r) => r.memberId === req.currentUser!.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(toCustomerTicket);
    res.json(list);
  });

  app.post('/api/member/repairs', requireRoles('member'), (req: AuthedRequest, res) => {
    if (db.settings.maintenanceMode) {
      res.status(503).json({error: 'ระบบกำลังปิดปรับปรุงชั่วคราว กรุณาลองใหม่อีกครั้ง'});
      return;
    }
    const user = req.currentUser!;
    const deviceType = readCleanString(req.body?.deviceType, 80);
    const deviceBrandModel = readCleanString(req.body?.deviceBrandModel, 140);
    const issueDescription = readCleanString(req.body?.issueDescription, 1500);
    const deliveryMode: DeliveryMode = req.body?.deliveryMode === 'pickup' ? 'pickup' : 'dropoff';
    const address = readCleanString(req.body?.address, 400) || user.address;
    const phone = readCleanString(req.body?.phone, 30) || user.phone;
    const saveAddress = Boolean(req.body?.saveAddress);
    const serviceIds = Array.isArray(req.body?.serviceIds)
      ? req.body.serviceIds.filter((id: unknown): id is string => typeof id === 'string')
      : [];

    if (!deviceType || !deviceBrandModel || !issueDescription) {
      res.status(400).json({error: 'กรุณาระบุประเภทอุปกรณ์ รุ่น และรายละเอียดอาการเสีย'});
      return;
    }
    if (!address || !phone) {
      res.status(400).json({error: 'กรุณาระบุที่อยู่และเบอร์โทรศัพท์ติดต่อ'});
      return;
    }

    const selectedServices: RepairServiceSelection[] = [];
    for (const id of serviceIds) {
      const srv = db.services.find((s) => s.id === id && s.active);
      if (srv && !selectedServices.some((x) => x.serviceId === srv.id)) {
        selectedServices.push({serviceId: srv.id, name: srv.name, price: srv.price});
      }
    }
    if (selectedServices.length === 0) {
      const diag = db.services.find((s) => s.id === 'srv_diag');
      selectedServices.push({
        serviceId: diag?.id ?? 'srv_custom',
        name: diag?.name ?? 'ตรวจเช็กอาการเสียและประเมินราคา',
        price: diag?.price ?? 200,
      });
    }

    if (saveAddress) {
      user.address = address;
      user.phone = phone;
      user.updatedAt = nowIso();
    }

    db.ticketSequence += 1;
    const ticketCode = `CF-2026-${String(db.ticketSequence).padStart(4, '0')}`;
    const ts = nowIso();
    const ticket: RepairTicket = {
      id: createId('rep'),
      ticketCode,
      memberId: user.id,
      memberName: user.fullName,
      memberEmail: user.email,
      memberPhone: phone,
      address,
      deliveryMode,
      deviceType,
      deviceBrandModel,
      selectedServices,
      issueDescription,
      status: 'pending',
      statusNote: 'ได้รับคำขอแจ้งซ่อมเรียบร้อยแล้ว กำลังรอคิวตรวจสอบ',
      technicianId: null,
      technicianName: null,
      extraCharges: [],
      baseTotal: 0,
      totalAmount: 0,
      paymentStatus: 'unpaid',
      paymentMethod: null,
      createdAt: ts,
      updatedAt: ts,
    };
    recalculateTicketTotal(ticket);
    db.repairs.unshift(ticket);
    addAuditLog('info', user.username, 'member', 'REPAIR_CREATED', `สร้างรายการแจ้งซ่อม ${ticketCode}`, getClientIp(req));
    emitRealtimeEvent({
      type: 'repair:created',
      source: 'member',
      repairId: ticket.id,
      ticketCode: ticket.ticketCode,
      memberId: ticket.memberId,
      memberName: ticket.memberName,
      deviceBrandModel: ticket.deviceBrandModel,
      summary: `มีรายการแจ้งซ่อมใหม่จากเว็บสมาชิก: ${ticket.ticketCode} (${ticket.memberName}) · ${ticket.deviceBrandModel}`,
    });
    res.status(201).json(toCustomerTicket(ticket));
  });

  app.patch('/api/member/repairs/:id/address', requireRoles('member'), (req: AuthedRequest, res) => {
    const ticket = db.repairs.find((r) => r.id === req.params.id && r.memberId === req.currentUser!.id);
    if (!ticket) {
      res.status(404).json({error: 'ไม่พบรายการแจ้งซ่อม'});
      return;
    }
    if (ticket.status === 'delivered' || ticket.status === 'cancelled') {
      res.status(400).json({error: 'ไม่สามารถแก้ไขที่อยู่ของรายการที่เสร็จสิ้นหรือยกเลิกแล้ว'});
      return;
    }
    const address = readCleanString(req.body?.address, 400);
    const phone = readCleanString(req.body?.phone, 30);
    if (!address) {
      res.status(400).json({error: 'กรุณาระบุที่อยู่'});
      return;
    }
    ticket.address = address;
    if (phone) ticket.memberPhone = phone;
    ticket.updatedAt = nowIso();
    saveDatabase(db);
    addAuditLog('info', req.currentUser!.username, 'member', 'REPAIR_ADDRESS_UPDATED', `อัปเดตที่อยู่รายการ ${ticket.ticketCode}`, getClientIp(req));
    emitRealtimeEvent({
      type: 'repair:updated',
      source: 'member',
      repairId: ticket.id,
      ticketCode: ticket.ticketCode,
      memberId: ticket.memberId,
      memberName: ticket.memberName,
      summary: `สมาชิกแก้ไขที่อยู่รายการ ${ticket.ticketCode}`,
    });
    res.json(toCustomerTicket(ticket));
  });

  app.get('/api/member/payments', requireRoles('member'), (req: AuthedRequest, res) => {
    const list = db.payments
      .filter((p) => p.memberId === req.currentUser!.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    res.json(list);
  });

  app.post('/api/member/payments', requireRoles('member'), (req: AuthedRequest, res) => {
    const user = req.currentUser!;
    const repairId = readCleanString(req.body?.repairId, 60);
    const method: PaymentMethod = req.body?.method === 'bank_transfer' ? 'bank_transfer' : 'cod';
    const ticket = db.repairs.find((r) => r.id === repairId && r.memberId === user.id);
    if (!ticket) {
      res.status(404).json({error: 'ไม่พบรายการแจ้งซ่อม'});
      return;
    }
    if (ticket.paymentStatus === 'paid') {
      res.status(400).json({error: 'รายการนี้ชำระเงินเรียบร้อยแล้ว'});
      return;
    }

    const ts = nowIso();
    if (method === 'cod') {
      const codAddress = readCleanString(req.body?.codAddress, 400) || ticket.address;
      const codPhone = readCleanString(req.body?.codPhone, 30) || ticket.memberPhone;
      if (!codAddress || !codPhone) {
        res.status(400).json({error: 'กรุณาระบุที่อยู่และเบอร์โทรสำหรับเก็บเงินปลายทาง'});
        return;
      }
      const record: PaymentRecord = {
        id: createId('pay'),
        repairId: ticket.id,
        ticketCode: ticket.ticketCode,
        memberId: user.id,
        memberName: user.fullName,
        method: 'cod',
        amount: ticket.totalAmount,
        status: 'cod_pending',
        codAddress,
        codPhone,
        createdAt: ts,
        updatedAt: ts,
      };
      db.payments.unshift(record);
      ticket.paymentMethod = 'cod';
      ticket.paymentStatus = 'cod_pending';
      ticket.address = codAddress;
      ticket.memberPhone = codPhone;
      ticket.updatedAt = ts;
      addAuditLog('info', user.username, 'member', 'PAYMENT_COD_SELECTED', `เลือกชำระเงินปลายทาง ${ticket.ticketCode}`, getClientIp(req));
      emitRealtimeEvent({
        type: 'payment:created',
        source: 'member',
        repairId: ticket.id,
        ticketCode: ticket.ticketCode,
        memberId: ticket.memberId,
        memberName: ticket.memberName,
        summary: `สมาชิกเลือกเก็บเงินปลายทางรายการ ${ticket.ticketCode}`,
      });
      res.status(201).json({payment: record, ticket: toCustomerTicket(ticket)});
      return;
    }

    const transferDate = readCleanString(req.body?.transferDate, 60);
    const transferRef = readCleanString(req.body?.transferRef, 80);
    const slipDataUrl = typeof req.body?.slipDataUrl === 'string' ? req.body.slipDataUrl.trim() : '';
    if (!transferDate || !transferRef) {
      res.status(400).json({error: 'กรุณาระบุวันเวลาโอนเงินและเลขอ้างอิง'});
      return;
    }
    if (!isValidSlipDataUrl(slipDataUrl)) {
      res.status(400).json({error: 'ไฟล์สลิปต้องเป็นรูปภาพ PNG/JPG/WEBP ขนาดไม่เกิน 2 MB'});
      return;
    }

    const record: PaymentRecord = {
      id: createId('pay'),
      repairId: ticket.id,
      ticketCode: ticket.ticketCode,
      memberId: user.id,
      memberName: user.fullName,
      method: 'bank_transfer',
      amount: ticket.totalAmount,
      status: 'verifying',
      transferDate,
      transferRef,
      slipDataUrl: slipDataUrl || undefined,
      createdAt: ts,
      updatedAt: ts,
    };
    db.payments.unshift(record);
    ticket.paymentMethod = 'bank_transfer';
    ticket.paymentStatus = 'verifying';
    ticket.updatedAt = ts;
    addAuditLog('info', user.username, 'member', 'PAYMENT_TRANSFER_SUBMITTED', `แจ้งโอนเงิน ${ticket.ticketCode} (${ticket.totalAmount} บาท)`, getClientIp(req));
    emitRealtimeEvent({
      type: 'payment:created',
      source: 'member',
      repairId: ticket.id,
      ticketCode: ticket.ticketCode,
      memberId: ticket.memberId,
      memberName: ticket.memberName,
      summary: `สมาชิกแจ้งโอนเงินรายการ ${ticket.ticketCode} (${ticket.totalAmount} บาท)`,
    });
    res.status(201).json({payment: record, ticket: toCustomerTicket(ticket)});
  });

  // ---------------- TECHNICIAN ROUTES ----------------

  app.get('/api/technician/repairs', requireRoles('technician'), (_req, res) => {
    const list = [...db.repairs].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    res.json(list);
  });

  app.post('/api/technician/repairs/:id/claim', requireRoles('technician'), (req: AuthedRequest, res) => {
    const tech = req.currentUser!;
    const ticket = db.repairs.find((r) => r.id === req.params.id);
    if (!ticket) {
      res.status(404).json({error: 'ไม่พบรายการซ่อม'});
      return;
    }
    if (ticket.technicianId && ticket.technicianId !== tech.id) {
      res.status(409).json({error: 'งานซ่อมนี้มีช่างท่านอื่นรับดูแลแล้ว'});
      return;
    }
    ticket.technicianId = tech.id;
    ticket.technicianName = tech.fullName;
    if (ticket.status === 'pending') {
      ticket.status = 'diagnosing';
      ticket.statusNote = 'รับเรื่องเข้าสู่ขั้นตอนตรวจเช็กอาการแล้ว';
    }
    ticket.updatedAt = nowIso();
    saveDatabase(db);
    addAuditLog('info', tech.username, 'technician', 'REPAIR_CLAIMED', `ช่างรับงานซ่อม ${ticket.ticketCode}`, getClientIp(req));
    emitRealtimeEvent({
      type: 'repair:updated',
      source: 'technician',
      repairId: ticket.id,
      ticketCode: ticket.ticketCode,
      memberId: ticket.memberId,
      actorName: tech.fullName,
      summary: `รับงานซ่อม ${ticket.ticketCode} เข้าสู่ขั้นตอนตรวจเช็กแล้ว`,
    });
    res.json(ticket);
  });

  app.patch('/api/technician/repairs/:id', requireRoles('technician'), (req: AuthedRequest, res) => {
    const tech = req.currentUser!;
    const ticket = db.repairs.find((r) => r.id === req.params.id);
    if (!ticket) {
      res.status(404).json({error: 'ไม่พบรายการซ่อม'});
      return;
    }
    if (ticket.technicianId !== tech.id) {
      res.status(403).json({error: 'กรุณากดรับงานซ่อมนี้ก่อนทำการอัปเดต'});
      return;
    }

    const allowedStatuses: RepairStatus[] = ['diagnosing', 'repairing', 'completed', 'delivered'];
    const nextStatus = readCleanString(req.body?.status, 30) as RepairStatus;
    if (nextStatus && allowedStatuses.includes(nextStatus)) {
      ticket.status = nextStatus;
    }

    if (typeof req.body?.statusNote === 'string') {
      ticket.statusNote = readCleanString(req.body.statusNote, 1000);
    }

    if (typeof req.body?.address === 'string') {
      const nextAddress = readCleanString(req.body.address, 400);
      if (nextAddress) ticket.address = nextAddress;
    }

    if (Array.isArray(req.body?.extraCharges)) {
      const charges: ExtraCharge[] = [];
      for (const item of req.body.extraCharges) {
        if (item && typeof item === 'object') {
          const description = readCleanString((item as ExtraCharge).description, 160);
          const amount = Number((item as ExtraCharge).amount);
          if (description && Number.isFinite(amount) && amount >= 0 && amount <= 500_000) {
            charges.push({description, amount: Math.round(amount)});
          }
        }
      }
      ticket.extraCharges = charges;
      recalculateTicketTotal(ticket);
    }

    ticket.updatedAt = nowIso();
    saveDatabase(db);
    addAuditLog(
      'info',
      tech.username,
      'technician',
      'REPAIR_UPDATED',
      `อัปเดตงาน ${ticket.ticketCode} เป็นสถานะ ${ticket.status}`,
      getClientIp(req),
    );
    emitRealtimeEvent({
      type: 'repair:updated',
      source: 'technician',
      repairId: ticket.id,
      ticketCode: ticket.ticketCode,
      memberId: ticket.memberId,
      actorName: tech.fullName,
      summary: `อัปเดตสถานะงาน ${ticket.ticketCode}`,
    });
    res.json(ticket);
  });

  app.post('/api/technician/repairs/:id/confirm-cod', requireRoles('technician'), (req: AuthedRequest, res) => {
    const tech = req.currentUser!;
    const ticket = db.repairs.find((r) => r.id === req.params.id);
    if (!ticket) {
      res.status(404).json({error: 'ไม่พบรายการซ่อม'});
      return;
    }
    if (ticket.paymentMethod !== 'cod' || ticket.paymentStatus !== 'cod_pending') {
      res.status(400).json({error: 'รายการนี้ไม่ได้อยู่ในสถานะรอชำระปลายทาง'});
      return;
    }
    const ts = nowIso();
    ticket.paymentStatus = 'paid';
    ticket.updatedAt = ts;
    const pay = db.payments.find((p) => p.repairId === ticket.id && p.method === 'cod' && p.status === 'cod_pending');
    if (pay) {
      pay.status = 'paid';
      pay.reviewedBy = tech.username;
      pay.reviewNote = 'ยืนยันรับเงินสดปลายทางเรียบร้อย';
      pay.updatedAt = ts;
    }
    saveDatabase(db);
    addAuditLog('info', tech.username, 'technician', 'PAYMENT_COD_CONFIRMED', `ยืนยันรับเงินปลายทาง ${ticket.ticketCode}`, getClientIp(req));
    emitRealtimeEvent({
      type: 'payment:updated',
      source: 'technician',
      repairId: ticket.id,
      ticketCode: ticket.ticketCode,
      memberId: ticket.memberId,
      actorName: tech.fullName,
      summary: `ยืนยันรับเงินปลายทางรายการ ${ticket.ticketCode} แล้ว`,
    });
    res.json(ticket);
  });

  // ---------------- ADMIN ROUTES ----------------

  app.get('/api/admin/overview', requireRoles('admin'), (req: AuthedRequest, res) => {
    pruneExpiredSessions();
    const totalRevenue = db.payments
      .filter((p) => p.status === 'paid')
      .reduce((sum, p) => sum + p.amount, 0);
    const pendingVerifications = db.payments.filter((p) => p.status === 'verifying').length;
    const securityAlerts = db.auditLogs.filter((l) => l.severity !== 'info').length;
    const lockedCount = Array.from(loginAttempts.values()).filter(
      (a) => a.lockedUntil && a.lockedUntil > Date.now(),
    ).length;

    res.json({
      stats: {
        totalRepairs: db.repairs.length,
        pendingRepairs: db.repairs.filter((r) => r.status === 'pending').length,
        activeRepairs: db.repairs.filter((r) => r.status === 'diagnosing' || r.status === 'repairing').length,
        completedRepairs: db.repairs.filter((r) => r.status === 'completed' || r.status === 'delivered').length,
        totalMembers: db.users.filter((u) => u.role === 'member').length,
        totalTechnicians: db.users.filter((u) => u.role === 'technician').length,
        totalRevenue,
        pendingVerifications,
        securityAlerts,
        activeSessions: sessions.size,
        lockedAttempts: lockedCount,
        blockedIps: db.settings.blockedIps.length,
      },
      currentIp: getClientIp(req),
      recentRepairs: db.repairs.slice(0, 6),
      recentLogs: db.auditLogs.slice(0, 10),
    });
  });

  app.get('/api/admin/repairs', requireRoles('admin'), (_req, res) => {
    res.json([...db.repairs].sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
  });

  app.patch('/api/admin/repairs/:id', requireRoles('admin'), (req: AuthedRequest, res) => {
    const ticket = db.repairs.find((r) => r.id === req.params.id);
    if (!ticket) {
      res.status(404).json({error: 'ไม่พบรายการซ่อม'});
      return;
    }
    const validStatuses: RepairStatus[] = ['pending', 'diagnosing', 'repairing', 'completed', 'delivered', 'cancelled'];
    if (typeof req.body?.status === 'string' && validStatuses.includes(req.body.status as RepairStatus)) {
      ticket.status = req.body.status as RepairStatus;
    }
    if (typeof req.body?.statusNote === 'string') {
      ticket.statusNote = readCleanString(req.body.statusNote, 1000);
    }
    if (typeof req.body?.memberPhone === 'string') {
      const phone = readCleanString(req.body.memberPhone, 30);
      if (phone) ticket.memberPhone = phone;
    }
    if (typeof req.body?.address === 'string') {
      const addr = readCleanString(req.body.address, 400);
      if (addr) ticket.address = addr;
    }
    if (req.body?.deliveryMode === 'pickup' || req.body?.deliveryMode === 'dropoff') {
      ticket.deliveryMode = req.body.deliveryMode;
    }
    if (typeof req.body?.deviceType === 'string') {
      const dt = readCleanString(req.body.deviceType, 80);
      if (dt) ticket.deviceType = dt;
    }
    if (typeof req.body?.deviceBrandModel === 'string') {
      const model = readCleanString(req.body.deviceBrandModel, 140);
      if (model) ticket.deviceBrandModel = model;
    }
    if (typeof req.body?.issueDescription === 'string') {
      const desc = readCleanString(req.body.issueDescription, 1500);
      if (desc) ticket.issueDescription = desc;
    }
    const validPayStatuses: PaymentStatus[] = ['unpaid', 'cod_pending', 'verifying', 'paid', 'rejected'];
    if (typeof req.body?.paymentStatus === 'string' && validPayStatuses.includes(req.body.paymentStatus as PaymentStatus)) {
      ticket.paymentStatus = req.body.paymentStatus as PaymentStatus;
    }
    if (Array.isArray(req.body?.extraCharges)) {
      const charges: ExtraCharge[] = [];
      for (const item of req.body.extraCharges) {
        if (item && typeof item === 'object') {
          const description = readCleanString((item as ExtraCharge).description, 160);
          const amount = Number((item as ExtraCharge).amount);
          if (description && Number.isFinite(amount) && amount >= 0 && amount <= 500_000) {
            charges.push({description, amount: Math.round(amount)});
          }
        }
      }
      ticket.extraCharges = charges;
      recalculateTicketTotal(ticket);
    }
    if (req.body?.technicianId === null || req.body?.technicianId === '') {
      ticket.technicianId = null;
      ticket.technicianName = null;
    } else if (typeof req.body?.technicianId === 'string') {
      const tech = db.users.find((u) => u.id === req.body.technicianId && u.role === 'technician');
      if (tech) {
        ticket.technicianId = tech.id;
        ticket.technicianName = tech.fullName;
      }
    }
    ticket.updatedAt = nowIso();
    saveDatabase(db);
    addAuditLog('info', req.currentUser!.username, 'admin', 'ADMIN_REPAIR_UPDATED', `แก้ไขรายการซ่อม ${ticket.ticketCode}`, getClientIp(req));
    emitRealtimeEvent({
      type: 'repair:updated',
      source: 'admin',
      repairId: ticket.id,
      ticketCode: ticket.ticketCode,
      memberId: ticket.memberId,
      summary: `ผู้ดูแลระบบอัปเดตข้อมูลรายการ ${ticket.ticketCode}`,
    });
    res.json(ticket);
  });

  app.delete('/api/admin/repairs/:id', requireRoles('admin'), (req: AuthedRequest, res) => {
    const idx = db.repairs.findIndex((r) => r.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({error: 'ไม่พบรายการซ่อม'});
      return;
    }
    const [removed] = db.repairs.splice(idx, 1);
    saveDatabase(db);
    addAuditLog('warning', req.currentUser!.username, 'admin', 'ADMIN_REPAIR_DELETED', `ลบรายการซ่อม ${removed.ticketCode}`, getClientIp(req));
    emitRealtimeEvent({
      type: 'repair:deleted',
      source: 'admin',
      repairId: removed.id,
      ticketCode: removed.ticketCode,
      memberId: removed.memberId,
      summary: `ลบรายการซ่อม ${removed.ticketCode}`,
    });
    res.json({ok: true});
  });

  app.get('/api/admin/payments', requireRoles('admin'), (_req, res) => {
    res.json([...db.payments].sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
  });

  app.patch('/api/admin/payments/:id', requireRoles('admin'), (req: AuthedRequest, res) => {
    const payment = db.payments.find((p) => p.id === req.params.id);
    if (!payment) {
      res.status(404).json({error: 'ไม่พบรายการชำระเงิน'});
      return;
    }
    const decision = readCleanString(req.body?.status, 20) as PaymentStatus;
    if (decision !== 'paid' && decision !== 'rejected') {
      res.status(400).json({error: 'สถานะต้องเป็น paid หรือ rejected'});
      return;
    }
    const reviewNote = readCleanString(req.body?.reviewNote, 400);
    const ts = nowIso();
    payment.status = decision;
    payment.reviewNote = reviewNote || (decision === 'paid' ? 'อนุมัติยอดเงินเรียบร้อย' : 'ไม่พบยอดโอนหรือข้อมูลไม่ตรง');
    payment.reviewedBy = req.currentUser!.username;
    payment.updatedAt = ts;

    const ticket = db.repairs.find((r) => r.id === payment.repairId);
    if (ticket) {
      ticket.paymentStatus = decision;
      ticket.updatedAt = ts;
    }
    saveDatabase(db);
    addAuditLog(
      decision === 'paid' ? 'info' : 'warning',
      req.currentUser!.username,
      'admin',
      decision === 'paid' ? 'PAYMENT_APPROVED' : 'PAYMENT_REJECTED',
      `${decision === 'paid' ? 'อนุมัติ' : 'ปฏิเสธ'}การชำระเงิน ${payment.ticketCode}`,
      getClientIp(req),
    );
    emitRealtimeEvent({
      type: 'payment:updated',
      source: 'admin',
      repairId: payment.repairId,
      ticketCode: payment.ticketCode,
      memberId: payment.memberId,
      summary: `${decision === 'paid' ? 'อนุมัติ' : 'ปฏิเสธ'}การชำระเงิน ${payment.ticketCode}`,
    });
    res.json(payment);
  });

  app.get('/api/admin/users', requireRoles('admin'), (_req, res) => {
    res.json(db.users.map(toPublicUser));
  });

  app.post('/api/admin/technicians', requireRoles('admin'), (req: AuthedRequest, res) => {
    const username = readCleanString(req.body?.username, 60).toLowerCase();
    const email = readCleanString(req.body?.email, 160).toLowerCase() || `${username}@corefix.local`;
    const fullName = readCleanString(req.body?.fullName, 120);
    const phone = readCleanString(req.body?.phone, 30);
    const address = readCleanString(req.body?.address, 400);
    const specialty = readCleanString(req.body?.specialty, 200) || 'ซ่อมคอมพิวเตอร์ทั่วไป';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!username || username.length < 3 || !fullName || password.length < 6) {
      res.status(400).json({error: 'กรุณากรอกชื่อผู้ใช้ ชื่อ-นามสกุล และรหัสผ่านอย่างน้อย 6 ตัวอักษร'});
      return;
    }
    if (db.users.some((u) => u.username.toLowerCase() === username || u.email.toLowerCase() === email)) {
      res.status(409).json({error: 'ชื่อผู้ใช้หรืออีเมลนี้มีอยู่ในระบบแล้ว'});
      return;
    }
    const ts = nowIso();
    const tech: StoredUser = {
      id: createId('usr_tech'),
      username,
      email,
      fullName,
      phone,
      address,
      role: 'technician',
      active: true,
      specialty,
      availability: 'available',
      createdAt: ts,
      updatedAt: ts,
      passwordHash: hashPassword(password),
    };
    db.users.push(tech);
    saveDatabase(db);
    addAuditLog('info', req.currentUser!.username, 'admin', 'TECHNICIAN_CREATED', `เพิ่มบัญชีช่างซ่อม ${tech.username}`, getClientIp(req));
    emitRealtimeEvent({type: 'user:updated', source: 'admin', summary: `เพิ่มบัญชีช่างซ่อม ${tech.fullName}`});
    res.status(201).json(toPublicUser(tech));
  });

  app.patch('/api/admin/users/:id', requireRoles('admin'), (req: AuthedRequest, res) => {
    const user = db.users.find((u) => u.id === req.params.id);
    if (!user) {
      res.status(404).json({error: 'ไม่พบผู้ใช้'});
      return;
    }
    if (user.role === 'admin' && req.body?.active === false) {
      res.status(400).json({error: 'ไม่สามารถระงับบัญชีผู้ดูแลระบบหลักได้'});
      return;
    }
    if (typeof req.body?.active === 'boolean') {
      user.active = req.body.active;
      if (!user.active) {
        for (const [k, s] of sessions.entries()) {
          if (s.userId === user.id) sessions.delete(k);
        }
      }
    }
    if (typeof req.body?.fullName === 'string') user.fullName = readCleanString(req.body.fullName, 120) || user.fullName;
    if (typeof req.body?.phone === 'string') user.phone = readCleanString(req.body.phone, 30);
    if (typeof req.body?.address === 'string') user.address = readCleanString(req.body.address, 400);
    if (user.role === 'technician' && typeof req.body?.specialty === 'string') {
      user.specialty = readCleanString(req.body.specialty, 200);
    }
    if (typeof req.body?.newPassword === 'string' && req.body.newPassword.length >= 6) {
      user.passwordHash = hashPassword(req.body.newPassword);
    }
    user.updatedAt = nowIso();
    saveDatabase(db);
    addAuditLog('warning', req.currentUser!.username, 'admin', 'USER_UPDATED', `อัปเดตข้อมูลบัญชี ${user.username}`, getClientIp(req));
    emitRealtimeEvent({type: 'user:updated', source: 'admin', summary: `อัปเดตข้อมูลบัญชี ${user.username}`});
    res.json(toPublicUser(user));
  });

  app.get('/api/admin/services', requireRoles('admin'), (_req, res) => {
    res.json(db.services);
  });

  app.post('/api/admin/services', requireRoles('admin'), (req: AuthedRequest, res) => {
    const name = readCleanString(req.body?.name, 160);
    const category = readCleanString(req.body?.category, 30) as ServiceCategory;
    const description = readCleanString(req.body?.description, 400);
    const price = Number(req.body?.price);
    const estimatedTime = readCleanString(req.body?.estimatedTime, 80) || '1–2 วันทำการ';
    const validCategories: ServiceCategory[] = ['software', 'hardware', 'laptop', 'maintenance'];

    if (!name || !validCategories.includes(category) || !Number.isFinite(price) || price < 0) {
      res.status(400).json({error: 'กรุณากรอกข้อมูลบริการและราคาให้ถูกต้อง'});
      return;
    }
    const item: ServiceItem = {
      id: createId('srv'),
      name,
      category,
      description,
      price: Math.round(price),
      estimatedTime,
      active: true,
    };
    db.services.push(item);
    saveDatabase(db);
    addAuditLog('info', req.currentUser!.username, 'admin', 'SERVICE_CREATED', `เพิ่มรายการค่าบริการ ${item.name}`, getClientIp(req));
    emitRealtimeEvent({type: 'service:updated', source: 'admin', summary: `เพิ่มบริการ ${item.name}`});
    res.status(201).json(item);
  });

  app.patch('/api/admin/services/:id', requireRoles('admin'), (req: AuthedRequest, res) => {
    const item = db.services.find((s) => s.id === req.params.id);
    if (!item) {
      res.status(404).json({error: 'ไม่พบรายการบริการ'});
      return;
    }
    if (typeof req.body?.name === 'string') item.name = readCleanString(req.body.name, 160) || item.name;
    if (typeof req.body?.description === 'string') item.description = readCleanString(req.body.description, 400);
    if (typeof req.body?.estimatedTime === 'string') item.estimatedTime = readCleanString(req.body.estimatedTime, 80);
    if (req.body?.price !== undefined) {
      const price = Number(req.body.price);
      if (Number.isFinite(price) && price >= 0) item.price = Math.round(price);
    }
    if (typeof req.body?.active === 'boolean') item.active = req.body.active;
    saveDatabase(db);
    addAuditLog('info', req.currentUser!.username, 'admin', 'SERVICE_UPDATED', `แก้ไขบริการ ${item.name}`, getClientIp(req));
    emitRealtimeEvent({type: 'service:updated', source: 'admin', summary: `แก้ไขบริการ ${item.name}`});
    res.json(item);
  });

  app.delete('/api/admin/services/:id', requireRoles('admin'), (req: AuthedRequest, res) => {
    const idx = db.services.findIndex((s) => s.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({error: 'ไม่พบรายการบริการ'});
      return;
    }
    const [removed] = db.services.splice(idx, 1);
    saveDatabase(db);
    addAuditLog('warning', req.currentUser!.username, 'admin', 'SERVICE_DELETED', `ลบบริการ ${removed.name}`, getClientIp(req));
    emitRealtimeEvent({type: 'service:updated', source: 'admin', summary: `ลบบริการ ${removed.name}`});
    res.json({ok: true});
  });

  app.get('/api/admin/settings', requireRoles('admin'), (_req, res) => {
    res.json(db.settings);
  });

  app.patch('/api/admin/settings', requireRoles('admin'), (req: AuthedRequest, res) => {
    const body = req.body ?? {};
    if (typeof body.siteName === 'string') db.settings.siteName = readCleanString(body.siteName, 80) || 'eiei computer';
    if (typeof body.contactPhone === 'string') db.settings.contactPhone = readCleanString(body.contactPhone, 40);
    if (typeof body.contactEmail === 'string') db.settings.contactEmail = readCleanString(body.contactEmail, 160);
    if (typeof body.shopAddress === 'string') db.settings.shopAddress = readCleanString(body.shopAddress, 400);
    if (typeof body.openingHours === 'string') db.settings.openingHours = readCleanString(body.openingHours, 120);
    if (typeof body.registrationOpen === 'boolean') db.settings.registrationOpen = body.registrationOpen;
    if (typeof body.maintenanceMode === 'boolean') db.settings.maintenanceMode = body.maintenanceMode;
    if (typeof body.rateLimitEnabled === 'boolean') db.settings.rateLimitEnabled = body.rateLimitEnabled;

    if (typeof body.githubRepoUrl === 'string') {
      const url = readCleanString(body.githubRepoUrl, 300);
      if (!isValidHttpUrl(url)) {
        res.status(400).json({error: 'ลิงก์ GitHub ต้องขึ้นต้นด้วย https:// หรือ http://'});
        return;
      }
      db.settings.githubRepoUrl = url;
    }
    if (typeof body.githubPagesUrl === 'string') {
      const url = readCleanString(body.githubPagesUrl, 300);
      if (!isValidHttpUrl(url)) {
        res.status(400).json({error: 'ลิงก์ GitHub Pages ต้องขึ้นต้นด้วย https:// หรือ http://'});
        return;
      }
      db.settings.githubPagesUrl = url;
    }

    if (body.bankAccount && typeof body.bankAccount === 'object') {
      const ba = body.bankAccount;
      if (typeof ba.bankName === 'string') db.settings.bankAccount.bankName = readCleanString(ba.bankName, 120);
      if (typeof ba.accountName === 'string') db.settings.bankAccount.accountName = readCleanString(ba.accountName, 160);
      if (typeof ba.accountNumber === 'string') db.settings.bankAccount.accountNumber = readCleanString(ba.accountNumber, 60);
      if (typeof ba.promptPayId === 'string') db.settings.bankAccount.promptPayId = readCleanString(ba.promptPayId, 40);
      if (typeof ba.branch === 'string') db.settings.bankAccount.branch = readCleanString(ba.branch, 120);
    }

    saveDatabase(db);
    addAuditLog('info', req.currentUser!.username, 'admin', 'SETTINGS_UPDATED', 'อัปเดตการตั้งค่าระบบ/บัญชีธนาคาร/GitHub', getClientIp(req));
    emitRealtimeEvent({type: 'settings:updated', source: 'admin', summary: 'อัปเดตการตั้งค่าระบบ'});
    res.json(db.settings);
  });

  app.get('/api/admin/security', requireRoles('admin'), (req: AuthedRequest, res) => {
    pruneExpiredSessions();
    const activeSessions: ActiveSessionInfo[] = Array.from(sessions.values()).map((s) => ({
      id: s.id,
      userId: s.userId,
      username: s.username,
      displayName: s.displayName,
      role: s.role,
      ip: s.ip,
      userAgent: s.userAgent,
      createdAt: s.createdAt,
      expiresAt: s.expiresAt,
      isCurrent: s.id === req.session?.id,
    }));
    const lockedEntries = Array.from(loginAttempts.entries())
      .filter(([, rec]) => rec.lockedUntil && rec.lockedUntil > Date.now())
      .map(([key, rec]) => ({
        key,
        count: rec.count,
        lockedUntil: new Date(rec.lockedUntil!).toISOString(),
      }));

    res.json({
      auditLogs: db.auditLogs,
      activeSessions,
      lockedEntries,
      blockedIps: db.settings.blockedIps,
      currentIp: getClientIp(req),
      policies: {
        registrationOpen: db.settings.registrationOpen,
        maintenanceMode: db.settings.maintenanceMode,
        rateLimitEnabled: db.settings.rateLimitEnabled,
        maxLoginAttempts: db.settings.maxLoginAttempts,
        lockoutSeconds: db.settings.lockoutSeconds,
      },
    });
  });

  app.post('/api/admin/security/revoke-session', requireRoles('admin'), (req: AuthedRequest, res) => {
    const sessionId = readCleanString(req.body?.sessionId, 80);
    for (const [tokenHash, s] of sessions.entries()) {
      if (s.id === sessionId) {
        sessions.delete(tokenHash);
        addAuditLog('warning', req.currentUser!.username, 'admin', 'SESSION_REVOKED', `บังคับออกจากระบบเซสชันของ ${s.username}`, getClientIp(req));
        res.json({ok: true});
        return;
      }
    }
    res.status(404).json({error: 'ไม่พบเซสชันที่ระบุ'});
  });

  app.post('/api/admin/security/block-ip', requireRoles('admin'), (req: AuthedRequest, res) => {
    const targetIp = readCleanString(req.body?.ip, 64);
    const currentIp = getClientIp(req);
    if (!targetIp || targetIp === currentIp) {
      res.status(400).json({error: 'ไม่สามารถบล็อก IP ว่างหรือ IP ปัจจุบันของคุณเองได้'});
      return;
    }
    if (!db.settings.blockedIps.includes(targetIp)) {
      db.settings.blockedIps.push(targetIp);
      saveDatabase(db);
      addAuditLog('critical', req.currentUser!.username, 'admin', 'IP_BLOCKED', `เพิ่ม IP ${targetIp} ในรายการบล็อก`, currentIp);
    }
    res.json({blockedIps: db.settings.blockedIps});
  });

  app.post('/api/admin/security/unblock-ip', requireRoles('admin'), (req: AuthedRequest, res) => {
    const targetIp = readCleanString(req.body?.ip, 64);
    db.settings.blockedIps = db.settings.blockedIps.filter((ip) => ip !== targetIp);
    saveDatabase(db);
    addAuditLog('info', req.currentUser!.username, 'admin', 'IP_UNBLOCKED', `ปลดบล็อก IP ${targetIp}`, getClientIp(req));
    res.json({blockedIps: db.settings.blockedIps});
  });

  app.post('/api/admin/security/unlock-attempt', requireRoles('admin'), (req: AuthedRequest, res) => {
    const key = readCleanString(req.body?.key, 200);
    loginAttempts.delete(key);
    addAuditLog('info', req.currentUser!.username, 'admin', 'LOGIN_UNLOCKED', `ปลดล็อกการจำกัดการเข้าสู่ระบบสำหรับ ${key}`, getClientIp(req));
    res.json({ok: true});
  });

  app.post('/api/admin/security/change-password', requireRoles('admin'), (req: AuthedRequest, res) => {
    const admin = req.currentUser!;
    const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
    if (!verifyPassword(currentPassword, admin.passwordHash)) {
      res.status(400).json({error: 'รหัสผ่านปัจจุบันไม่ถูกต้อง'});
      return;
    }
    if (newPassword.length < 6) {
      res.status(400).json({error: 'รหัสผ่านใหม่ต้องมีอย่างน้อย 6 ตัวอักษร'});
      return;
    }
    admin.passwordHash = hashPassword(newPassword);
    admin.updatedAt = nowIso();
    saveDatabase(db);
    addAuditLog('warning', admin.username, 'admin', 'ADMIN_PASSWORD_CHANGED', 'เปลี่ยนรหัสผ่านผู้ดูแลระบบเรียบร้อย', getClientIp(req));
    res.json({ok: true});
  });

  app.get('/api/admin/database', requireRoles('admin'), (_req, res) => {
    const sanitizedPayments = db.payments.map(({slipDataUrl, ...rest}) => ({
      ...rest,
      hasSlip: Boolean(slipDataUrl),
    }));
    let appletProjectId = '';
    let appletDatabaseId = '';
    try {
      const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
      if (fs.existsSync(cfgPath)) {
        const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf-8')) as {
          projectId?: string;
          firestoreDatabaseId?: string;
        };
        appletProjectId = raw.projectId ?? '';
        appletDatabaseId = raw.firestoreDatabaseId ?? '';
      }
    } catch {
      // Ignore unreadable config file and fall back to env vars
    }
    const resolvedProjectId =
      (appletProjectId && appletProjectId !== 'remixed-project-id' ? appletProjectId : '') ||
      process.env.VITE_FIREBASE_PROJECT_ID ||
      '';
    const resolvedDbId =
      (appletDatabaseId && appletDatabaseId !== 'remixed-firestore-database-id' ? appletDatabaseId : '') ||
      process.env.VITE_FIREBASE_DATABASE_ID ||
      'eieil';
    res.json({
      databaseName: resolvedDbId,
      engine: `Firebase Firestore (${resolvedDbId}) + Express Sync Store`,
      firebaseConfigured: Boolean(resolvedProjectId && resolvedDbId),
      firebaseDatabaseId: resolvedDbId,
      collections: [
        {name: 'users', count: db.users.length, records: db.users.map(toPublicUser)},
        {name: 'repairs', count: db.repairs.length, records: db.repairs},
        {name: 'payments', count: sanitizedPayments.length, records: sanitizedPayments},
        {name: 'services', count: db.services.length, records: db.services},
        {name: 'settings', count: 1, records: [db.settings]},
        {name: 'auditLogs', count: db.auditLogs.length, records: db.auditLogs},
      ],
      exportedAt: nowIso(),
    });
  });

  // Fallback for unknown API routes
  app.use('/api', (_req, res) => {
    res.status(404).json({error: 'ไม่พบเส้นทาง API ที่ร้องขอ'});
  });

  // ---------------- FRONTEND MULTI-PAGE SERVING ----------------

  if (!IS_PROD) {
    const vite: ViteDevServer = await createViteServer({
      server: {middlewareMode: true},
      appType: 'custom',
    });

    app.use(vite.middlewares);

    const serveDevHtml = (htmlFile: string) => async (req: Request, res: Response, next: NextFunction) => {
      try {
        const filePath = path.resolve(__dirname, htmlFile);
        const raw = fs.readFileSync(filePath, 'utf8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, raw);
        res.status(200).set({'Content-Type': 'text/html; charset=utf-8'}).end(transformed);
      } catch (err) {
        vite.ssrFixStacktrace(err as Error);
        next(err);
      }
    };

    app.get(['/technician', '/technician/', '/technician.html'], serveDevHtml('technician.html'));
    app.get(['/admin', '/admin/', '/admin.html'], serveDevHtml('admin.html'));
    app.get('*', serveDevHtml('index.html'));
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir, {index: false}));
    app.get(['/technician', '/technician/', '/technician.html'], (_req, res) => {
      res.sendFile(path.join(distDir, 'technician.html'));
    });
    app.get(['/admin', '/admin/', '/admin.html'], (_req, res) => {
      res.sendFile(path.join(distDir, 'admin.html'));
    });
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`eiei computer server running on http://0.0.0.0:${PORT} (database: ${db.databaseName})`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
