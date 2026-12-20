import { useEffect, useRef, useState } from 'react';
import type { AlertSeverity, WardSummary } from '../types/ipd';

interface OccupancyChangeResult {
  hospitalStatusChanged: boolean;
  changedWards: Set<string>;
  changedBeds: Set<string>;
}

interface TrackedState {
  hospitalKey: string;
  wards: Map<string, string>;
  beds: Map<string, string>;
}

export function useOccupancyChangeTracker(
  wards: WardSummary[] | undefined,
  hospitalAlertStatus?: AlertSeverity,
  overallOccupancyPct?: number
): OccupancyChangeResult {
  const prevRef = useRef<TrackedState | null>(null);
  const [hospitalStatusChanged, setHospitalStatusChanged] = useState(false);
  const [changedWards, setChangedWards] = useState<Set<string>>(() => new Set());
  const [changedBeds, setChangedBeds] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    if (!wards) return;

    const nextHospitalKey = `${hospitalAlertStatus ?? 'normal'}:${overallOccupancyPct ?? 0}`;
    const nextWards = new Map<string, string>();
    const nextBeds = new Map<string, string>();

    for (const w of wards) {
      nextWards.set(w.wardCode, `${w.alertStatus}:${w.occupiedBeds}:${w.occupancyPct}`);
      for (const b of w.beds) {
        nextBeds.set(
          `${w.wardCode}:${b.bedCode}`,
          `${b.occupied}:${b.housekeepingStatus}:${b.anonymousPatientToken ?? ''}:${b.isSurgeBed}`
        );
      }
    }

    const prev = prevRef.current;
    prevRef.current = {
      hospitalKey: nextHospitalKey,
      wards: nextWards,
      beds: nextBeds,
    };

    if (!prev) return;

    const newlyChangedWards = new Set<string>();
    const newlyChangedBeds = new Set<string>();

    for (const [wardCode, sig] of nextWards.entries()) {
      const prevSig = prev.wards.get(wardCode);
      if (prevSig !== undefined && prevSig !== sig) {
        newlyChangedWards.add(wardCode);
      }
    }

    for (const [bedKey, sig] of nextBeds.entries()) {
      const prevSig = prev.beds.get(bedKey);
      if (prevSig !== undefined && prevSig !== sig) {
        newlyChangedBeds.add(bedKey);
      }
    }

    const hospChanged = prev.hospitalKey !== nextHospitalKey;
    if (!hospChanged && newlyChangedWards.size === 0 && newlyChangedBeds.size === 0) {
      return;
    }

    if (hospChanged) setHospitalStatusChanged(true);
    if (newlyChangedWards.size > 0) {
      setChangedWards((old) => {
        const merged = new Set(old);
        for (const w of newlyChangedWards) merged.add(w);
        return merged;
      });
    }
    if (newlyChangedBeds.size > 0) {
      setChangedBeds((old) => {
        const merged = new Set(old);
        for (const b of newlyChangedBeds) merged.add(b);
        return merged;
      });
    }

    const timer = window.setTimeout(() => {
      if (hospChanged) setHospitalStatusChanged(false);
      if (newlyChangedWards.size > 0) {
        setChangedWards((old) => {
          const next = new Set(old);
          for (const w of newlyChangedWards) next.delete(w);
          return next;
        });
      }
      if (newlyChangedBeds.size > 0) {
        setChangedBeds((old) => {
          const next = new Set(old);
          for (const b of newlyChangedBeds) next.delete(b);
          return next;
        });
      }
    }, 2000);

    return () => {
      window.clearTimeout(timer);
    };
  }, [wards, hospitalAlertStatus, overallOccupancyPct]);

  return { hospitalStatusChanged, changedWards, changedBeds };
}
