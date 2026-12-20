import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Archive,
  CheckCircle2,
  Download,
  KeyRound,
  Lock,
  LogOut,
  RotateCcw,
  Save,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  AdminAuthStatus,
  AdminOverviewData,
  IpdDashboardSnapshot,
  WardAdminConfig,
} from '../types/ipd';

interface AdminAndBackupViewProps {
  adminToken: string | null;
  onTokenChange: (token: string | null) => void;
  onSnapshotUpdated: (snapshot: IpdDashboardSnapshot) => void;
}

export function AdminAndBackupView({
  adminToken,
  onTokenChange,
  onSnapshotUpdated,
}: AdminAndBackupViewProps) {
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

  // Ward editor states
  const [wardDrafts, setWardDrafts] = useState<Record<string, WardAdminConfig>>({});

  // Backup creation states
  const [backupLabel, setBackupLabel] = useState<string>('สำรองประจำวัน ร.พ.ดอนพุด');
  const [backupNote, setBackupNote] = useState<string>('');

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
          const statusRes = await fetch('/api/admin/status');
          setAuthStatus(await statusRes.json());
          setOverview(null);
          return;
        }
        if (!res.ok) throw new Error('ไม่สามารถโหลดข้อมูลผู้ดูแลระบบได้');
        const data: AdminOverviewData = await res.json();
        setOverview(data);
        setAuthStatus(data.authStatus);
        const drafts: Record<string, WardAdminConfig> = {};
        for (const w of data.wardConfigs) {
          drafts[w.wardCode] = { ...w };
        }
        setWardDrafts(drafts);
      } else {
        const statusRes = await fetch('/api/admin/status');
        if (!statusRes.ok) throw new Error('ไม่สามารถตรวจสอบสถานะผู้ดูแลระบบได้');
        setAuthStatus(await statusRes.json());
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
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'ตั้งรหัสผ่านไม่สำเร็จ');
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
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'รหัสผ่านไม่ถูกต้อง');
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
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'บันทึกข้อมูลวอร์ดไม่สำเร็จ');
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
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'สำรองข้อมูลไม่สำเร็จ');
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
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'กู้คืนข้อมูลไม่สำเร็จ');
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
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'กู้คืนจากไฟล์อัปโหลดไม่สำเร็จ');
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
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'ลบไฟล์สำรองไม่สำเร็จ');
      await loadAdminState();
      setNotice(`ลบไฟล์สำรอง ${backupId} แล้ว`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'เกิดข้อผิดพลาด');
    } finally {
      setBusy(null);
    }
  };

  if (loading && !authStatus) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-8 text-center text-sm text-slate-500">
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
          <div className="bg-red-50 border border-red-200 text-red-800 rounded-lg px-4 py-3 text-sm">
            {error}
          </div>
        )}
        {notice && (
          <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg px-4 py-3 text-sm">
            {notice}
          </div>
        )}

        <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-md bg-teal-50 text-teal-800 border border-teal-100">
              {needsFirstRunClaim ? <KeyRound className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
            </div>
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-slate-900">
                {needsFirstRunClaim
                  ? 'ตั้งค่ารหัสผ่านผู้ดูแลระบบครั้งแรก (First-Run Admin Setup)'
                  : 'เข้าสู่ระบบผู้ดูแลระบบและสำรองข้อมูล ร.พ.ดอนพุด'}
              </h2>
              <p className="text-xs text-slate-500 leading-relaxed">
                {needsFirstRunClaim
                  ? 'ยังไม่พบการตั้งค่า ADMIN_PASSCODE ในระบบ กรุณากำหนดรหัสผ่านผู้ดูแลระบบครั้งแรก (เข้ารหัส scrypt ฝั่งเซิร์ฟเวอร์) เพื่อปลดล็อกการตั้งค่าวอร์ดและสำรองข้อมูล'
                  : 'กรอกรหัสผ่านผู้ดูแลระบบ (IT / หัวหน้ากลุ่มงานการพยาบาล) เพื่อจัดการจำนวนเตียง อัตรากำลังพยาบาล และไฟล์สำรองข้อมูล'}
              </p>
            </div>
          </div>

          {needsFirstRunClaim ? (
            <form onSubmit={handleFirstRunSetup} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  กำหนดรหัสผ่านผู้ดูแลระบบ (อย่างน้อย 6 ตัวอักษร)
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={setupPasscode}
                  onChange={(e) => setSetupPasscode(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  ยืนยันรหัสผ่านอีกครั้ง
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={setupConfirm}
                  onChange={(e) => setSetupConfirm(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700"
                />
              </div>
              <button
                type="submit"
                disabled={busy !== null}
                className="w-full py-2.5 text-sm font-medium rounded-md bg-teal-800 text-white hover:bg-teal-900 disabled:opacity-50 cursor-pointer"
              >
                {busy === 'setup' ? 'กำลังบันทึก...' : 'ตั้งรหัสผ่านและเข้าสู่ระบบผู้ดูแล'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  รหัสผ่านผู้ดูแลระบบ {authStatus?.envConfigured ? '(ADMIN_PASSCODE)' : ''}
                </label>
                <input
                  type="password"
                  required
                  value={loginPasscode}
                  onChange={(e) => setLoginPasscode(e.target.value)}
                  placeholder="กรอกรหัสผ่านผู้ดูแลระบบ"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700"
                />
              </div>
              <button
                type="submit"
                disabled={busy !== null}
                className="w-full py-2.5 text-sm font-medium rounded-md bg-teal-800 text-white hover:bg-teal-900 disabled:opacity-50 cursor-pointer"
              >
                {busy === 'login' ? 'กำลังตรวจสอบ...' : 'เข้าสู่ระบบผู้ดูแลระบบ'}
              </button>
            </form>
          )}

          <div className="pt-3 border-t border-slate-100 text-xs text-slate-500 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>
              Token การยืนยันตัวตนถูกเก็บในหน่วยความจำชั่วคราวของแอปเท่านั้น (ไม่เก็บใน localStorage) และตรวจสอบสิทธิ์ทุกคำสั่งฝั่งเซิร์ฟเวอร์
            </span>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {error && (
        <div className="bg-red-50 border border-red-200 text-red-800 rounded-lg px-4 py-3 text-sm">
          {error}
        </div>
      )}
      {notice && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg px-4 py-3 text-sm flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Admin Session Banner */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <ShieldCheck className="w-4 h-4 text-emerald-700" />
            <span>โหมดผู้ดูแลระบบ (Hospital Admin Console)</span>
          </div>
          <p className="text-xs text-slate-500">
            จัดการจำนวนเตียงมาตรฐาน เตียงเสริม อัตรากำลังพยาบาลประจำเวร และระบบสำรอง-กู้คืนข้อมูลแบบ Zero PII
          </p>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          disabled={busy !== null}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-slate-300 text-slate-700 hover:bg-slate-50 cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          ออกจากระบบผู้ดูแล
        </button>
      </div>

      {/* Ward Structure & Nurse Staffing Configuration */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="p-5 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">
            จัดการโครงสร้างเตียงและอัตรากำลังพยาบาลรายวอร์ด
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            ปรับจำนวนเตียงมาตรฐาน เตียงเสริม และพยาบาลต่อเวรได้ทันที (มีผลต่อการคำนวณ BOR% และ Workload% แบบเรียลไทม์)
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                <th className="py-3 px-4">หอผู้ป่วย</th>
                <th className="py-3 px-4">เตียงมาตรฐาน</th>
                <th className="py-3 px-4">โควตาเตียงเสริม</th>
                <th className="py-3 px-4">พยาบาล / เวร (คน)</th>
                <th className="py-3 px-4 text-right">บันทึก</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {overview.wardConfigs.map((w) => {
                const draft = wardDrafts[w.wardCode] ?? w;
                return (
                  <tr key={w.wardCode}>
                    <td className="py-3 px-4 font-medium text-slate-900">
                      {w.wardName}
                      <div className="text-xs font-normal text-slate-500">{w.wardType}</div>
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
                        className="w-24 px-2.5 py-1.5 text-sm font-mono-tabular border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-teal-700"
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
                        className="w-24 px-2.5 py-1.5 text-sm font-mono-tabular border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-teal-700"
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
                        className="w-24 px-2.5 py-1.5 text-sm font-mono-tabular border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-teal-700"
                      />
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        disabled={busy !== null}
                        onClick={() => handleSaveWard(w.wardCode)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded bg-teal-800 text-white hover:bg-teal-900 disabled:opacity-40 whitespace-nowrap cursor-pointer"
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

      {/* Backup & Restore System */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Archive className="w-4 h-4 text-teal-800" />
            <h2 className="text-base font-semibold text-slate-900">
              สร้างจุดสำรองข้อมูลใหม่ (Zero-PII Snapshot)
            </h2>
          </div>
          <p className="text-xs text-slate-500">
            บันทึกการตั้งค่าวอร์ด เกณฑ์แจ้งเตือน คิวทำความสะอาดเตียง และประวัติแจ้งเตือนลงไฟล์ JSON บนเซิร์ฟเวอร์พร้อมรหัสตรวจสอบ SHA-256
          </p>

          <form onSubmit={handleCreateBackup} className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                ชื่อจุดสำรอง (Label)
              </label>
              <input
                type="text"
                required
                maxLength={80}
                value={backupLabel}
                onChange={(e) => setBackupLabel(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                หมายเหตุเพิ่มเติม (ไม่บังคับ)
              </label>
              <input
                type="text"
                maxLength={200}
                value={backupNote}
                onChange={(e) => setBackupNote(e.target.value)}
                placeholder="เช่น ก่อนปรับอัตรากำลังเวรบ่าย"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700"
              />
            </div>
            <button
              type="submit"
              disabled={busy !== null}
              className="w-full py-2 text-xs font-medium rounded-md bg-teal-800 text-white hover:bg-teal-900 disabled:opacity-50 cursor-pointer"
            >
              {busy === 'create-bkp' ? 'กำลังสร้างไฟล์สำรอง...' : 'สำรองข้อมูลลงเซิร์ฟเวอร์เดี๋ยวนี้'}
            </button>
          </form>

          <div className="pt-4 border-t border-slate-100 space-y-2">
            <div className="text-xs font-semibold text-slate-800">
              กู้คืนจากไฟล์สำรองภายนอก (.json)
            </div>
            <label className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer">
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

        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="p-5 border-b border-slate-200 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                คลังไฟล์สำรองข้อมูลบนเซิร์ฟเวอร์ ({overview.backups.length})
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                ตรวจสอบความถูกต้องด้วย SHA-256 และยืนยัน Zero PII ทุกไฟล์
              </p>
            </div>
          </div>

          <div className="divide-y divide-slate-100">
            {overview.backups.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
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
                      <span className="font-mono-tabular text-xs font-bold text-teal-800">
                        {b.backupId}
                      </span>
                      <span className="text-sm font-medium text-slate-900 truncate">{b.label}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 font-mono-tabular">
                      <span>{new Date(b.createdAt).toLocaleString('th-TH')}</span>
                      <span aria-hidden="true">·</span>
                      <span>{(b.sizeBytes / 1024).toFixed(1)} KB</span>
                      <span aria-hidden="true">·</span>
                      <span>SHA256: {b.checksumSha256.slice(0, 12)}…</span>
                    </div>
                    {b.note && <p className="text-xs text-slate-600">{b.note}</p>}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={busy !== null}
                      onClick={() => handleRestoreBackup(b.backupId)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      กู้คืน
                    </button>
                    <button
                      type="button"
                      disabled={busy !== null}
                      onClick={() => handleDownloadBackup(b.backupId)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      ดาวน์โหลด
                    </button>
                    <button
                      type="button"
                      disabled={busy !== null}
                      onClick={() => handleDeleteBackup(b.backupId)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded border border-red-200 text-red-700 hover:bg-red-50 cursor-pointer"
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

      {/* Admin Audit Log */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="p-5 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">
            บันทึกกิจกรรมการดูแลระบบ (Admin Audit Trail)
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                <th className="py-2.5 px-4">เวลา</th>
                <th className="py-2.5 px-4">ผู้ดำเนินการ</th>
                <th className="py-2.5 px-4">กิจกรรม</th>
                <th className="py-2.5 px-4">รายละเอียด</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {overview.auditLogs.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-6 text-center text-xs text-slate-500">
                    ยังไม่มีบันทึกกิจกรรม
                  </td>
                </tr>
              ) : (
                overview.auditLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="py-2.5 px-4 font-mono-tabular text-xs text-slate-600 whitespace-nowrap">
                      {new Date(log.timestamp).toLocaleString('th-TH')}
                    </td>
                    <td className="py-2.5 px-4 text-xs font-medium text-slate-800 whitespace-nowrap">
                      {log.actor}
                    </td>
                    <td className="py-2.5 px-4 font-mono-tabular text-xs text-teal-800 whitespace-nowrap">
                      {log.action}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-700">{log.detail}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
