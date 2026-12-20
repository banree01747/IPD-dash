import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Activity,
  Archive,
  BedDouble,
  CheckCircle2,
  Database,
  Download,
  KeyRound,
  Lock,
  LogOut,
  RotateCcw,
  Save,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Upload,
  Webhook,
  Wifi,
} from 'lucide-react';
import type {
  AdminAuthStatus,
  AdminOverviewData,
  HosxpConnectionAdminConfig,
  IpdDashboardSnapshot,
  SystemOperationsSettings,
  ThresholdSettings,
  WardAdminConfig,
} from '../types/ipd';
import { fetchJsonWithRetry, parseJsonResponse } from '../utils/api';

interface AdminAndBackupViewProps {
  adminToken: string | null;
  onTokenChange: (token: string | null) => void;
  onSnapshotUpdated: (snapshot: IpdDashboardSnapshot) => void;
}

type AdminSectionTab = 'hosxp' | 'general' | 'wards' | 'backups';

export function AdminAndBackupView({
  adminToken,
  onTokenChange,
  onSnapshotUpdated,
}: AdminAndBackupViewProps) {
  const [adminSection, setAdminSection] = useState<AdminSectionTab>('hosxp');
  const [authStatus, setAuthStatus] = useState<AdminAuthStatus | null>(null);
  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  // Auth form states
  const [setupPasscode, setSetupPasscode] = useState<string>('');
  const [setupConfirm, setSetupConfirm] = useState<string>('');
  const [loginPasscode, setLoginPasscode] = useState<string>('');

  // HOSxP connection draft states
  const [hosxpDraft, setHosxpDraft] = useState<HosxpConnectionAdminConfig>({
    mode: 'hosxp_simulator',
    source: 'none',
    host: '',
    port: 3306,
    database: 'hos',
    user: '',
    hasPassword: false,
    sslEnabled: false,
    syncIntervalSeconds: 10,
    queryTimeoutMs: 4000,
    lastTestStatus: 'untested',
    lastTestedAt: null,
    lastTestMessage: null,
    lastTestLatencyMs: null,
  });
  const [hosxpPasswordDraft, setHosxpPasswordDraft] = useState<string>('');
  const [clearHosxpPassword, setClearHosxpPassword] = useState<boolean>(false);

  // General & Threshold settings draft states
  const [systemDraft, setSystemDraft] = useState<SystemOperationsSettings>({
    hospitalName: 'โรงพยาบาลดอนพุด (Don Phut Hospital)',
    hospitalCode: '10742',
    standardCleanSlaMinutes: 45,
    isolationCleanSlaMinutes: 75,
    erResuscitationSlaMinutes: 15,
    erEmergentSlaMinutes: 30,
    erUrgentSlaMinutes: 60,
    defaultTimeWindow: 'realtime',
    enableAutoWebhookEscalation: true,
  });
  const [thresholdDraft, setThresholdDraft] = useState<ThresholdSettings>({
    warningOccupancyPct: 85,
    criticalOccupancyPct: 95,
    longStayThresholdDays: 7,
    maxWorkloadPct: 100,
  });

  // Ward editor states
  const [wardDrafts, setWardDrafts] = useState<Record<string, WardAdminConfig>>({});

  // Backup creation states
  const [backupLabel, setBackupLabel] = useState<string>('สำรองประจำวัน ร.พ.ดอนพุด');
  const [backupNote, setBackupNote] = useState<string>('');

  // Webhook configuration states
  const [webhookUrlDraft, setWebhookUrlDraft] = useState<string>('');
  const [webhookSecretDraft, setWebhookSecretDraft] = useState<string>('');

  const loadAdminState = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (adminToken) {
        const res = await fetch('/api/admin/overview', {
          headers: { Authorization: `Bearer ${adminToken}` },
        });
        if (res.status === 401) {
          onTokenChange(null);
          const status = await fetchJsonWithRetry<AdminAuthStatus>(
            '/api/admin/status',
            undefined,
            'ไม่สามารถตรวจสอบสถานะผู้ดูแลระบบได้',
            1
          );
          setAuthStatus(status);
          setOverview(null);
          return;
        }
        const data = await parseJsonResponse<AdminOverviewData>(
          res,
          'ไม่สามารถโหลดข้อมูลผู้ดูแลระบบได้'
        );
        setOverview(data);
        setAuthStatus(data.authStatus);
        if (data.hosxpConfig) {
          setHosxpDraft(data.hosxpConfig);
        }
        if (data.systemSettings) {
          setSystemDraft(data.systemSettings);
        }
        if (data.settings) {
          setThresholdDraft(data.settings);
        }
        const drafts: Record<string, WardAdminConfig> = {};
        for (const w of data.wardConfigs) {
          drafts[w.wardCode] = { ...w };
        }
        setWardDrafts(drafts);
      } else {
        const status = await fetchJsonWithRetry<AdminAuthStatus>(
          '/api/admin/status',
          undefined,
          'ไม่สามารถตรวจสอบสถานะผู้ดูแลระบบได้',
          1
        );
        setAuthStatus(status);
        setOverview(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'เกิดข้อผิดพลาด');
    } finally {
      setLoading(false);
    }
  }, [adminToken, onTokenChange]);

  useEffect(() => {
    loadAdminState();
  }, [loadAdminState]);

  const handleFirstRunSetup = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (setupPasscode.trim().length < 6) {
      setError('รหัสผ่านผู้ดูแลระบบต้องมีความยาวอย่างน้อย 6 ตัวอักษร');
      return;
    }
    if (setupPasscode !== setupConfirm) {
      setError('รหัสผ่านทั้งสองช่องไม่ตรงกัน');
      return;
    }
    setBusy('setup');
    try {
      const res = await fetch('/api/admin/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: setupPasscode }),
      });
      const data = await parseJsonResponse<{ token: string }>(
        res,
        'ตั้งรหัสผ่านไม่สำเร็จ'
      );
      setSetupPasscode('');
      setSetupConfirm('');
      onTokenChange(data.token);
      setNotice('ตั้งรหัสผ่านผู้ดูแลระบบและเข้าสู่ระบบเรียบร้อยแล้ว');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'เกิดข้อผิดพลาด');
    } finally {
      setBusy(null);
    }
  };

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy('login');
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: loginPasscode }),
      });
      const data = await parseJsonResponse<{ token: string }>(
        res,
        'รหัสผ่านไม่ถูกต้อง'
      );
      setLoginPasscode('');
      onTokenChange(data.token);
      setNotice('เข้าสู่ระบบผู้ดูแลระบบเรียบร้อยแล้ว');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'เกิดข้อผิดพลาด');
    } finally {
      setBusy(null);
    }
  };

  const handleLogout = async () => {
    if (!adminToken) return;
    setBusy('logout');
    try {
      await fetch('/api/admin/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
    } finally {
      onTokenChange(null);
      setOverview(null);
      setNotice('ออกจากระบบผู้ดูแลระบบแล้ว');
      setBusy(null);
    }
  };

  const handleSaveHosxpConfig = async (e: FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    setBusy('save-hosxp');
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/admin/hosxp/config', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          mode: hosxpDraft.mode,
          host: hosxpDraft.host,
          port: hosxpDraft.port,
          database: hosxpDraft.database,
          user: hosxpDraft.user,
          password: hosxpPasswordDraft,
          clearPassword: clearHosxpPassword,
          sslEnabled: hosxpDraft.sslEnabled,
          syncIntervalSeconds: hosxpDraft.syncIntervalSeconds,
          queryTimeoutMs: hosxpDraft.queryTimeoutMs,
        }),
      });
      const data = await parseJsonResponse<{ snapshot?: IpdDashboardSnapshot }>(
        res,
        'บันทึกการตั้งค่า HOSxP ไม่สำเร็จ'
      );
      if (data.snapshot) onSnapshotUpdated(data.snapshot);
      setHosxpPasswordDraft('');
      setClearHosxpPassword(false);
      await loadAdminState();
      setNotice(
        hosxpDraft.mode === 'live_mysql'
          ? `บันทึกการเชื่อมต่อ HOSxP MySQL (${hosxpDraft.host}:${hosxpDraft.port}/${hosxpDraft.database}) เรียบร้อยแล้ว`
          : 'บันทึกโหมดจำลองข้อมูล HOSxP (Simulator Mode) และการตั้งค่าซิงค์เรียบร้อยแล้ว'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'เกิดข้อผิดพลาด');
    } finally {
      setBusy(null);
    }
  };

  const handleTestHosxpConnection = async () => {
    if (!adminToken) return;
    setBusy('test-hosxp');
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/admin/hosxp/test', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          host: hosxpDraft.host,
          port: hosxpDraft.port,
          database: hosxpDraft.database,
          user: hosxpDraft.user,
          password: hosxpPasswordDraft || undefined,
          sslEnabled: hosxpDraft.sslEnabled,
          queryTimeoutMs: hosxpDraft.queryTimeoutMs,
        }),
      });
      const data = await parseJsonResponse<{
        snapshot?: IpdDashboardSnapshot;
        hosxpConfig?: HosxpConnectionAdminConfig;
      }>(res, 'ทดสอบเชื่อมต่อ HOSxP ไม่สำเร็จ');
      if (data.snapshot) onSnapshotUpdated(data.snapshot);
      if (data.hosxpConfig) {
        setHosxpDraft(data.hosxpConfig);
        if (data.hosxpConfig.lastTestStatus === 'connected') {
          setNotice(data.hosxpConfig.lastTestMessage || 'เชื่อมต่อฐานข้อมูล HOSxP สำเร็จ');
        } else {
          setError(data.hosxpConfig.lastTestMessage || 'ไม่สามารถเชื่อมต่อฐานข้อมูล HOSxP ได้');
        }
      }
      await loadAdminState();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'เกิดข้อผิดพลาด');
    } finally {
      setBusy(null);
    }
  };

  const handleSaveGeneralSettings = async (e: FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    setBusy('save-settings');
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          ...systemDraft,
          ...thresholdDraft,
        }),
      });
      const data = await parseJsonResponse<{ snapshot?: IpdDashboardSnapshot }>(
        res,
        'บันทึกการตั้งค่าระบบไม่สำเร็จ'
      );
      if (data.snapshot) onSnapshotUpdated(data.snapshot);
      await loadAdminState();
      setNotice('บันทึกข้อมูลโรงพยาบาล เกณฑ์ความหนาแน่นเตียง และเกณฑ์ SLA เรียบร้อยแล้ว');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'เกิดข้อผิดพลาด');
    } finally {
      setBusy(null);
    }
  };

  const handleSaveWard = async (wardCode: string) => {
    if (!adminToken || !wardDrafts[wardCode]) return;
    setBusy(`ward-${wardCode}`);
    setError(null);
    setNotice(null);
    try {
      const draft = wardDrafts[wardCode];
      const res = await fetch('/api/admin/wards/update', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          wardCode,
          standardBeds: draft.standardBeds,
          surgeCapacity: draft.surgeCapacity,
          nursesOnShift: draft.nursesOnShift,
        }),
      });
      const data = await parseJsonResponse<{ snapshot?: IpdDashboardSnapshot }>(
        res,
        'บันทึกข้อมูลวอร์ดไม่สำเร็จ'
      );
      if (data.snapshot) onSnapshotUpdated(data.snapshot);
      await loadAdminState();
      setNotice(`บันทึกโครงสร้างเตียงและอัตรากำลังวอร์ด ${draft.wardShortName} เรียบร้อยแล้ว`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'เกิดข้อผิดพลาด');
    } finally {
      setBusy(null);
    }
  };

  const handleCreateBackup = async (e: FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    setBusy('create-bkp');
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/admin/backups/create', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ label: backupLabel, note: backupNote }),
      });
      const data = await parseJsonResponse<{ backup: { backupId: string } }>(
        res,
        'สำรองข้อมูลไม่สำเร็จ'
      );
      setBackupNote('');
      await loadAdminState();
      setNotice(`สร้างจุดสำรองข้อมูล ${data.backup.backupId} (Zero-PII Verified) สำเร็จ`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'เกิดข้อผิดพลาด');
    } finally {
      setBusy(null);
    }
  };

  const handleDownloadBackup = async (backupId: string) => {
    if (!adminToken) return;
    setBusy(`dl-${backupId}`);
    setError(null);
    try {
      const res = await fetch(`/api/admin/backups/${encodeURIComponent(backupId)}/download`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (!res.ok) throw new Error('ไม่สามารถดาวน์โหลดไฟล์สำรองได้');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${backupId}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      await loadAdminState();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'เกิดข้อผิดพลาด');
    } finally {
      setBusy(null);
    }
  };

  const handleRestoreBackup = async (backupId: string) => {
    if (!adminToken) return;
    setBusy(`restore-${backupId}`);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/admin/backups/restore', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ backupId }),
      });
      const data = await parseJsonResponse<{ snapshot?: IpdDashboardSnapshot }>(
        res,
        'กู้คืนข้อมูลไม่สำเร็จ'
      );
      if (data.snapshot) onSnapshotUpdated(data.snapshot);
      await loadAdminState();
      setNotice(`กู้คืนระบบจากจุดสำรอง ${backupId} เรียบร้อยแล้ว`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'เกิดข้อผิดพลาด');
    } finally {
      setBusy(null);
    }
  };

  const handleUploadRestore = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !adminToken) return;

    setBusy('upload-restore');
    setError(null);
    setNotice(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const res = await fetch('/api/admin/backups/restore', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ backupPayload: parsed }),
      });
      const data = await parseJsonResponse<{ snapshot?: IpdDashboardSnapshot }>(
        res,
        'กู้คืนจากไฟล์อัปโหลดไม่สำเร็จ'
      );
      if (data.snapshot) onSnapshotUpdated(data.snapshot);
      await loadAdminState();
      setNotice(`กู้คืนระบบจากไฟล์ ${file.name} (ตรวจสอบ SHA-256 & Zero PII ผ่านแล้ว) สำเร็จ`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไฟล์สำรองไม่ถูกต้องหรือไม่ผ่านการตรวจสอบ');
    } finally {
      setBusy(null);
    }
  };

  const handleDeleteBackup = async (backupId: string) => {
    if (!adminToken) return;
    setBusy(`del-${backupId}`);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/admin/backups/${encodeURIComponent(backupId)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      await parseJsonResponse(res, 'ลบไฟล์สำรองไม่สำเร็จ');
      await loadAdminState();
      setNotice(`ลบไฟล์สำรอง ${backupId} แล้ว`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'เกิดข้อผิดพลาด');
    } finally {
      setBusy(null);
    }
  };

  const handleSaveWebhook = async (e: FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    setBusy('save-webhook');
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/admin/webhook', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          url: webhookUrlDraft,
          signingSecret: webhookSecretDraft,
        }),
      });
      const data = await parseJsonResponse<{
        snapshot?: IpdDashboardSnapshot;
        webhookStatus?: { maskedDestination?: string | null };
      }>(res, 'บันทึก Webhook ไม่สำเร็จ');
      if (data.snapshot) onSnapshotUpdated(data.snapshot);
      setWebhookSecretDraft('');
      await loadAdminState();
      setNotice(
        webhookUrlDraft.trim()
          ? `บันทึกปลายทาง HTTPS Webhook (${data.webhookStatus?.maskedDestination ?? ''}) เรียบร้อยแล้ว`
          : 'ล้างการตั้งค่า Webhook แล้ว'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'เกิดข้อผิดพลาด');
    } finally {
      setBusy(null);
    }
  };

  const handleTestWebhook = async () => {
    if (!adminToken) return;
    setBusy('test-webhook');
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/admin/webhook/test', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const data = await parseJsonResponse<{
        snapshot?: IpdDashboardSnapshot;
        entry?: { deliveryStatus?: string; detail?: string };
      }>(res, 'ทดสอบส่ง Webhook ไม่สำเร็จ');
      if (data.snapshot) onSnapshotUpdated(data.snapshot);
      await loadAdminState();
      const status = data.entry?.deliveryStatus;
      setNotice(
        status === 'delivered'
          ? 'ส่งข้อความทดสอบ HTTPS Webhook (Zero-PII) สำเร็จแล้ว'
          : status === 'failed'
          ? `ส่งทดสอบ Webhook ไม่สำเร็จ: ${data.entry?.detail ?? ''}`
          : 'บันทึกเหตุการณ์ทดสอบลงใน Escalation Log แล้ว (ยังไม่ได้ตั้งค่า URL ปลายทาง)'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'เกิดข้อผิดพลาด');
    } finally {
      setBusy(null);
    }
  };

  if (loading && !authStatus) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-8 text-center text-sm text-slate-500 dark:text-slate-400">
        กำลังตรวจสอบสถานะระบบผู้ดูแลระบบ...
      </div>
    );
  }

  // Unauthenticated View: First-Run Claim OR Admin Sign-In
  if (!overview || !adminToken) {
    const needsFirstRunClaim = authStatus && !authStatus.envConfigured && !authStatus.isClaimed;

    return (
      <div className="max-w-xl mx-auto space-y-6">
        {error && (
          <div className="bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-red-800 dark:text-red-200 rounded-lg px-4 py-3 text-sm">
            {error}
          </div>
        )}
        {notice && (
          <div className="bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-200 rounded-lg px-4 py-3 text-sm">
            {notice}
          </div>
        )}

        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-6 space-y-5">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-md bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300 border border-teal-100 dark:border-teal-900">
              {needsFirstRunClaim ? <KeyRound className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
            </div>
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {needsFirstRunClaim
                  ? 'ตั้งค่ารหัสผ่านผู้ดูแลระบบครั้งแรก (First-Run Admin Setup)'
                  : 'เข้าสู่ระบบผู้ดูแลระบบและตั้งค่าระบบ HOSxP'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                {needsFirstRunClaim
                  ? 'ยังไม่พบการตั้งค่า ADMIN_PASSCODE ในระบบ กรุณากำหนดรหัสผ่านผู้ดูแลระบบครั้งแรก (เข้ารหัส scrypt ฝั่งเซิร์ฟเวอร์) เพื่อปลดล็อกหน้าตั้งค่าเชื่อมต่อ HOSxP เกณฑ์โรงพยาบาล และระบบสำรองข้อมูล'
                  : 'กรอกรหัสผ่านผู้ดูแลระบบ (IT / หัวหน้ากลุ่มงานการพยาบาล) เพื่อเข้าสู่หน้าตั้งค่าเชื่อมระบบ HOSxP การตั้งค่าทั่วไป โครงสร้างวอร์ด และสำรองข้อมูล'}
              </p>
            </div>
          </div>

          {needsFirstRunClaim ? (
            <form onSubmit={handleFirstRunSetup} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  กำหนดรหัสผ่านผู้ดูแลระบบ (อย่างน้อย 6 ตัวอักษร)
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={setupPasscode}
                  onChange={(e) => setSetupPasscode(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  ยืนยันรหัสผ่านอีกครั้ง
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={setupConfirm}
                  onChange={(e) => setSetupConfirm(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700"
                />
              </div>
              <button
                type="submit"
                disabled={busy !== null}
                className="w-full py-2.5 text-sm font-medium rounded-md bg-teal-800 dark:bg-teal-700 text-white hover:bg-teal-900 dark:hover:bg-teal-600 disabled:opacity-50 cursor-pointer"
              >
                {busy === 'setup' ? 'กำลังบันทึก...' : 'ตั้งรหัสผ่านและเข้าสู่ระบบผู้ดูแล'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  รหัสผ่านผู้ดูแลระบบ {authStatus?.envConfigured ? '(ADMIN_PASSCODE)' : ''}
                </label>
                <input
                  type="password"
                  required
                  value={loginPasscode}
                  onChange={(e) => setLoginPasscode(e.target.value)}
                  placeholder="กรอกรหัสผ่านผู้ดูแลระบบ"
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700"
                />
              </div>
              <button
                type="submit"
                disabled={busy !== null}
                className="w-full py-2.5 text-sm font-medium rounded-md bg-teal-800 dark:bg-teal-700 text-white hover:bg-teal-900 dark:hover:bg-teal-600 disabled:opacity-50 cursor-pointer"
              >
                {busy === 'login' ? 'กำลังตรวจสอบ...' : 'เข้าสู่ระบบผู้ดูแลระบบ'}
              </button>
            </form>
          )}

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
            <span>
              Token การยืนยันตัวตนถูกเก็บในหน่วยความจำชั่วคราวของแอปเท่านั้น (ไม่เก็บใน localStorage) และตรวจสอบสิทธิ์ทุกคำสั่งฝั่งเซิร์ฟเวอร์
            </span>
          </div>
        </section>
      </div>
    );
  }

  const ADMIN_TABS: Array<{ id: AdminSectionTab; label: string; icon: typeof Database }> = [
    { id: 'hosxp', label: 'เชื่อมต่อระบบ HOSxP', icon: Database },
    { id: 'general', label: 'การตั้งค่าทั่วไปและเกณฑ์ SLA', icon: SlidersHorizontal },
    { id: 'wards', label: 'โครงสร้างเตียงรายวอร์ด', icon: BedDouble },
    { id: 'backups', label: 'สำรองข้อมูลและ Audit Log', icon: Archive },
  ];

  return (
    <div className="space-y-6">
      {error && (
        <div className="bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-red-800 dark:text-red-200 rounded-lg px-4 py-3 text-sm">
          {error}
        </div>
      )}
      {notice && (
        <div className="bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-200 rounded-lg px-4 py-3 text-sm flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Admin Session Header + Section Switcher */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <ShieldCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
              <span>ศูนย์ควบคุมผู้ดูแลระบบ (Hospital IT &amp; Executive Admin)</span>
              <span className="text-xs font-mono-tabular text-teal-700 dark:text-teal-400">
                · {overview.systemSettings.hospitalCode}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              จัดการการเชื่อมต่อฐานข้อมูล HOSxP ข้อมูลโรงพยาบาล เกณฑ์ความหนาแน่นเตียง SLA แม่บ้าน/ER Webhook และไฟล์สำรอง Zero PII
            </p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            disabled={busy !== null}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            ออกจากระบบผู้ดูแล
          </button>
        </div>

        {/* Admin Sub-Navigation Bar */}
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-md">
          {ADMIN_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = adminSection === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setAdminSection(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* SECTION 1: HOSXP DATABASE CONNECTION & SYNC CONFIGURATION */}
      {adminSection === 'hosxp' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          <section className="xl:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
                  <Database className="w-4 h-4 text-teal-800 dark:text-teal-400" />
                  <span>ตั้งค่าการเชื่อมต่อฐานข้อมูล HOSxP (MySQL Read-Only Gateway)</span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  รหัสผ่านฐานข้อมูลจะถูกเก็บไว้ในหน่วยความจำฝั่งเซิร์ฟเวอร์เท่านั้น ไม่บันทึกลงไฟล์และไม่ส่งกลับมายังเบราว์เซอร์
                </p>
              </div>
              <div className="text-right text-xs font-mono-tabular">
                <div
                  className={
                    hosxpDraft.mode === 'live_mysql'
                      ? 'font-semibold text-teal-800 dark:text-teal-400'
                      : 'font-semibold text-amber-700 dark:text-amber-400'
                  }
                >
                  {hosxpDraft.mode === 'live_mysql' ? 'LIVE HOSXP MYSQL' : 'SIMULATOR MODE'}
                </div>
                <div className="text-slate-500 dark:text-slate-400">
                  ที่มาค่าเริ่มต้น: {hosxpDraft.source.toUpperCase()}
                </div>
              </div>
            </div>

            <form onSubmit={handleSaveHosxpConfig} className="space-y-5">
              {/* Connection Mode Switch */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setHosxpDraft((prev) => ({ ...prev, mode: 'hosxp_simulator' }))}
                  className={`text-left p-3.5 rounded-md border transition-colors cursor-pointer ${
                    hosxpDraft.mode === 'hosxp_simulator'
                      ? 'border-teal-700 dark:border-teal-500 bg-teal-50/50 dark:bg-teal-950/40'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    โหมดจำลองข้อมูล ร.พ.ดอนพุด (Simulator)
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    เหมาะสำหรับทดสอบการรับเข้า-จำหน่าย และอบรมเจ้าหน้าที่โดยไม่ต้องเชื่อม DB โรงพยาบาลจริง
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setHosxpDraft((prev) => ({ ...prev, mode: 'live_mysql' }))}
                  className={`text-left p-3.5 rounded-md border transition-colors cursor-pointer ${
                    hosxpDraft.mode === 'live_mysql'
                      ? 'border-teal-700 dark:border-teal-500 bg-teal-50/50 dark:bg-teal-950/40'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    เชื่อมต่อ HOSxP MySQL จริง (Production Slave)
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    ดึงข้อมูล Real-time จากตาราง hos.ipt แบบ Read-Only และแปลงเป็น Zero-PII ฝั่งเซิร์ฟเวอร์ทันที
                  </p>
                </button>
              </div>

              {/* Host / Port / DB / User / Password Grid */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                <div className="md:col-span-6">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    HOSxP MySQL Host / IP (แนะนำเครื่อง Slave / Read-Replica)
                  </label>
                  <input
                    type="text"
                    value={hosxpDraft.host}
                    onChange={(e) => setHosxpDraft((prev) => ({ ...prev, host: e.target.value }))}
                    placeholder="เช่น 192.168.10.20 หรือ hosxp-slave.local"
                    className="w-full px-3 py-2 text-sm font-mono-tabular bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700"
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Port
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={65535}
                    value={hosxpDraft.port}
                    onChange={(e) =>
                      setHosxpDraft((prev) => ({ ...prev, port: Number(e.target.value) }))
                    }
                    className="w-full px-3 py-2 text-sm font-mono-tabular bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700"
                  />
                </div>

                <div className="md:col-span-4">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    ชื่อฐานข้อมูล (Database Name)
                  </label>
                  <input
                    type="text"
                    required
                    value={hosxpDraft.database}
                    onChange={(e) =>
                      setHosxpDraft((prev) => ({ ...prev, database: e.target.value }))
                    }
                    placeholder="hos"
                    className="w-full px-3 py-2 text-sm font-mono-tabular bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700"
                  />
                </div>

                <div className="md:col-span-6">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    ชื่อผู้ใช้ฐานข้อมูล (Read-Only DB User)
                  </label>
                  <input
                    type="text"
                    value={hosxpDraft.user}
                    onChange={(e) => setHosxpDraft((prev) => ({ ...prev, user: e.target.value }))}
                    placeholder="เช่น ipd_readonly"
                    className="w-full px-3 py-2 text-sm font-mono-tabular bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700"
                  />
                </div>

                <div className="md:col-span-6">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    รหัสผ่านฐานข้อมูล (Write-Only{' '}
                    {hosxpDraft.hasPassword ? '· มีรหัสผ่านในเซิร์ฟเวอร์แล้ว' : '· ยังไม่กำหนด'})
                  </label>
                  <input
                    type="password"
                    value={hosxpPasswordDraft}
                    onChange={(e) => {
                      setHosxpPasswordDraft(e.target.value);
                      if (e.target.value) setClearHosxpPassword(false);
                    }}
                    placeholder={
                      hosxpDraft.hasPassword
                        ? 'เว้นว่างหากต้องการใช้รหัสผ่านเดิม'
                        : 'กรอกรหัสผ่าน DB (เก็บใน RAM เซิร์ฟเวอร์)'
                    }
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700"
                  />
                </div>

                <div className="md:col-span-4">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    รอบเวลาซิงค์ข้อมูล (วินาที)
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={300}
                    value={hosxpDraft.syncIntervalSeconds}
                    onChange={(e) =>
                      setHosxpDraft((prev) => ({
                        ...prev,
                        syncIntervalSeconds: Number(e.target.value),
                      }))
                    }
                    className="w-full px-3 py-2 text-sm font-mono-tabular bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700"
                  />
                </div>

                <div className="md:col-span-4">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Query Timeout (ms)
                  </label>
                  <input
                    type="number"
                    min={1000}
                    max={15000}
                    step={500}
                    value={hosxpDraft.queryTimeoutMs}
                    onChange={(e) =>
                      setHosxpDraft((prev) => ({
                        ...prev,
                        queryTimeoutMs: Number(e.target.value),
                      }))
                    }
                    className="w-full px-3 py-2 text-sm font-mono-tabular bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700"
                  />
                </div>

                <div className="md:col-span-4 flex flex-col justify-end gap-2 pb-1">
                  <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={hosxpDraft.sslEnabled}
                      onChange={(e) =>
                        setHosxpDraft((prev) => ({ ...prev, sslEnabled: e.target.checked }))
                      }
                      className="rounded border-slate-300 dark:border-slate-700 text-teal-800"
                    />
                    <span>เปิดใช้ TLS/SSL กับ MySQL</span>
                  </label>
                  {hosxpDraft.hasPassword && (
                    <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={clearHosxpPassword}
                        onChange={(e) => setClearHosxpPassword(e.target.checked)}
                        className="rounded border-slate-300 dark:border-slate-700 text-red-700"
                      />
                      <span>ล้างรหัสผ่านที่บันทึกไว้ชั่วคราว</span>
                    </label>
                  )}
                </div>
              </div>

              {/* Last Connection Test Result Box */}
              {hosxpDraft.lastTestStatus !== 'untested' && (
                <div
                  className={`rounded-md border px-4 py-3 text-xs space-y-1 ${
                    hosxpDraft.lastTestStatus === 'connected'
                      ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-900 text-emerald-900 dark:text-emerald-200'
                      : 'bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-900 text-red-900 dark:text-red-200'
                  }`}
                >
                  <div className="font-semibold flex items-center justify-between gap-2">
                    <span>
                      ผลการทดสอบล่าสุด:{' '}
                      {hosxpDraft.lastTestStatus === 'connected' ? 'เชื่อมต่อสำเร็จ' : 'เชื่อมต่อไม่สำเร็จ'}
                    </span>
                    {hosxpDraft.lastTestedAt && (
                      <span className="font-mono-tabular opacity-80">
                        {new Date(hosxpDraft.lastTestedAt).toLocaleTimeString('th-TH')}
                      </span>
                    )}
                  </div>
                  <p>{hosxpDraft.lastTestMessage}</p>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={handleTestHosxpConnection}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Wifi className="w-3.5 h-3.5" />
                  {busy === 'test-hosxp' ? 'กำลังทดสอบเชื่อมต่อ...' : 'ทดสอบการเชื่อมต่อ HOSxP'}
                </button>

                <button
                  type="submit"
                  disabled={busy !== null}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md bg-teal-800 dark:bg-teal-700 text-white hover:bg-teal-900 dark:hover:bg-teal-600 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  {busy === 'save-hosxp' ? 'กำลังบันทึก...' : 'บันทึกการตั้งค่า HOSxP'}
                </button>
              </div>
            </form>
          </section>

          {/* Zero-PII Schema Guard Card */}
          <section className="xl:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <ShieldCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
              <span>ขอบเขตการดึงข้อมูล HOSxP (Zero-PII Schema)</span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              เพื่อปฏิบัติตามมาตรฐาน PDPA โรงพยาบาลดอนพุด Gateway ใช้คำสั่ง SELECT แบบ Read-Only เฉพาะคอลัมน์เชิงสถิติและแปลงรหัสทันทีในหน่วยความจำเซิร์ฟเวอร์:
            </p>
            <div className="space-y-2.5 text-xs">
              <div className="p-3 rounded bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-1">
                <div className="font-semibold text-slate-900 dark:text-slate-100">
                  ตารางที่อนุญาต (Whitelist)
                </div>
                <div className="font-mono-tabular text-teal-800 dark:text-teal-400">
                  hos.ipt (hn, an, ward, bedno, regdate, dchdate, incharge_doctor)
                </div>
                <div className="text-slate-500 dark:text-slate-400">
                  แปลงเป็น PT-XXXX / AD-XXXX / MD-XXXX ก่อนส่งออกหน้าเว็บ
                </div>
              </div>
              <div className="p-3 rounded bg-red-50/70 dark:bg-red-950/30 border border-red-200 dark:border-red-900/70 space-y-1">
                <div className="font-semibold text-red-800 dark:text-red-300">
                  ฟิลด์ที่ห้ามคิวรีเด็ดขาด (Blocked)
                </div>
                <div className="font-mono-tabular text-red-700 dark:text-red-400">
                  patient.fname, lname, cid, addrpart, hometel, doctor.name, licenseno
                </div>
              </div>
            </div>
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
              หมายเหตุ: หากตั้งค่า <code className="font-mono-tabular">HOSXP_DB_PASSWORD</code> ไว้ใน Environment Secrets ระบบจะใช้รหัสผ่านนั้นเป็นค่าเริ่มต้นอัตโนมัติ
            </div>
          </section>
        </div>
      )}

      {/* SECTION 2: GENERAL SYSTEM SETTINGS, THRESHOLDS, SLA & WEBHOOK */}
      {adminSection === 'general' && (
        <div className="space-y-6">
          <form onSubmit={handleSaveGeneralSettings} className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Hospital Profile & General Preferences */}
              <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
                <div className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
                  <Activity className="w-4 h-4 text-teal-800 dark:text-teal-400" />
                  <span>ข้อมูลโรงพยาบาลและการแสดงผลเริ่มต้น</span>
                </div>

                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      ชื่อโรงพยาบาล (แสดงบนรายงาน PDF และส่วนหัวระบบ)
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={120}
                      value={systemDraft.hospitalName}
                      onChange={(e) =>
                        setSystemDraft((prev) => ({ ...prev, hospitalName: e.target.value }))
                      }
                      className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        รหัสสถานพยาบาล 5 หลัก (สธ.)
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={20}
                        value={systemDraft.hospitalCode}
                        onChange={(e) =>
                          setSystemDraft((prev) => ({ ...prev, hospitalCode: e.target.value }))
                        }
                        className="w-full px-3 py-2 text-sm font-mono-tabular bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        ช่วงเวลาเริ่มต้นของแดชบอร์ด
                      </label>
                      <select
                        value={systemDraft.defaultTimeWindow}
                        onChange={(e) =>
                          setSystemDraft((prev) => ({
                            ...prev,
                            defaultTimeWindow: e.target.value as SystemOperationsSettings['defaultTimeWindow'],
                          }))
                        }
                        className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700"
                      >
                        <option value="realtime">เรียลไทม์ (24 ชม. + สตรีมสด)</option>
                        <option value="7d">ย้อนหลัง 7 วัน</option>
                        <option value="30d">ย้อนหลัง 30 วัน</option>
                      </select>
                    </div>
                  </div>

                  <label className="flex items-start gap-2.5 pt-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={systemDraft.enableAutoWebhookEscalation}
                      onChange={(e) =>
                        setSystemDraft((prev) => ({
                          ...prev,
                          enableAutoWebhookEscalation: e.target.checked,
                        }))
                      }
                      className="mt-0.5 rounded border-slate-300 dark:border-slate-700 text-teal-800"
                    />
                    <span>
                      เปิดส่ง Webhook ยกระดับเหตุการณ์อัตโนมัติเมื่อเตียงเข้าขั้นวิกฤตหรือเกิน SLA แม่บ้าน / ER
                    </span>
                  </label>
                </div>
              </section>

              {/* Bed Occupancy & Workload Thresholds */}
              <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
                <div className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
                  <SlidersHorizontal className="w-4 h-4 text-teal-800 dark:text-teal-400" />
                  <span>เกณฑ์แจ้งเตือนความหนาแน่นเตียงและภาระงาน (Thresholds)</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      เกณฑ์เฝ้าระวังใกล้เต็ม (Warning BOR %)
                    </label>
                    <input
                      type="number"
                      min={50}
                      max={99}
                      value={thresholdDraft.warningOccupancyPct}
                      onChange={(e) =>
                        setThresholdDraft((prev) => ({
                          ...prev,
                          warningOccupancyPct: Number(e.target.value),
                        }))
                      }
                      className="w-full px-3 py-2 text-sm font-mono-tabular bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      เกณฑ์วิกฤตเต็มขีดความสามารถ (Critical BOR %)
                    </label>
                    <input
                      type="number"
                      min={55}
                      max={120}
                      value={thresholdDraft.criticalOccupancyPct}
                      onChange={(e) =>
                        setThresholdDraft((prev) => ({
                          ...prev,
                          criticalOccupancyPct: Number(e.target.value),
                        }))
                      }
                      className="w-full px-3 py-2 text-sm font-mono-tabular bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      เกณฑ์ติดตามผู้ป่วยครองเตียงนาน (วัน)
                    </label>
                    <input
                      type="number"
                      min={3}
                      max={30}
                      value={thresholdDraft.longStayThresholdDays}
                      onChange={(e) =>
                        setThresholdDraft((prev) => ({
                          ...prev,
                          longStayThresholdDays: Number(e.target.value),
                        }))
                      }
                      className="w-full px-3 py-2 text-sm font-mono-tabular bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      เพดานภาระงานพยาบาลสูงสุด (Max Workload %)
                    </label>
                    <input
                      type="number"
                      min={70}
                      max={150}
                      value={thresholdDraft.maxWorkloadPct}
                      onChange={(e) =>
                        setThresholdDraft((prev) => ({
                          ...prev,
                          maxWorkloadPct: Number(e.target.value),
                        }))
                      }
                      className="w-full px-3 py-2 text-sm font-mono-tabular bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700"
                    />
                  </div>
                </div>
              </section>
            </div>

            {/* Operational SLA Targets (Housekeeping & ER Queue) */}
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    เกณฑ์มาตรฐานเวลา (SLA Targets) งานทำความสะอาดเตียงและคิวรับผู้ป่วยจาก ER
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    ใช้คำนวณการแจ้งเตือนเกินเวลา (Overdue SLA) สำหรับทีมแม่บ้านและศูนย์จัดสรรเตียง ER
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    ทำความสะอาดเตียงทั่วไป (นาที)
                  </label>
                  <input
                    type="number"
                    min={10}
                    max={180}
                    value={systemDraft.standardCleanSlaMinutes}
                    onChange={(e) =>
                      setSystemDraft((prev) => ({
                        ...prev,
                        standardCleanSlaMinutes: Number(e.target.value),
                      }))
                    }
                    className="w-full px-3 py-2 text-sm font-mono-tabular bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    ฆ่าเชื้อห้องแยกโรค IC (นาที)
                  </label>
                  <input
                    type="number"
                    min={15}
                    max={240}
                    value={systemDraft.isolationCleanSlaMinutes}
                    onChange={(e) =>
                      setSystemDraft((prev) => ({
                        ...prev,
                        isolationCleanSlaMinutes: Number(e.target.value),
                      }))
                    }
                    className="w-full px-3 py-2 text-sm font-mono-tabular bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    ER สีแดง Resuscitation (นาที)
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={60}
                    value={systemDraft.erResuscitationSlaMinutes}
                    onChange={(e) =>
                      setSystemDraft((prev) => ({
                        ...prev,
                        erResuscitationSlaMinutes: Number(e.target.value),
                      }))
                    }
                    className="w-full px-3 py-2 text-sm font-mono-tabular bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    ER สีส้ม Emergent (นาที)
                  </label>
                  <input
                    type="number"
                    min={10}
                    max={120}
                    value={systemDraft.erEmergentSlaMinutes}
                    onChange={(e) =>
                      setSystemDraft((prev) => ({
                        ...prev,
                        erEmergentSlaMinutes: Number(e.target.value),
                      }))
                    }
                    className="w-full px-3 py-2 text-sm font-mono-tabular bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    ER สีเหลือง Urgent (นาที)
                  </label>
                  <input
                    type="number"
                    min={15}
                    max={240}
                    value={systemDraft.erUrgentSlaMinutes}
                    onChange={(e) =>
                      setSystemDraft((prev) => ({
                        ...prev,
                        erUrgentSlaMinutes: Number(e.target.value),
                      }))
                    }
                    className="w-full px-3 py-2 text-sm font-mono-tabular bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700"
                  />
                </div>
              </div>

              <div className="flex justify-end pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="submit"
                  disabled={busy !== null}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md bg-teal-800 dark:bg-teal-700 text-white hover:bg-teal-900 dark:hover:bg-teal-600 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  {busy === 'save-settings' ? 'กำลังบันทึก...' : 'บันทึกการตั้งค่าทั่วไปและเกณฑ์ระบบ'}
                </button>
              </div>
            </section>
          </form>

          {/* Server-Side HTTPS Webhook Settings */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
                  <Webhook className="w-4 h-4 text-teal-800 dark:text-teal-400" />
                  <span>ตั้งค่าการแจ้งเตือนยกระดับผ่าน Server-Side HTTPS Webhook (Zero-PII)</span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  อนุญาตเฉพาะปลายทาง HTTPS สาธารณะ (บล็อก localhost / IP ภายใน) และส่งเฉพาะตัวเลขรวมกับรหัสสมมติ ไม่ส่งชื่อ-HN-AN
                </p>
              </div>
              <div className="text-xs font-mono-tabular text-right text-slate-600 dark:text-slate-300">
                <div>
                  สถานะ:{' '}
                  <strong
                    className={
                      overview.webhookStatus.configured
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-slate-700 dark:text-slate-300'
                    }
                  >
                    {overview.webhookStatus.configured
                      ? `เปิดใช้งาน (${overview.webhookStatus.source === 'env' ? 'ENV Secret' : 'Admin Config'})`
                      : 'ยังไม่กำหนด URL'}
                  </strong>
                </div>
                {overview.webhookStatus.maskedDestination && (
                  <div className="text-slate-500 dark:text-slate-400">
                    {overview.webhookStatus.maskedDestination} · Delivered {overview.webhookStatus.totalDelivered}
                  </div>
                )}
              </div>
            </div>

            <form onSubmit={handleSaveWebhook} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
              <div className="md:col-span-6">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  ปลายทาง HTTPS Webhook URL (เว้นว่างและบันทึกเพื่อล้างค่า)
                </label>
                <input
                  type="url"
                  value={webhookUrlDraft}
                  onChange={(e) => setWebhookUrlDraft(e.target.value)}
                  placeholder="https://hooks.example.org/donphut-ipd-alerts"
                  className="w-full px-3 py-2 text-xs font-mono-tabular bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700"
                />
              </div>
              <div className="md:col-span-3">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  HMAC Signing Secret (ถ้ามี)
                </label>
                <input
                  type="password"
                  value={webhookSecretDraft}
                  onChange={(e) => setWebhookSecretDraft(e.target.value)}
                  placeholder="เก็บในหน่วยความจำเซิร์ฟเวอร์"
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700"
                />
              </div>
              <div className="md:col-span-3 flex flex-wrap gap-2">
                <button
                  type="submit"
                  disabled={busy !== null}
                  className="flex-1 px-3 py-2 text-xs font-medium rounded-md bg-teal-800 dark:bg-teal-700 text-white hover:bg-teal-900 dark:hover:bg-teal-600 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                >
                  บันทึก Webhook
                </button>
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={handleTestWebhook}
                  className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  ทดสอบส่ง
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {/* SECTION 3: WARD STRUCTURE & NURSE STAFFING CONFIGURATION */}
      {adminSection === 'wards' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          <div className="p-5 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              จัดการโครงสร้างเตียงและอัตรากำลังพยาบาลรายวอร์ด
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              ปรับจำนวนเตียงมาตรฐาน เตียงเสริม และพยาบาลต่อเวรได้ทันที (มีผลต่อการคำนวณ BOR% และ Workload% แบบเรียลไทม์)
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-xs font-medium text-slate-600 dark:text-slate-300">
                  <th className="py-3 px-4">หอผู้ป่วย</th>
                  <th className="py-3 px-4">เตียงมาตรฐาน</th>
                  <th className="py-3 px-4">โควตาเตียงเสริม</th>
                  <th className="py-3 px-4">พยาบาล / เวร (คน)</th>
                  <th className="py-3 px-4 text-right">บันทึก</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {overview.wardConfigs.map((w) => {
                  const draft = wardDrafts[w.wardCode] ?? w;
                  return (
                    <tr key={w.wardCode}>
                      <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100">
                        {w.wardName}
                        <div className="text-xs font-normal text-slate-500 dark:text-slate-400">{w.wardType}</div>
                      </td>
                      <td className="py-3 px-4">
                        <input
                          type="number"
                          min={2}
                          max={60}
                          value={draft.standardBeds}
                          onChange={(e) =>
                            setWardDrafts({
                              ...wardDrafts,
                              [w.wardCode]: { ...draft, standardBeds: Number(e.target.value) },
                            })
                          }
                          className="w-24 px-2.5 py-1.5 text-sm font-mono-tabular bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded focus:outline-none focus:ring-2 focus:ring-teal-700"
                        />
                      </td>
                      <td className="py-3 px-4">
                        <input
                          type="number"
                          min={0}
                          max={20}
                          value={draft.surgeCapacity}
                          onChange={(e) =>
                            setWardDrafts({
                              ...wardDrafts,
                              [w.wardCode]: { ...draft, surgeCapacity: Number(e.target.value) },
                            })
                          }
                          className="w-24 px-2.5 py-1.5 text-sm font-mono-tabular bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded focus:outline-none focus:ring-2 focus:ring-teal-700"
                        />
                      </td>
                      <td className="py-3 px-4">
                        <input
                          type="number"
                          min={1}
                          max={25}
                          value={draft.nursesOnShift}
                          onChange={(e) =>
                            setWardDrafts({
                              ...wardDrafts,
                              [w.wardCode]: { ...draft, nursesOnShift: Number(e.target.value) },
                            })
                          }
                          className="w-24 px-2.5 py-1.5 text-sm font-mono-tabular bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded focus:outline-none focus:ring-2 focus:ring-teal-700"
                        />
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          disabled={busy !== null}
                          onClick={() => handleSaveWard(w.wardCode)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded bg-teal-800 dark:bg-teal-700 text-white hover:bg-teal-900 dark:hover:bg-teal-600 disabled:opacity-40 whitespace-nowrap cursor-pointer"
                        >
                          <Save className="w-3.5 h-3.5" />
                          บันทึกวอร์ด
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* SECTION 4: BACKUP, RESTORE & AUDIT LOG */}
      {adminSection === 'backups' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <section className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
              <div className="flex items-center gap-2">
                <Archive className="w-4 h-4 text-teal-800 dark:text-teal-400" />
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  สร้างจุดสำรองข้อมูลใหม่ (Zero-PII Snapshot)
                </h2>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                บันทึกการตั้งค่าวอร์ด เกณฑ์แจ้งเตือน คิวทำความสะอาดเตียง และประวัติแจ้งเตือนลงไฟล์ JSON บนเซิร์ฟเวอร์พร้อมรหัสตรวจสอบ SHA-256
              </p>

              <form onSubmit={handleCreateBackup} className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    ชื่อจุดสำรอง (Label)
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={backupLabel}
                    onChange={(e) => setBackupLabel(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    หมายเหตุเพิ่มเติม (ไม่บังคับ)
                  </label>
                  <input
                    type="text"
                    maxLength={200}
                    value={backupNote}
                    onChange={(e) => setBackupNote(e.target.value)}
                    placeholder="เช่น ก่อนปรับอัตรากำลังเวรบ่าย"
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy !== null}
                  className="w-full py-2 text-xs font-medium rounded-md bg-teal-800 dark:bg-teal-700 text-white hover:bg-teal-900 dark:hover:bg-teal-600 disabled:opacity-50 cursor-pointer"
                >
                  {busy === 'create-bkp' ? 'กำลังสร้างไฟล์สำรอง...' : 'สำรองข้อมูลลงเซิร์ฟเวอร์เดี๋ยวนี้'}
                </button>
              </form>

              <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2">
                <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  กู้คืนจากไฟล์สำรองภายนอก (.json)
                </div>
                <label className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>เลือกไฟล์สำรอง JSON เพื่อกู้คืน</span>
                  <input
                    type="file"
                    accept=".json,application/json"
                    onChange={handleUploadRestore}
                    className="hidden"
                  />
                </label>
              </div>
            </section>

            <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
              <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    คลังไฟล์สำรองข้อมูลบนเซิร์ฟเวอร์ ({overview.backups.length})
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    ตรวจสอบความถูกต้องด้วย SHA-256 และยืนยัน Zero PII ทุกไฟล์
                  </p>
                </div>
              </div>

              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {overview.backups.length === 0 ? (
                  <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                    ยังไม่มีไฟล์สำรองข้อมูลบนเซิร์ฟเวอร์
                  </div>
                ) : (
                  overview.backups.map((b) => (
                    <div
                      key={b.backupId}
                      className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono-tabular text-xs font-bold text-teal-800 dark:text-teal-400">
                            {b.backupId}
                          </span>
                          <span className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                            {b.label}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
                          <span>{new Date(b.createdAt).toLocaleString('th-TH')}</span>
                          <span aria-hidden="true">·</span>
                          <span>{(b.sizeBytes / 1024).toFixed(1)} KB</span>
                          <span aria-hidden="true">·</span>
                          <span>SHA256: {b.checksumSha256.slice(0, 12)}…</span>
                        </div>
                        {b.note && <p className="text-xs text-slate-600 dark:text-slate-400">{b.note}</p>}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={busy !== null}
                          onClick={() => handleRestoreBackup(b.backupId)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          กู้คืน
                        </button>
                        <button
                          type="button"
                          disabled={busy !== null}
                          onClick={() => handleDownloadBackup(b.backupId)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          ดาวน์โหลด
                        </button>
                        <button
                          type="button"
                          disabled={busy !== null}
                          onClick={() => handleDeleteBackup(b.backupId)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded border border-red-200 dark:border-red-900 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 cursor-pointer"
                          aria-label={`ลบไฟล์สำรอง ${b.backupId}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>
          </div>

          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <div className="p-5 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                บันทึกกิจกรรมการดูแลระบบ (Admin Audit Trail)
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-xs font-medium text-slate-600 dark:text-slate-300">
                    <th className="py-2.5 px-4">เวลา</th>
                    <th className="py-2.5 px-4">ผู้ดำเนินการ</th>
                    <th className="py-2.5 px-4">กิจกรรม</th>
                    <th className="py-2.5 px-4">รายละเอียด</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {overview.auditLogs.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                        ยังไม่มีบันทึกกิจกรรม
                      </td>
                    </tr>
                  ) : (
                    overview.auditLogs.map((log) => (
                      <tr key={log.id}>
                        <td className="py-2.5 px-4 font-mono-tabular text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                          {new Date(log.timestamp).toLocaleString('th-TH')}
                        </td>
                        <td className="py-2.5 px-4 text-xs font-medium text-slate-800 dark:text-slate-200 whitespace-nowrap">
                          {log.actor}
                        </td>
                        <td className="py-2.5 px-4 font-mono-tabular text-xs text-teal-800 dark:text-teal-400 whitespace-nowrap">
                          {log.action}
                        </td>
                        <td className="py-2.5 px-4 text-xs text-slate-700 dark:text-slate-300">{log.detail}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
