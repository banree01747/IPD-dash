import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import type {
  EscalationLogEntry,
  EscalationTriggerType,
  WebhookConfigSummary,
} from '../src/types/ipd.ts';

interface StoredWebhookConfig {
  url: string;
  updatedAt: string;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const WEBHOOK_CONFIG_FILE = path.join(DATA_DIR, 'webhook-config.json');
const ESCALATION_LOG_FILE = path.join(DATA_DIR, 'escalation-logs.json');
const COOLDOWN_MS = 10 * 60 * 1000;

const FORBIDDEN_PAYLOAD_KEYS = new Set([
  'hn',
  'an',
  'rawhn',
  'rawan',
  'fname',
  'lname',
  'pname',
  'cid',
  'patientname',
  'fullname',
  'address',
  'phone',
  'mobile',
  'birthday',
  'doctorname',
  'inchargedoctor',
  'dchdoctor',
  'admdoctor',
  'rawdoctorcode',
  'doctorcode',
  'licenseno',
]);

function isDisallowedIp(ip: string): boolean {
  const normalized = ip.toLowerCase();
  if (normalized.startsWith('::ffff:')) {
    return isDisallowedIp(normalized.slice(7));
  }

  if (net.isIPv4(normalized)) {
    const parts = normalized.split('.').map((p) => Number(p));
    if (parts.length !== 4 || parts.some((p) => !Number.isInteger(p) || p < 0 || p > 255)) {
      return true;
    }
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true; // Link-local & cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // Multicast & reserved
    return false;
  }

  if (net.isIPv6(normalized)) {
    if (normalized === '::' || normalized === '::1') return true;
    if (normalized.startsWith('fe80:') || normalized.startsWith('fc') || normalized.startsWith('fd')) {
      return true;
    }
    if (normalized.startsWith('ff')) return true;
    return false;
  }

  return true;
}

export async function validateOutboundWebhookUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('รูปแบบ URL ของ Webhook ไม่ถูกต้อง');
  }

  if (parsed.protocol !== 'https:') {
    throw new Error('Webhook ต้องใช้โปรโตคอล HTTPS เท่านั้นเพื่อความปลอดภัย');
  }
  if (parsed.username || parsed.password) {
    throw new Error('ไม่อนุญาตให้ฝังรหัสผ่านใน URL ของ Webhook');
  }

  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    throw new Error('ไม่อนุญาตให้เชื่อมต่อ Webhook ไปยังโฮสต์ภายในหรือ Loopback');
  }

  if (net.isIP(host)) {
    if (isDisallowedIp(host)) {
      throw new Error('ไม่อนุญาตให้เชื่อมต่อ Webhook ไปยัง IP ภายในองค์กรหรือ Metadata IP');
    }
    return parsed;
  }

  try {
    const records = await dns.lookup(host, { all: true });
    if (!records || records.length === 0) {
      throw new Error('ไม่สามารถตรวจสอบ DNS ของปลายทาง Webhook ได้');
    }
    for (const rec of records) {
      if (isDisallowedIp(rec.address)) {
        throw new Error('ปลายทาง Webhook ชี้ไปยังเครือข่ายภายในต้องห้าม');
      }
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('Webhook')) {
      throw err;
    }
    throw new Error('ไม่สามารถยืนยันที่อยู่ปลายทางของ Webhook ได้');
  }

  return parsed;
}

function maskUrlHost(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    return `${u.protocol}//${u.host}/***`;
  } catch {
    return 'https://***';
  }
}

function containsForbiddenPii(node: unknown): boolean {
  if (Array.isArray(node)) {
    return node.some((item) => containsForbiddenPii(item));
  }
  if (node && typeof node === 'object') {
    for (const [key, val] of Object.entries(node)) {
      if (FORBIDDEN_PAYLOAD_KEYS.has(key.toLowerCase())) {
        return true;
      }
      if (containsForbiddenPii(val)) {
        return true;
      }
    }
  }
  return false;
}

class WebhookEscalationService {
  private adminConfiguredUrl: string | null = null;
  private adminSigningSecret: string | null = null;
  private logs: EscalationLogEntry[] = [];
  private dedupeLastSent = new Map<string, number>();
  private totalDelivered = 0;
  private totalFailed = 0;
  private lastTriggeredAt: string | null = null;

  constructor() {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    this.loadStoredConfig();
    this.loadEscalationLogs();
  }

  private loadStoredConfig(): void {
    try {
      if (fs.existsSync(WEBHOOK_CONFIG_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(WEBHOOK_CONFIG_FILE, 'utf8')) as StoredWebhookConfig;
        if (typeof parsed?.url === 'string' && parsed.url.startsWith('https://')) {
          this.adminConfiguredUrl = parsed.url;
        }
      }
    } catch {
      this.adminConfiguredUrl = null;
    }
  }

  private loadEscalationLogs(): void {
    try {
      if (fs.existsSync(ESCALATION_LOG_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(ESCALATION_LOG_FILE, 'utf8'));
        if (Array.isArray(parsed)) {
          this.logs = parsed.slice(0, 60);
        }
      }
    } catch {
      this.logs = [];
    }
  }

  private persistLogs(): void {
    try {
      fs.writeFileSync(ESCALATION_LOG_FILE, JSON.stringify(this.logs.slice(0, 60), null, 2), 'utf8');
    } catch {
      // Non-fatal
    }
  }

  private getActiveWebhook(): {
    url: string | null;
    source: WebhookConfigSummary['source'];
    secret: string | null;
  } {
    const envUrl = process.env.ALERT_WEBHOOK_URL?.trim();
    const envSecret = process.env.ALERT_WEBHOOK_SECRET?.trim() || null;
    if (envUrl && envUrl.length > 0) {
      return { url: envUrl, source: 'env', secret: envSecret };
    }
    if (this.adminConfiguredUrl) {
      return {
        url: this.adminConfiguredUrl,
        source: 'admin_config',
        secret: this.adminSigningSecret || envSecret,
      };
    }
    return { url: null, source: 'none', secret: envSecret };
  }

  getSummary(): WebhookConfigSummary {
    const active = this.getActiveWebhook();
    return {
      configured: Boolean(active.url),
      source: active.source,
      maskedDestination: active.url ? maskUrlHost(active.url) : null,
      hasSigningSecret: Boolean(active.secret),
      totalDelivered: this.totalDelivered,
      totalFailed: this.totalFailed,
      lastTriggeredAt: this.lastTriggeredAt,
    };
  }

  getLogs(): EscalationLogEntry[] {
    return [...this.logs];
  }

  async updateAdminWebhookConfig(rawUrl: string, signingSecret?: string): Promise<WebhookConfigSummary> {
    const trimmed = rawUrl.trim();
    if (trimmed.length === 0) {
      this.adminConfiguredUrl = null;
      this.adminSigningSecret = null;
      try {
        if (fs.existsSync(WEBHOOK_CONFIG_FILE)) {
          fs.unlinkSync(WEBHOOK_CONFIG_FILE);
        }
      } catch {
        // Ignore cleanup failure
      }
      return this.getSummary();
    }

    const validated = await validateOutboundWebhookUrl(trimmed);
    this.adminConfiguredUrl = validated.toString();
    if (typeof signingSecret === 'string' && signingSecret.trim().length > 0) {
      this.adminSigningSecret = signingSecret.trim();
    }
    const stored: StoredWebhookConfig = {
      url: this.adminConfiguredUrl,
      updatedAt: new Date().toISOString(),
    };
    fs.writeFileSync(WEBHOOK_CONFIG_FILE, JSON.stringify(stored, null, 2), { mode: 0o600 });
    return this.getSummary();
  }

  async triggerEscalation(params: {
    dedupeKey?: string;
    triggerType: EscalationTriggerType;
    severity: 'warning' | 'critical' | 'info';
    title: string;
    detail: string;
    metadata: Record<string, string | number | boolean | null>;
  }): Promise<EscalationLogEntry | null> {
    const nowMs = Date.now();
    if (params.dedupeKey) {
      const last = this.dedupeLastSent.get(params.dedupeKey);
      if (last && nowMs - last < COOLDOWN_MS) {
        return null;
      }
      this.dedupeLastSent.set(params.dedupeKey, nowMs);
    }

    const nowIso = new Date(nowMs).toISOString();
    const webhookPayload = {
      hospital: 'Don Phut Hospital (ร.พ.ดอนพุด)',
      zeroPiiEnforced: true,
      event: params.triggerType,
      severity: params.severity,
      title: params.title,
      detail: params.detail,
      timestamp: nowIso,
      metrics: params.metadata,
    };

    if (containsForbiddenPii(webhookPayload)) {
      throw new Error('ตรวจพบฟิลด์ PII ต้องห้ามในข้อมูล Webhook ยกเลิกการส่ง');
    }

    const active = this.getActiveWebhook();
    let channel: EscalationLogEntry['channel'] = 'in_app_escalation';
    let deliveryStatus: EscalationLogEntry['deliveryStatus'] = 'logged_in_app';
    let httpStatus: number | null = null;
    let extraDetail = '';

    if (active.url) {
      channel = 'webhook_https';
      try {
        const validated = await validateOutboundWebhookUrl(active.url);
        const body = JSON.stringify(webhookPayload);
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
          'User-Agent': 'DonPhut-IPD-Gateway/1.0',
          'X-PDPA-Zero-PII': 'enforced',
        };
        if (active.secret) {
          const sig = crypto
            .createHmac('sha256', active.secret)
            .update(body)
            .digest('hex');
          headers['X-DonPhut-Signature-256'] = `sha256=${sig}`;
        }

        const resp = await fetch(validated.toString(), {
          method: 'POST',
          headers,
          body,
          redirect: 'error',
          signal: AbortSignal.timeout(4000),
        });
        httpStatus = resp.status;
        if (resp.ok) {
          deliveryStatus = 'delivered';
          this.totalDelivered += 1;
        } else {
          deliveryStatus = 'failed';
          this.totalFailed += 1;
          extraDetail = ` (HTTP ${resp.status})`;
        }
      } catch (err) {
        deliveryStatus = 'failed';
        this.totalFailed += 1;
        extraDetail = ` (${err instanceof Error ? err.message : 'เชื่อมต่อ Webhook ไม่สำเร็จ'})`;
      }
    }

    this.lastTriggeredAt = nowIso;
    const entry: EscalationLogEntry = {
      id: `ESC-${nowMs.toString().slice(-6)}-${crypto.randomBytes(2).toString('hex')}`,
      timestamp: nowIso,
      triggerType: params.triggerType,
      severity: params.severity,
      title: params.title,
      detail: `${params.detail}${extraDetail}`,
      channel,
      deliveryStatus,
      httpStatus,
    };

    this.logs.unshift(entry);
    if (this.logs.length > 60) {
      this.logs = this.logs.slice(0, 60);
    }
    this.persistLogs();
    return entry;
  }
}

export const webhookService = new WebhookEscalationService();
