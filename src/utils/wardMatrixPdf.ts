import { jsPDF } from 'jspdf';
import type { AnonymousBedCase, ThresholdSettings, TimeWindow, WardSummary } from '../types/ipd';

export interface WardMatrixReportMeta {
  hospitalName: string;
  generatedAt: string;
  timeWindow: TimeWindow;
  selectedDoctorToken: string;
  selectedWardCode: string;
  bedFilterLabel: string;
  settings: ThresholdSettings;
}

const FONT_SANS = "'Noto Sans Thai', 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif";
const FONT_MONO = "'JetBrains Mono', 'Noto Sans Thai', ui-monospace, monospace";

// A4 Landscape logical canvas (96 DPI -> 2x HiDPI backing store)
const PAGE_W = 1123;
const PAGE_H = 794;
const SCALE = 2;
const MARGIN_X = 38;
const HEADER_TOP = 32;
const FOOTER_Y = PAGE_H - 26;
const CONTENT_BOTTOM = PAGE_H - 46;
const CONTENT_W = PAGE_W - MARGIN_X * 2;

const FORBIDDEN_EXPORT_KEYS = new Set([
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
  'doctorname',
  'inchargedoctor',
  'rawdoctorcode',
  'licenseno',
]);

function verifyZeroPiiWards(wards: WardSummary[]): void {
  const inspect = (node: unknown): void => {
    if (Array.isArray(node)) {
      for (const item of node) inspect(item);
      return;
    }
    if (node && typeof node === 'object') {
      for (const [k, v] of Object.entries(node)) {
        if (FORBIDDEN_EXPORT_KEYS.has(k.toLowerCase())) {
          throw new Error(`ตรวจพบฟิลด์ข้อมูลส่วนบุคคลต้องห้าม (${k}) ยกเลิกการส่งออก PDF`);
        }
        inspect(v);
      }
    }
  };
  inspect(wards);
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill?: string,
  stroke?: string,
  dashed = false
): void {
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1;
    if (dashed) {
      ctx.setLineDash([4, 3]);
    }
    ctx.stroke();
  }
  ctx.restore();
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let cut = text;
  while (cut.length > 1 && ctx.measureText(`${cut}…`).width > maxWidth) {
    cut = cut.slice(0, -1);
  }
  return `${cut}…`;
}

function createPageCanvas(): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = PAGE_W * SCALE;
  canvas.height = PAGE_H * SCALE;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('เบราว์เซอร์ไม่รองรับ Canvas 2D สำหรับสร้างไฟล์ PDF');
  }
  ctx.scale(SCALE, SCALE);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, PAGE_W, PAGE_H);
  return { canvas, ctx };
}

function drawReportHeader(
  ctx: CanvasRenderingContext2D,
  meta: WardMatrixReportMeta,
  isContinuation: boolean
): number {
  const timeLabel =
    meta.timeWindow === 'realtime'
      ? 'ข้อมูลเรียลไทม์'
      : meta.timeWindow === '7d'
      ? 'ย้อนหลัง 7 วัน'
      : 'ย้อนหลัง 30 วัน';
  const docLabel =
    meta.selectedDoctorToken === 'ALL'
      ? 'แพทย์ผู้ดูแลทั้งหมด'
      : `เฉพาะแพทย์ ${meta.selectedDoctorToken}`;
  const formattedTime = new Date(meta.generatedAt).toLocaleString('th-TH', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  // Top accent bar
  ctx.fillStyle = '#115E59';
  ctx.fillRect(MARGIN_X, HEADER_TOP, CONTENT_W, 3);

  ctx.fillStyle = '#0F172A';
  ctx.font = `700 16px ${FONT_SANS}`;
  ctx.fillText(
    `${meta.hospitalName} — รายงานความหนาแน่นเตียงและผังเตียงผู้ป่วยใน (Ward Capacity & Bed Matrix)${
      isContinuation ? ' (ต่อ)' : ''
    }`,
    MARGIN_X,
    HEADER_TOP + 24
  );

  ctx.fillStyle = '#475569';
  ctx.font = `400 11px ${FONT_SANS}`;
  ctx.fillText(
    `กรอบเวลา: ${timeLabel}  ·  ตัวกรอง: ${meta.bedFilterLabel}  ·  ${docLabel}  ·  อัปเดตเมื่อ ${formattedTime}`,
    MARGIN_X,
    HEADER_TOP + 43
  );

  // Right-aligned Zero-PII verification badge text (unboxed)
  ctx.save();
  ctx.textAlign = 'right';
  ctx.fillStyle = '#047857';
  ctx.font = `600 11px ${FONT_SANS}`;
  ctx.fillText('PDPA-by-Design · Zero PII (PT / AD / MD)', MARGIN_X + CONTENT_W, HEADER_TOP + 23);
  ctx.fillStyle = '#64748B';
  ctx.font = `400 10px ${FONT_SANS}`;
  ctx.fillText(
    `เกณฑ์เฝ้าระวัง ${meta.settings.warningOccupancyPct}% / วิกฤต ${meta.settings.criticalOccupancyPct}% / Long-Stay ≥${meta.settings.longStayThresholdDays} วัน`,
    MARGIN_X + CONTENT_W,
    HEADER_TOP + 43
  );
  ctx.restore();

  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(MARGIN_X, HEADER_TOP + 54);
  ctx.lineTo(MARGIN_X + CONTENT_W, HEADER_TOP + 54);
  ctx.stroke();

  return HEADER_TOP + 68;
}

function drawSummaryKpis(
  ctx: CanvasRenderingContext2D,
  y: number,
  wards: WardSummary[],
  settings: ThresholdSettings
): number {
  const totalStd = wards.reduce((s, w) => s + w.standardBeds, 0);
  const totalOcc = wards.reduce((s, w) => s + w.occupiedBeds, 0);
  const totalSurge = wards.reduce((s, w) => s + w.surgeBedsInUse, 0);
  const totalAvail = wards.reduce((s, w) => s + w.availableBeds, 0);
  const totalNurses = wards.reduce((s, w) => s + w.nursesOnShift, 0);
  const totalLongStay = wards.reduce((s, w) => s + w.longStayCount, 0);
  const totalReadmit = wards.reduce((s, w) => s + w.readmissions28dCount, 0);
  const totalReqHours = wards.reduce((s, w) => s + w.requiredCareHours, 0);
  const totalAvailHours = wards.reduce((s, w) => s + w.availableCareHours, 0);

  const borPct = totalStd > 0 ? ((totalOcc / totalStd) * 100).toFixed(1) : '0.0';
  const workloadPct = totalAvailHours > 0 ? ((totalReqHours / totalAvailHours) * 100).toFixed(1) : '0.0';
  const awaitingClean = wards
    .flatMap((w) => w.beds)
    .filter((b) => !b.occupied && b.housekeepingStatus !== 'ready').length;

  const cards = [
    {
      label: 'อัตราการครองเตียงรวม (BOR)',
      value: `${borPct}%`,
      sub: `ครอง ${totalOcc}/${totalStd} เตียง${totalSurge > 0 ? ` (+เสริม ${totalSurge})` : ''}`,
      accent: Number(borPct) >= settings.criticalOccupancyPct ? '#B91C1C' : '#0F172A',
    },
    {
      label: 'เตียงว่างพร้อมรับ / รอทำความสะอาด',
      value: `${Math.max(0, totalAvail - awaitingClean)} เตียง`,
      sub: `ว่างทั้งหมด ${totalAvail} · รอทำความสะอาด/ฆ่าเชื้อ ${awaitingClean}`,
      accent: '#0F766E',
    },
    {
      label: `ผู้ป่วยนอนนาน ≥${settings.longStayThresholdDays} วัน / รับซ้ำ`,
      value: `${totalLongStay} ราย`,
      sub: `รับเข้าซ้ำ ≤28 วัน: ${totalReadmit} ราย`,
      accent: totalLongStay > 0 ? '#B45309' : '#0F172A',
    },
    {
      label: 'ภาระงานพยาบาลรวม (Workload)',
      value: `${workloadPct}%`,
      sub: `พยาบาล ${totalNurses} คน/เวร (${totalReqHours.toFixed(1)}/${totalAvailHours} ชม.)`,
      accent: Number(workloadPct) > settings.maxWorkloadPct ? '#B91C1C' : '#0F172A',
    },
  ];

  const gap = 12;
  const cardW = (CONTENT_W - gap * 3) / 4;
  const cardH = 62;

  cards.forEach((c, idx) => {
    const cx = MARGIN_X + idx * (cardW + gap);
    drawRoundedRect(ctx, cx, y, cardW, cardH, 6, '#F8FAFC', '#E2E8F0');
    ctx.fillStyle = '#475569';
    ctx.font = `500 10.5px ${FONT_SANS}`;
    ctx.fillText(c.label, cx + 12, y + 18);

    ctx.fillStyle = c.accent;
    ctx.font = `700 18px ${FONT_MONO}`;
    ctx.fillText(c.value, cx + 12, y + 39);

    ctx.fillStyle = '#64748B';
    ctx.font = `400 10px ${FONT_SANS}`;
    ctx.fillText(truncateText(ctx, c.sub, cardW - 24), cx + 12, y + 54);
  });

  return y + cardH + 14;
}

function drawWardSummaryTable(
  ctx: CanvasRenderingContext2D,
  y: number,
  wards: WardSummary[]
): number {
  ctx.fillStyle = '#0F172A';
  ctx.font = `600 12.5px ${FONT_SANS}`;
  ctx.fillText('ตารางสรุปความหนาแน่นและภาระงานรายหอผู้ป่วย (Ward Capacity Summary)', MARGIN_X, y + 12);

  const tableY = y + 20;
  const rowH = 23;
  const headerH = 24;
  const cols: Array<{ label: string; w: number; align: 'left' | 'right' }> = [
    { label: 'หอผู้ป่วยใน (Ward)', w: 250, align: 'left' },
    { label: 'ประเภท', w: 155, align: 'left' },
    { label: 'เตียง (+เสริม)', w: 86, align: 'right' },
    { label: 'ครองเตียง', w: 72, align: 'right' },
    { label: 'ว่าง', w: 56, align: 'right' },
    { label: 'BOR %', w: 68, align: 'right' },
    { label: 'สถานะ', w: 88, align: 'left' },
    { label: 'ALOS (วัน)', w: 74, align: 'right' },
    { label: 'นอนนาน', w: 66, align: 'right' },
    { label: 'พยาบาล', w: 66, align: 'right' },
    { label: 'Workload', w: 66, align: 'right' },
  ];

  // Header row
  drawRoundedRect(ctx, MARGIN_X, tableY, CONTENT_W, headerH, 4, '#F1F5F9', '#CBD5E1');
  let xCursor = MARGIN_X;
  ctx.fillStyle = '#334155';
  ctx.font = `600 10.5px ${FONT_SANS}`;
  cols.forEach((col) => {
    ctx.save();
    if (col.align === 'right') {
      ctx.textAlign = 'right';
      ctx.fillText(col.label, xCursor + col.w - 8, tableY + 16);
    } else {
      ctx.textAlign = 'left';
      ctx.fillText(col.label, xCursor + 8, tableY + 16);
    }
    ctx.restore();
    xCursor += col.w;
  });

  let curY = tableY + headerH;
  wards.forEach((w, idx) => {
    ctx.fillStyle = idx % 2 === 1 ? '#F8FAFC' : '#FFFFFF';
    ctx.fillRect(MARGIN_X, curY, CONTENT_W, rowH);
    ctx.strokeStyle = '#E2E8F0';
    ctx.beginPath();
    ctx.moveTo(MARGIN_X, curY + rowH);
    ctx.lineTo(MARGIN_X + CONTENT_W, curY + rowH);
    ctx.stroke();

    const statusLabel =
      w.alertStatus === 'critical'
        ? 'วิกฤตเตียงเต็ม'
        : w.alertStatus === 'warning'
        ? 'เฝ้าระวังใกล้เต็ม'
        : 'ระดับปกติ';
    const statusColor =
      w.alertStatus === 'critical'
        ? '#B91C1C'
        : w.alertStatus === 'warning'
        ? '#B45309'
        : '#047857';

    const cells: Array<{ text: string; mono?: boolean; color?: string; bold?: boolean }> = [
      { text: w.wardName, bold: true },
      { text: w.wardType, color: '#475569' },
      { text: `${w.standardBeds}${w.surgeCapacity > 0 ? ` (+${w.surgeCapacity})` : ''}`, mono: true },
      { text: `${w.occupiedBeds}`, mono: true, bold: true },
      { text: `${w.availableBeds}`, mono: true },
      { text: `${w.occupancyPct}%`, mono: true, color: statusColor, bold: true },
      { text: statusLabel, color: statusColor, bold: true },
      { text: `${w.alosDays}`, mono: true },
      { text: `${w.longStayCount} ราย`, mono: true },
      { text: `${w.nursesOnShift} คน`, mono: true },
      { text: `${w.workloadPct}%`, mono: true, bold: true },
    ];

    let cx = MARGIN_X;
    cells.forEach((cell, cIdx) => {
      const col = cols[cIdx];
      ctx.save();
      ctx.fillStyle = cell.color ?? '#0F172A';
      ctx.font = `${cell.bold ? 600 : 400} 10.5px ${cell.mono ? FONT_MONO : FONT_SANS}`;
      if (col.align === 'right') {
        ctx.textAlign = 'right';
        ctx.fillText(truncateText(ctx, cell.text, col.w - 14), cx + col.w - 8, curY + 15);
      } else {
        ctx.textAlign = 'left';
        ctx.fillText(truncateText(ctx, cell.text, col.w - 14), cx + 8, curY + 15);
      }
      ctx.restore();
      cx += col.w;
    });

    curY += rowH;
  });

  return curY + 16;
}

function drawBedCard(
  ctx: CanvasRenderingContext2D,
  bed: AnonymousBedCase,
  x: number,
  y: number,
  w: number,
  h: number,
  longStayThresholdDays: number
): void {
  const isLongStay = bed.occupied && bed.losDays >= longStayThresholdDays;

  let fill = '#FFFFFF';
  let stroke = '#CBD5E1';
  let dashed = false;

  if (!bed.occupied) {
    dashed = bed.housekeepingStatus === 'ready';
    if (bed.housekeepingStatus === 'awaiting_clean') {
      fill = '#FFFBEB';
      stroke = '#F59E0B';
    } else if (bed.housekeepingStatus === 'cleaning') {
      fill = '#F0FDFA';
      stroke = '#0F766E';
    } else {
      fill = '#F8FAFC';
      stroke = '#CBD5E1';
    }
  } else if (bed.isSurgeBed) {
    fill = '#FEF2F2';
    stroke = '#FCA5A5';
  } else if (isLongStay) {
    fill = '#FFFBEB';
    stroke = '#FCD34D';
  }

  drawRoundedRect(ctx, x, y, w, h, 5, fill, stroke, dashed);

  // Row 1: Bed Code + Right Token/Status
  ctx.fillStyle = '#0F172A';
  ctx.font = `700 11px ${FONT_MONO}`;
  const bedTitle = bed.isSurgeBed ? `${bed.bedCode} (เสริม)` : bed.bedCode;
  ctx.fillText(bedTitle, x + 9, y + 16);

  ctx.save();
  ctx.textAlign = 'right';
  if (bed.occupied) {
    ctx.fillStyle = '#115E59';
    ctx.font = `700 11px ${FONT_MONO}`;
    ctx.fillText(bed.anonymousPatientToken ?? '-', x + w - 9, y + 16);
  } else if (bed.housekeepingStatus === 'awaiting_clean') {
    ctx.fillStyle = '#B45309';
    ctx.font = `600 10px ${FONT_SANS}`;
    ctx.fillText(`รอทำความสะอาด (${bed.turnoverElapsedMinutes ?? 1} น.)`, x + w - 9, y + 16);
  } else if (bed.housekeepingStatus === 'cleaning') {
    ctx.fillStyle = '#0F766E';
    ctx.font = `600 10px ${FONT_SANS}`;
    ctx.fillText(`กำลังฆ่าเชื้อ (${bed.turnoverElapsedMinutes ?? 1} น.)`, x + w - 9, y + 16);
  } else {
    ctx.fillStyle = '#047857';
    ctx.font = `600 10px ${FONT_SANS}`;
    ctx.fillText('ว่าง · พร้อมรับ', x + w - 9, y + 16);
  }
  ctx.restore();

  if (bed.occupied) {
    // Row 2: AD-XXXX · MD-XXXX | LOS
    ctx.fillStyle = '#475569';
    ctx.font = `500 10px ${FONT_MONO}`;
    ctx.fillText(
      `${bed.anonymousAdmissionToken ?? '-'} · ${bed.anonymousDoctorToken ?? '-'}`,
      x + 9,
      y + 31
    );

    ctx.save();
    ctx.textAlign = 'right';
    ctx.fillStyle = isLongStay ? '#B45309' : '#334155';
    ctx.font = `600 10px ${FONT_SANS}`;
    ctx.fillText(`นอน ${bed.losDays} วัน`, x + w - 9, y + 31);
    ctx.restore();

    // Row 3: Diagnostic Group
    ctx.fillStyle = '#334155';
    ctx.font = `400 10px ${FONT_SANS}`;
    ctx.fillText(truncateText(ctx, bed.diagnosticGroup ?? '', w - 18), x + 9, y + 46);

    // Row 4: Acuity + flags
    const flags: string[] = [`ความรุนแรงระดับ ${bed.acuityLevel ?? '-'}`];
    if (bed.isReadmission28d) flags.push('รับซ้ำ ≤28 วัน');
    if (bed.expectedDischargeToday) flags.push('จำหน่ายวันนี้');
    ctx.fillStyle = bed.isReadmission28d ? '#B45309' : '#64748B';
    ctx.font = `500 9.5px ${FONT_SANS}`;
    ctx.fillText(truncateText(ctx, flags.join(' · '), w - 18), x + 9, y + 60);
  } else {
    ctx.fillStyle = '#64748B';
    ctx.font = `400 10px ${FONT_SANS}`;
    const emptyDesc =
      bed.housekeepingStatus === 'awaiting_clean'
        ? 'จำหน่ายผู้ป่วยแล้ว · แจ้งทีมแม่บ้าน'
        : bed.housekeepingStatus === 'cleaning'
        ? 'กำลังทำความสะอาดและฆ่าเชื้อเตียง'
        : 'เตียงว่างพร้อมรับผู้ป่วยใหม่';
    ctx.fillText(truncateText(ctx, emptyDesc, w - 18), x + 9, y + 40);
  }
}

export async function generateWardBedMatrixPdf(
  allWardsForSummary: WardSummary[],
  wardSections: Array<{ ward: WardSummary; beds: AnonymousBedCase[] }>,
  meta: WardMatrixReportMeta
): Promise<string> {
  verifyZeroPiiWards(allWardsForSummary);

  if (typeof document !== 'undefined' && 'fonts' in document) {
    await document.fonts.ready;
  }

  const pages: Array<{ canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D }> = [];
  let currentPage = createPageCanvas();
  pages.push(currentPage);

  let cursorY = drawReportHeader(currentPage.ctx, meta, false);
  cursorY = drawSummaryKpis(currentPage.ctx, cursorY, allWardsForSummary, meta.settings);
  cursorY = drawWardSummaryTable(currentPage.ctx, cursorY, allWardsForSummary);

  const cols = 4;
  const colGap = 10;
  const rowGap = 9;
  const cardW = (CONTENT_W - colGap * (cols - 1)) / cols;
  const cardH = 68;
  const wardBannerH = 30;

  for (const { ward, beds } of wardSections) {
    const rowsNeeded = Math.max(1, Math.ceil(beds.length / cols));
    const minBlockHeight = wardBannerH + cardH + 12;

    // Start new page if ward banner + first row of beds won't fit cleanly
    if (cursorY + minBlockHeight > CONTENT_BOTTOM) {
      currentPage = createPageCanvas();
      pages.push(currentPage);
      cursorY = drawReportHeader(currentPage.ctx, meta, true);
    }

    const drawWardBanner = (ctx: CanvasRenderingContext2D, y: number, cont: boolean): number => {
      const statusLabel =
        ward.alertStatus === 'critical'
          ? 'วิกฤตเตียงเต็ม'
          : ward.alertStatus === 'warning'
          ? 'เฝ้าระวังใกล้เต็ม'
          : 'ระดับปกติ';
      const statusColor =
        ward.alertStatus === 'critical'
          ? '#B91C1C'
          : ward.alertStatus === 'warning'
          ? '#B45309'
          : '#047857';

      drawRoundedRect(ctx, MARGIN_X, y, CONTENT_W, 24, 4, '#F1F5F9', '#CBD5E1');
      ctx.fillStyle = '#0F172A';
      ctx.font = `700 12px ${FONT_SANS}`;
      ctx.fillText(
        `ผังเตียง: ${ward.wardName}${cont ? ' (ต่อ)' : ''}`,
        MARGIN_X + 10,
        y + 16
      );

      ctx.save();
      ctx.textAlign = 'right';
      ctx.fillStyle = statusColor;
      ctx.font = `600 11px ${FONT_SANS}`;
      ctx.fillText(
        `${statusLabel} (${ward.occupancyPct}%) · ครอง ${ward.occupiedBeds}/${ward.standardBeds} เตียง · ALOS ${ward.alosDays} วัน · Workload ${ward.workloadPct}%`,
        MARGIN_X + CONTENT_W - 10,
        y + 16
      );
      ctx.restore();
      return y + wardBannerH;
    };

    cursorY = drawWardBanner(currentPage.ctx, cursorY, false);

    if (beds.length === 0) {
      currentPage.ctx.fillStyle = '#64748B';
      currentPage.ctx.font = `400 11px ${FONT_SANS}`;
      currentPage.ctx.fillText('ไม่พบเตียงที่ตรงกับเงื่อนไขตัวกรองในหอผู้ป่วยนี้', MARGIN_X + 8, cursorY + 16);
      cursorY += 34;
      continue;
    }

    for (let r = 0; r < rowsNeeded; r += 1) {
      if (cursorY + cardH > CONTENT_BOTTOM) {
        currentPage = createPageCanvas();
        pages.push(currentPage);
        cursorY = drawReportHeader(currentPage.ctx, meta, true);
        cursorY = drawWardBanner(currentPage.ctx, cursorY, true);
      }

      for (let c = 0; c < cols; c += 1) {
        const idx = r * cols + c;
        if (idx >= beds.length) break;
        const bx = MARGIN_X + c * (cardW + colGap);
        drawBedCard(
          currentPage.ctx,
          beds[idx],
          bx,
          cursorY,
          cardW,
          cardH,
          meta.settings.longStayThresholdDays
        );
      }

      cursorY += cardH + rowGap;
    }

    cursorY += 8;
  }

  // Stamp page footers and build PDF document
  const pdf = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const totalPages = pages.length;
  pages.forEach((p, idx) => {
    const { ctx, canvas } = p;
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(MARGIN_X, FOOTER_Y - 12);
    ctx.lineTo(MARGIN_X + CONTENT_W, FOOTER_Y - 12);
    ctx.stroke();

    ctx.fillStyle = '#64748B';
    ctx.font = `400 10px ${FONT_SANS}`;
    ctx.fillText(
      'เอกสารรายงานผู้บริหาร ร.พ.ดอนพุด · ป้องกันข้อมูลส่วนบุคคล PDPA-by-Design (ไม่แสดง HN/AN หรือชื่อผู้ป่วยจริง)',
      MARGIN_X,
      FOOTER_Y
    );

    ctx.save();
    ctx.textAlign = 'right';
    ctx.font = `600 10px ${FONT_MONO}`;
    ctx.fillText(`หน้า ${idx + 1} / ${totalPages}`, MARGIN_X + CONTENT_W, FOOTER_Y);
    ctx.restore();

    if (idx > 0) {
      pdf.addPage('a4', 'landscape');
    }
    const dataUrl = canvas.toDataURL('image/png');
    pdf.addImage(dataUrl, 'PNG', 0, 0, 297, 210, undefined, 'FAST');
  });

  const dateStamp = meta.generatedAt.slice(0, 10);
  const wardSuffix = meta.selectedWardCode === 'ALL' ? 'all_wards' : `ward_${meta.selectedWardCode}`;
  const fileName = `donphut_ward_bed_matrix_${wardSuffix}_${dateStamp}.pdf`;
  pdf.save(fileName);
  return fileName;
}
