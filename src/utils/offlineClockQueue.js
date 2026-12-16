/**
 * Local offline clock queue (WE_Attendance_Policies §2).
 * Never silently drop queued punches. Sync oldest-first when online.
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

export function listOfflineClockQueue() {
  return readRaw();
}

export function enqueueOfflineClock(item) {
  const next = [
    ...readRaw(),
    {
      id: `q_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      createdAt: new Date().toISOString(),
      status: "pending",
      ...item,
    },
  ];
  writeRaw(next);
  return next;
}

export function updateOfflineClockItem(id, patch) {
  const next = readRaw().map((row) => (row.id === id ? { ...row, ...patch } : row));
  writeRaw(next);
  return next;
}

export function removeOfflineClockItem(id) {
  const next = readRaw().filter((row) => row.id !== id);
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
