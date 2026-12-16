/**
 * Local offline clock queue (WE_Attendance_Policies §2).
 * Never silently drop queued punches. Sync oldest-first via POST /api/Attendance/sync.
 */

const STORAGE_KEY = "we_offline_clock_queue_v1";

function readRaw() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeRaw(items) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Storage full / private mode — caller still holds in-memory state.
  }
}

export function newClientPunchId() {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
  } catch {
    // fall through
  }
  return `cp_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function listOfflineClockQueue() {
  return readRaw();
}

export function enqueueOfflineClock(item) {
  const clientPunchId = item.clientPunchId || newClientPunchId();
  const { clientPunchId: _ignoredId, id: _ignoredLegacyId, ...rest } = item || {};
  const next = [
    ...readRaw(),
    {
      ...rest,
      id: clientPunchId,
      clientPunchId,
      createdAt: item?.createdAt || new Date().toISOString(),
      capturedAt: item?.capturedAt || new Date().toISOString(),
      status: item?.status || "pending",
    },
  ];
  writeRaw(next);
  return next;
}

export function updateOfflineClockItem(id, patch) {
  const next = readRaw().map((row) =>
    row.id === id || row.clientPunchId === id ? { ...row, ...patch } : row
  );
  writeRaw(next);
  return next;
}

export function removeOfflineClockItem(id) {
  const next = readRaw().filter((row) => row.id !== id && row.clientPunchId !== id);
  writeRaw(next);
  return next;
}

export function isNetworkFailure(error) {
  const status = Number(error?.status);
  const msg = String(error?.message || "").toLowerCase();
  return (
    status === 0 ||
    Number.isNaN(status) ||
    msg.includes("failed to fetch") ||
    msg.includes("network") ||
    msg.includes("offline") ||
    msg.includes("load failed")
  );
}

export function isOnline() {
  if (typeof navigator === "undefined") return true;
  return navigator.onLine !== false;
}

/** Map a local queue row to the backend SyncPunchRequest shape. */
export function toSyncPunch(item) {
  const type =
    item.type === "checkOut" || String(item.type).toLowerCase() === "checkout"
      ? "CheckOut"
      : "CheckIn";
  return {
    clientPunchId: item.clientPunchId || item.id,
    type,
    capturedAt: item.capturedAt || item.createdAt || new Date().toISOString(),
    note: item.note || "",
    otProjectName: item.otProjectName || null,
    forceNoOt: Boolean(item.forceNoOt),
    location: item.location ?? null,
  };
}
