import { apiFetch } from "./client";

function normalizeLocation(location) {
  if (!location) return null;
  const lat = location.latitude ?? location.Latitude;
  const lng = location.longitude ?? location.Longitude;
  if (typeof lat !== "number" || typeof lng !== "number") return null;
  return {
    latitude: lat,
    longitude: lng,
    accuracyMeters: location.accuracyMeters ?? location.AccuracyMeters ?? null,
    capturedAt: location.capturedAt ?? location.CapturedAt ?? null,
  };
}

export const attendanceApi = {
  open() {
    return apiFetch("/api/Attendance/open", { method: "GET" });
  },

  me() {
    return apiFetch("/api/Attendance/me", { method: "GET" });
  },

  // ✅ holidays by year: GET /api/Holidays?year=2026
  holidays(year) {
    const y = Number(year) || new Date().getFullYear();
    return apiFetch(`/api/Holidays?year=${encodeURIComponent(y)}`, { method: "GET" });
  },

  // note + optional location + optional clientPunchId (idempotent / offline)
  checkIn(note, location, clientPunchId = null) {
    return apiFetch("/api/Attendance/checkin", {
      method: "POST",
      body: {
        note: (note || "").trim(),
        location: normalizeLocation(location),
        clientPunchId: clientPunchId || null,
      },
    });
  },

  // ✅ location + optional OT project + optional clientPunchId
  checkOut(location, otProjectName, forceNoOt = false, clientPunchId = null) {
    const project = (otProjectName || "").trim();
    const noOt = forceNoOt === true;

    return apiFetch("/api/Attendance/checkout", {
      method: "POST",
      body: {
        location: normalizeLocation(location),
        otProjectName: !noOt && project ? project : null,
        forceNoOt: noOt ? true : null,
        clientPunchId: clientPunchId || null,
      },
    });
  },

  /**
   * Offline queue flush — POST /api/Attendance/sync
   * punches: [{ clientPunchId, type: "CheckIn"|"CheckOut", capturedAt, note, otProjectName, forceNoOt, location }]
   */
  sync(punches, employeeId = null) {
    return apiFetch("/api/Attendance/sync", {
      method: "POST",
      body: {
        employeeId: employeeId ?? null,
        punches: Array.isArray(punches) ? punches : [],
      },
    });
  },

  requestOvernight(expectedCheckOutAt, otProjectName) {
    return apiFetch("/api/Attendance/overnight/request", {
      method: "POST",
      body: {
        expectedCheckOutAt,
        otProjectName: (otProjectName || "").trim(),
      },
    });
  },

  // ---- Corrections (WE_Attendance_Policies §4) ----
  createCorrection({ attendanceLogId, workDate, requestedCheckInAt, requestedCheckOutAt, reason }) {
    return apiFetch("/api/Attendance/corrections", {
      method: "POST",
      body: {
        attendanceLogId: attendanceLogId ?? null,
        workDate,
        requestedCheckInAt: requestedCheckInAt || null,
        requestedCheckOutAt: requestedCheckOutAt || null,
        reason: (reason || "").trim(),
      },
    });
  },

  myCorrections() {
    return apiFetch("/api/Attendance/corrections/me", { method: "GET" });
  },

  listCorrections({ status, take = 200 } = {}) {
    const qs = new URLSearchParams();
    if (status) qs.set("status", status);
    if (take) qs.set("take", String(take));
    const query = qs.toString();
    return apiFetch(query ? `/api/Attendance/corrections?${query}` : "/api/Attendance/corrections", {
      method: "GET",
    });
  },

  pendingCorrections() {
    return apiFetch("/api/Attendance/corrections/pending", { method: "GET" });
  },

  approveCorrection(id) {
    return apiFetch(`/api/Attendance/corrections/${encodeURIComponent(id)}/approve`, {
      method: "POST",
      body: {},
    });
  },

  rejectCorrection(id, reason) {
    return apiFetch(`/api/Attendance/corrections/${encodeURIComponent(id)}/reject`, {
      method: "POST",
      body: { reason: (reason || "").trim() },
    });
  },

  adminGetLog(id) {
    return apiFetch(`/api/Attendance/log/${encodeURIComponent(id)}`, { method: "GET" });
  },

  adminEmployee(employeeId, from, to) {
    const qs =
      from && to
        ? `?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`
        : "";
    return apiFetch(`/api/Attendance/employee/${encodeURIComponent(employeeId)}${qs}`, { method: "GET" });
  },

  adminRecalculateMinutes({ from, to, employeeId } = {}) {
    const qs = new URLSearchParams();
    if (from) qs.set("from", from);
    if (to) qs.set("to", to);
    if (employeeId) qs.set("employeeId", String(employeeId));
    const query = qs.toString();
    const path = query
      ? `/api/Attendance/admin/recalculate-minutes?${query}`
      : "/api/Attendance/admin/recalculate-minutes";
    return apiFetch(path, { method: "POST" });
  },

  getPayslip({ from, to, employeeId }) {
    const qs = new URLSearchParams();
    if (from) qs.set("from", from);
    if (to) qs.set("to", to);
    if (employeeId) qs.set("employeeId", String(employeeId));
    return apiFetch(`/api/Reports/payslip?${qs.toString()}`, { method: "GET" });
  },

  getPayslipAllowances({ month }) {
    return apiFetch(`/api/Reports/payslip-allowances?month=${encodeURIComponent(month)}`, { method: "GET" });
  },

  savePayslipAllowance({ employeeId, payrollMonth, amount, employeeCpf = 0, otherDeductions = 0 }) {
    return apiFetch("/api/Reports/payslip-allowances", {
      method: "PUT",
      body: { employeeId, payrollMonth, amount, employeeCpf, otherDeductions },
    });
  },
};
