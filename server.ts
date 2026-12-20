import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { adminService } from './server/adminService.ts';
import { hosxpGateway } from './server/hosxpGateway.ts';
import { webhookService } from './server/webhookService.ts';
import type { TimeWindow } from './src/types/ipd.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || '3000');

function parseTimeWindow(raw: unknown): TimeWindow {
  if (raw === '7d' || raw === '30d' || raw === 'realtime') {
    return raw;
  }
  return 'realtime';
}

function parseDoctorToken(raw: unknown): string {
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (/^MD-[0-9]{4}$/.test(trimmed)) {
      return trimmed;
    }
  }
  return 'ALL';
}

function extractBearerToken(req: express.Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return token.length > 0 ? token : null;
}

function requireAdminAuth(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
): void {
  const token = extractBearerToken(req);
  if (!adminService.verifyBearerToken(token)) {
    res.status(401).json({ error: 'กรุณาเข้าสู่ระบบผู้ดูแลระบบก่อนดำเนินการ' });
    return;
  }
  next();
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  // Zero-PII header enforcement on all IPD API routes
  app.use('/api/ipd', (_req, res, next) => {
    res.setHeader('X-PDPA-Zero-PII', 'enforced');
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  app.get('/api/ipd/overview', async (req, res) => {
    try {
      const windowParam = parseTimeWindow(req.query.window);
      const doctorToken = parseDoctorToken(req.query.doctorToken);
      const snapshot = await hosxpGateway.getSnapshot(windowParam, doctorToken);
      res.json(snapshot);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'ไม่สามารถดึงข้อมูลผู้ป่วยในได้';
      res.status(500).json({ error: message });
    }
  });

  app.get('/api/ipd/stream', async (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const windowParam = parseTimeWindow(req.query.window);
    const doctorToken = parseDoctorToken(req.query.doctorToken);

    const sendSnapshot = (payload: unknown) => {
      res.write(`event: snapshot\ndata: ${JSON.stringify(payload)}\n\n`);
    };

    try {
      const initial = await hosxpGateway.getSnapshot(windowParam, doctorToken);
      sendSnapshot(initial);
    } catch {
      // Ignore initial stream error; keepalive handles retry
    }

    const unsubscribe = hosxpGateway.subscribe(async (snapshot) => {
      if (doctorToken === 'ALL' && windowParam === 'realtime') {
        sendSnapshot(snapshot);
        return;
      }
      try {
        const scoped = await hosxpGateway.getSnapshot(windowParam, doctorToken);
        sendSnapshot(scoped);
      } catch {
        // Ignore transient scoped refresh failure
      }
    });

    const heartbeat = setInterval(async () => {
      try {
        const fresh = await hosxpGateway.getSnapshot(windowParam, doctorToken);
        sendSnapshot(fresh);
      } catch {
        res.write(': heartbeat\n\n');
      }
    }, 10000);

    req.on('close', () => {
      clearInterval(heartbeat);
      unsubscribe();
      res.end();
    });
  });

  app.post('/api/ipd/simulate/admit', async (req, res) => {
    try {
      const wardCode = typeof req.body?.wardCode === 'string' ? req.body.wardCode.trim() : '01';
      const isReadmission = Boolean(req.body?.isReadmission);
      const snapshot = await hosxpGateway.simulateAdmit(wardCode, isReadmission);
      res.json(snapshot);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'ไม่สามารถจำลองการรับผู้ป่วยเข้าได้';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/ipd/simulate/discharge', async (req, res) => {
    try {
      const wardCode = typeof req.body?.wardCode === 'string' ? req.body.wardCode.trim() : '01';
      const snapshot = await hosxpGateway.simulateDischarge(wardCode);
      res.json(snapshot);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'ไม่สามารถจำลองการจำหน่ายผู้ป่วยได้';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/ipd/settings', async (req, res) => {
    try {
      const snapshot = await hosxpGateway.updateSettings({
        warningOccupancyPct: req.body?.warningOccupancyPct,
        criticalOccupancyPct: req.body?.criticalOccupancyPct,
        longStayThresholdDays: req.body?.longStayThresholdDays,
        maxWorkloadPct: req.body?.maxWorkloadPct,
      });
      res.json(snapshot);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'ค่าเกณฑ์ไม่ถูกต้อง';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/ipd/alerts/acknowledge', async (req, res) => {
    try {
      const alertId = typeof req.body?.alertId === 'string' ? req.body.alertId.trim() : '';
      if (!alertId) {
        res.status(400).json({ error: 'ระบุรหัสการแจ้งเตือนไม่ถูกต้อง' });
        return;
      }
      const snapshot = await hosxpGateway.acknowledgeAlert(alertId);
      res.json(snapshot);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'ไม่สามารถรับทราบการแจ้งเตือนได้';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/ipd/housekeeping/action', async (req, res) => {
    try {
      const taskId = typeof req.body?.taskId === 'string' ? req.body.taskId.trim() : '';
      const action = req.body?.action;
      if (!taskId || (action !== 'start_clean' && action !== 'complete_clean' && action !== 'renotify')) {
        res.status(400).json({ error: 'คำสั่งจัดการงานทำความสะอาดเตียงไม่ถูกต้อง' });
        return;
      }
      const snapshot = await hosxpGateway.handleHousekeepingAction(taskId, action);
      res.json(snapshot);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'ไม่สามารถอัปเดตสถานะทำความสะอาดเตียงได้';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/ipd/er-queue/create', async (req, res) => {
    try {
      const snapshot = await hosxpGateway.createErRequest({
        triageLevel: req.body?.triageLevel,
        targetWardCode: typeof req.body?.targetWardCode === 'string' ? req.body.targetWardCode.trim() : undefined,
        acuityLevel: req.body?.acuityLevel,
        diagnosticGroup:
          typeof req.body?.diagnosticGroup === 'string' ? req.body.diagnosticGroup : undefined,
      });
      res.json(snapshot);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'ไม่สามารถเพิ่มคิวขอเตียงจาก ER ได้';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/ipd/er-queue/action', async (req, res) => {
    try {
      const requestId = typeof req.body?.requestId === 'string' ? req.body.requestId.trim() : '';
      const action = req.body?.action;
      if (!requestId || (action !== 'assign_bed' && action !== 'refer_out')) {
        res.status(400).json({ error: 'คำสั่งจัดการคิว ER ไม่ถูกต้อง' });
        return;
      }
      const snapshot = await hosxpGateway.handleErRequestAction(requestId, {
        action,
        wardCode: typeof req.body?.wardCode === 'string' ? req.body.wardCode.trim() : undefined,
        destinationHospital:
          typeof req.body?.destinationHospital === 'string' ? req.body.destinationHospital : undefined,
        reason: typeof req.body?.reason === 'string' ? req.body.reason : undefined,
      });
      res.json(snapshot);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'ไม่สามารถดำเนินการคิว ER ได้';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/ipd/referrals/action', async (req, res) => {
    try {
      const referralId = typeof req.body?.referralId === 'string' ? req.body.referralId.trim() : '';
      const status = req.body?.status;
      if (!referralId || (status !== 'in_transit' && status !== 'completed')) {
        res.status(400).json({ error: 'คำสั่งอัปเดตสถานะส่งต่อไม่ถูกต้อง' });
        return;
      }
      const snapshot = await hosxpGateway.handleReferralAction(referralId, status);
      res.json(snapshot);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'ไม่สามารถอัปเดตสถานะส่งต่อได้';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/ipd/alerts/escalate', async (req, res) => {
    try {
      const note = typeof req.body?.note === 'string' ? req.body.note : undefined;
      const snapshot = await hosxpGateway.triggerManualEscalation(note);
      res.json(snapshot);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'ไม่สามารถส่งแจ้งเตือนยกระดับได้';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/ipd/reset', async (_req, res) => {
    try {
      const snapshot = await hosxpGateway.resetDemoScenario();
      res.json(snapshot);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'ไม่สามารถรีเซ็ตข้อมูลจำลองได้';
      res.status(500).json({ error: message });
    }
  });

  app.get('/api/ipd/export-csv', async (req, res) => {
    try {
      const windowParam = parseTimeWindow(req.query.window);
      const doctorToken = parseDoctorToken(req.query.doctorToken);
      const snapshot = await hosxpGateway.getSnapshot(windowParam, doctorToken);

      const escapeCsv = (val: string | number | boolean | null): string => {
        const str = val === null ? '' : String(val);
        const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
        return `"${safe.replace(/"/g, '""')}"`;
      };

      const header = [
        'WardCode',
        'WardName',
        'BedCode',
        'IsSurgeBed',
        'AnonymousPatientToken',
        'AnonymousAdmissionToken',
        'AnonymousDoctorToken',
        'DoctorSpecialty',
        'LOS_Days',
        'AcuityLevel',
        'IsReadmission28d',
        'ExpectedDischargeToday',
        'DiagnosticGroup',
      ].join(',');

      const lines = [header];
      for (const ward of snapshot.wards) {
        for (const bed of ward.beds) {
          if (!bed.occupied) continue;
          lines.push(
            [
              escapeCsv(ward.wardCode),
              escapeCsv(ward.wardShortName),
              escapeCsv(bed.bedCode),
              escapeCsv(bed.isSurgeBed ? 'YES' : 'NO'),
              escapeCsv(bed.anonymousPatientToken),
              escapeCsv(bed.anonymousAdmissionToken),
              escapeCsv(bed.anonymousDoctorToken),
              escapeCsv(bed.doctorSpecialty),
              escapeCsv(bed.losDays),
              escapeCsv(bed.acuityLevel),
              escapeCsv(bed.isReadmission28d ? 'YES' : 'NO'),
              escapeCsv(bed.expectedDischargeToday ? 'YES' : 'NO'),
              escapeCsv(bed.diagnosticGroup),
            ].join(',')
          );
        }
      }

      const csvContent = `\uFEFF${lines.join('\n')}`;
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="donphut_ipd_zeropii_${snapshot.generatedAt.slice(0, 10)}.csv"`
      );
      res.send(csvContent);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'ไม่สามารถส่งออก CSV ได้';
      res.status(500).json({ error: message });
    }
  });

  // ============================================================================
  // Admin Authentication, Ward Management & Zero-PII Backup/Restore Routes
  // ============================================================================
  app.use('/api/admin', (_req, res, next) => {
    res.setHeader('X-PDPA-Zero-PII', 'enforced');
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  app.get('/api/admin/status', (req, res) => {
    const token = extractBearerToken(req);
    res.json(adminService.getAuthStatus(token));
  });

  app.post('/api/admin/setup', (req, res) => {
    try {
      const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';
      const token = adminService.claimInitialAdmin(passcode);
      res.json({
        token,
        authStatus: adminService.getAuthStatus(token),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'ไม่สามารถตั้งค่าผู้ดูแลระบบได้';
      res.status(403).json({ error: message });
    }
  });

  app.post('/api/admin/login', (req, res) => {
    try {
      const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';
      const token = adminService.login(passcode);
      res.json({
        token,
        authStatus: adminService.getAuthStatus(token),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'เข้าสู่ระบบไม่สำเร็จ';
      res.status(401).json({ error: message });
    }
  });

  app.post('/api/admin/logout', (req, res) => {
    const token = extractBearerToken(req);
    adminService.revokeToken(token);
    res.json({ ok: true });
  });

  app.get('/api/admin/overview', requireAdminAuth, (req, res) => {
    const token = extractBearerToken(req);
    res.json({
      authStatus: adminService.getAuthStatus(token),
      hosxpConfig: hosxpGateway.getHosxpAdminConfig(),
      systemSettings: hosxpGateway.getSystemSettings(),
      wardConfigs: hosxpGateway.getWardConfigs(),
      settings: hosxpGateway.getSettings(),
      webhookStatus: webhookService.getSummary(),
      backups: adminService.listBackups(),
      auditLogs: adminService.getAuditLogs(),
    });
  });

  app.post('/api/admin/hosxp/config', requireAdminAuth, async (req, res) => {
    try {
      const hosxpConfig = await hosxpGateway.updateHosxpConfig({
        mode: req.body?.mode,
        host: typeof req.body?.host === 'string' ? req.body.host : '',
        port: Number(req.body?.port),
        database: typeof req.body?.database === 'string' ? req.body.database : 'hos',
        user: typeof req.body?.user === 'string' ? req.body.user : '',
        password: typeof req.body?.password === 'string' ? req.body.password : undefined,
        clearPassword: Boolean(req.body?.clearPassword),
        sslEnabled: Boolean(req.body?.sslEnabled),
        syncIntervalSeconds: Number(req.body?.syncIntervalSeconds),
        queryTimeoutMs: Number(req.body?.queryTimeoutMs),
      });
      adminService.recordAction(
        'Hospital Admin',
        'HOSXP_CONFIG_UPDATE',
        `ตั้งค่าเชื่อมต่อ HOSxP โหมด ${hosxpConfig.mode} (${hosxpConfig.host || 'Simulator'}:${hosxpConfig.port}/${hosxpConfig.database}, ซิงค์ทุก ${hosxpConfig.syncIntervalSeconds} วินาที)`
      );
      const snapshot = await hosxpGateway.getSnapshot('realtime');
      res.json({
        hosxpConfig,
        auditLogs: adminService.getAuditLogs(),
        snapshot,
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'ไม่สามารถบันทึกการตั้งค่าการเชื่อมต่อ HOSxP ได้';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/admin/hosxp/test', requireAdminAuth, async (req, res) => {
    try {
      const hosxpConfig = await hosxpGateway.testHosxpConnection({
        host: typeof req.body?.host === 'string' ? req.body.host : undefined,
        port: req.body?.port !== undefined ? Number(req.body.port) : undefined,
        database: typeof req.body?.database === 'string' ? req.body.database : undefined,
        user: typeof req.body?.user === 'string' ? req.body.user : undefined,
        password: typeof req.body?.password === 'string' ? req.body.password : undefined,
        sslEnabled:
          typeof req.body?.sslEnabled === 'boolean' ? req.body.sslEnabled : undefined,
        queryTimeoutMs:
          req.body?.queryTimeoutMs !== undefined ? Number(req.body.queryTimeoutMs) : undefined,
      });
      adminService.recordAction(
        'Hospital Admin',
        'HOSXP_CONNECTION_TEST',
        `ทดสอบเชื่อมต่อ HOSxP: ${hosxpConfig.lastTestStatus} (${hosxpConfig.lastTestMessage ?? ''})`
      );
      const snapshot = await hosxpGateway.getSnapshot('realtime');
      res.json({
        hosxpConfig,
        auditLogs: adminService.getAuditLogs(),
        snapshot,
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'ไม่สามารถทดสอบการเชื่อมต่อ HOSxP ได้';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/admin/settings', requireAdminAuth, async (req, res) => {
    try {
      const updated = await hosxpGateway.updateSystemAndThresholdSettings({
        hospitalName: req.body?.hospitalName,
        hospitalCode: req.body?.hospitalCode,
        standardCleanSlaMinutes: req.body?.standardCleanSlaMinutes,
        isolationCleanSlaMinutes: req.body?.isolationCleanSlaMinutes,
        erResuscitationSlaMinutes: req.body?.erResuscitationSlaMinutes,
        erEmergentSlaMinutes: req.body?.erEmergentSlaMinutes,
        erUrgentSlaMinutes: req.body?.erUrgentSlaMinutes,
        defaultTimeWindow: req.body?.defaultTimeWindow,
        enableAutoWebhookEscalation: req.body?.enableAutoWebhookEscalation,
        warningOccupancyPct: req.body?.warningOccupancyPct,
        criticalOccupancyPct: req.body?.criticalOccupancyPct,
        longStayThresholdDays: req.body?.longStayThresholdDays,
        maxWorkloadPct: req.body?.maxWorkloadPct,
      });
      adminService.recordAction(
        'Hospital Admin',
        'SYSTEM_SETTINGS_UPDATE',
        `บันทึกการตั้งค่าระบบ (${updated.systemSettings.hospitalName}, เกณฑ์เตียง ${updated.settings.warningOccupancyPct}%/${updated.settings.criticalOccupancyPct}%, SLA แม่บ้าน ${updated.systemSettings.standardCleanSlaMinutes}/${updated.systemSettings.isolationCleanSlaMinutes} น.)`
      );
      const snapshot = await hosxpGateway.getSnapshot('realtime');
      res.json({
        systemSettings: updated.systemSettings,
        settings: updated.settings,
        auditLogs: adminService.getAuditLogs(),
        snapshot,
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'ไม่สามารถบันทึกการตั้งค่าระบบได้';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/admin/webhook', requireAdminAuth, async (req, res) => {
    try {
      const url = typeof req.body?.url === 'string' ? req.body.url : '';
      const signingSecret =
        typeof req.body?.signingSecret === 'string' ? req.body.signingSecret : undefined;
      const webhookStatus = await webhookService.updateAdminWebhookConfig(url, signingSecret);
      adminService.recordAction(
        'Hospital Admin',
        'WEBHOOK_CONFIG_UPDATE',
        url.trim()
          ? `ตั้งค่า Webhook ปลายทาง (${webhookStatus.maskedDestination ?? 'HTTPS'})`
          : 'ล้างการตั้งค่า Webhook จากผู้ดูแลระบบ'
      );
      await hosxpGateway.broadcastUpdate();
      const snapshot = await hosxpGateway.getSnapshot('realtime');
      res.json({
        webhookStatus,
        auditLogs: adminService.getAuditLogs(),
        snapshot,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'ไม่สามารถบันทึกการตั้งค่า Webhook ได้';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/admin/webhook/test', requireAdminAuth, async (_req, res) => {
    try {
      const entry = await webhookService.triggerEscalation({
        triggerType: 'webhook_test',
        severity: 'info',
        title: 'ทดสอบเชื่อมต่อ HTTPS Webhook (ร.พ.ดอนพุด Zero-PII)',
        detail: 'ข้อความทดสอบจากศูนย์ผู้ดูแลระบบ ไม่มีการส่งข้อมูลส่วนบุคคลผู้ป่วย',
        metadata: {
          hospitalCode: 'DONPHUT-IPD',
          zeroPii: true,
        },
      });
      adminService.recordAction(
        'Hospital Admin',
        'WEBHOOK_TEST',
        `ทดสอบส่ง Webhook สถานะ: ${entry?.deliveryStatus ?? 'logged'}`
      );
      await hosxpGateway.broadcastUpdate();
      const snapshot = await hosxpGateway.getSnapshot('realtime');
      res.json({
        entry,
        webhookStatus: webhookService.getSummary(),
        auditLogs: adminService.getAuditLogs(),
        snapshot,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'ทดสอบ Webhook ไม่สำเร็จ';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/admin/wards/update', requireAdminAuth, async (req, res) => {
    try {
      const wardCode = typeof req.body?.wardCode === 'string' ? req.body.wardCode.trim() : '';
      const standardBeds = Number(req.body?.standardBeds);
      const surgeCapacity = Number(req.body?.surgeCapacity);
      const nursesOnShift = Number(req.body?.nursesOnShift);
      const wardConfigs = await hosxpGateway.updateWardConfig(wardCode, {
        standardBeds,
        surgeCapacity,
        nursesOnShift,
      });
      adminService.recordAction(
        'Hospital Admin',
        'WARD_CONFIG_UPDATE',
        `ปรับโครงสร้างวอร์ด ${wardCode}: เตียงมาตรฐาน ${standardBeds}, เตียงเสริม ${surgeCapacity}, พยาบาล/เวร ${nursesOnShift}`
      );
      const snapshot = await hosxpGateway.getSnapshot('realtime');
      res.json({
        wardConfigs,
        auditLogs: adminService.getAuditLogs(),
        snapshot,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'ไม่สามารถอัปเดตข้อมูลวอร์ดได้';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/admin/backups/create', requireAdminAuth, (req, res) => {
    try {
      const label = typeof req.body?.label === 'string' ? req.body.label : 'Manual IPD Backup';
      const note = typeof req.body?.note === 'string' ? req.body.note : '';
      const backup = adminService.createBackup(label, note);
      res.json({
        backup,
        backups: adminService.listBackups(),
        auditLogs: adminService.getAuditLogs(),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'ไม่สามารถสำรองข้อมูลได้';
      res.status(500).json({ error: message });
    }
  });

  app.get('/api/admin/backups/:id/download', requireAdminAuth, (req, res) => {
    try {
      const id = String(req.params.id ?? '').trim();
      const doc = adminService.readBackupDocument(id);
      adminService.recordAction('Hospital Admin', 'BACKUP_DOWNLOAD', `ดาวน์โหลดไฟล์สำรอง ${id}`);
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${doc.backupId}.json"`);
      res.send(JSON.stringify(doc, null, 2));
    } catch (error) {
      const message = error instanceof Error ? error.message : 'ไม่พบไฟล์สำรอง';
      res.status(404).json({ error: message });
    }
  });

  app.post(
    '/api/admin/backups/restore',
    express.json({ limit: '512kb' }),
    requireAdminAuth,
    async (req, res) => {
      try {
        if (typeof req.body?.backupId === 'string' && req.body.backupId.trim().length > 0) {
          await adminService.restoreFromBackupId(req.body.backupId.trim());
        } else if (req.body?.backupPayload) {
          await adminService.restoreFromUploadedDocument(req.body.backupPayload);
        } else {
          res.status(400).json({ error: 'กรุณาระบุรหัสไฟล์สำรองหรืออัปโหลดไฟล์ JSON' });
          return;
        }
        const snapshot = await hosxpGateway.getSnapshot('realtime');
        res.json({
          snapshot,
          wardConfigs: hosxpGateway.getWardConfigs(),
          backups: adminService.listBackups(),
          auditLogs: adminService.getAuditLogs(),
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : 'ไม่สามารถกู้คืนข้อมูลได้';
        res.status(400).json({ error: message });
      }
    }
  );

  app.delete('/api/admin/backups/:id', requireAdminAuth, (req, res) => {
    try {
      const id = String(req.params.id ?? '').trim();
      adminService.deleteBackup(id);
      res.json({
        backups: adminService.listBackups(),
        auditLogs: adminService.getAuditLogs(),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'ไม่สามารถลบไฟล์สำรองได้';
      res.status(400).json({ error: message });
    }
  });

  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'ไม่พบเส้นทาง API ที่ร้องขอ' });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Don Phut Hospital IPD Executive Gateway running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
