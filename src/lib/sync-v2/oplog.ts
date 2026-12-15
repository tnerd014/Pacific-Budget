/**
 * webify-sync v2 — Append-Only LedgerOp + Hybrid Logical Clock (HLC) + Accounting-Safe Merge
 * Eliminates whole-file overwrite anxiety by merging transactions/goals/bills at record level
 * and flagging concurrent monetary edits for calm user review.
 */
import type { FinancialGoal, PlannedBill, Transaction } from "../budget-store";

export interface PairedSyncDevice {
  deviceId: string;
  deviceName: string;
  pairedAt: string;
  lastSyncedAt?: string;
  /** Encrypted or OS-stored key reference (base64url key for web fallback) */
  keyMaterial: string;
}

export interface SyncConflict {
  txId: string;
  local: Transaction;
  remote: Transaction;
  reason: string;
}

export interface SyncDeltaBundle {
  ledgerId: string;
  deviceId: string;
  deviceName: string;
  hlc: string;
  transactions: Transaction[];
  voidedTxIds: string[];
  goals: FinancialGoal[];
  plannedBills: PlannedBill[];
}

let hlcCounter = 0;
let lastWallMs = 0;

export function nextHlc(deviceId: string): string {
  const now = Date.now();
  if (now > lastWallMs) {
    lastWallMs = now;
    hlcCounter = 0;
  } else {
    hlcCounter += 1;
  }
  return `${String(lastWallMs).padStart(15, "0")}:${String(hlcCounter).padStart(4, "0")}:${deviceId}`;
}

export function mergeLedgerDelta(
  localTxs: Transaction[],
  remoteTxs: Transaction[],
  voidedIds: string[] = []
): {
  merged: Transaction[];
  addedCount: number;
  updatedCount: number;
  conflicts: SyncConflict[];
} {
  const voidSet = new Set(voidedIds);
  const localMap = new Map<string, Transaction>();
  for (const tx of localTxs) {
    if (!voidSet.has(tx.id)) localMap.set(tx.id, tx);
  }

  let addedCount = 0;
  let updatedCount = 0;
  const conflicts: SyncConflict[] = [];

  for (const rtx of remoteTxs) {
    if (voidSet.has(rtx.id)) continue;
    const ltx = localMap.get(rtx.id);
    if (!ltx) {
      localMap.set(rtx.id, rtx);
      addedCount += 1;
      continue;
    }

    // Check if monetary fields diverged concurrently
    const amountDiff = Math.abs(ltx.amount - rtx.amount) > 0.001;
    const sourceDiff = (ltx.source || "") !== (rtx.source || "");
    const typeDiff = ltx.type !== rtx.type;

    if (amountDiff || sourceDiff || typeDiff) {
      conflicts.push({
        txId: ltx.id,
        local: ltx,
        remote: rtx,
        reason: amountDiff
          ? `Amount differs (${ltx.amount} vs ${rtx.amount})`
          : sourceDiff
            ? `Account differs (${ltx.source || "None"} vs ${rtx.source || "None"})`
            : `Type differs (${ltx.type} vs ${rtx.type})`,
      });
      continue;
    }

    // Safe non-monetary field merge (notes, category, subcategory)
    if (ltx.notes !== rtx.notes || ltx.category !== rtx.category || ltx.name !== rtx.name) {
      localMap.set(ltx.id, {
        ...ltx,
        name: rtx.name || ltx.name,
        category: rtx.category || ltx.category,
        notes: rtx.notes || ltx.notes,
      });
      updatedCount += 1;
    }
  }

  const merged = Array.from(localMap.values()).sort((a, b) => b.date.localeCompare(a.date));
  return { merged, addedCount, updatedCount, conflicts };
}

export function mergeGoalsDelta(localGoals: FinancialGoal[], remoteGoals: FinancialGoal[]): FinancialGoal[] {
  const map = new Map<string, FinancialGoal>();
  for (const g of localGoals) map.set(g.id, g);
  for (const rg of remoteGoals) {
    const lg = map.get(rg.id);
    if (!lg) {
      map.set(rg.id, rg);
    } else {
      // Union contributions by id
      const contribMap = new Map((lg.contributions || []).map((c) => [c.id, c]));
      for (const rc of rg.contributions || []) contribMap.set(rc.id, rc);
      const allContribs = Array.from(contribMap.values()).sort((a, b) => b.date.localeCompare(a.date));
      const recalculated = Math.max(
        0,
        Math.round(
          allContribs.reduce((sum, c) => sum + (c.type === "deposit" ? c.amount : -c.amount), 0) * 100
        ) / 100
      );
      map.set(rg.id, {
        ...lg,
        ...rg,
        contributions: allContribs,
        currentAmount: allContribs.length > 0 ? recalculated : Math.max(lg.currentAmount, rg.currentAmount),
      });
    }
  }
  return Array.from(map.values());
}

const PAIRED_DEVICES_KEY = "webify-sync-paired-devices-v2";

export function loadPairedDevices(): PairedSyncDevice[] {
  try {
    const raw = localStorage.getItem(PAIRED_DEVICES_KEY);
    return raw ? (JSON.parse(raw) as PairedSyncDevice[]) : [];
  } catch {
    return [];
  }
}

export function savePairedDevices(devices: PairedSyncDevice[]) {
  try {
    localStorage.setItem(PAIRED_DEVICES_KEY, JSON.stringify(devices));
  } catch {
    // ignore storage errors
  }
}
