// src/screens/SettingsScreen.jsx
import React, { useEffect, useMemo, useState } from "react";
import { leaveApi } from "../api/leave";
import { attendanceApi } from "../api/attendance";
import { apiFetch } from "../api/client";
import { compressImageToLimit } from "../utils/compressImage";
import { fmtDateTime } from "../utils/datetime";

const REQUIRED_ATTACH_CODES = new Set(["MC", "HL", "CCL", "ML", "PL"]);
const MAX_LEAVE_ATTACHMENT_BYTES = 2_000_000;
const ALLOWED_LEAVE_ATTACHMENT_EXT = new Set(["pdf", "jpg", "jpeg", "png"]);

export function SettingsScreen({
  user,
  initialTab,
  showAccountTab = true,
  showLeaveTab = true,
  embedded = false,
  onSummary,
}) {
  const role = String(user?.role || "").toLowerCase();
  const isAdmin = role === "admin";
  const isSupervisor = role === "supervisor";
  // Backend: Admin,Supervisor can approve/reject leave and corrections
  const canReview = isAdmin || isSupervisor;
  // Supervisors take leave too; only Admin has no personal leave
  const canApply = !isAdmin;
  const defaultTab =
    initialTab || (canReview ? (showAccountTab ? "account" : "leave") : "leave");
  const [settingsTab, setSettingsTab] = useState(defaultTab);

  const [types, setTypes] = useState([]);
  const [myLeaves, setMyLeaves] = useState([]);
  const [leaveBusy, setLeaveBusy] = useState(false);
  const [leaveErr, setLeaveErr] = useState("");
  const [leaveNotice, setLeaveNotice] = useState("");

  const [leaveTypeId, setLeaveTypeId] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [reason, setReason] = useState("");
  const [file, setFile] = useState(null);

  // admin/supervisor approvals
  const [lrBusy, setLrBusy] = useState(false);
  const [lrErr, setLrErr] = useState("");
  const [leaveRequests, setLeaveRequests] = useState([]);
  const [lrStatus, setLrStatus] = useState("Pending");
  const [rejectReason, setRejectReason] = useState("");
  const [rejectingId, setRejectingId] = useState(null);

  const [corrBusy, setCorrBusy] = useState(false);
  const [corrections, setCorrections] = useState([]);
  const [corrRejectReason, setCorrRejectReason] = useState("");
  const [corrRejectingId, setCorrRejectingId] = useState(null);
  const [corrErr, setCorrErr] = useState("");

  useEffect(() => {
    if (initialTab) {
      setSettingsTab(initialTab);
      return;
    }
    setSettingsTab(canReview ? (showAccountTab ? "account" : "leave") : "leave");
  }, [initialTab, canReview, showAccountTab]);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        if (!canApply) {
          setTypes([]);
          setMyLeaves([]);
          return;
        }
        const [t, m] = await Promise.all([leaveApi.types(), leaveApi.myLeaves()]);
        if (!active) return;
        setTypes(Array.isArray(t) ? t : []);
        setMyLeaves(Array.isArray(m) ? m : []);
      } catch (e) {
        if (!active) return;
        setLeaveErr(e?.message || "Failed to load leave data");
      }
    }
    load();
    return () => { active = false; };
  }, [canApply]);

  const selectedType = useMemo(
    () => types.find((t) => String(t.id) === String(leaveTypeId)) || null,
    [types, leaveTypeId]
  );
  const requiresAttachment = useMemo(() => {
    const code = selectedType?.code || "";
    return REQUIRED_ATTACH_CODES.has(String(code).toUpperCase());
  }, [selectedType]);

  async function reloadLeaves() {
    const m = await leaveApi.myLeaves();
    setMyLeaves(Array.isArray(m) ? m : []);
    if (canReview) await loadLeaveRequests();
  }

  async function applyLeave(e) {
    e.preventDefault();
    const form = e.currentTarget;
    setLeaveErr("");
    setLeaveNotice("");
    if (!leaveTypeId) return setLeaveErr("Please select leave type.");
    if (!startDate || !endDate) return setLeaveErr("Please select start/end date.");
    if (!reason.trim()) return setLeaveErr("Please enter the reason for leave.");
    if (requiresAttachment && !file) return setLeaveErr("Attachment required for this leave type.");
    if (file) {
      const ext = String(file.name || "").split(".").pop()?.toLowerCase() || "";
      if (!ALLOWED_LEAVE_ATTACHMENT_EXT.has(ext)) {
        return setLeaveErr("Unsupported attachment type. Use PDF/JPG/PNG.");
      }
    }

    setLeaveBusy(true);
    try {
      if (file) {
        const attachment = await compressImageToLimit(file, MAX_LEAVE_ATTACHMENT_BYTES);
        if (attachment.size > MAX_LEAVE_ATTACHMENT_BYTES) {
          setLeaveErr("Attachment too large. Max 2MB.");
          return;
        }
        await leaveApi.applyWithFile({
          leaveTypeId: Number(leaveTypeId),
          startDate,
          endDate,
          reason,
          file: attachment,
        });
      } else {
        await leaveApi.apply({
          leaveTypeId: Number(leaveTypeId),
          startDate,
          endDate,
          reason,
        });
      }

      setLeaveTypeId("");
      setStartDate("");
      setEndDate("");
      setReason("");
      setFile(null);
      form.reset(); // the file input is uncontrolled and would keep showing the old file name
      await reloadLeaves();
      setLeaveNotice("Leave request submitted for approval.");
    } catch (e2) {
      setLeaveErr(e2?.message || "Failed to apply leave");
    } finally {
      setLeaveBusy(false);
    }
  }

  async function cancelLeave(id) {
    setLeaveErr("");
    setLeaveBusy(true);
    try {
      await leaveApi.cancel(id);
      await reloadLeaves();
    } catch (e2) {
      setLeaveErr(e2?.message || "Failed to cancel leave");
    } finally {
      setLeaveBusy(false);
    }
  }

  async function downloadLeaveAttachmentCommon(id, onNotFoundReload, fallbackName, setErr = setLeaveErr) {
    setErr("");
    try {
      const { blob, contentDisposition } = await leaveApi.downloadAttachment(id);
      const cd = contentDisposition || "";
      const utf8Match = /filename\*\s*=\s*UTF-8''([^;]+)/i.exec(cd);
      const nameMatch = /filename="?([^";]+)"?/i.exec(cd);
      let headerName = "";
      if (utf8Match?.[1]) {
        try {
          headerName = decodeURIComponent(utf8Match[1].trim());
        } catch {
          headerName = utf8Match[1].trim();
        }
      } else if (nameMatch?.[1]) {
        headerName = nameMatch[1].trim();
      }
      const name = headerName || fallbackName || `leave_${id}`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e2) {
      const msg = e2?.message || "Failed to download attachment";
      setErr(msg);
      if (String(msg).toLowerCase().includes("not found")) {
        await onNotFoundReload?.();
      }
    }
  }

  async function loadLeaveRequests() {
    setLrErr("");
    setLrBusy(true);
    try {
      const status = lrStatus === "All" ? "" : lrStatus;
      const data = await apiFetch(
        status ? `/api/LeaveRequests?status=${encodeURIComponent(status)}` : `/api/LeaveRequests`,
        { method: "GET", auth: true }
      );
      setLeaveRequests(Array.isArray(data) ? data : []);
    } catch (e) {
      const msg = e?.message || "Failed to load leave requests";
      setLrErr(msg);
    } finally {
      setLrBusy(false);
    }
  }

  async function approveLeave(id) {
    if (!id) return;
    setLrErr("");
    setLrBusy(true);
    try {
      await apiFetch(`/api/LeaveRequests/${id}/approve`, { method: "POST", auth: true, body: {} });
      await loadLeaveRequests();
    } catch (e) {
      const msg = e?.message || "Failed to approve leave";
      setLrErr(msg);
    } finally {
      setLrBusy(false);
    }
  }

  async function rejectLeave(id) {
    if (!id) return;
    setLrErr("");
    if (!rejectReason.trim()) return setLrErr("Please enter a rejection reason.");
    setLrBusy(true);
    try {
      await apiFetch(`/api/LeaveRequests/${id}/reject`, {
        method: "POST",
        auth: true,
        body: { reason: (rejectReason || "").trim() },
      });
      setRejectReason("");
      setRejectingId(null);
      await loadLeaveRequests();
    } catch (e) {
      const msg = e?.message || "Failed to reject leave";
      setLrErr(msg);
    } finally {
      setLrBusy(false);
    }
  }

  async function loadPendingCorrections() {
    setCorrErr("");
    setCorrBusy(true);
    try {
      const data = await attendanceApi.pendingCorrections();
      setCorrections(Array.isArray(data) ? data : []);
    } catch (e) {
      setCorrErr(e?.message || "Failed to load correction requests");
    } finally {
      setCorrBusy(false);
    }
  }

  async function approveCorrection(id) {
    if (!id) return;
    setCorrErr("");
    setCorrBusy(true);
    try {
      await attendanceApi.approveCorrection(id);
      await loadPendingCorrections();
    } catch (e) {
      setCorrErr(e?.message || "Failed to approve correction");
    } finally {
      setCorrBusy(false);
    }
  }

  async function rejectCorrection(id) {
    if (!id) return;
    setCorrErr("");
    if (!corrRejectReason.trim()) return setCorrErr("Please enter a rejection reason.");
    setCorrBusy(true);
    try {
      await attendanceApi.rejectCorrection(id, corrRejectReason);
      setCorrRejectReason("");
      setCorrRejectingId(null);
      await loadPendingCorrections();
    } catch (e) {
      setCorrErr(e?.message || "Failed to reject correction");
    } finally {
      setCorrBusy(false);
    }
  }

  useEffect(() => {
    if (!canReview) return undefined;
    loadLeaveRequests();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canReview, lrStatus]);

  useEffect(() => {
    if (!canReview) return undefined;
    loadPendingCorrections();
  }, [canReview]);

  useEffect(() => {
    if (!onSummary || !canApply) return;
    const count = (st) => myLeaves.filter((r) => String(r?.status || "Pending") === st).length;
    onSummary([
      { label: "Pending", value: String(count("Pending")) },
      { label: "Approved", value: String(count("Approved")) },
      { label: "Requests", value: String(myLeaves.length) },
    ]);
  }, [onSummary, canApply, myLeaves]);

  return (
    <div className={`we-s-root ${embedded ? "is-embedded" : ""}`}>
      {!embedded ? (
      <>
      <div className="we-s-head">
        <div>
          <div className="we-s-kicker">Preferences</div>
          <div className="we-s-title">Settings</div>
          <div className="we-s-sub">Account and app info</div>
        </div>
      </div>

      <div className="we-s-overview">
        <div className="we-s-overviewCard">
          <div className="we-s-overviewLabel">Role</div>
          <div className="we-s-overviewValue">{user?.role || "—"}</div>
        </div>
        <div className="we-s-overviewCard">
          <div className="we-s-overviewLabel">User</div>
          <div className="we-s-overviewValue">{user?.username || "—"}</div>
        </div>
        <div className="we-s-overviewCard">
          <div className="we-s-overviewLabel">Mode</div>
          <div className="we-s-overviewValue">{showLeaveTab && !showAccountTab ? "Leave" : showAccountTab && !showLeaveTab ? "Account" : "Profile"}</div>
        </div>
      </div>

      <div className="we-glass-card">
        <div className="we-s-tabs">
          {showAccountTab ? (
            <button
              type="button"
              className={`we-s-tab ${settingsTab === "account" ? "is-active" : ""}`}
              onClick={() => setSettingsTab("account")}
            >
              Account
            </button>
          ) : null}
          {showLeaveTab ? (
            <button
              type="button"
              className={`we-s-tab ${settingsTab === "leave" ? "is-active" : ""}`}
              onClick={() => setSettingsTab("leave")}
            >
              {!canReview ? "Leave" : canApply ? "Leave & Approvals" : "Approvals"}
            </button>
          ) : null}
        </div>
      </div>
      </>
      ) : null}

      {settingsTab === "account" ? (
        <div className="we-glass-card">
          <div className="we-s-cardTitle">Account</div>
          <div className="we-s-cardSub">Signed in</div>

          <div className="we-s-list">
            <div className="we-s-row">
              <span className="we-s-key">Username</span>
              <span className="we-s-val">{user?.username || "—"}</span>
            </div>
            <div className="we-s-row">
              <span className="we-s-key">Role</span>
              <span className="we-s-val">{user?.role || "—"}</span>
            </div>
            <div className="we-s-row">
              <span className="we-s-key">EmployeeId</span>
              <span className="we-s-val">{user?.employeeId ?? "—"}</span>
            </div>
          </div>
        </div>
      ) : null}

      {settingsTab === "leave" && canApply ? (
        <div className="we-s-grid">
          <div className="we-glass-card">
            <div className="we-s-cardTitle">Apply Leave</div>
            <div className="we-s-cardSub">Select leave dates, give a reason, and attach supporting documents when required.</div>

            <form onSubmit={applyLeave} className="we-s-form we-s-form-grid2">
              <label className="we-s-label">
                Leave Type
                <select value={leaveTypeId} onChange={(e) => setLeaveTypeId(e.target.value)} disabled={leaveBusy}>
                  <option value="">Select type</option>
                  {types.map((t) => (
                    <option key={t.id} value={t.id}>{t.code} - {t.name}</option>
                  ))}
                </select>
              </label>

              <label className="we-s-label">
                Start Date
                <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} disabled={leaveBusy} />
              </label>

              <label className="we-s-label">
                End Date
                <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} disabled={leaveBusy} />
              </label>

              <label className="we-s-label we-s-span2">
                Reason
                <input value={reason} onChange={(e) => setReason(e.target.value)} disabled={leaveBusy} placeholder="e.g. medical appointment" maxLength="500" required />
              </label>

              <label className="we-s-label we-s-span2">
                Attachment {requiresAttachment ? "(required)" : "(optional)"}
                <input
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                  onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                  disabled={leaveBusy}
                />
              </label>

              <div className="we-s-hint we-s-span2">Medical, hospitalisation, childcare, maternity and paternity leave require a document: PDF, JPG or PNG. Large photos are reduced automatically; PDFs can be up to 2MB.</div>

              <button className="we-s-apply we-s-span2" type="submit" disabled={leaveBusy}>
                {leaveBusy ? "Submitting…" : "Apply Leave"}
              </button>
            </form>

            {leaveErr ? <div className="we-s-error">{leaveErr}</div> : null}
            {leaveNotice ? <div className="we-s-success">{leaveNotice}</div> : null}
          </div>

          <div className="we-glass-card">
            <div className="we-s-cardTitle">My Leave Requests</div>
            <div className="we-s-cardSub">Recent requests and status</div>

            {myLeaves.length === 0 ? (
              <div className="we-s-empty">No leave requests yet.</div>
            ) : (
              <div className="we-s-leaveList">
                {myLeaves.map((r) => (
                  <div key={r.id} className="we-s-leaveItem">
                    <div className="we-s-leaveTop">
                      <div className="we-s-leaveType">{r.leaveType?.code || r.leaveTypeId} • {r.leaveType?.name || ""}</div>
                      <span className="we-s-pill">{r.status || "Pending"}</span>
                    </div>
                    <div className="we-s-leaveMeta">{String(r.startDate)} → {String(r.endDate)}</div>
                    {r.reason ? <div className="we-s-leaveReason">Reason: {r.reason}</div> : null}
                    {r.decisionReason ? <div className="we-s-leaveReason">Decision: {r.decisionReason}</div> : null}

                    <div className="we-s-leaveActions">
                      {r.hasAttachment ? (
                        <button type="button" className="we-s-btn" onClick={() => downloadLeaveAttachmentCommon(r.id, reloadLeaves, r.attachmentFileName || r.AttachmentFileName)}>
                          Download attachment
                        </button>
                      ) : null}
                      {String(r.status || "Pending") === "Pending" ? (
                        <button type="button" className="we-s-btn danger" onClick={() => cancelLeave(r.id)}>
                          Cancel
                        </button>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : null}

      {settingsTab === "leave" && canReview ? (
        <div className="we-s-grid">
          <div className="we-glass-card">
            <div className="we-s-cardTitle">Leave Approvals</div>
            <div className="we-s-cardSub">Admin and Supervisor can approve or reject leave (reject reason required)</div>

            <div className="we-approve-head">
              <select
                className="we-select"
                value={lrStatus}
                onChange={(e) => setLrStatus(e.target.value)}
                disabled={lrBusy}
              >
                <option value="Pending">Pending</option>
                <option value="Approved">Approved</option>
                <option value="Rejected">Rejected</option>
                <option value="Cancelled">Cancelled</option>
                <option value="All">All</option>
              </select>

              <button className="we-btn-soft" onClick={loadLeaveRequests} disabled={lrBusy}>
                {lrBusy ? "Loading…" : "Refresh"}
              </button>
            </div>

            {lrErr ? <div className="we-s-error">{lrErr}</div> : null}

            {leaveRequests.length === 0 ? (
              <div className="we-s-empty">No requests.</div>
            ) : (
              <div className="we-s-leaveList">
                {leaveRequests.map((r) => {
                  const empName = r?.employeeName || `Employee #${r?.employeeId ?? "?"}`;
                  const lt = r?.leaveTypeCode
                    ? `${r.leaveTypeCode} - ${r.leaveTypeName ?? ""}`.trim()
                    : r?.leaveTypeName || `LeaveType #${r?.leaveTypeId ?? "?"}`;
                  const isOwn = user?.employeeId != null && String(r?.employeeId) === String(user.employeeId);
                  return (
                    <div key={r.id} className="we-s-leaveItem">
                      <div className="we-s-leaveTop">
                        <div className="we-s-leaveType">{empName}</div>
                        <span className="we-s-pill">{r.status || "Pending"}</span>
                      </div>
                      <div className="we-s-leaveMeta">{lt}</div>
                      <div className="we-s-leaveMeta">{String(r.startDate)} → {String(r.endDate)} • {r.days} days</div>
                      {r.reason ? <div className="we-s-leaveReason">Reason: {r.reason}</div> : null}
                      {r.decisionReason ? <div className="we-s-leaveReason">Decision: {r.decisionReason}</div> : null}

                      <div className="we-s-leaveActions">
                        {r.hasAttachment ? (
                          <button type="button" className="we-s-btn" onClick={() => downloadLeaveAttachmentCommon(r.id, loadLeaveRequests, r.attachmentFileName || r.AttachmentFileName, setLrErr)}>
                            Download attachment
                          </button>
                        ) : null}

                        {isOwn && String(r.status || "Pending") === "Pending" ? (
                          <span className="we-s-hint">Your own request. Another supervisor or an admin must review it.</span>
                        ) : null}

                        {!isOwn && String(r.status || "Pending") === "Pending" ? (
                          <>
                            <button className="we-s-btn" onClick={() => approveLeave(r.id)} disabled={lrBusy}>
                              Approve
                            </button>
                            <button className="we-s-btn danger" onClick={() => setRejectingId(rejectingId === r.id ? null : r.id)} disabled={lrBusy}>
                              Reject
                            </button>
                          </>
                        ) : null}
                      </div>

                      {rejectingId === r.id ? (
                        <div className="we-rejectBox">
                          <div className="we-input">
                            <span className="we-icon" aria-hidden="true">✍️</span>
                            <input
                              value={rejectReason}
                              onChange={(e) => setRejectReason(e.target.value)}
                              placeholder="Rejection reason (required)"
                              maxLength="500"
                              disabled={lrBusy}
                            />
                          </div>
                          <button className="we-btn danger" onClick={() => rejectLeave(r.id)} disabled={lrBusy}>
                            Confirm Reject
                          </button>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="we-glass-card">
            <div className="we-s-cardTitle">Correction Approvals</div>
            <div className="we-s-cardSub">Pending and Needs review attendance corrections</div>

            <div className="we-approve-head">
              <button className="we-btn-soft" onClick={loadPendingCorrections} disabled={corrBusy}>
                {corrBusy ? "Loading…" : "Refresh"}
              </button>
            </div>

            {corrErr ? <div className="we-s-error">{corrErr}</div> : null}

            {corrections.length === 0 ? (
              <div className="we-s-empty">No pending corrections.</div>
            ) : (
              <div className="we-s-leaveList">
                {corrections.map((c) => {
                  const id = c.id ?? c.Id;
                  const empName = c.employeeName || c.EmployeeName || `Employee #${c.employeeId ?? c.EmployeeId ?? "?"}`;
                  const workDate = c.workDate || c.WorkDate || "—";
                  const status = c.status || c.Status || "Pending";
                  const reason = c.reason || c.Reason || "";
                  const source = c.source || c.Source || "";
                  return (
                    <div key={id} className="we-s-leaveItem">
                      <div className="we-s-leaveTop">
                        <div className="we-s-leaveType">{empName}</div>
                        <span className="we-s-pill">{status}</span>
                      </div>
                      <div className="we-s-leaveMeta">Work date: {workDate}{source ? ` • ${source}` : ""}</div>
                      <div className="we-s-leaveMeta">
                        Proposed in: {fmtDateTime(c.requestedCheckInAt || c.RequestedCheckInAt) || "—"}
                        {" · "}
                        out: {fmtDateTime(c.requestedCheckOutAt || c.RequestedCheckOutAt) || "—"}
                      </div>
                      {reason ? <div className="we-s-leaveReason">Reason: {reason}</div> : null}

                      <div className="we-s-leaveActions">
                        <button className="we-s-btn" onClick={() => approveCorrection(id)} disabled={corrBusy}>
                          Approve
                        </button>
                        <button
                          className="we-s-btn danger"
                          onClick={() => setCorrRejectingId(corrRejectingId === id ? null : id)}
                          disabled={corrBusy}
                        >
                          Reject
                        </button>
                      </div>

                      {corrRejectingId === id ? (
                        <div className="we-rejectBox">
                          <div className="we-input">
                            <span className="we-icon" aria-hidden="true">✍️</span>
                            <input
                              value={corrRejectReason}
                              onChange={(e) => setCorrRejectReason(e.target.value)}
                              placeholder="Rejection reason (required)"
                              maxLength="500"
                              disabled={corrBusy}
                            />
                          </div>
                          <button className="we-btn danger" onClick={() => rejectCorrection(id)} disabled={corrBusy}>
                            Confirm Reject
                          </button>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : null}

      <style>{css}</style>
    </div>
  );
}

const css = `
.we-s-root{
  --s-surface: var(--we-surface, rgba(15,23,42,.4));
  --s-surface-soft: var(--we-surface-2, rgba(15,23,42,.28));
  --s-border: var(--we-border, rgba(255,255,255,.14));
  --s-text: var(--we-text, #e5e7eb);
  --s-muted: var(--we-muted, rgba(226,232,240,.75));
  --s-control-bg: var(--we-control-bg, rgba(15,23,42,.35));
  --s-control-border: var(--we-control-border, rgba(255,255,255,.14));
  display:grid;
  gap:12px;
  padding-bottom: 8px;
  color: var(--s-text);
}
.we-s-grid{ display:grid; gap:12px; grid-template-columns: repeat(2, minmax(0, 1fr)); align-items:start; }
.we-s-overview{ display:grid; gap:10px; grid-template-columns: repeat(3, minmax(0, 1fr)); }
.we-s-overviewCard{ padding:12px; border-radius:16px; background: var(--s-surface-soft); border:1px solid var(--s-border); }
.we-s-overviewLabel{ font-size:10px; text-transform:uppercase; letter-spacing:.08em; opacity:.72; font-weight:900; }
.we-s-overviewValue{ margin-top:8px; font-size:15px; font-weight:950; color:var(--s-text); }
.we-s-kicker{ font-size:12px; opacity:.75; }
.we-s-title{ font-size:26px; font-weight:950; color:var(--s-text); margin-top:2px; line-height:1.1; }
.we-s-sub{ margin-top:6px; font-size:12px; color: var(--s-muted); }
.we-s-tabs{ display:flex; gap:8px; flex-wrap:wrap; }
.we-s-tab{
  border:1px solid var(--s-border);
  background: var(--s-surface-soft);
  color:var(--s-text);
  border-radius:var(--we-radius-pill);
  padding:8px 12px;
  font-size:12px;
  font-weight:900;
  cursor:pointer;
}
.we-s-tab.is-active{
  background: linear-gradient(135deg, rgba(99,102,241,.95), rgba(236,72,153,.9));
  border-color: color-mix(in srgb, var(--s-border) 70%, rgba(255,255,255,.2));
}

.we-s-cardTitle{ font-weight:950; color:var(--s-text); font-size:14px; }
.we-s-cardSub{ font-size:12px; color: var(--s-muted); margin-top:2px; }

.we-s-list{ margin-top:12px; display:grid; gap:10px; }
.we-s-row{
  display:flex;
  justify-content:space-between;
  gap:10px;
  align-items:baseline;
  padding:10px 12px;
  border-radius:var(--we-radius-control);
  background: var(--s-surface-soft);
  border:1px solid var(--s-border);
}
.we-s-key{ font-size:12px; font-weight:900; color: var(--s-muted); }
.we-s-val{
  font-size:12px;
  color: color-mix(in srgb, var(--s-text) 92%, transparent);
  text-align:right;
  word-break: break-word;
}

.we-s-logout{
  margin-top:14px;
  width:100%;
  border:0;
  border-radius:14px;
  padding:12px 14px;
  background: linear-gradient(135deg, rgba(244,63,94,1), rgba(236,72,153,1));
  color:#f8fbff;
  font-weight:950;
  cursor:pointer;
  box-shadow: 0 14px 34px rgba(0,0,0,.35);
  transition: transform .12s ease, filter .12s ease;
}
.we-s-logout:hover{ filter: brightness(1.05); transform: translateY(-1px); }

.we-s-form{ margin-top:12px; display:grid; gap:10px; }
.we-s-form-grid2{ grid-template-columns: repeat(2, minmax(0, 1fr)); }
.we-s-span2{ grid-column: 1 / -1; }
.we-s-label{ display:grid; gap:6px; font-size:12px; font-weight:900; opacity:.9; }
.we-s-form input, .we-s-form select{
  height:var(--we-control-h); border-radius:var(--we-radius-control); border:1px solid var(--s-control-border);
  background: var(--s-control-bg); color:var(--s-text); padding:0 10px;
}
.we-s-form input::placeholder{ color: var(--s-muted); }
.we-s-hint{ font-size:11px; opacity:.75; }
.we-s-apply{ border:0; border-radius:var(--we-radius-control); padding:12px 14px; background: linear-gradient(135deg, rgba(99,102,241,1), rgba(236,72,153,1)); color:#f8fbff; font-weight:950; cursor:pointer; }
.we-s-error{ margin-top:8px; padding:10px 12px; border-radius:12px; background: rgba(244,63,94,.14); border:1px solid rgba(244,63,94,.28); color:#fecdd3; font-size:12px; }
.we-s-success{ margin-top:8px; padding:10px 12px; border-radius:12px; background:rgba(34,197,94,.14); border:1px solid rgba(34,197,94,.28); color:#bbf7d0; font-size:12px; }

.we-s-empty{ font-size:12px; opacity:.75; margin-top:8px; }
.we-s-leaveList{ margin-top:12px; display:grid; gap:10px; }
.we-s-leaveItem{ padding:12px; border-radius:var(--we-radius-control); background: var(--s-surface-soft); border:1px solid var(--s-border); display:grid; gap:6px; }
.we-s-leaveTop{ display:flex; align-items:center; justify-content:space-between; gap:10px; }
.we-s-leaveType{ font-weight:900; color:var(--s-text); font-size:13px; }
.we-s-pill{ padding:4px 8px; border-radius:var(--we-radius-pill); font-size:11px; font-weight:900; background: var(--s-surface-soft); border:1px solid var(--s-border); }
.we-s-leaveMeta{ font-size:12px; opacity:.8; }
.we-s-leaveReason{ font-size:12px; opacity:.85; }
.we-s-leaveActions{ display:flex; gap:8px; flex-wrap:wrap; }
.we-s-btn{ border-radius:var(--we-radius-control); padding:8px 10px; border:1px solid var(--s-border); background: var(--s-surface-soft); color:var(--s-text); font-weight:900; cursor:pointer; }
.we-s-btn.danger{ background: rgba(244,63,94,.16); border-color: rgba(244,63,94,.28); color:#fecdd3; }

.we-approve-head{ display:flex; gap:10px; align-items:center; justify-content:flex-end; margin-top:8px; }
.we-select{ height:var(--we-control-h); border-radius:var(--we-radius-control); border:1px solid var(--s-control-border); background: var(--s-control-bg); color:var(--s-text); padding:0 10px; }
@media (max-width: 980px){
  .we-s-grid{ grid-template-columns: 1fr; }
  .we-s-overview{ grid-template-columns: 1fr; }
}
@media (max-width: 720px){
  .we-s-form-grid2{ grid-template-columns: 1fr; }
  .we-approve-head{ justify-content:stretch; flex-wrap:wrap; }
  .we-approve-head .we-btn-soft,
  .we-approve-head .we-select{ width:100%; }
}
`;
