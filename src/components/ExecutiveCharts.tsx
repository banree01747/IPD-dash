import { useState } from 'react';
import type { DailyTrendPoint, HourlyFlowPoint, LosDistributionBucket } from '../types/ipd';

interface TrendChartProps {
  data: DailyTrendPoint[];
  warningPct: number;
  criticalPct: number;
}

export function OccupancyTrendChart({ data, warningPct, criticalPct }: TrendChartProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (data.length === 0) {
    return (
      <div className="h-64 flex items-center justify-center text-sm text-slate-500 dark:text-slate-400">
        ยังไม่มีข้อมูลแนวโน้มย้อนหลัง
      </div>
    );
  }

  const width = 760;
  const height = 240;
  const padLeft = 42;
  const padRight = 18;
  const padTop = 20;
  const padBottom = 34;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const maxY = Math.max(115, criticalPct + 10, ...data.map((d) => d.occupancyPct + 5));
  const minY = 50;

  const getX = (idx: number) =>
    padLeft + (data.length > 1 ? (idx / (data.length - 1)) * plotW : plotW / 2);
  const getY = (val: number) => {
    const clamped = Math.max(minY, Math.min(maxY, val));
    return padTop + plotH - ((clamped - minY) / (maxY - minY)) * plotH;
  };

  const linePath = data
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${getX(i).toFixed(1)} ${getY(pt.occupancyPct).toFixed(1)}`)
    .join(' ');

  const areaPath = `${linePath} L ${getX(data.length - 1).toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${getX(0).toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`;

  const yWarning = getY(warningPct);
  const yCritical = getY(criticalPct);
  const activePoint = hoveredIdx !== null ? data[hoveredIdx] : data[data.length - 1];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 bg-teal-800 dark:bg-teal-400 inline-block" />
            อัตราครองเตียง (%)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 border-t border-dashed border-amber-600 inline-block" />
            เกณฑ์เฝ้าระวัง {warningPct}%
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 border-t border-dashed border-red-600 inline-block" />
            เกณฑ์วิกฤต {criticalPct}%
          </span>
        </div>
        {activePoint && (
          <div className="font-mono-tabular text-xs text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-2.5 py-1 rounded">
            {activePoint.dateLabel} · BOR {activePoint.occupancyPct}% ({activePoint.occupiedBeds} เตียง) · รับเข้า{' '}
            {activePoint.admissionsCount} · จำหน่าย {activePoint.dischargesCount} · ALOS {activePoint.alosDays} วัน
          </div>
        )}
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full min-w-[540px] h-60 select-none"
          role="img"
          aria-label="กราฟแนวโน้มอัตราครองเตียงย้อนหลัง 14 วัน"
        >
          <defs>
            <linearGradient id="borAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0f766e" stopOpacity="0.18" />
              <stop offset="100%" stopColor="#0f766e" stopOpacity="0.01" />
            </linearGradient>
          </defs>

          {[60, 75, 90, 105].map((tick) => {
            if (tick < minY || tick > maxY) return null;
            const y = getY(tick);
            return (
              <g key={tick}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  className="stroke-slate-200 dark:stroke-slate-800"
                  strokeWidth="1"
                />
                <text
                  x={padLeft - 8}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-slate-400 dark:fill-slate-500 text-[10px] font-mono-tabular"
                >
                  {tick}%
                </text>
              </g>
            );
          })}

          {/* Warning & Critical Threshold Lines */}
          <line
            x1={padLeft}
            y1={yWarning}
            x2={width - padRight}
            y2={yWarning}
            stroke="#d97706"
            strokeWidth="1.25"
            strokeDasharray="4 4"
          />
          <line
            x1={padLeft}
            y1={yCritical}
            x2={width - padRight}
            y2={yCritical}
            stroke="#dc2626"
            strokeWidth="1.25"
            strokeDasharray="4 4"
          />

          <path d={areaPath} fill="url(#borAreaGrad)" />
          <path d={linePath} fill="none" className="stroke-teal-800 dark:stroke-teal-400" strokeWidth="2.25" strokeLinejoin="round" />

          {data.map((pt, i) => {
            const x = getX(i);
            const y = getY(pt.occupancyPct);
            const isActive = hoveredIdx === i || (hoveredIdx === null && i === data.length - 1);
            const pointColor =
              pt.occupancyPct >= criticalPct
                ? '#dc2626'
                : pt.occupancyPct >= warningPct
                ? '#d97706'
                : '#14b8a6';

            return (
              <g key={pt.isoDate}>
                {(i % 2 === 0 || i === data.length - 1) && (
                  <text
                    x={x}
                    y={height - 10}
                    textAnchor="middle"
                    className="fill-slate-500 dark:fill-slate-400 text-[10px]"
                  >
                    {i === data.length - 1 ? 'วันนี้' : pt.dateLabel}
                  </text>
                )}

                <circle
                  cx={x}
                  cy={y}
                  r={isActive ? 5 : 3.2}
                  fill={pointColor}
                  className="stroke-white dark:stroke-slate-900"
                  strokeWidth="1.5"
                />

                <rect
                  x={x - plotW / data.length / 2}
                  y={padTop}
                  width={plotW / data.length}
                  height={plotH}
                  fill="transparent"
                  className="cursor-pointer"
                  onMouseEnter={() => setHoveredIdx(i)}
                  onMouseLeave={() => setHoveredIdx(null)}
                />
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

interface HourlyFlowChartProps {
  data: HourlyFlowPoint[];
  peakAdmissionHourLabel: string;
  peakAdmissionCount: number;
  peakAdmissionShift: string;
  peakDischargeHourLabel: string;
  peakDischargeCount: number;
  peakDischargeShift: string;
}

type FlowDisplayMode = 'both' | 'admit' | 'discharge';

export function HourlyAdmissionDischargeChart({
  data,
  peakAdmissionHourLabel,
  peakAdmissionCount,
  peakAdmissionShift,
  peakDischargeHourLabel,
  peakDischargeCount,
  peakDischargeShift,
}: HourlyFlowChartProps) {
  const [displayMode, setDisplayMode] = useState<FlowDisplayMode>('both');
  const [hoveredHour, setHoveredHour] = useState<number | null>(null);

  if (data.length === 0) {
    return (
      <div className="h-64 flex items-center justify-center text-sm text-slate-500 dark:text-slate-400">
        ยังไม่มีข้อมูลช่วงเวลารับเข้า-จำหน่าย
      </div>
    );
  }

  const width = 920;
  const height = 250;
  const padLeft = 36;
  const padRight = 16;
  const padTop = 28;
  const padBottom = 34;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const maxVal = Math.max(
    4,
    ...data.map((d) =>
      displayMode === 'admit'
        ? d.admissionsCount
        : displayMode === 'discharge'
        ? d.dischargesCount
        : Math.max(d.admissionsCount, d.dischargesCount)
    )
  );

  // Round up Y-axis ceiling to an even step for clean horizontal grid lines
  const yCeiling = Math.ceil(maxVal / 2) * 2;
  const groupW = plotW / 24;

  const getY = (val: number) => padTop + plotH - (val / yCeiling) * plotH;

  const peakAdmitHour = data.reduce(
    (best, cur) => (cur.admissionsCount > best.admissionsCount ? cur : best),
    data[0]
  ).hour;
  const peakDischargeHour = data.reduce(
    (best, cur) => (cur.dischargesCount > best.dischargesCount ? cur : best),
    data[0]
  ).hour;

  const inspectedPoint =
    hoveredHour !== null
      ? data[hoveredHour]
      : data.find((d) => d.hour === peakAdmitHour) ?? data[0];

  const yTicks = [0, Math.round(yCeiling / 2), yCeiling];

  return (
    <div className="space-y-4">
      {/* Top Peak Summary + Series Filter */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-xs bg-teal-700 inline-block shrink-0" />
            <span className="text-slate-600 dark:text-slate-400">รับเข้าหนาแน่นที่สุด:</span>
            <span className="font-mono-tabular font-semibold text-slate-900 dark:text-slate-100">
              {peakAdmissionHourLabel} ({peakAdmissionCount} ราย)
            </span>
            <span className="text-slate-500 dark:text-slate-400">· {peakAdmissionShift}</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-xs bg-amber-600 inline-block shrink-0" />
            <span className="text-slate-600 dark:text-slate-400">จำหน่ายหนาแน่นที่สุด:</span>
            <span className="font-mono-tabular font-semibold text-slate-900 dark:text-slate-100">
              {peakDischargeHourLabel} ({peakDischargeCount} ราย)
            </span>
            <span className="text-slate-500 dark:text-slate-400">· {peakDischargeShift}</span>
          </div>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-md self-start lg:self-auto">
          {(
            [
              { id: 'both', label: 'เปรียบเทียบรับเข้า–จำหน่าย' },
              { id: 'admit', label: 'เฉพาะรับเข้า' },
              { id: 'discharge', label: 'เฉพาะจำหน่าย' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setDisplayMode(tab.id)}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                displayMode === tab.id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Inspected Hour Readout */}
      {inspectedPoint && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded px-3 py-2">
          <div className="flex flex-wrap items-center gap-2 text-slate-700 dark:text-slate-300">
            <span className="font-mono-tabular font-semibold text-slate-900 dark:text-slate-100">
              ช่วงเวลา {inspectedPoint.hourLabel}–{String(inspectedPoint.hour).padStart(2, '0')}:59
            </span>
            <span aria-hidden="true">·</span>
            <span>{inspectedPoint.shiftName}</span>
          </div>
          <div className="flex flex-wrap items-center gap-4 font-mono-tabular">
            <span className="text-teal-800 dark:text-teal-400 font-semibold">
              รับเข้า {inspectedPoint.admissionsCount} ราย
            </span>
            <span className="text-amber-700 dark:text-amber-400 font-semibold">
              จำหน่าย {inspectedPoint.dischargesCount} ราย
            </span>
            <span
              className={`font-semibold ${
                inspectedPoint.netFlow > 0
                  ? 'text-red-700 dark:text-red-400'
                  : inspectedPoint.netFlow < 0
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              สุทธิ {inspectedPoint.netFlow > 0 ? `+${inspectedPoint.netFlow}` : inspectedPoint.netFlow} เตียง
            </span>
          </div>
        </div>
      )}

      {/* 24-Hour Grouped Bar SVG */}
      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full min-w-[640px] h-64 select-none"
          role="img"
          aria-label="กราฟแสดงช่วงเวลาที่มีการรับผู้ป่วยเข้าและจำหน่ายหนาแน่นที่สุดตลอด 24 ชั่วโมง"
        >
          {/* Shift Background Zones: Night (0-7), Morning (8-15), Evening (16-23) */}
          <rect
            x={padLeft}
            y={padTop}
            width={groupW * 8}
            height={plotH}
            className="fill-slate-50 dark:fill-slate-800/40"
          />
          <rect
            x={padLeft + groupW * 8}
            y={padTop}
            width={groupW * 8}
            height={plotH}
            className="fill-white dark:fill-slate-900"
          />
          <rect
            x={padLeft + groupW * 16}
            y={padTop}
            width={groupW * 8}
            height={plotH}
            className="fill-slate-50 dark:fill-slate-800/40"
          />

          {/* Shift Divider Lines & Header Labels */}
          <line
            x1={padLeft + groupW * 8}
            y1={padTop - 14}
            x2={padLeft + groupW * 8}
            y2={padTop + plotH}
            className="stroke-slate-300 dark:stroke-slate-700"
            strokeDasharray="3 3"
          />
          <line
            x1={padLeft + groupW * 16}
            y1={padTop - 14}
            x2={padLeft + groupW * 16}
            y2={padTop + plotH}
            className="stroke-slate-300 dark:stroke-slate-700"
            strokeDasharray="3 3"
          />

          <text
            x={padLeft + groupW * 4}
            y={14}
            textAnchor="middle"
            className="fill-slate-500 dark:fill-slate-400 text-[10px] font-medium"
          >
            เวรดึก (00:00–07:59)
          </text>
          <text
            x={padLeft + groupW * 12}
            y={14}
            textAnchor="middle"
            className="fill-slate-700 dark:fill-slate-200 text-[10px] font-semibold"
          >
            เวรเช้า (08:00–15:59)
          </text>
          <text
            x={padLeft + groupW * 20}
            y={14}
            textAnchor="middle"
            className="fill-slate-500 dark:fill-slate-400 text-[10px] font-medium"
          >
            เวรบ่าย (16:00–23:59)
          </text>

          {/* Horizontal Y-Axis Ticks */}
          {yTicks.map((tick) => {
            const y = getY(tick);
            return (
              <g key={tick}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  className="stroke-slate-200 dark:stroke-slate-800"
                  strokeWidth="1"
                />
                <text
                  x={padLeft - 6}
                  y={y + 3.5}
                  textAnchor="end"
                  className="fill-slate-400 dark:fill-slate-500 text-[10px] font-mono-tabular"
                >
                  {tick}
                </text>
              </g>
            );
          })}

          {/* Hourly Bars */}
          {data.map((pt) => {
            const groupX = padLeft + pt.hour * groupW;
            const isHovered = hoveredHour === pt.hour;
            const barW = displayMode === 'both' ? Math.max(7, groupW * 0.34) : Math.max(10, groupW * 0.54);
            const admitX =
              displayMode === 'both' ? groupX + groupW * 0.14 : groupX + (groupW - barW) / 2;
            const dchX =
              displayMode === 'both' ? groupX + groupW * 0.52 : groupX + (groupW - barW) / 2;

            const admitH = (pt.admissionsCount / yCeiling) * plotH;
            const dchH = (pt.dischargesCount / yCeiling) * plotH;
            const admitY = padTop + plotH - admitH;
            const dchY = padTop + plotH - dchH;

            const isPeakAdmit = pt.hour === peakAdmitHour && pt.admissionsCount > 0;
            const isPeakDch = pt.hour === peakDischargeHour && pt.dischargesCount > 0;

            return (
              <g key={pt.hour}>
                {isHovered && (
                  <rect
                    x={groupX + 1}
                    y={padTop}
                    width={groupW - 2}
                    height={plotH}
                    className="fill-slate-200/50 dark:fill-slate-700/40"
                    rx="2"
                  />
                )}

                {displayMode !== 'discharge' && pt.admissionsCount > 0 && (
                  <>
                    <rect
                      x={admitX}
                      y={admitY}
                      width={barW}
                      height={admitH}
                      fill={isPeakAdmit ? '#0f766e' : '#14b8a6'}
                      rx="1.5"
                    />
                    {isPeakAdmit && (
                      <text
                        x={admitX + barW / 2}
                        y={Math.max(padTop + 8, admitY - 4)}
                        textAnchor="middle"
                        className="fill-teal-800 dark:fill-teal-300 text-[9px] font-bold font-mono-tabular"
                      >
                        {pt.admissionsCount}
                      </text>
                    )}
                  </>
                )}

                {displayMode !== 'admit' && pt.dischargesCount > 0 && (
                  <>
                    <rect
                      x={dchX}
                      y={dchY}
                      width={barW}
                      height={dchH}
                      fill={isPeakDch ? '#b45309' : '#f59e0b'}
                      rx="1.5"
                    />
                    {isPeakDch && (
                      <text
                        x={dchX + barW / 2}
                        y={Math.max(padTop + 8, dchY - 4)}
                        textAnchor="middle"
                        className="fill-amber-800 dark:fill-amber-300 text-[9px] font-bold font-mono-tabular"
                      >
                        {pt.dischargesCount}
                      </text>
                    )}
                  </>
                )}

                {pt.hour % 2 === 0 && (
                  <text
                    x={groupX + groupW / 2}
                    y={height - 10}
                    textAnchor="middle"
                    className={`text-[10px] font-mono-tabular ${
                      isHovered
                        ? 'fill-slate-900 dark:fill-slate-100 font-semibold'
                        : 'fill-slate-500 dark:fill-slate-400'
                    }`}
                  >
                    {String(pt.hour).padStart(2, '0')}
                  </text>
                )}

                <rect
                  x={groupX}
                  y={padTop}
                  width={groupW}
                  height={plotH}
                  fill="transparent"
                  className="cursor-pointer"
                  onMouseEnter={() => setHoveredHour(pt.hour)}
                  onMouseLeave={() => setHoveredHour(null)}
                />
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

interface LosChartProps {
  buckets: LosDistributionBucket[];
}

export function LosDistributionBars({ buckets }: LosChartProps) {
  const maxCount = Math.max(1, ...buckets.map((b) => b.count));

  return (
    <div className="space-y-3">
      {buckets.map((bucket) => {
        const widthPct = Math.round((bucket.count / maxCount) * 100);
        const isLongStay = bucket.rangeKey === '7-14d' || bucket.rangeKey === '>14d';
        return (
          <div key={bucket.rangeKey} className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-300">{bucket.label}</span>
              <span className="font-mono-tabular text-slate-600 dark:text-slate-400">
                {bucket.count} ราย ({bucket.sharePct}%)
              </span>
            </div>
            <div className="h-2.5 w-full bg-slate-100 dark:bg-slate-800 rounded-sm overflow-hidden">
              <div
                className={`h-full transition-all duration-200 ${
                  isLongStay ? 'bg-amber-600' : 'bg-teal-800 dark:bg-teal-500'
                }`}
                style={{ width: `${Math.max(bucket.count > 0 ? 4 : 0, widthPct)}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

