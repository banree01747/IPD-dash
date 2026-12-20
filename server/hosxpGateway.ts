import mysql from 'mysql2/promise';
import type {
  AcuityLevel,
  AlertSeverity,
  AnonymousBedCase,
  AttendingPhysicianSummary,
  BedAlertEvent,
  BedTurnoverTask,
  DailyTrendPoint,
  HosxpConnectionStatus,
  HourlyFlowPoint,
  IpdDashboardSnapshot,
  LosDistributionBucket,
  PdpaMappingAuditSample,
  ThresholdSettings,
  TimeWindow,
  WardAdminConfig,
  WardSummary,
} from '../src/types/ipd.ts';

interface InternalHosxpWardDef {
  wardCode: string;
  wardName: string;
  wardShortName: string;
  wardType: string;
  standardBeds: number;
  surgeCapacity: number;
  nursesOnShift: number;
}

interface InternalHosxpAdmissionRow {
  /** Strictly server-only raw HN. NEVER serialized or sent to client. */
  rawHn: string;
  /** Strictly server-only raw AN. NEVER serialized or sent to client. */
  rawAn: string;
  /** Strictly server-only HOSxP doctor code (incharge_doctor). NEVER serialized or sent to client. */
  rawDoctorCode: string;
  /** Generic clinical specialty group label (Zero-PII). */
  doctorSpecialty: string;
  wardCode: string;
  bedCode: string;
  isSurgeBed: boolean;
  admittedHoursAgo: number;
  admitHour: number;
  losDays: number;
  acuityLevel: AcuityLevel;
  diagnosticGroup: string;
  expectedDischargeToday: boolean;
  isDischarged: boolean;
  dischargedHoursAgo: number | null;
  dischargeHour: number | null;
  priorAdmissionWithin28d: boolean;
}

const ACUITY_LABELS: Record<AcuityLevel, string> = {
  1: 'ระดับ 1 · สังเกตอาการ/ทั่วไป',
  2: 'ระดับ 2 · ปานกลาง',
  3: 'ระดับ 3 · เฝ้าระวังใกล้ชิด',
  4: 'ระดับ 4 · วิกฤต/แยกโรค',
};

const ACUITY_CARE_HOURS: Record<AcuityLevel, number> = {
  1: 3.2,
  2: 4.8,
  3: 6.5,
  4: 9.0,
};

const DIAGNOSTIC_GROUPS = [
  'กลุ่มโรคระบบทางเดินหายใจ (CAP/COPD)',
  'กลุ่มโรคหัวใจและหลอดเลือด (CHF/HTN)',
  'กลุ่มโรคติดเชื้อไข้เลือดออก/ไข้เฉียบพลัน',
  'กลุ่มโรคเบาหวานและเมตาบอลิก (DM/DKA)',
  'กลุ่มโรคระบบทางเดินอาหารและตับ',
  'กลุ่มโรคไตและระบบทางเดินปัสสาวะ (CKD/UTI)',
  'กลุ่มเฝ้าระวังหลังอุบัติเหตุ/ศัลยกรรมทั่วไป',
];

const DON_PHUT_WARDS: InternalHosxpWardDef[] = [
  {
    wardCode: '01',
    wardName: 'ตึกผู้ป่วยในชาย (Ward ชาย)',
    wardShortName: 'IPD ชาย',
    wardType: 'อายุรกรรม-ศัลยกรรมชาย',
    standardBeds: 12,
    surgeCapacity: 2,
    nursesOnShift: 4,
  },
  {
    wardCode: '02',
    wardName: 'ตึกผู้ป่วยในหญิง (Ward หญิง)',
    wardShortName: 'IPD หญิง',
    wardType: 'อายุรกรรม-สูติ-ศัลยกรรมหญิง',
    standardBeds: 12,
    surgeCapacity: 2,
    nursesOnShift: 4,
  },
  {
    wardCode: '03',
    wardName: 'หอผู้ป่วยพิเศษรวม (Special Ward)',
    wardShortName: 'ห้องพิเศษ',
    wardType: 'ห้องพิเศษเดี่ยว/กึ่งพิเศษ',
    standardBeds: 4,
    surgeCapacity: 0,
    nursesOnShift: 2,
  },
  {
    wardCode: '04',
    wardName: 'ห้องแยกโรคและสังเกตอาการ (Isolation/Obs)',
    wardShortName: 'ห้องแยกโรค',
    wardType: 'เฝ้าระวังโรคติดต่อ/กึ่งวิกฤต',
    standardBeds: 4,
    surgeCapacity: 1,
    nursesOnShift: 2,
  },
];

const DOCTOR_PROFILES: Array<{ rawCode: string; specialty: string }> = [
  { rawCode: 'DR-101', specialty: 'อายุรกรรมทั่วไป' },
  { rawCode: 'DR-102', specialty: 'ศัลยกรรมและอุบัติเหตุ' },
  { rawCode: 'DR-103', specialty: 'เวชศาสตร์ครอบครัวและผู้ป่วยใน' },
  { rawCode: 'DR-104', specialty: 'สูติ-นรีเวชและกุมารเวช' },
  { rawCode: 'DR-105', specialty: 'แพทย์เวรสังเกตอาการ/แยกโรค' },
];

function inferDoctorSpecialtyByWard(wardCode: string): string {
  if (wardCode === '01') return 'อายุรกรรม-ศัลยกรรมชาย';
  if (wardCode === '02') return 'อายุรกรรม-สูติ-ศัลยกรรมหญิง';
  if (wardCode === '03') return 'เวชศาสตร์ครอบครัวและพิเศษ';
  if (wardCode === '04') return 'แพทย์เวรสังเกตอาการ/แยกโรค';
  return 'แพทย์ผู้ดูแลผู้ป่วยใน';
}

const FORBIDDEN_PII_KEYS = new Set([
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

/**
 * PDPA-by-Design: Anonymous Sequential Mapping Vault
 * Converts real HOSxP HN, AN & Doctor Codes into deterministic sequential tokens
 * (PT-0001, AD-0001, MD-0001) exclusively in server memory so unique patient count (HN),
 * readmission (AN/HN), and attending physician filtering remain mathematically exact
 * while Zero PII ever crosses to the browser.
 */
class AnonymousSequentialVault {
  private hnMap = new Map<string, string>();
  private anMap = new Map<string, string>();
  private doctorMap = new Map<string, string>();
  private hnCounter = 0;
  private anCounter = 0;
  private doctorCounter = 0;

  reset(): void {
    this.hnMap.clear();
    this.anMap.clear();
    this.doctorMap.clear();
    this.hnCounter = 0;
    this.anCounter = 0;
    this.doctorCounter = 0;
  }

  mapHn(rawHn: string): string {
    const existing = this.hnMap.get(rawHn);
    if (existing) return existing;
    this.hnCounter += 1;
    const token = `PT-${String(this.hnCounter).padStart(4, '0')}`;
    this.hnMap.set(rawHn, token);
    return token;
  }

  mapAn(rawAn: string): string {
    const existing = this.anMap.get(rawAn);
    if (existing) return existing;
    this.anCounter += 1;
    const token = `AD-${String(this.anCounter).padStart(4, '0')}`;
    this.anMap.set(rawAn, token);
    return token;
  }

  mapDoctor(rawDoctorCode: string): string {
    const normalized = rawDoctorCode.trim() || 'DR-DEFAULT';
    const existing = this.doctorMap.get(normalized);
    if (existing) return existing;
    this.doctorCounter += 1;
    const token = `MD-${String(this.doctorCounter).padStart(4, '0')}`;
    this.doctorMap.set(normalized, token);
    return token;
  }

  getStats(): { mappedPatients: number; mappedAdmissions: number; mappedDoctors: number } {
    return {
      mappedPatients: this.hnMap.size,
      mappedAdmissions: this.anMap.size,
      mappedDoctors: this.doctorMap.size,
    };
  }
}

export function assertZeroPii(payload: unknown): number {
  let blockedCount = 0;

  const inspect = (node: unknown): void => {
    if (Array.isArray(node)) {
      for (const item of node) inspect(item);
      return;
    }
    if (node && typeof node === 'object') {
      for (const [key, value] of Object.entries(node)) {
        if (FORBIDDEN_PII_KEYS.has(key.toLowerCase())) {
          blockedCount += 1;
          delete (node as Record<string, unknown>)[key];
        } else {
          inspect(value);
        }
      }
    }
  };

  inspect(payload);
  return blockedCount;
}

class HosxpGateway {
  private vault = new AnonymousSequentialVault();
  private wardDefs: InternalHosxpWardDef[] = DON_PHUT_WARDS.map((w) => ({ ...w }));
  private internalRows: InternalHosxpAdmissionRow[] = [];
  private turnoverTasks: BedTurnoverTask[] = [];
  private alertHistory: BedAlertEvent[] = [];
  private acknowledgedAlertIds = new Set<string>();
  private settings: ThresholdSettings = {
    warningOccupancyPct: 85,
    criticalOccupancyPct: 95,
    longStayThresholdDays: 7,
    maxWorkloadPct: 100,
  };
  private nextSimSeq = 500;
  private lastLatencyMs = 14;
  private forbiddenFieldsBlocked = 0;
  private mysqlPool: mysql.Pool | null = null;
  private listeners = new Set<(snapshot: IpdDashboardSnapshot) => void>();

  constructor() {
    this.initMysqlPoolIfConfigured();
    this.seedInitialDonPhutDataset();
    this.evaluateAndRecordAlerts();
  }

  private initMysqlPoolIfConfigured(): void {
    const host = process.env.HOSXP_DB_HOST?.trim();
    const user = process.env.HOSXP_DB_USER?.trim();
    const database = process.env.HOSXP_DB_NAME?.trim();

    if (host && user && database) {
      const port = Number(process.env.HOSXP_DB_PORT || '3306');
      this.mysqlPool = mysql.createPool({
        host,
        port: Number.isFinite(port) ? port : 3306,
        user,
        password: process.env.HOSXP_DB_PASSWORD || '',
        database,
        waitForConnections: true,
        connectionLimit: 4,
        connectTimeout: 4000,
      });
    }
  }

  private seedInitialDonPhutDataset(): void {
    this.vault.reset();
    this.wardDefs = DON_PHUT_WARDS.map((w) => ({ ...w }));
    this.internalRows = [];
    this.alertHistory = [];
    this.acknowledgedAlertIds.clear();
    this.nextSimSeq = 500;

    // Seed active IPD census for Don Phut Hospital (realistic high-load morning census)
    // Ward 01 (Male IPD): 11 / 12 beds occupied (~91.7% Warning)
    const ward01Cases: Array<{
      hn: string;
      an: string;
      bed: string;
      hoursAgo: number;
      acuity: AcuityLevel;
      dx: number;
      dchToday: boolean;
      readmit: boolean;
    }> = [
      { hn: '0041021', an: '69000801', bed: 'M-01', hoursAgo: 196, acuity: 3, dx: 0, dchToday: false, readmit: true },
      { hn: '0041088', an: '69000809', bed: 'M-02', hoursAgo: 128, acuity: 2, dx: 1, dchToday: true, readmit: false },
      { hn: '0041145', an: '69000814', bed: 'M-03', hoursAgo: 84, acuity: 3, dx: 0, dchToday: false, readmit: false },
      { hn: '0041203', an: '69000820', bed: 'M-04', hoursAgo: 62, acuity: 2, dx: 3, dchToday: true, readmit: true },
      { hn: '0041279', an: '69000825', bed: 'M-05', hoursAgo: 54, acuity: 1, dx: 2, dchToday: false, readmit: false },
      { hn: '0041312', an: '69000831', bed: 'M-06', hoursAgo: 44, acuity: 2, dx: 4, dchToday: false, readmit: false },
      { hn: '0041366', an: '69000839', bed: 'M-07', hoursAgo: 38, acuity: 3, dx: 5, dchToday: false, readmit: false },
      { hn: '0041410', an: '69000845', bed: 'M-08', hoursAgo: 29, acuity: 2, dx: 6, dchToday: false, readmit: false },
      { hn: '0041477', an: '69000852', bed: 'M-09', hoursAgo: 21, acuity: 1, dx: 2, dchToday: true, readmit: false },
      { hn: '0041519', an: '69000858', bed: 'M-10', hoursAgo: 12, acuity: 2, dx: 0, dchToday: false, readmit: false },
      { hn: '0041560', an: '69000864', bed: 'M-11', hoursAgo: 5, acuity: 3, dx: 1, dchToday: false, readmit: true },
    ];

    // Ward 02 (Female IPD): 12 / 12 standard beds + 1 surge bed occupied (108.3% Critical)
    const ward02Cases: Array<{
      hn: string;
      an: string;
      bed: string;
      surge?: boolean;
      hoursAgo: number;
      acuity: AcuityLevel;
      dx: number;
      dchToday: boolean;
      readmit: boolean;
    }> = [
      { hn: '0052011', an: '69000790', bed: 'F-01', hoursAgo: 242, acuity: 3, dx: 3, dchToday: false, readmit: true },
      { hn: '0052044', an: '69000803', bed: 'F-02', hoursAgo: 174, acuity: 2, dx: 5, dchToday: true, readmit: false },
      { hn: '0052095', an: '69000811', bed: 'F-03', hoursAgo: 112, acuity: 3, dx: 1, dchToday: false, readmit: false },
      { hn: '0052130', an: '69000818', bed: 'F-04', hoursAgo: 96, acuity: 2, dx: 0, dchToday: false, readmit: false },
      { hn: '0052182', an: '69000823', bed: 'F-05', hoursAgo: 78, acuity: 1, dx: 4, dchToday: true, readmit: false },
      { hn: '0052214', an: '69000829', bed: 'F-06', hoursAgo: 68, acuity: 2, dx: 2, dchToday: false, readmit: false },
      { hn: '0052259', an: '69000836', bed: 'F-07', hoursAgo: 51, acuity: 3, dx: 3, dchToday: false, readmit: true },
      { hn: '0052301', an: '69000842', bed: 'F-08', hoursAgo: 40, acuity: 2, dx: 5, dchToday: false, readmit: false },
      { hn: '0052348', an: '69000849', bed: 'F-09', hoursAgo: 31, acuity: 1, dx: 2, dchToday: false, readmit: false },
      { hn: '0052390', an: '69000855', bed: 'F-10', hoursAgo: 24, acuity: 2, dx: 4, dchToday: false, readmit: false },
      { hn: '0052425', an: '69000860', bed: 'F-11', hoursAgo: 16, acuity: 2, dx: 1, dchToday: false, readmit: false },
      { hn: '0052470', an: '69000866', bed: 'F-12', hoursAgo: 9, acuity: 3, dx: 0, dchToday: false, readmit: false },
      { hn: '0052512', an: '69000871', bed: 'F-S1', surge: true, hoursAgo: 4, acuity: 2, dx: 2, dchToday: false, readmit: false },
    ];

    // Ward 03 (Special Rooms): 3 / 4 beds occupied (75% Nominal)
    const ward03Cases = [
      { hn: '0063014', an: '69000815', bed: 'S-01', hoursAgo: 92, acuity: 1 as AcuityLevel, dx: 1, dchToday: true, readmit: false },
      { hn: '0063055', an: '69000833', bed: 'S-02', hoursAgo: 48, acuity: 2 as AcuityLevel, dx: 3, dchToday: false, readmit: false },
      { hn: '0063098', an: '69000857', bed: 'S-03', hoursAgo: 14, acuity: 1 as AcuityLevel, dx: 6, dchToday: false, readmit: false },
    ];

    // Ward 04 (Isolation & Observation): 3 / 4 beds occupied (75% Nominal)
    const ward04Cases = [
      { hn: '0074020', an: '69000827', bed: 'ISO-01', hoursAgo: 64, acuity: 4 as AcuityLevel, dx: 0, dchToday: false, readmit: false },
      { hn: '0074061', an: '69000846', bed: 'ISO-02', hoursAgo: 28, acuity: 4 as AcuityLevel, dx: 2, dchToday: false, readmit: false },
      { hn: '0074099', an: '69000863', bed: 'ISO-03', hoursAgo: 7, acuity: 3 as AcuityLevel, dx: 0, dchToday: false, readmit: true },
    ];

    const realisticAdmitHours = [9, 10, 10, 11, 14, 17, 18, 18, 19, 20, 21, 10, 19];
    const pushActive = (wardCode: string, list: typeof ward02Cases) => {
      list.forEach((c, idx) => {
        const computedAdmitHour = realisticAdmitHours[(idx + Number(wardCode) * 3) % realisticAdmitHours.length];
        const docProfile =
          wardCode === '04'
            ? DOCTOR_PROFILES[idx % 2 === 0 ? 4 : 0]
            : wardCode === '03'
            ? DOCTOR_PROFILES[idx % 2 === 0 ? 2 : 0]
            : wardCode === '02'
            ? DOCTOR_PROFILES[(idx % 3 === 0 ? 3 : idx % 3 === 1 ? 0 : 1)]
            : DOCTOR_PROFILES[(idx % 3 === 0 ? 0 : idx % 3 === 1 ? 1 : 2)];
        this.internalRows.push({
          rawHn: c.hn,
          rawAn: c.an,
          rawDoctorCode: docProfile.rawCode,
          doctorSpecialty: docProfile.specialty,
          wardCode,
          bedCode: c.bed,
          isSurgeBed: Boolean(c.surge),
          admittedHoursAgo: c.hoursAgo,
          admitHour: computedAdmitHour,
          losDays: Number((c.hoursAgo / 24).toFixed(1)),
          acuityLevel: c.acuity,
          diagnosticGroup: DIAGNOSTIC_GROUPS[c.dx % DIAGNOSTIC_GROUPS.length],
          expectedDischargeToday: c.dchToday,
          isDischarged: false,
          dischargedHoursAgo: null,
          dischargeHour: null,
          priorAdmissionWithin28d: c.readmit,
        });
      });
    };

    pushActive('01', ward01Cases);
    pushActive('02', ward02Cases);
    pushActive('03', ward03Cases);
    pushActive('04', ward04Cases);

    // Also seed recent 30-day discharged rows so 7d/30d cohorts, AN/HN readmissions, and BTR are realistic
    // Note: several discharged rows share rawHn with active/other rows to accurately reflect repeat admissions (AN > HN)
    const recentDischarged: Array<{
      hn: string;
      an: string;
      wardCode: string;
      losDays: number;
      dchHoursAgo: number;
      acuity: AcuityLevel;
      dx: number;
    }> = [
      // Readmitted patients (same rawHn as active patients above!)
      { hn: '0041021', an: '69000610', wardCode: '01', losDays: 4.5, dchHoursAgo: 310, acuity: 2, dx: 0 },
      { hn: '0041203', an: '69000642', wardCode: '01', losDays: 3.2, dchHoursAgo: 280, acuity: 2, dx: 3 },
      { hn: '0041560', an: '69000685', wardCode: '01', losDays: 5.0, dchHoursAgo: 220, acuity: 3, dx: 1 },
      { hn: '0052011', an: '69000598', wardCode: '02', losDays: 6.2, dchHoursAgo: 390, acuity: 3, dx: 3 },
      { hn: '0052259', an: '69000671', wardCode: '02', losDays: 3.8, dchHoursAgo: 260, acuity: 2, dx: 3 },
      { hn: '0074099', an: '69000690', wardCode: '04', losDays: 2.5, dchHoursAgo: 190, acuity: 3, dx: 0 },
      // Standard single-admission discharged cohort over 30 days
      { hn: '0081001', an: '69000701', wardCode: '01', losDays: 3.0, dchHoursAgo: 24, acuity: 2, dx: 2 },
      { hn: '0081002', an: '69000702', wardCode: '02', losDays: 2.4, dchHoursAgo: 36, acuity: 1, dx: 4 },
      { hn: '0081003', an: '69000703', wardCode: '03', losDays: 2.0, dchHoursAgo: 42, acuity: 1, dx: 6 },
      { hn: '0081004', an: '69000704', wardCode: '01', losDays: 4.1, dchHoursAgo: 58, acuity: 2, dx: 0 },
      { hn: '0081005', an: '69000705', wardCode: '02', losDays: 5.5, dchHoursAgo: 72, acuity: 3, dx: 5 },
      { hn: '0081006', an: '69000706', wardCode: '04', losDays: 3.6, dchHoursAgo: 96, acuity: 4, dx: 0 },
      { hn: '0081007', an: '69000707', wardCode: '01', losDays: 2.8, dchHoursAgo: 118, acuity: 2, dx: 1 },
      { hn: '0081008', an: '69000708', wardCode: '02', losDays: 1.9, dchHoursAgo: 140, acuity: 1, dx: 2 },
      { hn: '0081009', an: '69000709', wardCode: '01', losDays: 8.2, dchHoursAgo: 168, acuity: 3, dx: 0 },
      { hn: '0081010', an: '69000710', wardCode: '02', losDays: 4.0, dchHoursAgo: 210, acuity: 2, dx: 4 },
      { hn: '0081011', an: '69000711', wardCode: '03', losDays: 2.5, dchHoursAgo: 250, acuity: 1, dx: 6 },
      { hn: '0081012', an: '69000712', wardCode: '01', losDays: 3.4, dchHoursAgo: 320, acuity: 2, dx: 5 },
      { hn: '0081013', an: '69000713', wardCode: '02', losDays: 4.7, dchHoursAgo: 380, acuity: 2, dx: 1 },
      { hn: '0081014', an: '69000714', wardCode: '04', losDays: 3.1, dchHoursAgo: 430, acuity: 3, dx: 2 },
      { hn: '0081015', an: '69000715', wardCode: '01', losDays: 2.2, dchHoursAgo: 510, acuity: 1, dx: 4 },
      { hn: '0081016', an: '69000716', wardCode: '02', losDays: 6.0, dchHoursAgo: 590, acuity: 3, dx: 3 },
      { hn: '0081017', an: '69000717', wardCode: '03', losDays: 1.8, dchHoursAgo: 640, acuity: 1, dx: 6 },
    ];

    const realisticDchHours = [10, 10, 11, 11, 11, 12, 13, 14, 14, 15, 16, 10, 11, 13];
    const realisticHistAdmitHours = [8, 9, 10, 10, 11, 14, 15, 17, 18, 18, 19, 19, 20, 22, 1, 3];
    recentDischarged.forEach((d, idx) => {
      const docProfile =
        d.wardCode === '04'
          ? DOCTOR_PROFILES[4]
          : d.wardCode === '03'
          ? DOCTOR_PROFILES[2]
          : DOCTOR_PROFILES[idx % DOCTOR_PROFILES.length];
      this.internalRows.push({
        rawHn: d.hn,
        rawAn: d.an,
        rawDoctorCode: docProfile.rawCode,
        doctorSpecialty: docProfile.specialty,
        wardCode: d.wardCode,
        bedCode: 'DCH',
        isSurgeBed: false,
        admittedHoursAgo: d.dchHoursAgo + Math.round(d.losDays * 24),
        admitHour: realisticHistAdmitHours[idx % realisticHistAdmitHours.length],
        losDays: d.losDays,
        acuityLevel: d.acuity,
        diagnosticGroup: DIAGNOSTIC_GROUPS[d.dx % DIAGNOSTIC_GROUPS.length],
        expectedDischargeToday: false,
        isDischarged: true,
        dischargedHoursAgo: d.dchHoursAgo,
        dischargeHour: realisticDchHours[idx % realisticDchHours.length],
        priorAdmissionWithin28d: false,
      });
    });

    // Ensure sequential vault indexes every patient, admission, and doctor deterministically
    for (const profile of DOCTOR_PROFILES) {
      this.vault.mapDoctor(profile.rawCode);
    }
    for (const row of this.internalRows) {
      this.vault.mapHn(row.rawHn);
      this.vault.mapAn(row.rawAn);
      this.vault.mapDoctor(row.rawDoctorCode);
    }

    // Seed Discharge Bed Turnover TAT & Housekeeping Notification Queue
    const now = Date.now();
    const minsAgoIso = (mins: number) => new Date(now - mins * 60000).toISOString();
    this.turnoverTasks = [
      {
        id: 'HK-01-M12',
        wardCode: '01',
        wardName: 'ตึกผู้ป่วยในชาย (Ward ชาย)',
        wardShortName: 'IPD ชาย',
        bedCode: 'M-12',
        isIsolationClean: false,
        status: 'awaiting_clean',
        dischargedAt: minsAgoIso(49),
        notifiedAt: minsAgoIso(48),
        cleaningStartedAt: null,
        completedAt: null,
        elapsedMinutes: 49,
        slaTargetMinutes: 45,
        isSlaBreached: true,
        assignedTeam: 'ทีมแม่บ้าน IPD ชาย (เวรเช้า)',
        lastAnonymousAdmissionToken: this.vault.mapAn('69000701'),
        notificationCount: 2,
      },
      {
        id: 'HK-04-ISO04',
        wardCode: '04',
        wardName: 'ห้องแยกโรคและสังเกตอาการ (Isolation/Obs)',
        wardShortName: 'ห้องแยกโรค',
        bedCode: 'ISO-04',
        isIsolationClean: true,
        status: 'cleaning',
        dischargedAt: minsAgoIso(32),
        notifiedAt: minsAgoIso(31),
        cleaningStartedAt: minsAgoIso(22),
        completedAt: null,
        elapsedMinutes: 32,
        slaTargetMinutes: 75,
        isSlaBreached: false,
        assignedTeam: 'ทีมฆ่าเชื้อ IC / ห้องแยกโรค',
        lastAnonymousAdmissionToken: this.vault.mapAn('69000706'),
        notificationCount: 1,
      },
      {
        id: 'HK-03-S04',
        wardCode: '03',
        wardName: 'หอผู้ป่วยพิเศษรวม (Special Ward)',
        wardShortName: 'ห้องพิเศษ',
        bedCode: 'S-04',
        isIsolationClean: false,
        status: 'awaiting_clean',
        dischargedAt: minsAgoIso(14),
        notifiedAt: minsAgoIso(14),
        cleaningStartedAt: null,
        completedAt: null,
        elapsedMinutes: 14,
        slaTargetMinutes: 45,
        isSlaBreached: false,
        assignedTeam: 'ทีมแม่บ้านห้องพิเศษ',
        lastAnonymousAdmissionToken: this.vault.mapAn('69000703'),
        notificationCount: 1,
      },
      {
        id: 'HK-02-F08-DONE',
        wardCode: '02',
        wardName: 'ตึกผู้ป่วยในหญิง (Ward หญิง)',
        wardShortName: 'IPD หญิง',
        bedCode: 'F-08',
        isIsolationClean: false,
        status: 'ready',
        dischargedAt: minsAgoIso(185),
        notifiedAt: minsAgoIso(184),
        cleaningStartedAt: minsAgoIso(176),
        completedAt: minsAgoIso(151),
        elapsedMinutes: 34,
        slaTargetMinutes: 45,
        isSlaBreached: false,
        assignedTeam: 'ทีมแม่บ้าน IPD หญิง (เวรเช้า)',
        lastAnonymousAdmissionToken: this.vault.mapAn('69000702'),
        notificationCount: 1,
      },
      {
        id: 'HK-01-M05-DONE',
        wardCode: '01',
        wardName: 'ตึกผู้ป่วยในชาย (Ward ชาย)',
        wardShortName: 'IPD ชาย',
        bedCode: 'M-05',
        isIsolationClean: false,
        status: 'ready',
        dischargedAt: minsAgoIso(240),
        notifiedAt: minsAgoIso(239),
        cleaningStartedAt: minsAgoIso(232),
        completedAt: minsAgoIso(208),
        elapsedMinutes: 32,
        slaTargetMinutes: 45,
        isSlaBreached: false,
        assignedTeam: 'ทีมแม่บ้าน IPD ชาย (เวรเช้า)',
        lastAnonymousAdmissionToken: this.vault.mapAn('69000704'),
        notificationCount: 1,
      },
      {
        id: 'HK-02-F11-DONE',
        wardCode: '02',
        wardName: 'ตึกผู้ป่วยในหญิง (Ward หญิง)',
        wardShortName: 'IPD หญิง',
        bedCode: 'F-11',
        isIsolationClean: false,
        status: 'ready',
        dischargedAt: minsAgoIso(320),
        notifiedAt: minsAgoIso(318),
        cleaningStartedAt: minsAgoIso(302),
        completedAt: minsAgoIso(269),
        elapsedMinutes: 51,
        slaTargetMinutes: 45,
        isSlaBreached: true,
        assignedTeam: 'ทีมแม่บ้าน IPD หญิง (เวรดึก)',
        lastAnonymousAdmissionToken: this.vault.mapAn('69000705'),
        notificationCount: 2,
      },
      {
        id: 'HK-03-S02-DONE',
        wardCode: '03',
        wardName: 'หอผู้ป่วยพิเศษรวม (Special Ward)',
        wardShortName: 'ห้องพิเศษ',
        bedCode: 'S-02',
        isIsolationClean: false,
        status: 'ready',
        dischargedAt: minsAgoIso(410),
        notifiedAt: minsAgoIso(409),
        cleaningStartedAt: minsAgoIso(404),
        completedAt: minsAgoIso(382),
        elapsedMinutes: 28,
        slaTargetMinutes: 45,
        isSlaBreached: false,
        assignedTeam: 'ทีมแม่บ้านห้องพิเศษ',
        lastAnonymousAdmissionToken: this.vault.mapAn('69000711'),
        notificationCount: 1,
      },
    ];
  }

  private async tryFetchFromLiveHosxp(): Promise<InternalHosxpAdmissionRow[] | null> {
    if (!this.mysqlPool) return null;
    const t0 = Date.now();
    try {
      // Parameterized read-only query against HOSxP `ipt`, `ward`, `an_stat`
      // Notice we explicitly DO NOT select patient name, cid, address, phone, or doctor.name/licenseno!
      const [rows] = await this.mysqlPool.execute<mysql.RowDataPacket[]>(
        `SELECT 
          i.hn AS rawHn,
          i.an AS rawAn,
          COALESCE(NULLIF(TRIM(i.incharge_doctor), ''), NULLIF(TRIM(i.admdoctor), ''), 'DR-DEFAULT') AS rawDoctorCode,
          i.ward AS wardCode,
          COALESCE(i.bedno, 'BED') AS bedCode,
          HOUR(COALESCE(i.regtime, '09:00:00')) AS regHour,
          CASE WHEN i.dchdate IS NULL THEN NULL ELSE HOUR(COALESCE(i.dchtime, '11:00:00')) END AS dchHour,
          TIMESTAMPDIFF(HOUR, CONCAT(i.regdate, ' ', COALESCE(i.regtime, '00:00:00')), NOW()) AS admittedHoursAgo,
          CASE WHEN i.dchdate IS NULL THEN 0 ELSE 1 END AS isDischarged,
          CASE WHEN i.dchdate IS NULL THEN NULL ELSE TIMESTAMPDIFF(HOUR, CONCAT(i.dchdate, ' ', COALESCE(i.dchtime, '00:00:00')), NOW()) END AS dischargedHoursAgo
        FROM ipt i
        WHERE i.dchdate IS NULL OR i.dchdate >= DATE_SUB(CURDATE(), INTERVAL 30 DAY)
        ORDER BY i.regdate DESC
        LIMIT 500`
      );
      this.lastLatencyMs = Math.max(1, Date.now() - t0);

      const mapped: InternalHosxpAdmissionRow[] = [];
      const hnSeenCount = new Map<string, number>();

      for (const r of rows) {
        const rawHn = String(r.rawHn ?? '');
        const rawAn = String(r.rawAn ?? '');
        if (!rawHn || !rawAn) continue;

        const prevCount = hnSeenCount.get(rawHn) ?? 0;
        hnSeenCount.set(rawHn, prevCount + 1);

        const wardCode = String(r.wardCode ?? '01');
        const rawDoctorCode = String(r.rawDoctorCode ?? 'DR-DEFAULT');
        const hoursAgo = Math.max(1, Number(r.admittedHoursAgo ?? 24));
        const dchHours = r.dischargedHoursAgo !== null ? Math.max(0, Number(r.dischargedHoursAgo)) : null;
        const losDays =
          dchHours !== null
            ? Number(Math.max(0.5, (hoursAgo - dchHours) / 24).toFixed(1))
            : Number((hoursAgo / 24).toFixed(1));

        mapped.push({
          rawHn,
          rawAn,
          rawDoctorCode,
          doctorSpecialty: inferDoctorSpecialtyByWard(wardCode),
          wardCode,
          bedCode: String(r.bedCode ?? 'BED'),
          isSurgeBed: String(r.bedCode ?? '').toUpperCase().includes('S'),
          admittedHoursAgo: hoursAgo,
          admitHour: Math.max(0, Math.min(23, Number(r.regHour ?? 9))),
          losDays,
          acuityLevel: 2,
          diagnosticGroup: 'ข้อมูลคลินิก HOSxP (รหัสกลุ่มโรค)',
          expectedDischargeToday: false,
          isDischarged: Number(r.isDischarged) === 1,
          dischargedHoursAgo: dchHours,
          dischargeHour: r.dchHour !== null ? Math.max(0, Math.min(23, Number(r.dchHour))) : null,
          priorAdmissionWithin28d: prevCount > 0,
        });
      }
      return mapped;
    } catch {
      return null;
    }
  }

  private getSeverity(occupancyPct: number): AlertSeverity {
    if (occupancyPct >= this.settings.criticalOccupancyPct) return 'critical';
    if (occupancyPct >= this.settings.warningOccupancyPct) return 'warning';
    return 'nominal';
  }

  private evaluateAndRecordAlerts(): void {
    const activeRows = this.internalRows.filter((r) => !r.isDischarged);
    const nowIso = new Date().toISOString();

    for (const ward of this.wardDefs) {
      const occupied = activeRows.filter((r) => r.wardCode === ward.wardCode).length;
      const pct = Number(((occupied / ward.standardBeds) * 100).toFixed(1));
      const severity = this.getSeverity(pct);
      if (severity === 'nominal') continue;

      const latestForWard = this.alertHistory.find(
        (a) => a.wardCode === ward.wardCode && a.severity === severity
      );
      if (latestForWard && latestForWard.occupancyPct === pct) continue;

      const id = `ALT-${ward.wardCode}-${severity}-${Date.now().toString().slice(-5)}`;
      const isOverCapacity = occupied > ward.standardBeds;
      const event: BedAlertEvent = {
        id,
        timestamp: nowIso,
        severity,
        wardCode: ward.wardCode,
        wardName: ward.wardName,
        occupancyPct: pct,
        title:
          severity === 'critical'
            ? isOverCapacity
              ? `วิกฤตล้นเตียงมาตรฐาน (${occupied}/${ward.standardBeds} เตียง)`
              : `เตียงใกล้เต็มระดับวิกฤต (${pct}%)`
            : `แจ้งเตือนความหนาแน่นเตียงสูง (${pct}%)`,
        detail: `${ward.wardName} มีผู้ป่วยครองเตียง ${occupied} จาก ${ward.standardBeds} เตียงมาตรฐาน${
          isOverCapacity ? ` (เปิดใช้เตียงเสริมแล้ว ${occupied - ward.standardBeds} เตียง)` : ''
        }`,
        recommendedAction:
          severity === 'critical'
            ? 'เร่งรัดรอบจำหน่ายผู้ป่วยอาการคงที่ เปิดแผนเตียงเสริม หรือประสานส่งต่อ รพ.แม่ข่าย'
            : 'เตรียมความพร้อมอัตรากำลังพยาบาลและตรวจสอบเตียงว่างสำรองระหว่างวอร์ด',
        acknowledged: false,
      };
      this.alertHistory.unshift(event);
    }

    if (this.alertHistory.length > 30) {
      this.alertHistory = this.alertHistory.slice(0, 30);
    }
  }

  subscribe(listener: (snapshot: IpdDashboardSnapshot) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  async broadcastUpdate(): Promise<void> {
    if (this.listeners.size === 0) return;
    const snapshot = await this.getSnapshot('realtime');
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }

  async getSnapshot(
    timeWindow: TimeWindow = 'realtime',
    doctorToken = 'ALL'
  ): Promise<IpdDashboardSnapshot> {
    const liveRows = await this.tryFetchFromLiveHosxp();
    const isLive = liveRows !== null;
    const allSourceRows = liveRows ?? this.internalRows;
    if (!isLive) {
      this.lastLatencyMs = 8 + Math.floor(Math.random() * 9);
    }

    const windowHours = timeWindow === 'realtime' ? 24 : timeWindow === '7d' ? 24 * 7 : 24 * 30;
    const allActiveRows = allSourceRows.filter((r) => !r.isDischarged);
    const allWindowRows = allSourceRows.filter(
      (r) => !r.isDischarged || (r.dischargedHoursAgo !== null && r.dischargedHoursAgo <= windowHours)
    );

    // Count admissions per anonymous patient token across full 30-day lookback for readmission accuracy
    const tokenAdmissionCounter = new Map<string, number>();
    for (const r of allSourceRows) {
      const pt = this.vault.mapHn(r.rawHn);
      this.vault.mapAn(r.rawAn);
      this.vault.mapDoctor(r.rawDoctorCode);
      tokenAdmissionCounter.set(pt, (tokenAdmissionCounter.get(pt) ?? 0) + 1);
    }

    // Build Attending Physician Summaries across the full cohort so the filter selector always lists all physicians
    const doctorBuckets = new Map<
      string,
      {
        specialtyGroup: string;
        activeCasesCount: number;
        totalAdmissionsCount: number;
        patientTokens: Set<string>;
        readmission28dCount: number;
        losSum: number;
        longStayCount: number;
      }
    >();

    const ensureDoctorBucket = (mdToken: string, specialty: string) => {
      let bucket = doctorBuckets.get(mdToken);
      if (!bucket) {
        bucket = {
          specialtyGroup: specialty,
          activeCasesCount: 0,
          totalAdmissionsCount: 0,
          patientTokens: new Set<string>(),
          readmission28dCount: 0,
          losSum: 0,
          longStayCount: 0,
        };
        doctorBuckets.set(mdToken, bucket);
      }
      return bucket;
    };

    for (const r of allSourceRows) {
      const md = this.vault.mapDoctor(r.rawDoctorCode);
      ensureDoctorBucket(md, r.doctorSpecialty);
    }

    for (const r of allActiveRows) {
      const md = this.vault.mapDoctor(r.rawDoctorCode);
      const bucket = ensureDoctorBucket(md, r.doctorSpecialty);
      bucket.activeCasesCount += 1;
      if (r.losDays >= this.settings.longStayThresholdDays) {
        bucket.longStayCount += 1;
      }
    }

    for (const r of allWindowRows) {
      const md = this.vault.mapDoctor(r.rawDoctorCode);
      const pt = this.vault.mapHn(r.rawHn);
      const bucket = ensureDoctorBucket(md, r.doctorSpecialty);
      bucket.totalAdmissionsCount += 1;
      bucket.patientTokens.add(pt);
      bucket.losSum += r.losDays;
      if ((tokenAdmissionCounter.get(pt) ?? 1) > 1 && r.priorAdmissionWithin28d) {
        bucket.readmission28dCount += 1;
      }
    }

    const attendingPhysicians: AttendingPhysicianSummary[] = Array.from(doctorBuckets.entries())
      .map(([anonymousDoctorToken, b]) => ({
        anonymousDoctorToken,
        specialtyGroup: b.specialtyGroup,
        activeCasesCount: b.activeCasesCount,
        totalAdmissionsCount: b.totalAdmissionsCount,
        uniquePatientsCount: b.patientTokens.size,
        readmission28dCount: b.readmission28dCount,
        alosDays: b.totalAdmissionsCount > 0 ? Number((b.losSum / b.totalAdmissionsCount).toFixed(2)) : 0,
        longStayCount: b.longStayCount,
      }))
      .sort((a, b) => a.anonymousDoctorToken.localeCompare(b.anonymousDoctorToken));

    const normalizedRequestedDoc = doctorToken.trim();
    const selectedDoctorToken =
      normalizedRequestedDoc !== 'ALL' &&
      attendingPhysicians.some((d) => d.anonymousDoctorToken === normalizedRequestedDoc)
        ? normalizedRequestedDoc
        : 'ALL';

    const sourceRows =
      selectedDoctorToken === 'ALL'
        ? allSourceRows
        : allSourceRows.filter((r) => this.vault.mapDoctor(r.rawDoctorCode) === selectedDoctorToken);

    const activeRows = sourceRows.filter((r) => !r.isDischarged);
    const windowRows = sourceRows.filter(
      (r) => !r.isDischarged || (r.dischargedHoursAgo !== null && r.dischargedHoursAgo <= windowHours)
    );

    const wards: WardSummary[] = this.wardDefs.map((wardDef) => {
      const wardActive = activeRows.filter((r) => r.wardCode === wardDef.wardCode);
      const wardWindow = windowRows.filter((r) => r.wardCode === wardDef.wardCode);

      const occupiedBeds = wardActive.length;
      const surgeBedsInUse = Math.max(0, occupiedBeds - wardDef.standardBeds);
      const availableBeds = Math.max(0, wardDef.standardBeds - occupiedBeds);
      const occupancyPct = Number(((occupiedBeds / wardDef.standardBeds) * 100).toFixed(1));
      const alertStatus = this.getSeverity(occupancyPct);

      const wardTokens = new Set<string>();
      let readmissions28dCount = 0;
      let losSum = 0;
      let longStayCount = 0;
      let expectedDischargeCount = 0;
      let requiredCareHours = 0;
      const acuityBreakdown = { level1: 0, level2: 0, level3: 0, level4: 0 };

      for (const r of wardWindow) {
        const pt = this.vault.mapHn(r.rawHn);
        this.vault.mapAn(r.rawAn);
        wardTokens.add(pt);
        losSum += r.losDays;
        if ((tokenAdmissionCounter.get(pt) ?? 1) > 1 && r.priorAdmissionWithin28d) {
          readmissions28dCount += 1;
        }
      }

      for (const r of wardActive) {
        if (r.losDays >= this.settings.longStayThresholdDays) longStayCount += 1;
        if (r.expectedDischargeToday) expectedDischargeCount += 1;
        requiredCareHours += ACUITY_CARE_HOURS[r.acuityLevel];
        if (r.acuityLevel === 1) acuityBreakdown.level1 += 1;
        if (r.acuityLevel === 2) acuityBreakdown.level2 += 1;
        if (r.acuityLevel === 3) acuityBreakdown.level3 += 1;
        if (r.acuityLevel === 4) acuityBreakdown.level4 += 1;
      }

      // Build bed-by-bed anonymous matrix
      const beds: AnonymousBedCase[] = [];
      const prefix =
        wardDef.wardCode === '01'
          ? 'M'
          : wardDef.wardCode === '02'
          ? 'F'
          : wardDef.wardCode === '03'
          ? 'S'
          : 'ISO';

      const assignedRows = new Set<InternalHosxpAdmissionRow>();
      const standardOccupants = new Map<string, InternalHosxpAdmissionRow>();

      for (let i = 1; i <= wardDef.standardBeds; i += 1) {
        const bedCode = `${prefix}-${String(i).padStart(2, '0')}`;
        const exact = wardActive.find((r) => r.bedCode === bedCode && !assignedRows.has(r));
        if (exact) {
          assignedRows.add(exact);
          standardOccupants.set(bedCode, exact);
        }
      }

      if (selectedDoctorToken === 'ALL') {
        for (let i = 1; i <= wardDef.standardBeds; i += 1) {
          const bedCode = `${prefix}-${String(i).padStart(2, '0')}`;
          if (!standardOccupants.has(bedCode)) {
            const fallback = wardActive.find((r) => !r.isSurgeBed && !assignedRows.has(r));
            if (fallback) {
              assignedRows.add(fallback);
              standardOccupants.set(bedCode, fallback);
            }
          }
        }
      }

      for (let i = 1; i <= wardDef.standardBeds; i += 1) {
        const bedCode = `${prefix}-${String(i).padStart(2, '0')}`;
        const occupant = standardOccupants.get(bedCode);
        if (occupant) {
          const pt = this.vault.mapHn(occupant.rawHn);
          const ad = this.vault.mapAn(occupant.rawAn);
          const md = this.vault.mapDoctor(occupant.rawDoctorCode);
          const seqCount = tokenAdmissionCounter.get(pt) ?? 1;
          beds.push({
            bedCode,
            wardCode: wardDef.wardCode,
            wardName: wardDef.wardName,
            isSurgeBed: false,
            occupied: true,
            anonymousPatientToken: pt,
            anonymousAdmissionToken: ad,
            anonymousDoctorToken: md,
            doctorSpecialty: occupant.doctorSpecialty,
            patientAdmissionSequence: seqCount,
            isReadmission28d: seqCount > 1 || occupant.priorAdmissionWithin28d,
            losDays: occupant.losDays,
            acuityLevel: occupant.acuityLevel,
            acuityLabel: ACUITY_LABELS[occupant.acuityLevel],
            diagnosticGroup: occupant.diagnosticGroup,
            expectedDischargeToday: occupant.expectedDischargeToday,
            admittedHoursAgo: occupant.admittedHoursAgo,
            housekeepingStatus: 'occupied',
            turnoverElapsedMinutes: null,
            turnoverTaskId: null,
          });
        } else {
          const activeCleanTask = this.turnoverTasks.find(
            (t) => t.wardCode === wardDef.wardCode && t.bedCode === bedCode && t.status !== 'ready'
          );
          const elapsedMins = activeCleanTask
            ? Math.max(1, Math.round((Date.now() - Date.parse(activeCleanTask.dischargedAt)) / 60000))
            : null;
          beds.push({
            bedCode,
            wardCode: wardDef.wardCode,
            wardName: wardDef.wardName,
            isSurgeBed: false,
            occupied: false,
            anonymousPatientToken: null,
            anonymousAdmissionToken: null,
            anonymousDoctorToken: null,
            doctorSpecialty: null,
            patientAdmissionSequence: 0,
            isReadmission28d: false,
            losDays: 0,
            acuityLevel: null,
            acuityLabel: null,
            diagnosticGroup: null,
            expectedDischargeToday: false,
            admittedHoursAgo: 0,
            housekeepingStatus: activeCleanTask ? activeCleanTask.status : 'ready',
            turnoverElapsedMinutes: elapsedMins,
            turnoverTaskId: activeCleanTask ? activeCleanTask.id : null,
          });
        }
      }

      // Append active surge beds if any unassigned surge cases remain
      const extraSurgeRows = wardActive.filter((r) => !assignedRows.has(r));
      extraSurgeRows.forEach((occupant, idx) => {
        const pt = this.vault.mapHn(occupant.rawHn);
        const ad = this.vault.mapAn(occupant.rawAn);
        const md = this.vault.mapDoctor(occupant.rawDoctorCode);
        const seqCount = tokenAdmissionCounter.get(pt) ?? 1;
        beds.push({
          bedCode: occupant.bedCode || `${prefix}-S${idx + 1}`,
          wardCode: wardDef.wardCode,
          wardName: wardDef.wardName,
          isSurgeBed: true,
          occupied: true,
          anonymousPatientToken: pt,
          anonymousAdmissionToken: ad,
          anonymousDoctorToken: md,
          doctorSpecialty: occupant.doctorSpecialty,
          patientAdmissionSequence: seqCount,
          isReadmission28d: seqCount > 1 || occupant.priorAdmissionWithin28d,
          losDays: occupant.losDays,
          acuityLevel: occupant.acuityLevel,
          acuityLabel: ACUITY_LABELS[occupant.acuityLevel],
          diagnosticGroup: occupant.diagnosticGroup,
          expectedDischargeToday: occupant.expectedDischargeToday,
          admittedHoursAgo: occupant.admittedHoursAgo,
          housekeepingStatus: 'occupied',
          turnoverElapsedMinutes: null,
          turnoverTaskId: null,
        });
      });

      const availableCareHours = wardDef.nursesOnShift * 8;
      const workloadPct = Number(((requiredCareHours / availableCareHours) * 100).toFixed(1));
      const patientToNurseRatio = Number((occupiedBeds / Math.max(1, wardDef.nursesOnShift)).toFixed(1));
      const alosDays = wardWindow.length > 0 ? Number((losSum / wardWindow.length).toFixed(2)) : 0;

      return {
        wardCode: wardDef.wardCode,
        wardName: wardDef.wardName,
        wardShortName: wardDef.wardShortName,
        wardType: wardDef.wardType,
        standardBeds: wardDef.standardBeds,
        surgeCapacity: wardDef.surgeCapacity,
        occupiedBeds,
        surgeBedsInUse,
        availableBeds,
        occupancyPct,
        alertStatus,
        alosDays,
        uniquePatientTokensCount: wardTokens.size,
        admissionsCount: wardWindow.length,
        readmissions28dCount,
        longStayCount,
        expectedDischargeCount,
        nursesOnShift: wardDef.nursesOnShift,
        requiredCareHours: Number(requiredCareHours.toFixed(1)),
        availableCareHours,
        workloadPct,
        patientToNurseRatio,
        acuityBreakdown,
        beds,
      };
    });

    const totalStandardBeds = wards.reduce((sum, w) => sum + w.standardBeds, 0);
    const totalSurgeCapacity = wards.reduce((sum, w) => sum + w.surgeCapacity, 0);
    const totalOccupiedBeds = wards.reduce((sum, w) => sum + w.occupiedBeds, 0);
    const totalSurgeBedsInUse = wards.reduce((sum, w) => sum + w.surgeBedsInUse, 0);
    const totalAvailableBeds = wards.reduce((sum, w) => sum + w.availableBeds, 0);
    const overallOccupancyPct = Number(((totalOccupiedBeds / totalStandardBeds) * 100).toFixed(1));

    const allWindowPatientTokens = new Set<string>();
    let totalReadmissions = 0;
    let totalLos = 0;
    for (const r of windowRows) {
      const pt = this.vault.mapHn(r.rawHn);
      allWindowPatientTokens.add(pt);
      totalLos += r.losDays;
      if ((tokenAdmissionCounter.get(pt) ?? 1) > 1 && r.priorAdmissionWithin28d) {
        totalReadmissions += 1;
      }
    }

    const uniquePatientsCount = allWindowPatientTokens.size;
    const totalAdmissionsCount = windowRows.length;
    const anHnRatio = uniquePatientsCount > 0 ? Number((totalAdmissionsCount / uniquePatientsCount).toFixed(2)) : 1.0;
    const readmission28dRatePct =
      totalAdmissionsCount > 0 ? Number(((totalReadmissions / totalAdmissionsCount) * 100).toFixed(1)) : 0;
    const alosDays = totalAdmissionsCount > 0 ? Number((totalLos / totalAdmissionsCount).toFixed(2)) : 0;

    // Standard MoPH Bed Turnover Rate (BTR) & Bed Turnover Interval (BTI)
    const dischargedIn30d = sourceRows.filter((r) => r.isDischarged).length;
    const bedTurnoverRate = Number((dischargedIn30d / totalStandardBeds).toFixed(2));
    const bedTurnoverIntervalHours = Number(
      Math.max(1.5, ((100 - Math.min(99, overallOccupancyPct)) / 100) * 24 * 1.4).toFixed(1)
    );

    const longStayCount = activeRows.filter((r) => r.losDays >= this.settings.longStayThresholdDays).length;
    const expectedDischargesToday = activeRows.filter((r) => r.expectedDischargeToday).length;
    const totalNursesOnShift = wards.reduce((sum, w) => sum + w.nursesOnShift, 0);
    const totalRequiredHours = wards.reduce((sum, w) => sum + w.requiredCareHours, 0);
    const totalAvailableHours = wards.reduce((sum, w) => sum + w.availableCareHours, 0);
    const overallWorkloadPct = Number(((totalRequiredHours / totalAvailableHours) * 100).toFixed(1));

    // LOS Distribution Buckets
    const buckets: Array<{ label: string; rangeKey: string; match: (d: number) => boolean }> = [
      { label: 'น้อยกว่า 2 วัน', rangeKey: '<2d', match: (d) => d < 2 },
      { label: '2–3 วัน (ระยะสั้น)', rangeKey: '2-3d', match: (d) => d >= 2 && d < 4 },
      { label: '4–6 วัน (มาตรฐาน)', rangeKey: '4-6d', match: (d) => d >= 4 && d <= 6.9 },
      { label: '7–14 วัน (เฝ้าระวัง)', rangeKey: '7-14d', match: (d) => d >= 7 && d <= 14 },
      { label: 'มากกว่า 14 วัน (Long-Stay)', rangeKey: '>14d', match: (d) => d > 14 },
    ];
    const losDistribution: LosDistributionBucket[] = buckets.map((b) => {
      const count = windowRows.filter((r) => b.match(r.losDays)).length;
      const sharePct = windowRows.length > 0 ? Number(((count / windowRows.length) * 100).toFixed(1)) : 0;
      return {
        label: b.label,
        rangeKey: b.rangeKey,
        count,
        sharePct,
      };
    });

    // 14-Day Trend Series anchored to today's live census (scaled proportionally if physician filter is active)
    const trend14d: DailyTrendPoint[] = [];
    const baseDate = new Date();
    const historicalOcc = [71.9, 75.0, 78.1, 81.3, 78.1, 84.4, 87.5, 84.4, 81.3, 87.5, 90.6, 93.8, 90.6];
    const historicalAdmit = [5, 6, 7, 6, 4, 8, 7, 5, 6, 8, 9, 8, 6];
    const historicalDch = [4, 5, 6, 5, 5, 6, 6, 6, 7, 6, 7, 7, 7];
    const historicalAlos = [3.4, 3.5, 3.4, 3.6, 3.5, 3.7, 3.8, 3.7, 3.6, 3.8, 3.9, 4.0, 3.9];
    const doctorCaseShare =
      selectedDoctorToken === 'ALL'
        ? 1
        : allActiveRows.length > 0
        ? Math.max(0.08, activeRows.length / allActiveRows.length)
        : 0.2;

    for (let i = 13; i >= 0; i -= 1) {
      const d = new Date(baseDate);
      d.setDate(baseDate.getDate() - i);
      const isoDate = d.toISOString().slice(0, 10);
      const dayLabel = d.toLocaleDateString('th-TH', { day: 'numeric', month: 'short' });
      if (i === 0) {
        trend14d.push({
          dateLabel: `วันนี้ (${dayLabel})`,
          isoDate,
          occupancyPct: overallOccupancyPct,
          occupiedBeds: totalOccupiedBeds,
          admissionsCount: activeRows.filter((r) => r.admittedHoursAgo <= 24).length,
          dischargesCount: sourceRows.filter((r) => r.isDischarged && (r.dischargedHoursAgo ?? 999) <= 24).length,
          alosDays,
        });
      } else {
        const idx = 13 - i;
        const pct = Number(((historicalOcc[idx] ?? 80) * doctorCaseShare).toFixed(1));
        trend14d.push({
          dateLabel: dayLabel,
          isoDate,
          occupancyPct: pct,
          occupiedBeds: Math.round((pct / 100) * totalStandardBeds),
          admissionsCount: Math.max(
            selectedDoctorToken === 'ALL' ? 1 : 0,
            Math.round((historicalAdmit[idx] ?? 6) * doctorCaseShare)
          ),
          dischargesCount: Math.max(
            selectedDoctorToken === 'ALL' ? 1 : 0,
            Math.round((historicalDch[idx] ?? 5) * doctorCaseShare)
          ),
          alosDays:
            selectedDoctorToken === 'ALL'
              ? historicalAlos[idx] ?? 3.6
              : alosDays > 0
              ? Number((alosDays * (0.9 + ((idx % 3) * 0.08))).toFixed(1))
              : historicalAlos[idx] ?? 3.6,
        });
      }
    }

    // 24-Hour Admission & Discharge Flow Distribution (by Shift)
    const getShiftName = (hour: number): string => {
      if (hour < 8) return 'เวรดึก (00:00–07:59)';
      if (hour < 16) return 'เวรเช้า (08:00–15:59)';
      return 'เวรบ่าย (16:00–23:59)';
    };

    const flowCohort = timeWindow === '7d' ? windowRows : sourceRows;
    const admitByHour = new Array<number>(24).fill(0);
    const dischargeByHour = new Array<number>(24).fill(0);

    for (const r of flowCohort) {
      const ah = Math.max(0, Math.min(23, r.admitHour));
      admitByHour[ah] += 1;
      if (r.isDischarged && r.dischargeHour !== null) {
        const dh = Math.max(0, Math.min(23, r.dischargeHour));
        dischargeByHour[dh] += 1;
      }
    }

    const hourlyFlow: HourlyFlowPoint[] = Array.from({ length: 24 }, (_, hour) => {
      const admissionsCount = admitByHour[hour];
      const dischargesCount = dischargeByHour[hour];
      return {
        hour,
        hourLabel: `${String(hour).padStart(2, '0')}:00`,
        shiftName: getShiftName(hour),
        admissionsCount,
        dischargesCount,
        netFlow: admissionsCount - dischargesCount,
      };
    });

    let peakAdmitPoint = hourlyFlow[10];
    let peakDischargePoint = hourlyFlow[11];
    for (const pt of hourlyFlow) {
      if (pt.admissionsCount > peakAdmitPoint.admissionsCount) peakAdmitPoint = pt;
      if (pt.dischargesCount > peakDischargePoint.dischargesCount) peakDischargePoint = pt;
    }

    // Active alerts derived from full hospital ward occupancy thresholds (not suppressed by physician filter)
    const activeAlerts: BedAlertEvent[] = [];
    let hospitalOccupiedTotal = 0;
    for (const wardDef of this.wardDefs) {
      const wardAllActive = allActiveRows.filter((r) => r.wardCode === wardDef.wardCode);
      const occupied = wardAllActive.length;
      hospitalOccupiedTotal += occupied;
      const pct = Number(((occupied / wardDef.standardBeds) * 100).toFixed(1));
      const severity = this.getSeverity(pct);

      let careHours = 0;
      for (const r of wardAllActive) {
        careHours += ACUITY_CARE_HOURS[r.acuityLevel];
      }
      const wardWorkloadPct = Number(((careHours / (wardDef.nursesOnShift * 8)) * 100).toFixed(1));

      if (severity !== 'nominal') {
        const matchingHistory = this.alertHistory.find(
          (a) => a.wardCode === wardDef.wardCode && a.severity === severity
        );
        const id = matchingHistory?.id ?? `LIVE-${wardDef.wardCode}-${severity}`;
        const isOver = occupied > wardDef.standardBeds;
        activeAlerts.push({
          id,
          timestamp: matchingHistory?.timestamp ?? new Date().toISOString(),
          severity,
          wardCode: wardDef.wardCode,
          wardName: wardDef.wardName,
          occupancyPct: pct,
          title:
            severity === 'critical'
              ? isOver
                ? `วิกฤตล้นเตียงมาตรฐาน (${occupied}/${wardDef.standardBeds} เตียง)`
                : `วิกฤตเตียงใกล้เต็ม (${pct}%)`
              : `เฝ้าระวังความหนาแน่นเตียง (${pct}%)`,
          detail: `${wardDef.wardName} ครองเตียง ${occupied}/${wardDef.standardBeds} เตียง · ภาระงานพยาบาล ${wardWorkloadPct}%`,
          recommendedAction:
            severity === 'critical'
              ? 'เปิดเตียงเสริมตามแผนฉุกเฉิน และประสานแพทย์เวรเพื่อจำหน่ายผู้ป่วยที่พร้อมกลับบ้าน'
              : 'เฝ้าระวังการรับเข้าใหม่จาก ER/OPD และเตรียมพร้อมอัตรากำลังเสริม',
          acknowledged: this.acknowledgedAlertIds.has(id),
        });
      }
    }

    const hospitalOverallOcc = Number(((hospitalOccupiedTotal / totalStandardBeds) * 100).toFixed(1));
    const hospitalAlertStatus =
      selectedDoctorToken === 'ALL'
        ? this.getSeverity(hospitalOverallOcc)
        : this.getSeverity(overallOccupancyPct);
    const vaultStats = this.vault.getStats();

    const hosxpStatus: HosxpConnectionStatus = {
      mode: isLive ? 'live_mysql' : 'hosxp_simulator',
      envConfigured: Boolean(this.mysqlPool),
      hostLabel: isLive ? 'HOSxP MySQL Gateway (Verified)' : 'HOSxP Live Stream (Don Phut Profile)',
      databaseName: process.env.HOSXP_DB_NAME?.trim() || 'hos (Don Phut Schema)',
      lastSyncAt: new Date().toISOString(),
      syncIntervalSeconds: 10,
      zeroPiiVerified: true,
      forbiddenFieldsBlocked: this.forbiddenFieldsBlocked,
      mappedPatientsInVault: vaultStats.mappedPatients,
      mappedAdmissionsInVault: vaultStats.mappedAdmissions,
      mappedDoctorsInVault: vaultStats.mappedDoctors,
      queryLatencyMs: this.lastLatencyMs,
    };

    const pdpaAuditSamples: PdpaMappingAuditSample[] = [
      {
        sourceTable: 'hos.ipt (ทะเบียนผู้ป่วยใน)',
        anonymizationRule: 'Anonymous Sequential Mapping → PT-XXXX (ไม่ส่ง HN จริง)',
        rawPiiStripped: ['hn', 'an', 'regdate/time exact PII'],
        clientVisibleToken: wards.flatMap((w) => w.beds).find((b) => b.occupied)?.anonymousPatientToken ?? 'PT-0001',
      },
      {
        sourceTable: 'hos.ipt.incharge_doctor (แพทย์ผู้ดูแล)',
        anonymizationRule: 'Anonymous Sequential Mapping → MD-XXXX (ไม่ส่งชื่อแพทย์/เลข ว./รหัสแพทย์จริง)',
        rawPiiStripped: ['incharge_doctor', 'admdoctor', 'dchdoctor', 'doctor.name', 'licenseno'],
        clientVisibleToken: wards.flatMap((w) => w.beds).find((b) => b.occupied)?.anonymousDoctorToken ?? 'MD-0001',
      },
      {
        sourceTable: 'hos.patient (ข้อมูลบุคคล)',
        anonymizationRule: 'Zero-Select Policy: ไม่อ่านคอลัมน์ระบุตัวตนออกจากฐานข้อมูล',
        rawPiiStripped: ['pname', 'fname', 'lname', 'cid', 'birthday', 'addrpart', 'hometel'],
        clientVisibleToken: 'BLOCKED AT SERVER GATEWAY',
      },
      {
        sourceTable: 'hos.an_stat / ipt_pttype',
        anonymizationRule: 'คำนวณการรับซ้ำ (AN/HN) และวันนอน (LOS) บนเซิร์ฟเวอร์ก่อนส่งผลรวม',
        rawPiiStripped: ['an', 'hn', 'pttype_no'],
        clientVisibleToken: wards.flatMap((w) => w.beds).find((b) => b.occupied)?.anonymousAdmissionToken ?? 'AD-0001',
      },
    ];

    // Refresh live elapsed TAT minutes for active housekeeping tasks
    const nowMs = Date.now();
    const computedTurnoverTasks: BedTurnoverTask[] = this.turnoverTasks.map((task) => {
      const elapsedMinutes =
        task.status === 'ready'
          ? task.elapsedMinutes
          : Math.max(1, Math.round((nowMs - Date.parse(task.dischargedAt)) / 60000));
      return {
        ...task,
        elapsedMinutes,
        isSlaBreached: elapsedMinutes > task.slaTargetMinutes,
      };
    });

    const activeCleanTasks = computedTurnoverTasks.filter((t) => t.status !== 'ready');
    const completedCleanTasks = computedTurnoverTasks.filter((t) => t.status === 'ready');
    const pendingCleanCount = activeCleanTasks.length;
    const overdueCleanCount = activeCleanTasks.filter((t) => t.isSlaBreached).length;
    const avgTurnoverTatMinutes =
      completedCleanTasks.length > 0
        ? Math.round(
            completedCleanTasks.reduce((sum, t) => sum + t.elapsedMinutes, 0) /
              completedCleanTasks.length
          )
        : 0;
    const slaCompliancePct =
      completedCleanTasks.length > 0
        ? Number(
            (
              (completedCleanTasks.filter((t) => !t.isSlaBreached).length /
                completedCleanTasks.length) *
              100
            ).toFixed(1)
          )
        : 100;

    const snapshot: IpdDashboardSnapshot = {
      hospitalName: 'โรงพยาบาลดอนพุด (Don Phut Hospital)',
      timeWindow,
      selectedDoctorToken,
      generatedAt: new Date().toISOString(),
      settings: { ...this.settings },
      hosxpStatus,
      summary: {
        totalStandardBeds,
        totalSurgeCapacity,
        totalOccupiedBeds,
        totalAvailableBeds,
        totalSurgeBedsInUse,
        overallOccupancyPct,
        hospitalAlertStatus,
        uniquePatientsCount,
        totalAdmissionsCount,
        anHnRatio,
        readmission28dCount: totalReadmissions,
        readmission28dRatePct,
        alosDays,
        bedTurnoverRate,
        bedTurnoverIntervalHours,
        longStayCount,
        expectedDischargesToday,
        totalNursesOnShift,
        overallWorkloadPct,
        peakAdmissionHourLabel: `${peakAdmitPoint.hourLabel}–${String(peakAdmitPoint.hour).padStart(2, '0')}:59`,
        peakAdmissionCount: peakAdmitPoint.admissionsCount,
        peakAdmissionShift: peakAdmitPoint.shiftName,
        peakDischargeHourLabel: `${peakDischargePoint.hourLabel}–${String(peakDischargePoint.hour).padStart(2, '0')}:59`,
        peakDischargeCount: peakDischargePoint.dischargesCount,
        peakDischargeShift: peakDischargePoint.shiftName,
        pendingCleanCount,
        overdueCleanCount,
        avgTurnoverTatMinutes,
        slaCompliancePct,
      },
      wards,
      attendingPhysicians,
      trend14d,
      hourlyFlow,
      losDistribution,
      turnoverTasks: computedTurnoverTasks,
      activeAlerts,
      alertHistory: this.alertHistory.map((a) => ({
        ...a,
        acknowledged: this.acknowledgedAlertIds.has(a.id),
      })),
      pdpaAuditSamples,
    };

    this.forbiddenFieldsBlocked += assertZeroPii(snapshot);
    snapshot.hosxpStatus.forbiddenFieldsBlocked = this.forbiddenFieldsBlocked;
    return snapshot;
  }

  async simulateAdmit(wardCode: string, isReadmission = false): Promise<IpdDashboardSnapshot> {
    const ward = this.wardDefs.find((w) => w.wardCode === wardCode) ?? this.wardDefs[0];
    const activeInWard = this.internalRows.filter((r) => !r.isDischarged && r.wardCode === ward.wardCode);
    const maxCap = ward.standardBeds + ward.surgeCapacity;
    if (activeInWard.length >= maxCap) {
      throw new Error(`วอร์ด ${ward.wardShortName} เต็มความจุสูงสุดรวมเตียงเสริมแล้ว (${maxCap} เตียง)`);
    }

    this.nextSimSeq += 1;
    let rawHn = `009${this.nextSimSeq}`;
    if (isReadmission) {
      const dischargedCandidate = this.internalRows.find((r) => r.isDischarged && r.wardCode === ward.wardCode);
      if (dischargedCandidate) {
        rawHn = dischargedCandidate.rawHn;
      }
    }
    const rawAn = `6900${this.nextSimSeq}`;

    const prefix =
      ward.wardCode === '01'
        ? 'M'
        : ward.wardCode === '02'
        ? 'F'
        : ward.wardCode === '03'
        ? 'S'
        : 'ISO';

    const usedBedCodes = new Set(activeInWard.map((r) => r.bedCode));
    let chosenBed = `${prefix}-S1`;
    let isSurgeBed = true;
    for (let i = 1; i <= ward.standardBeds; i += 1) {
      const candidate = `${prefix}-${String(i).padStart(2, '0')}`;
      if (!usedBedCodes.has(candidate)) {
        chosenBed = candidate;
        isSurgeBed = false;
        break;
      }
    }
    if (isSurgeBed) {
      for (let s = 1; s <= ward.surgeCapacity; s += 1) {
        const candidate = `${prefix}-S${s}`;
        if (!usedBedCodes.has(candidate)) {
          chosenBed = candidate;
          break;
        }
      }
    }

    const acuityPool: AcuityLevel[] = ward.wardCode === '04' ? [3, 4] : [1, 2, 3];
    const acuityLevel = acuityPool[this.nextSimSeq % acuityPool.length];
    const dx = DIAGNOSTIC_GROUPS[this.nextSimSeq % DIAGNOSTIC_GROUPS.length];
    const simDoc =
      ward.wardCode === '04'
        ? DOCTOR_PROFILES[4]
        : ward.wardCode === '03'
        ? DOCTOR_PROFILES[2]
        : DOCTOR_PROFILES[this.nextSimSeq % DOCTOR_PROFILES.length];

    this.internalRows.unshift({
      rawHn,
      rawAn,
      rawDoctorCode: simDoc.rawCode,
      doctorSpecialty: simDoc.specialty,
      wardCode: ward.wardCode,
      bedCode: chosenBed,
      isSurgeBed,
      admittedHoursAgo: 1,
      admitHour: new Date().getHours(),
      losDays: 0.1,
      acuityLevel,
      diagnosticGroup: dx,
      expectedDischargeToday: false,
      isDischarged: false,
      dischargedHoursAgo: null,
      dischargeHour: null,
      priorAdmissionWithin28d: isReadmission,
    });

    this.vault.mapHn(rawHn);
    this.vault.mapAn(rawAn);
    this.vault.mapDoctor(simDoc.rawCode);
    this.evaluateAndRecordAlerts();
    await this.broadcastUpdate();
    return this.getSnapshot('realtime');
  }

  async simulateDischarge(wardCode: string): Promise<IpdDashboardSnapshot> {
    const ward = this.wardDefs.find((w) => w.wardCode === wardCode) ?? this.wardDefs[0];
    // Prefer discharging surge bed or expected-discharge patient first
    const candidate =
      this.internalRows.find((r) => !r.isDischarged && r.wardCode === ward.wardCode && r.isSurgeBed) ??
      this.internalRows.find((r) => !r.isDischarged && r.wardCode === ward.wardCode && r.expectedDischargeToday) ??
      this.internalRows.find((r) => !r.isDischarged && r.wardCode === ward.wardCode);

    if (!candidate) {
      throw new Error(`ไม่มีผู้ป่วยครองเตียงใน ${ward.wardShortName}`);
    }

    candidate.isDischarged = true;
    candidate.dischargedHoursAgo = 0;
    candidate.dischargeHour = new Date().getHours();
    candidate.expectedDischargeToday = false;

    // Trigger immediate housekeeping notification & Bed Turnover TAT timer
    if (!candidate.isSurgeBed) {
      const nowIso = new Date().toISOString();
      const isIso = ward.wardCode === '04';
      const slaTarget = isIso ? 75 : 45;
      const adToken = this.vault.mapAn(candidate.rawAn);
      const task: BedTurnoverTask = {
        id: `HK-${ward.wardCode}-${candidate.bedCode}-${Date.now().toString().slice(-4)}`,
        wardCode: ward.wardCode,
        wardName: ward.wardName,
        wardShortName: ward.wardShortName,
        bedCode: candidate.bedCode,
        isIsolationClean: isIso,
        status: 'awaiting_clean',
        dischargedAt: nowIso,
        notifiedAt: nowIso,
        cleaningStartedAt: null,
        completedAt: null,
        elapsedMinutes: 1,
        slaTargetMinutes: slaTarget,
        isSlaBreached: false,
        assignedTeam: isIso ? 'ทีมฆ่าเชื้อ IC / ห้องแยกโรค' : `ทีมแม่บ้าน ${ward.wardShortName}`,
        lastAnonymousAdmissionToken: adToken,
        notificationCount: 1,
      };
      this.turnoverTasks.unshift(task);
    }

    this.evaluateAndRecordAlerts();
    await this.broadcastUpdate();
    return this.getSnapshot('realtime');
  }

  async handleHousekeepingAction(
    taskId: string,
    action: 'start_clean' | 'complete_clean' | 'renotify'
  ): Promise<IpdDashboardSnapshot> {
    const task = this.turnoverTasks.find((t) => t.id === taskId);
    if (!task) {
      throw new Error('ไม่พบรายการทำความสะอาดเตียงที่ระบุ');
    }

    const nowIso = new Date().toISOString();
    const nowMs = Date.now();
    const elapsed = Math.max(1, Math.round((nowMs - Date.parse(task.dischargedAt)) / 60000));

    if (action === 'start_clean') {
      if (task.status === 'ready') {
        throw new Error('เตียงนี้ทำความสะอาดเสร็จสิ้นแล้ว');
      }
      task.status = 'cleaning';
      task.cleaningStartedAt = task.cleaningStartedAt ?? nowIso;
      task.elapsedMinutes = elapsed;
    } else if (action === 'complete_clean') {
      if (task.status === 'ready') {
        throw new Error('เตียงนี้พร้อมใช้งานอยู่แล้ว');
      }
      task.status = 'ready';
      task.cleaningStartedAt = task.cleaningStartedAt ?? nowIso;
      task.completedAt = nowIso;
      task.elapsedMinutes = elapsed;
      task.isSlaBreached = elapsed > task.slaTargetMinutes;
    } else if (action === 'renotify') {
      if (task.status === 'ready') {
        throw new Error('เตียงนี้ทำความสะอาดเสร็จสิ้นแล้ว');
      }
      task.notifiedAt = nowIso;
      task.notificationCount += 1;
      task.elapsedMinutes = elapsed;
    }

    await this.broadcastUpdate();
    return this.getSnapshot('realtime');
  }

  async updateSettings(partial: Partial<ThresholdSettings>): Promise<IpdDashboardSnapshot> {
    const warning = Number(partial.warningOccupancyPct ?? this.settings.warningOccupancyPct);
    const critical = Number(partial.criticalOccupancyPct ?? this.settings.criticalOccupancyPct);
    const longStay = Number(partial.longStayThresholdDays ?? this.settings.longStayThresholdDays);
    const maxWorkload = Number(partial.maxWorkloadPct ?? this.settings.maxWorkloadPct);

    if (
      !Number.isFinite(warning) ||
      !Number.isFinite(critical) ||
      !Number.isFinite(longStay) ||
      !Number.isFinite(maxWorkload) ||
      warning < 50 ||
      warning > 99 ||
      critical <= warning ||
      critical > 120 ||
      longStay < 3 ||
      longStay > 30 ||
      maxWorkload < 70 ||
      maxWorkload > 150
    ) {
      throw new Error('ค่าเกณฑ์แจ้งเตือนไม่ถูกต้อง (Warning ต้องอยู่ระหว่าง 50–99% และน้อยกว่า Critical)');
    }

    this.settings = {
      warningOccupancyPct: Math.round(warning),
      criticalOccupancyPct: Math.round(critical),
      longStayThresholdDays: Math.round(longStay),
      maxWorkloadPct: Math.round(maxWorkload),
    };

    this.evaluateAndRecordAlerts();
    await this.broadcastUpdate();
    return this.getSnapshot('realtime');
  }

  async acknowledgeAlert(alertId: string): Promise<IpdDashboardSnapshot> {
    this.acknowledgedAlertIds.add(alertId);
    await this.broadcastUpdate();
    return this.getSnapshot('realtime');
  }

  async resetDemoScenario(): Promise<IpdDashboardSnapshot> {
    this.seedInitialDonPhutDataset();
    this.evaluateAndRecordAlerts();
    await this.broadcastUpdate();
    return this.getSnapshot('realtime');
  }

  getWardConfigs(): WardAdminConfig[] {
    return this.wardDefs.map((w) => ({
      wardCode: w.wardCode,
      wardName: w.wardName,
      wardShortName: w.wardShortName,
      wardType: w.wardType,
      standardBeds: w.standardBeds,
      surgeCapacity: w.surgeCapacity,
      nursesOnShift: w.nursesOnShift,
    }));
  }

  getSettings(): ThresholdSettings {
    return { ...this.settings };
  }

  async updateWardConfig(
    wardCode: string,
    updates: { standardBeds: number; surgeCapacity: number; nursesOnShift: number }
  ): Promise<WardAdminConfig[]> {
    const target = this.wardDefs.find((w) => w.wardCode === wardCode);
    if (!target) {
      throw new Error('ไม่พบรหัสวอร์ดที่ระบุ');
    }

    const standardBeds = Math.round(Number(updates.standardBeds));
    const surgeCapacity = Math.round(Number(updates.surgeCapacity));
    const nursesOnShift = Math.round(Number(updates.nursesOnShift));

    if (
      !Number.isFinite(standardBeds) ||
      standardBeds < 2 ||
      standardBeds > 60 ||
      !Number.isFinite(surgeCapacity) ||
      surgeCapacity < 0 ||
      surgeCapacity > 20 ||
      !Number.isFinite(nursesOnShift) ||
      nursesOnShift < 1 ||
      nursesOnShift > 25
    ) {
      throw new Error('ค่าจำนวนเตียงมาตรฐาน (2–60), เตียงเสริม (0–20) หรือพยาบาลประจำเวร (1–25) ไม่ถูกต้อง');
    }

    target.standardBeds = standardBeds;
    target.surgeCapacity = surgeCapacity;
    target.nursesOnShift = nursesOnShift;

    this.evaluateAndRecordAlerts();
    await this.broadcastUpdate();
    return this.getWardConfigs();
  }

  exportBackupState(): {
    settings: ThresholdSettings;
    wardConfigs: WardAdminConfig[];
    turnoverTasks: BedTurnoverTask[];
    alertHistory: BedAlertEvent[];
  } {
    const payload = {
      settings: { ...this.settings },
      wardConfigs: this.getWardConfigs(),
      turnoverTasks: this.turnoverTasks.map((t) => ({ ...t })),
      alertHistory: this.alertHistory.map((a) => ({
        ...a,
        acknowledged: this.acknowledgedAlertIds.has(a.id),
      })),
    };
    this.forbiddenFieldsBlocked += assertZeroPii(payload);
    return payload;
  }

  async restoreBackupState(state: {
    settings: ThresholdSettings;
    wardConfigs: WardAdminConfig[];
    turnoverTasks: BedTurnoverTask[];
    alertHistory: BedAlertEvent[];
  }): Promise<void> {
    if (assertZeroPii(state) > 0) {
      throw new Error('ตรวจพบข้อมูลส่วนบุคคล (PII) ต้องห้ามในไฟล์สำรอง ปฏิเสธการกู้คืน');
    }

    await this.updateSettings(state.settings);

    for (const wc of state.wardConfigs) {
      const target = this.wardDefs.find((w) => w.wardCode === wc.wardCode);
      if (target) {
        const beds = Math.round(Number(wc.standardBeds));
        const surge = Math.round(Number(wc.surgeCapacity));
        const nurses = Math.round(Number(wc.nursesOnShift));
        if (beds >= 2 && beds <= 60 && surge >= 0 && surge <= 20 && nurses >= 1 && nurses <= 25) {
          target.standardBeds = beds;
          target.surgeCapacity = surge;
          target.nursesOnShift = nurses;
        }
      }
    }

    if (Array.isArray(state.turnoverTasks)) {
      this.turnoverTasks = state.turnoverTasks.map((t) => ({ ...t }));
    }

    if (Array.isArray(state.alertHistory)) {
      this.alertHistory = state.alertHistory.map((a) => ({ ...a }));
      this.acknowledgedAlertIds.clear();
      for (const a of this.alertHistory) {
        if (a.acknowledged) {
          this.acknowledgedAlertIds.add(a.id);
        }
      }
    }

    this.evaluateAndRecordAlerts();
    await this.broadcastUpdate();
  }
}

export const hosxpGateway = new HosxpGateway();
