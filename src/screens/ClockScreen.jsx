// src/screens/ClockScreen.jsx
import React, { useEffect, useMemo, useState } from "react";
import { Card } from "../components/Card";
import { attendanceApi } from "../api/attendance";
import { schedulesApi } from "../api/schedules";
import { getCurrentLocationDetails } from "../utils/location";
import { fmtDateTime, parseApiDate } from "../utils/datetime";
import {
  enqueueOfflineClock,
  isNetworkFailure,
  isOnline,
  listOfflineClockQueue,
  newClientPunchId,
  removeOfflineClockItem,
  toSyncPunch,
  updateOfflineClockItem,
} from "../utils/offlineClockQueue";
import WELogo from "../assets/welogo.png";
import { Icon } from "../components/Icon";
import ScheduleCalendarTab from "./ScheduleCalendarTab";
import "./ClockScreen.css";

const OFFLINE_SYNC_MSG = "Saved on phone — will sync when online";
const LOCATION_HINT =
  "Used to record which site you clocked at. Clock still works if you say no.";

const SG_TZ = "Asia/Singapore";

function localIsoDate(d = new Date()) {
  if (!(d instanceof Date) || Number.isNaN(d.getTime())) return "";
  // en-CA gives YYYY-MM-DD format
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: SG_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

function nextDayDateTime(dateKey) {
  const [year, month, day] = String(dateKey || "").split("-").map(Number);
  if (!year || !month || !day) return "";
  const next = new Date(Date.UTC(year, month - 1, day + 1));
  const nextKey = [
    next.getUTCFullYear(),
    String(next.getUTCMonth() + 1).padStart(2, "0"),
    String(next.getUTCDate()).padStart(2, "0"),
  ].join("-");
  return `${nextKey}T01:30`;
}

function sgDateTimeInput(value) {
  const d = parseApiDate(value);
  if (!d) return "";
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: SG_TZ,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(d);
  const hour = parts.find((p) => p.type === "hour")?.value ?? "00";
  const minute = parts.find((p) => p.type === "minute")?.value ?? "00";
  return `${localIsoDate(d)}T${hour}:${minute}`;
}

function formatLiveTime(d = new Date()) {
  return new Intl.DateTimeFormat("en-SG", {
    timeZone: SG_TZ,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(d);
}

function fmtClockTime(d) {
  if (!(d instanceof Date) || Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en-SG", {
    timeZone: SG_TZ,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d);
}

function fmtDuration(mins) {
  const m = Math.max(0, Math.round(mins || 0));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (h <= 0) return `${r}m`;
  return `${h}h ${String(r).padStart(2, "0")}m`;
}

function formatShortDate(d = new Date()) {
  return new Intl.DateTimeFormat("en-SG", {
    timeZone: SG_TZ,
    weekday: "short",
    day: "2-digit",
    month: "short",
  }).format(d);
}

function hasLatLng(lat, lng) {
  return typeof lat === "number" && typeof lng === "number";
}

function mapUrl(lat, lng) {
  return `https://www.google.com/maps?q=${lat},${lng}`;
}

export function ClockScreen({ onAuthError, user, embedded = false, onSummary }) {
  const [open, setOpen] = useState(null);
  const [openLoaded, setOpenLoaded] = useState(false);
  const [recent, setRecent] = useState([]);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [success, setSuccess] = useState("");
  const [todaySchedules, setTodaySchedules] = useState([]);
  const [currentGps, setCurrentGps] = useState(null);
  const [locationCaption, setLocationCaption] = useState("Finding your location…");
  const [offlineQueue, setOfflineQueue] = useState(() => listOfflineClockQueue());
  const [offlineBanner, setOfflineBanner] = useState("");
  const [syncingQueue, setSyncingQueue] = useState(false);

  // OT
  const [otProjectName, setOtProjectName] = useState("");
  const [holidaySet, setHolidaySet] = useState(() => new Set()); // Set<YYYY-MM-DD>
  const [showOtManual, setShowOtManual] = useState(false);
  const [showOvernightRequest, setShowOvernightRequest] = useState(false);
  const [expectedCheckOutAt, setExpectedCheckOutAt] = useState("");
  const [viewTab, setViewTab] = useState("clock");

  // ✅ Live clock
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  // ✅ CSS expects is-day / is-night
  const themeClass = useMemo(() => {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: SG_TZ,
      hour: "2-digit",
      hour12: false,
    }).formatToParts(now);
    const h = Number(parts.find((p) => p.type === "hour")?.value ?? "0");
    return h >= 6 && h < 18 ? "is-day" : "is-night";
  }, [now]);

  // ✅ Today-only key
  const todayKey = useMemo(() => localIsoDate(now), [now]);
  const openCheckInKey = useMemo(() => {
    const d = parseApiDate(open?.checkInAt ?? open?.CheckInAt);
    return d ? localIsoDate(d) : "";
  }, [open]);
  const overnightDateKey = nextDayDateTime(openCheckInKey).slice(0, 10);
  const overnightPending = Boolean(
    open?.overnightRequiresApproval && !open?.overnightApproved
  );
  const overnightApproved = Boolean(open?.overnightApproved);

  // ✅ Load holidays for current year (used to detect OT)
  useEffect(() => {
    let cancelled = false;

    async function loadHolidays() {
      try {
        const y = now.getFullYear();
        const list = await attendanceApi.holidays(y);
        const set = new Set(
          (Array.isArray(list) ? list : [])
            .map((h) => String(h?.date ?? h?.Date ?? "").slice(0, 10))
            .filter(Boolean)
        );
        if (!cancelled) setHolidaySet(set);
      } catch {
        // ignore (OT still works with time + Sunday)
      }
    }

    loadHolidays();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [now.getFullYear()]);

  const isSunday = useMemo(() => {
    const w = new Intl.DateTimeFormat("en-US", { timeZone: SG_TZ, weekday: "short" }).format(now);
    return w == "Sun";
  }, [now]);
  const isHoliday = useMemo(() => holidaySet.has(todayKey), [holidaySet, todayKey]);
  const isWorkday = useMemo(() => !isSunday && !isHoliday, [isSunday, isHoliday]);

  const isAfterShiftEnd = useMemo(() => {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: SG_TZ,
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(now);
    const h = Number(parts.find((p) => p.type === "hour")?.value ?? "0");
    const m = Number(parts.find((p) => p.type === "minute")?.value ?? "0");
    // OT after 17:30 (include 17:30 and above)
    return h > 17 || (h === 17 && m >= 30);
  }, [now]);

  // ✅ OT detection (time OR sunday OR holiday)
  const otLikely = useMemo(() => isAfterShiftEnd || isSunday || isHoliday || (openCheckInKey && openCheckInKey !== todayKey), [
    isAfterShiftEnd,
    isSunday,
    isHoliday,
    openCheckInKey,
    todayKey,
  ]);

  // ✅ OT required only when user is currently OPEN (checked in)
  const otRequired = useMemo(() => Boolean(open) && otLikely, [open, otLikely]);
  const canNoOtCheckout = useMemo(
    () => Boolean(open) && isWorkday && isAfterShiftEnd,
    [open, isWorkday, isAfterShiftEnd]
  );

  const otProjectOk = useMemo(() => {
    if (!otRequired) return true;
    return (otProjectName || "").trim().length > 0;
  }, [otRequired, otProjectName]);

  // Location is informational only — never blocks clock (WE_Attendance_Policies §3)
  const [geoPerm, setGeoPerm] = useState("unknown"); // unknown | granted | prompt | denied
  const [geoWarn, setGeoWarn] = useState("");
  const [locationFlagged, setLocationFlagged] = useState(false);

  useEffect(() => {
    let mounted = true;

    async function checkGeoPermission() {
      try {
        if (!navigator?.permissions?.query) return;
        const p = await navigator.permissions.query({ name: "geolocation" });
        if (!mounted) return;
        setGeoPerm(p.state);

        const onChange = () => mounted && setGeoPerm(p.state);
        p.addEventListener?.("change", onChange);
        return () => p.removeEventListener?.("change", onChange);
      } catch {
        // ignore
      }
    }

    const cleanupPromise = checkGeoPermission();
    return () => {
      mounted = false;
      if (cleanupPromise && typeof cleanupPromise.then === "function") {
        cleanupPromise.then((fn) => typeof fn === "function" && fn());
      }
    };
  }, []);

  const showLocationWarning =
    geoPerm === "denied" || geoPerm === "prompt" || Boolean(geoWarn);

  function pickSiteLabel(...sources) {
    for (const src of sources) {
      if (!src) continue;
      const label =
        src.siteName ||
        src.SiteName ||
        src.locationName ||
        src.LocationName ||
        src.areaName ||
        src.AreaName ||
        src.label ||
        src.Label ||
        src.workLocation ||
        src.WorkLocation;
      if (label && String(label).trim()) return String(label).trim();
    }
    return "";
  }

  function applyLocationCaption(locResult, extras = {}) {
    const apiLabel = pickSiteLabel(
      extras.log,
      extras.location,
      locResult?.location,
      extras.schedule
    );
    if (apiLabel) {
      setLocationCaption(apiLabel);
      return;
    }
    if (locResult?.ok && locResult.location) {
      const acc =
        typeof locResult.location.accuracyMeters === "number"
          ? ` · ±${Math.round(locResult.location.accuracyMeters)}m`
          : "";
      setLocationCaption(`Location recorded${acc}`);
      return;
    }
    if (extras.scheduleLabel) {
      setLocationCaption(extras.scheduleLabel);
      return;
    }
    setLocationCaption("Location not recorded");
  }

  async function refreshCurrentGps({ silent = true } = {}) {
    if (!silent) setGeoWarn("");
    try {
      const loc = await getCurrentLocationDetails({
        timeout: 6000,
        maximumAge: 30_000,
        enableHighAccuracy: true,
      });
      if (loc?.ok && loc.location) {
        setCurrentGps(loc.location);
        setGeoPerm("granted");
        applyLocationCaption(loc);
        return loc;
      }
      setCurrentGps(null);
      if (loc?.code === "DENIED") setGeoPerm("denied");
      applyLocationCaption(loc);
      if (!silent && loc?.code === "DENIED") {
        setGeoWarn(LOCATION_HINT);
      } else if (!silent && loc?.message) {
        setGeoWarn(loc.message);
      }
      return loc;
    } catch {
      setCurrentGps(null);
      setLocationCaption("Location not recorded");
      if (!silent) setGeoWarn(LOCATION_HINT);
      return { ok: false, location: null, code: "FAILED", message: LOCATION_HINT };
    }
  }

  async function captureLocationForClock() {
    const loc = await getCurrentLocationDetails({
      timeout: 6000,
      maximumAge: 30_000,
      enableHighAccuracy: true,
    });
    if (loc?.ok && loc.location) {
      setCurrentGps(loc.location);
      setGeoPerm("granted");
      applyLocationCaption(loc);
      if (loc.location.flaggedForReview || loc.location.locationFlagged) {
        setLocationFlagged(true);
      }
      return loc.location;
    }
    setCurrentGps(null);
    if (loc?.code === "DENIED") setGeoPerm("denied");
    applyLocationCaption(loc);
    setGeoWarn(LOCATION_HINT);
    setLocationFlagged(false);
    return null;
  }

  async function syncOfflineQueue() {
    const pending = listOfflineClockQueue().filter((q) => q.status === "pending" || q.status === "failed");
    if (!pending.length || !isOnline()) return;
    setSyncingQueue(true);
    try {
      const ordered = [...pending].sort(
        (a, b) => new Date(a.createdAt || a.capturedAt).getTime() - new Date(b.createdAt || b.capturedAt).getTime()
      );
      const punches = ordered.map(toSyncPunch);
      let results = [];
      try {
        const res = await attendanceApi.sync(punches);
        results = Array.isArray(res?.results) ? res.results : Array.isArray(res) ? res : [];
      } catch (e) {
        if (isNetworkFailure(e)) {
          // Keep pending — never silent drop
          return;
        }
        // Fall back: mark all failed with message
        for (const item of ordered) {
          setOfflineQueue(
            updateOfflineClockItem(item.clientPunchId || item.id, {
              status: "failed",
              reviewReason: e?.message || "Sync failed",
            })
          );
        }
        return;
      }

      const byId = new Map(
        results.map((r) => [String(r.clientPunchId || r.ClientPunchId || ""), r])
      );

      for (const item of ordered) {
        const key = String(item.clientPunchId || item.id);
        const result = byId.get(key);
        const status = String(result?.status || result?.Status || "").trim();
        const message = result?.message || result?.Message || "";

        if (!result) {
          setOfflineQueue(
            updateOfflineClockItem(key, {
              status: "failed",
              reviewReason: "No sync result returned for this punch.",
            })
          );
          continue;
        }

        if (status === "Accepted" || status === "Duplicate") {
          setOfflineQueue(removeOfflineClockItem(key));
          continue;
        }

        if (status === "NeedsReview" || status === "Conflict") {
          // Server times were not overwritten — keep for correction flow
          setOfflineQueue(
            updateOfflineClockItem(key, {
              status: "needs_review",
              reviewReason:
                message ||
                "Queued punch conflicts with a later server record. Server times were not overwritten.",
              correctionId: result.correctionId ?? result.CorrectionId ?? null,
            })
          );
          continue;
        }

        // Rejected or unknown
        setOfflineQueue(
          updateOfflineClockItem(key, {
            status: "failed",
            reviewReason: message || `Sync status: ${status || "Rejected"}`,
          })
        );
      }

      const stillPending = listOfflineClockQueue().filter(
        (q) => q.status === "pending" || q.status === "failed"
      );
      if (stillPending.length === 0) setOfflineBanner("");
      await refresh();
    } finally {
      setSyncingQueue(false);
      setOfflineQueue(listOfflineClockQueue());
    }
  }

  async function refresh() {
    setErr("");
    refreshCurrentGps({ silent: true });
    try {
      const o = await attendanceApi.open();
      setOpen(o);
      setOpenLoaded(true);
      if (o?.requestedOtProjectName) setOtProjectName(o.requestedOtProjectName);
      if (o?.requestedCheckOutAt) setExpectedCheckOutAt(sgDateTimeInput(o.requestedCheckOutAt));

      const data = await attendanceApi.me();
      const rows = [
        ...(Array.isArray(data) ? data : Array.isArray(data?.rows) ? data.rows : []),
      ];
      const openId = o?.id ?? o?.Id;
      if (o && !rows.some((r) => openId != null && (r?.id ?? r?.Id) === openId)) {
        rows.unshift(o);
      }
      let scheduleRows = [];
      try {
        const sch = await schedulesApi.entries(todayKey, todayKey);
        scheduleRows = Array.isArray(sch) ? sch : [];
        setTodaySchedules(scheduleRows);
      } catch {
        scheduleRows = [];
        setTodaySchedules([]);
      }

      // ✅ Today-only recent activity (timezone-safe)
      const todayRows = (rows || []).filter((r) => {
        if (openId != null && (r?.id ?? r?.Id) === openId) return true;
        const dt = r?.checkInAt || r?.createdAt || r?.timestamp;
        if (!dt) return false;

        const d = parseApiDate(dt);
        if (!d) return false;

        return localIsoDate(d) === todayKey;
      });

      todayRows.sort((a, b) => {
        const ta = parseApiDate(a?.checkInAt || a?.createdAt || a?.timestamp)?.getTime() ?? 0;
        const tb = parseApiDate(b?.checkInAt || b?.createdAt || b?.timestamp)?.getTime() ?? 0;
        return tb - ta;
      });

      setRecent(todayRows.slice(0, 8));

      // Prefer API / roster site label under the clock when available
      const scheduleSite = scheduleRows.find((s) => s?.workLocation || s?.WorkLocation);
      const siteFromOpen = pickSiteLabel(o);
      const siteFromSchedule = pickSiteLabel(scheduleSite);
      if (siteFromOpen || siteFromSchedule) {
        setLocationCaption(siteFromOpen || siteFromSchedule);
      } else if (o?.checkInLocationMissing || o?.CheckInLocationMissing) {
        setLocationCaption("Location not recorded");
      }
      if (o?.needsReview || o?.NeedsReview) {
        setLocationFlagged(true);
      }
    } catch (e) {
      const msg = e?.message || "Failed to load";
      if (String(msg).includes("401") || String(msg).includes("403"))
        return onAuthError?.();
      setErr(msg);
    }
  }

  useEffect(() => {
    refresh();
    refreshCurrentGps({ silent: false });
    syncOfflineQueue();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const timer = setInterval(() => {
      refreshCurrentGps({ silent: true });
    }, 60_000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    function onOnline() {
      syncOfflineQueue();
    }
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function checkIn() {
    setBusy(true);
    setErr("");
    setSuccess("");
    setOfflineBanner("");

    try {
      // GPS never blocks clock — punch proceeds with null location if needed
      const location = await captureLocationForClock();
      const clientPunchId = newClientPunchId();
      const scheduleSite = todaySchedules.find((s) => s?.workLocation || s?.WorkLocation);

      if (!isOnline()) {
        setOfflineQueue(
          enqueueOfflineClock({
            type: "checkIn",
            note,
            location,
            clientPunchId,
          })
        );
        setOfflineBanner(OFFLINE_SYNC_MSG);
        setNote("");
        return;
      }

      const saved = await attendanceApi.checkIn(note, location, clientPunchId);
      applyLocationCaption(
        location ? { ok: true, location } : { ok: false, location: null },
        { log: saved, schedule: scheduleSite }
      );
      if (saved?.needsReview || saved?.NeedsReview) setLocationFlagged(true);

      setNote("");
      setOtProjectName("");
      setShowOtManual(false);
      setShowOvernightRequest(false);
      setExpectedCheckOutAt("");

      await refresh();
      setSuccess("Check-in saved successfully.");
    } catch (e) {
      const msg = e?.message || "Check-in failed";
      if (String(msg).includes("401") || String(msg).includes("403"))
        return onAuthError?.();
      if (String(msg).toLowerCase().includes("already checked in")) {
        await refresh();
        setErr("You are already checked in. Your open session is shown below - you can check out now.");
        return;
      }
      if (isNetworkFailure(e)) {
        const location = currentGps && hasLatLng(currentGps.latitude, currentGps.longitude) ? currentGps : null;
        setOfflineQueue(
          enqueueOfflineClock({
            type: "checkIn",
            note,
            location,
            clientPunchId: newClientPunchId(),
          })
        );
        setOfflineBanner(OFFLINE_SYNC_MSG);
        setNote("");
        return;
      }
      setErr(msg);
    } finally {
      setBusy(false);
    }
  }

  async function checkOut(forceNoOt = false) {
    setBusy(true);
    setErr("");
    setSuccess("");
    setOfflineBanner("");

    try {
      const project = (otProjectName || "").trim();
      const noOt = forceNoOt === true;

      // ✅ Frontend guard: require OT project if OT required (unless user chooses no-OT checkout)
      if (!noOt && otRequired && !project) {
        setErr("OT detected. Please enter OT Project name before checkout.");
        setShowOtManual(true);
        return;
      }

      // GPS never blocks clock — punch proceeds with null location if needed
      const location = await captureLocationForClock();
      const clientPunchId = newClientPunchId();
      const scheduleSite = todaySchedules.find((s) => s?.workLocation || s?.WorkLocation);

      if (!isOnline()) {
        setOfflineQueue(
          enqueueOfflineClock({
            type: "checkOut",
            location,
            otProjectName: project,
            forceNoOt: noOt,
            clientPunchId,
          })
        );
        setOfflineBanner(OFFLINE_SYNC_MSG);
        return;
      }

      const saved = await attendanceApi.checkOut(location, project, noOt, clientPunchId);
      applyLocationCaption(
        location ? { ok: true, location } : { ok: false, location: null },
        { log: saved, schedule: scheduleSite }
      );
      if (saved?.needsReview || saved?.NeedsReview) setLocationFlagged(true);

      setOtProjectName("");
      setShowOtManual(false);
      setShowOvernightRequest(false);
      setExpectedCheckOutAt("");

      await refresh();
      setSuccess("Check-out saved successfully.");
    } catch (e) {
      const msg = e?.message || "Check-out failed";

      if (String(msg).includes("401") || String(msg).includes("403"))
        return onAuthError?.();

      if (String(msg).toLowerCase().includes("no open check-in")) {
        await refresh();
        setErr("No open check-in found. Your latest status is shown below.");
        return;
      }

      // Overnight approval (backend returns 409)
      if (Number(e?.status) === 409) {
        setErr("Overnight checkout pending admin approval.");
        await refresh();
        return;
      }

      // Backend OT missing project (400)
      if (String(msg).toLowerCase().includes("ot detected")) {
        setErr("OT detected. Please enter OT Project name before checkout.");
        setShowOtManual(true);
        return;
      }

      if (isNetworkFailure(e)) {
        const project = (otProjectName || "").trim();
        const noOt = forceNoOt === true;
        const location = currentGps && hasLatLng(currentGps.latitude, currentGps.longitude) ? currentGps : null;
        setOfflineQueue(
          enqueueOfflineClock({
            type: "checkOut",
            location,
            otProjectName: project,
            forceNoOt: noOt,
            clientPunchId: newClientPunchId(),
          })
        );
        setOfflineBanner(OFFLINE_SYNC_MSG);
        return;
      }

      setErr(msg);
    } finally {
      setBusy(false);
    }
  }

  function openOvernightRequest() {
    setShowOtManual(true);
    setShowOvernightRequest(true);
    setExpectedCheckOutAt((current) => current || nextDayDateTime(openCheckInKey));
  }

  async function requestOvernight() {
    const project = (otProjectName || "").trim();
    if (!project) {
      setErr("Please enter the OT Project name.");
      setShowOtManual(true);
      return;
    }
    if (!expectedCheckOutAt) {
      setErr("Please enter the expected checkout time.");
      return;
    }

    setBusy(true);
    setErr("");
    setSuccess("");
    try {
      await attendanceApi.requestOvernight(`${expectedCheckOutAt}:00+08:00`, project);
      await refresh();
      setShowOvernightRequest(false);
      setSuccess("Overnight OT request sent for admin approval.");
    } catch (e) {
      const msg = e?.message || "Failed to request overnight OT";
      if (Number(e?.status) === 401 || Number(e?.status) === 403)
        return onAuthError?.();
      setErr(msg);
    } finally {
      setBusy(false);
    }
  }

  const statusText = useMemo(
    () => (open ? "Checked in" : "Not checked in"),
    [open]
  );

  const statusSub = useMemo(
    () =>
      open ? `Since ${fmtDateTime(open.checkInAt)}` : "Tap check in to start",
    [open]
  );

  const schedulePreview = useMemo(() => todaySchedules.slice(0, 3), [todaySchedules]);
  const scheduleMoreCount = Math.max(todaySchedules.length - schedulePreview.length, 0);

  const showOtField = Boolean(open) && (otLikely || showOtManual);
  const hasCurrentGps = hasLatLng(currentGps?.latitude, currentGps?.longitude);
  const nextSchedule = schedulePreview[0] || null;
  const scheduleHeadline = nextSchedule
    ? `${nextSchedule.startTime}-${nextSchedule.endTime}`
    : "No schedule";
  const scheduleDetail = nextSchedule
    ? `${nextSchedule.workTitle || "Work"} @ ${nextSchedule.workLocation || "-"}`
    : "No assigned work items for today";

  const sessionMinutes = (r) => {
    const a = parseApiDate(r?.checkInAt);
    if (!a) return 0;
    const b = r?.checkOutAt ? parseApiDate(r.checkOutAt) : null;
    const end = b || (open && (r?.id ?? r?.Id) === (open?.id ?? open?.Id) ? now : null);
    if (!end) return 0;
    return Math.max(0, Math.round((end.getTime() - a.getTime()) / 60000));
  };
  const nowMinuteKey = Math.floor(now.getTime() / 60000);
  const workedTodayMinutes = useMemo(() => {
    let total = recent.reduce((sum, r) => sum + sessionMinutes(r), 0);
    const openId = open?.id ?? open?.Id;
    if (open && !recent.some((r) => (r?.id ?? r?.Id) === openId)) total += sessionMinutes(open);
    return total;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recent, open, nowMinuteKey]);
  const openElapsedMinutes = useMemo(
    () => (open ? sessionMinutes(open) : 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [open, nowMinuteKey]
  );
  const firstInToday = useMemo(() => {
    const times = recent
      .map((r) => parseApiDate(r?.checkInAt))
      .filter(Boolean)
      .sort((a, b) => a - b);
    return times[0] ? fmtClockTime(times[0]) : open ? fmtClockTime(parseApiDate(open.checkInAt)) : "—";
  }, [recent, open]);

  useEffect(() => {
    if (!onSummary) return;
    onSummary([
      { label: "First in", value: firstInToday },
      { label: "Worked", value: workedTodayMinutes > 0 ? fmtDuration(workedTodayMinutes) : "—" },
      { label: "Jobs today", value: String(todaySchedules.length) },
    ]);
  }, [onSummary, firstInToday, workedTodayMinutes, todaySchedules.length]);

  const gpsLabel = locationCaption || (hasCurrentGps ? "Location recorded" : "Location not recorded");
  const needsReviewItems = offlineQueue.filter((q) => q.status === "needs_review");
  const pendingQueueItems = offlineQueue.filter((q) => q.status === "pending" || q.status === "failed");

  const clockPanel = (
    <>
      {offlineBanner || pendingQueueItems.length > 0 ? (
        <div className="we-clock-offlineBanner" role="status">
          <div>{offlineBanner || OFFLINE_SYNC_MSG}</div>
          {pendingQueueItems.length > 0 ? (
            <div className="we-clock-offlineMeta">
              {pendingQueueItems.length} pending on this phone
              <button
                type="button"
                className="we-clock-linkBtn"
                onClick={() => syncOfflineQueue()}
                disabled={busy || syncingQueue}
              >
                {syncingQueue ? "Syncing…" : "Retry sync"}
              </button>
            </div>
          ) : null}
        </div>
      ) : null}

      {needsReviewItems.map((item) => (
        <div key={item.id || item.clientPunchId} className="we-clock-warn" role="alert">
          <div className="ic"><Icon name="alert" size={18} /></div>
          <div className="txt">
            <div>Needs review</div>
            <div className="hint">
              {item.reviewReason || "Server already has a later clock for this day. Server times were not overwritten."}
            </div>
            {item.correctionId ? (
              <div className="hint">Correction #{item.correctionId} was filed for supervisor review.</div>
            ) : null}
            <button
              type="button"
              className="we-clock-linkBtn"
              onClick={() => {
                setOfflineQueue(removeOfflineClockItem(item.clientPunchId || item.id));
                setSuccess(
                  item.correctionId
                    ? "Conflict correction is already with your supervisor."
                    : "Open Logs to request a correction for that day."
                );
              }}
            >
              {item.correctionId ? "Dismiss" : "Request correction"}
            </button>
          </div>
        </div>
      ))}

      {showLocationWarning ? (
        <div className="we-clock-warn" role="status">
          <div className="ic"><Icon name="alert" size={18} /></div>
          <div className="txt">
            <div>Location optional</div>
            <div className="hint">
              {geoWarn || LOCATION_HINT}
            </div>
          </div>
        </div>
      ) : null}

      {locationFlagged ? (
        <div className="we-clock-warn" role="status">
          <div className="ic"><Icon name="alert" size={18} /></div>
          <div className="txt">
            <div>Location flagged for review</div>
            <div className="hint">Your punch was still saved.</div>
          </div>
        </div>
      ) : null}

      {/* ===== Primary: status + one big action ===== */}
      <Card className={`we-glass-card we-clock-main ${open ? "is-open" : "is-closed"}`}>
        <div className="we-clock-mainTop">
          <span className={`we-clock-status ${open ? "is-in" : ""}`}>
            <span className="dot" aria-hidden="true" />
            {!openLoaded ? "Loading status…" : statusText}
          </span>
          <span className="we-clock-date">{formatShortDate(now)}</span>
        </div>

        <div className="we-clock-time" aria-live="off">{formatLiveTime(now)}</div>
        <div className="we-clock-mainSub">
          {open
            ? `In since ${fmtClockTime(parseApiDate(open.checkInAt))} · ${fmtDuration(openElapsedMinutes)} so far`
            : nextSchedule
              ? `Next: ${scheduleHeadline} · ${scheduleDetail}`
              : "Tap check in when you start work."}
        </div>

        {!open ? (
          <div className="we-clock-actions">
            <label className="we-clock-field">
              <span className="we-clock-fieldLabel">Note (optional)</span>
              <span className="we-input">
                <span className="we-icon"><Icon name="note" size={18} /></span>
                <input
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="e.g. Site visit"
                  disabled={busy}
                />
              </span>
            </label>

            <button className="we-btn we-clock-cta" onClick={checkIn} disabled={busy || !openLoaded}>
              {busy ? (
                <span className="we-btn-spin"><span className="spinner" />Checking in…</span>
              ) : !openLoaded ? (
                "Loading status…"
              ) : (
                <><Icon name="login" size={20} /> Check in now</>
              )}
            </button>
          </div>
        ) : (
          <div className="we-clock-actions">
            {showOtField ? (
              <label className="we-clock-field">
                <span className="we-clock-fieldLabel">
                  OT project {otRequired ? <b className="we-clock-req">Required</b> : "(optional)"}
                </span>
                <span className={`we-input ${!otProjectOk ? "invalid" : ""}`}>
                  <span className="we-icon"><Icon name="briefcase" size={18} /></span>
                  <input
                    value={otProjectName}
                    onChange={(e) => setOtProjectName(e.target.value)}
                    placeholder="e.g. ARTC L5 FCU install"
                    disabled={busy || overnightPending || overnightApproved}
                  />
                </span>
                <span className={`we-fieldHint ${!otProjectOk ? "warn" : ""}`}>
                  {otRequired
                    ? otProjectOk
                      ? "Overtime detected. Project name will be saved with checkout."
                      : "Overtime detected — enter the project name before checkout."
                    : "Fill only if you are doing OT."}
                </span>
              </label>
            ) : null}

            <button className="we-btn danger we-clock-cta" onClick={() => checkOut()} disabled={busy}>
              {busy ? (
                <span className="we-btn-spin"><span className="spinner" />Checking out…</span>
              ) : (
                <><Icon name="logout" size={20} /> Check out now</>
              )}
            </button>

            {canNoOtCheckout ? (
              <button type="button" className="we-btn-soft" onClick={() => checkOut(true)} disabled={busy}>
                Check out without OT
              </button>
            ) : null}

            <div className="we-clock-secondary">
              {!showOtField && !overnightPending && !overnightApproved ? (
                <button type="button" className="we-clock-linkBtn" onClick={() => setShowOtManual(true)} disabled={busy}>
                  <Icon name="briefcase" size={16} /> Add OT project
                </button>
              ) : null}
              {!overnightPending && !overnightApproved && !showOvernightRequest ? (
                <button type="button" className="we-clock-linkBtn" onClick={openOvernightRequest} disabled={busy}>
                  <Icon name="moonClock" size={16} /> Request overnight OT
                </button>
              ) : null}
            </div>

            {overnightPending ? (
              <div className="we-clock-notice">
                Overnight OT request pending. Expected checkout: {fmtDateTime(open.requestedCheckOutAt)}
              </div>
            ) : overnightApproved ? (
              <div className="we-clock-notice good">
                Overnight OT approved. Expected checkout: {fmtDateTime(open.requestedCheckOutAt)}
              </div>
            ) : showOvernightRequest ? (
              <div className="we-clock-subPanel">
                <label className="we-clock-field">
                  <span className="we-clock-fieldLabel">Expected checkout (next day)</span>
                  <span className="we-input">
                    <span className="we-icon"><Icon name="moonClock" size={18} /></span>
                    <input
                      type="datetime-local"
                      value={expectedCheckOutAt}
                      min={`${overnightDateKey}T00:00`}
                      max={`${overnightDateKey}T23:59`}
                      onChange={(e) => setExpectedCheckOutAt(e.target.value)}
                      disabled={busy}
                    />
                  </span>
                </label>
                <div className="we-clock-row2">
                  <button type="button" className="we-btn-soft" onClick={() => setShowOvernightRequest(false)} disabled={busy}>
                    Cancel
                  </button>
                  <button type="button" className="we-btn" onClick={requestOvernight} disabled={busy}>
                    {busy ? "Sending…" : "Send request"}
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        )}

        {success ? <div className="we-success" role="status">{success}</div> : null}
        {err ? <div className="we-error" role="alert">{err}</div> : null}

        <div className="we-clock-gps">
          <span className={`we-clock-gpsIcon ${hasCurrentGps ? "ok" : ""}`}><Icon name="pin" size={16} /></span>
          <span className="we-clock-gpsText">{gpsLabel}</span>
          {hasCurrentGps ? (
            <a className="we-clock-mapLink" href={mapUrl(currentGps.latitude, currentGps.longitude)} target="_blank" rel="noreferrer">
              View map
            </a>
          ) : null}
          <button type="button" className="we-clock-refresh" onClick={() => { refresh(); refreshCurrentGps({ silent: false }); }} disabled={busy} aria-label="Refresh status">
            <Icon name="refresh" size={16} />
          </button>
        </div>

        <details className="we-clock-rules">
          <summary><Icon name="info" size={16} /> Clock-out rules</summary>
          <ul>
            <li>Checkout between 17:00–17:29 is recorded as 17:00.</li>
            <li>17:30 and later counts as overtime (enter the OT project).</li>
            <li>If still open the next day without overnight approval, the system closes it at 17:00.</li>
          </ul>
        </details>
      </Card>

      {/* ===== Today plan ===== */}
      <Card className="we-glass-card we-clock-section">
        <div className="we-clock-sectionHead">
          <div className="we-clock-sectionTitle">Today&apos;s plan</div>
          <div className="we-clock-sectionMeta">{todaySchedules.length} {todaySchedules.length === 1 ? "job" : "jobs"}</div>
        </div>
        {todaySchedules.length === 0 ? (
          <div className="we-clock-empty">No work assigned for today.</div>
        ) : (
          <>
            <ul className="we-clock-scheduleList">
              {schedulePreview.map((s) => (
                <li key={s.id}>
                  <span className="time">{s.startTime}–{s.endTime}</span>
                  <span className="task">{s.workTitle || "Work"}</span>
                  <span className="place"><Icon name="pin" size={14} /> {s.workLocation || "-"}</span>
                </li>
              ))}
            </ul>
            {scheduleMoreCount > 0 ? <div className="we-clock-more">+{scheduleMoreCount} more today — see Plan</div> : null}
          </>
        )}
      </Card>

      {/* ===== Today activity ===== */}
      <Card className="we-glass-card we-clock-section">
        <div className="we-clock-sectionHead">
          <div className="we-clock-sectionTitle">Today&apos;s activity</div>
          <div className="we-clock-sectionMeta">{recent.length} {recent.length === 1 ? "record" : "records"}</div>
        </div>

        {recent.length === 0 ? (
          <div className="we-clock-empty">No check-ins yet today.</div>
        ) : (
          <ul className="we-clock-timeline">
            {recent.map((r) => {
              const inAt = parseApiDate(r.checkInAt);
              const outAt = r.checkOutAt ? parseApiDate(r.checkOutAt) : null;
              const mins = sessionMinutes(r);
              return (
                <li key={r.id} className={`we-clock-tl ${outAt ? "" : "is-open"}`}>
                  <div className="we-clock-tlTimes">
                    <span className="in">{inAt ? fmtClockTime(inAt) : "—"}</span>
                    <span className="arrow" aria-hidden="true">→</span>
                    <span className="out">{outAt ? fmtClockTime(outAt) : "Open"}</span>
                    <span className="dur">{mins > 0 ? fmtDuration(mins) : ""}</span>
                  </div>
                  {r.note ? <div className="we-clock-tlNote">{r.note}</div> : null}
                  <div className="we-clock-tlLinks">
                    {hasLatLng(r.checkInLat, r.checkInLng) ? (
                      <a className="we-clock-mapLink" href={mapUrl(r.checkInLat, r.checkInLng)} target="_blank" rel="noreferrer">
                        In location
                      </a>
                    ) : null}
                    {hasLatLng(r.checkOutLat, r.checkOutLng) ? (
                      <a className="we-clock-mapLink" href={mapUrl(r.checkOutLat, r.checkOutLng)} target="_blank" rel="noreferrer">
                        Out location
                      </a>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </>
  );

  return (
    <div className={`we-clock-root ${themeClass} ${embedded ? "is-embedded" : ""}`}>
      {!embedded ? (
        <div className="we-clock-bg" aria-hidden="true">
          <div className="we-clock-blob we-clock-blob-1" />
          <div className="we-clock-blob we-clock-blob-2" />
          <div className="we-clock-blob we-clock-blob-3" />
          <div className="we-clock-noise" />
        </div>
      ) : null}

      <div className="we-clock-wrap">
        {!embedded ? (
          <>
            <div className="we-clock-top">
              <div>
                <div className="we-clock-logoRow">
                  <img className="we-clock-logo" src={WELogo} alt="" />
                  <div className="we-clock-kicker">WE Attendance</div>
                </div>
                <div className="we-clock-title">Clock in / out</div>
                <div className="we-clock-sub">{statusSub}</div>
              </div>
            </div>

            <div className="we-clock-segment" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={viewTab === "clock"}
                className={`we-clock-segBtn ${viewTab === "clock" ? "is-active" : ""}`}
                onClick={() => setViewTab("clock")}
              >
                Clock
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={viewTab === "calendar"}
                className={`we-clock-segBtn ${viewTab === "calendar" ? "is-active" : ""}`}
                onClick={() => setViewTab("calendar")}
              >
                Calendar
              </button>
            </div>
          </>
        ) : null}

        {embedded || viewTab === "clock" ? clockPanel : <ScheduleCalendarTab user={user} onAuthError={onAuthError} />}
      </div>
    </div>
  );
}
