import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AdminAuditEntry,
  AdminAuthStatus,
  BackupRecordMeta,
  BedAlertEvent,
  BedTurnoverTask,
  ThresholdSettings,
  WardAdminConfig,
} from '../src/types/ipd.ts';
import { assertZeroPii, hosxpGateway } from './hosxpGateway.ts';

interface StoredAdminCredential {
  salt: string;
  hashHex: string;
  claimedAt: string;
}

export interface BackupFileDocument {
  backupId: string;
  createdAt: string;
  hospitalName: string;
  label: string;
  note: string;
  zeroPiiVerified: boolean;
  checksumSha256: string;
  state: {
    settings: ThresholdSettings;
    wardConfigs: WardAdminConfig[];
    turnoverTasks: BedTurnoverTask[];
    alertHistory: BedAlertEvent[];
  };
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const BACKUPS_DIR = path.resolve(process.cwd(), 'backups');
const CREDENTIAL_FILE = path.join(DATA_DIR, 'admin-auth.json');
const AUDIT_FILE = path.join(DATA_DIR, 'admin-audit.json');
const BACKUP_ID_REGEX = /^BKP-[0-9]{8}-[0-9]{6}-[a-f0-9]{4}$/;
const SESSION_TTL_MS = 8 * 60 * 60 * 1000;

function ensureDirs(): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(BACKUPS_DIR, { recursive: true });
}

function safeBackupPath(backupId: string): string {
  if (!BACKUP_ID_REGEX.test(backupId)) {
    throw new Error('รหัสไฟล์สำรองไม่ถูกต้อง');
  }
  const resolved = path.resolve(BACKUPS_DIR, `${backupId}.json`);
  if (!resolved.startsWith(BACKUPS_DIR + path.sep)) {
    throw new Error('เส้นทางไฟล์สำรองไม่ถูกต้อง');
  }
  return resolved;
}

function computeStateChecksum(state: BackupFileDocument['state']): string {
  return crypto.createHash('sha256').update(JSON.stringify(state)).digest('hex');
}

class AdminService {
  private sessionSecret: Buffer;
  private activeSessions = new Map<string, number>();
  private auditLogs: AdminAuditEntry[] = [];

  constructor() {
    ensureDirs();
    const envSecret = process.env.SESSION_SECRET?.trim();
    this.sessionSecret = envSecret
      ? crypto.createHash('sha256').update(envSecret).digest()
      : crypto.randomBytes(32);
    this.loadAuditLogs();
    this.ensureBaselineBackup();
  }

  private loadAuditLogs(): void {
    try {
      if (fs.existsSync(AUDIT_FILE)) {
        const raw = fs.readFileSync(AUDIT_FILE, 'utf8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          this.auditLogs = parsed.slice(0, 50);
        }
      }
    } catch {
      this.auditLogs = [];
    }
  }

  private appendAudit(actor: string, action: string, detail: string): void {
    const entry: AdminAuditEntry = {
      id: `AUD-${Date.now().toString().slice(-6)}-${crypto.randomBytes(2).toString('hex')}`,
      timestamp: new Date().toISOString(),
      actor,
      action,
      detail,
    };
    this.auditLogs.unshift(entry);
    if (this.auditLogs.length > 50) {
      this.auditLogs = this.auditLogs.slice(0, 50);
    }
    try {
      fs.writeFileSync(AUDIT_FILE, JSON.stringify(this.auditLogs, null, 2), 'utf8');
    } catch {
      // Non-fatal if disk write fails
    }
  }

  private ensureBaselineBackup(): void {
    try {
      const files = fs.readdirSync(BACKUPS_DIR).filter((f) => f.endsWith('.json'));
      if (files.length === 0) {
        this.createBackup(
          'Baseline Configuration (Don Phut Hospital)',
          'จุดสำรองตั้งต้นอัตโนมัติของโรงพยาบาลดอนพุด (Zero PII)',
          'System Bootstrap'
        );
      }
    } catch {
      // Ignore boot check error
    }
  }

  private readClaimedCredential(): StoredAdminCredential | null {
    try {
      if (!fs.existsSync(CREDENTIAL_FILE)) return null;
      const parsed = JSON.parse(fs.readFileSync(CREDENTIAL_FILE, 'utf8'));
      if (typeof parsed?.salt === 'string' && typeof parsed?.hashHex === 'string') {
        return parsed as StoredAdminCredential;
      }
      return null;
    } catch {
      return null;
    }
  }

  private isEnvPasscodeConfigured(): boolean {
    return Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0);
  }

  getAuthStatus(token: string | null): AdminAuthStatus {
    const envConfigured = this.isEnvPasscodeConfigured();
    const isClaimed = envConfigured || this.readClaimedCredential() !== null;
    const authenticated = this.verifyBearerToken(token);
    return { envConfigured, isClaimed, authenticated };
  }

  private issueToken(): string {
    const payload = {
      sub: 'hospital-admin',
      jti: crypto.randomBytes(16).toString('hex'),
      exp: Date.now() + SESSION_TTL_MS,
    };
    const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
    const sig = crypto
      .createHmac('sha256', this.sessionSecret)
      .update(encoded)
      .digest('base64url');
    this.activeSessions.set(payload.jti, payload.exp);
    return `${encoded}.${sig}`;
  }

  verifyBearerToken(token: string | null): boolean {
    if (!token) return false;
    const parts = token.split('.');
    if (parts.length !== 2) return false;
    const [encoded, providedSig] = parts;
    const expectedSig = crypto
      .createHmac('sha256', this.sessionSecret)
      .update(encoded)
      .digest('base64url');

    const a = Buffer.from(providedSig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return false;
    }

    try {
      const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
      const exp = Number(parsed?.exp);
      const jti = String(parsed?.jti ?? '');
      if (!Number.isFinite(exp) || Date.now() > exp) {
        this.activeSessions.delete(jti);
        return false;
      }
      const storedExp = this.activeSessions.get(jti);
      return Boolean(storedExp && storedExp >= Date.now());
    } catch {
      return false;
    }
  }

  revokeToken(token: string | null): void {
    if (!token) return;
    const parts = token.split('.');
    if (parts.length !== 2) return;
    try {
      const parsed = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
      if (typeof parsed?.jti === 'string') {
        this.activeSessions.delete(parsed.jti);
      }
      this.appendAudit('Hospital Admin', 'LOGOUT', 'ออกจากระบบผู้ดูแลระบบ');
    } catch {
      // Ignore malformed token on logout
    }
  }

  claimInitialAdmin(passcode: string): string {
    if (this.isEnvPasscodeConfigured()) {
      throw new Error('ระบบตั้งค่า ADMIN_PASSCODE ใน Environment Secrets แล้ว ไม่สามารถใช้ฟอร์มตั้งค่าเริ่มต้นได้');
    }
    if (this.readClaimedCredential() !== null) {
      throw new Error('บัญชีผู้ดูแลระบบถูกตั้งรหัสผ่านไว้แล้ว กรุณาเข้าสู่ระบบ');
    }
    if (typeof passcode !== 'string' || passcode.trim().length < 6) {
      throw new Error('รหัสผ่านผู้ดูแลระบบต้องมีความยาวอย่างน้อย 6 ตัวอักษร');
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const derived = crypto.scryptSync(passcode.trim(), salt, 64).toString('hex');
    const cred: StoredAdminCredential = {
      salt,
      hashHex: derived,
      claimedAt: new Date().toISOString(),
    };
    fs.writeFileSync(CREDENTIAL_FILE, JSON.stringify(cred, null, 2), { mode: 0o600 });
    this.appendAudit('Hospital Admin', 'ADMIN_CLAIM', 'ตั้งรหัสผ่านผู้ดูแลระบบครั้งแรกสำเร็จ');
    return this.issueToken();
  }

  login(passcode: string): string {
    if (typeof passcode !== 'string' || passcode.trim().length === 0) {
      throw new Error('กรุณากรอกรหัสผ่านผู้ดูแลระบบ');
    }

    const candidate = passcode.trim();
    const envPass = process.env.ADMIN_PASSCODE?.trim();

    if (envPass && envPass.length > 0) {
      const a = crypto.createHash('sha256').update(candidate).digest();
      const b = crypto.createHash('sha256').update(envPass).digest();
      if (!crypto.timingSafeEqual(a, b)) {
        throw new Error('รหัสผ่านผู้ดูแลระบบไม่ถูกต้อง');
      }
      this.appendAudit('Hospital Admin', 'LOGIN', 'เข้าสู่ระบบผู้ดูแลระบบ (ADMIN_PASSCODE)');
      return this.issueToken();
    }

    const claimed = this.readClaimedCredential();
    if (!claimed) {
      throw new Error('ยังไม่ได้ตั้งค่ารหัสผ่านผู้ดูแลระบบ กรุณาตั้งรหัสผ่านครั้งแรก');
    }

    const derivedBuf = crypto.scryptSync(candidate, claimed.salt, 64);
    const storedBuf = Buffer.from(claimed.hashHex, 'hex');
    if (derivedBuf.length !== storedBuf.length || !crypto.timingSafeEqual(derivedBuf, storedBuf)) {
      throw new Error('รหัสผ่านผู้ดูแลระบบไม่ถูกต้อง');
    }

    this.appendAudit('Hospital Admin', 'LOGIN', 'เข้าสู่ระบบผู้ดูแลระบบสำเร็จ');
    return this.issueToken();
  }

  getAuditLogs(): AdminAuditEntry[] {
    return [...this.auditLogs];
  }

  recordAction(actor: string, action: string, detail: string): void {
    this.appendAudit(actor, action, detail);
  }

  createBackup(label: string, note: string, actor = 'Hospital Admin'): BackupRecordMeta {
    ensureDirs();
    const now = new Date();
    const pad2 = (n: number) => String(n).padStart(2, '0');
    const datePart = `${now.getFullYear()}${pad2(now.getMonth() + 1)}${pad2(now.getDate())}`;
    const timePart = `${pad2(now.getHours())}${pad2(now.getMinutes())}${pad2(now.getSeconds())}`;
    const randPart = crypto.randomBytes(2).toString('hex');
    const backupId = `BKP-${datePart}-${timePart}-${randPart}`;

    const state = hosxpGateway.exportBackupState();
    const checksumSha256 = computeStateChecksum(state);

    const cleanLabel = (label || 'Manual IPD Backup').trim().slice(0, 80);
    const cleanNote = (note || '').trim().slice(0, 200);

    const doc: BackupFileDocument = {
      backupId,
      createdAt: now.toISOString(),
      hospitalName: hosxpGateway.getSystemSettings().hospitalName,
      label: cleanLabel,
      note: cleanNote,
      zeroPiiVerified: true,
      checksumSha256,
      state,
    };

    if (assertZeroPii(doc) > 0) {
      throw new Error('ตรวจพบข้อมูล PII ต้องห้ามระหว่างการสำรองข้อมูล');
    }

    const filePath = safeBackupPath(backupId);
    const serialized = JSON.stringify(doc, null, 2);
    fs.writeFileSync(filePath, serialized, 'utf8');

    this.appendAudit(actor, 'BACKUP_CREATE', `สำรองข้อมูล ${backupId} (${cleanLabel})`);

    return {
      backupId,
      createdAt: doc.createdAt,
      label: doc.label,
      note: doc.note,
      sizeBytes: Buffer.byteLength(serialized, 'utf8'),
      checksumSha256: doc.checksumSha256,
      zeroPiiVerified: true,
      wardCount: state.wardConfigs.length,
      turnoverCount: state.turnoverTasks.length,
    };
  }

  listBackups(): BackupRecordMeta[] {
    ensureDirs();
    const files = fs.readdirSync(BACKUPS_DIR).filter((f) => f.endsWith('.json'));
    const metas: BackupRecordMeta[] = [];

    for (const file of files) {
      const id = file.replace(/\.json$/, '');
      if (!BACKUP_ID_REGEX.test(id)) continue;
      try {
        const fullPath = safeBackupPath(id);
        const stat = fs.statSync(fullPath);
        const parsed = JSON.parse(fs.readFileSync(fullPath, 'utf8')) as BackupFileDocument;
        metas.push({
          backupId: parsed.backupId,
          createdAt: parsed.createdAt,
          label: parsed.label,
          note: parsed.note,
          sizeBytes: stat.size,
          checksumSha256: parsed.checksumSha256,
          zeroPiiVerified: Boolean(parsed.zeroPiiVerified),
          wardCount: parsed.state?.wardConfigs?.length ?? 0,
          turnoverCount: parsed.state?.turnoverTasks?.length ?? 0,
        });
      } catch {
        // Skip unreadable backup file
      }
    }

    return metas.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  }

  readBackupDocument(backupId: string): BackupFileDocument {
    const filePath = safeBackupPath(backupId);
    if (!fs.existsSync(filePath)) {
      throw new Error('ไม่พบไฟล์สำรองข้อมูลที่ระบุ');
    }
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as BackupFileDocument;
    if (!parsed?.state || !parsed.checksumSha256) {
      throw new Error('โครงสร้างไฟล์สำรองข้อมูลไม่สมบูรณ์');
    }
    const expected = computeStateChecksum(parsed.state);
    if (expected !== parsed.checksumSha256) {
      throw new Error('Checksum SHA-256 ของไฟล์สำรองไม่ตรงกัน ไฟล์อาจถูกแก้ไขหรือเสียหาย');
    }
    return parsed;
  }

  async restoreFromBackupId(backupId: string): Promise<void> {
    const doc = this.readBackupDocument(backupId);
    await hosxpGateway.restoreBackupState(doc.state);
    this.appendAudit('Hospital Admin', 'BACKUP_RESTORE', `กู้คืนระบบจาก ${backupId} (${doc.label})`);
  }

  async restoreFromUploadedDocument(rawDoc: unknown): Promise<void> {
    if (!rawDoc || typeof rawDoc !== 'object') {
      throw new Error('ไฟล์สำรองต้องเป็นรูปแบบ JSON ที่ถูกต้อง');
    }
    const doc = rawDoc as Partial<BackupFileDocument>;
    if (!doc.state || !doc.checksumSha256 || !doc.backupId) {
      throw new Error('ไฟล์สำรองขาดข้อมูล state หรือ checksumSha256');
    }
    if (assertZeroPii(doc) > 0) {
      throw new Error('ตรวจพบข้อมูลส่วนบุคคล (PII) ต้องห้ามในไฟล์ที่อัปโหลด');
    }
    const expected = computeStateChecksum(doc.state);
    if (expected !== doc.checksumSha256) {
      throw new Error('การตรวจสอบ SHA-256 Checksum ไม่ผ่าน ไฟล์อาจไม่สมบูรณ์');
    }
    await hosxpGateway.restoreBackupState(doc.state);
    this.appendAudit(
      'Hospital Admin',
      'BACKUP_RESTORE_UPLOAD',
      `กู้คืนระบบจากไฟล์อัปโหลด (${String(doc.backupId).slice(0, 32)})`
    );
  }

  deleteBackup(backupId: string): void {
    const filePath = safeBackupPath(backupId);
    if (!fs.existsSync(filePath)) {
      throw new Error('ไม่พบไฟล์สำรองที่ต้องการลบ');
    }
    fs.unlinkSync(filePath);
    this.appendAudit('Hospital Admin', 'BACKUP_DELETE', `ลบไฟล์สำรอง ${backupId}`);
  }
}

export const adminService = new AdminService();
