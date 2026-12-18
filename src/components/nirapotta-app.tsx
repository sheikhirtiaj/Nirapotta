"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import LiveSafetyMap, { type SafetyMapPoint } from "@/components/live-safety-map";
import NirapottaOperations from "@/components/nirapotta-operations";

interface WorkerItem {
  msisdn: string;
  maskedMsisdn: string;
  name: string;
  unit: string;
  shiftWindow: string;
  subscribed: boolean;
  escortPassActive: boolean;
  gpsSharing: boolean;
  shiftPromptEnabled: boolean;
  subscriptionOtpPending: boolean;
  pendingEscortOtp: boolean;
  vehicleCode: string | null;
  location: { latitude: number; longitude: number; accuracy: number; updatedAt: number } | null;
  guardianMasked: string;
  supervisorMasked: string;
}

interface TripItem {
  id: string;
  maskedMsisdn: string;
  workerName: string;
  unit: string;
  routeLabel: string;
  startedAt: number;
  expiresAt: number;
  status: "ACTIVE" | "SAFE_ARRIVAL" | "DURESS_ALERT" | "SOS_ALERT" | "OVERDUE_ESCALATED" | "CANCELLED";
  closedAt?: number;
  pickupConfirmedAt?: number;
  midpointConfirmedAt?: number;
}

interface ChargeItem {
  externalTrxId: string;
  requestCorrelator?: string;
  maskedMsisdn: string;
  amount: string;
  purpose: string;
  status: "PENDING" | "VERIFICATION_PENDING" | "CHARGED" | "FAILED";
  hasCorrelator: boolean;
  createdAt: number;
}

interface EventItem {
  id: string;
  timestamp: number;
  channel: "USSD" | "SMS" | "CAAS" | "SUBSCRIPTION" | "TIMER" | "EMPLOYER" | "COMMUNITY";
  workerMasked: string;
  summary: string;
  severity: "INFO" | "SUCCESS" | "CRITICAL";
}

interface DashboardData {
  now: number;
  workers: WorkerItem[];
  trips: TripItem[];
  charges: ChargeItem[];
  events: EventItem[];
  escalations: {
    id: string; tripId?: string; workerName: string; unit: string; workerMasked: string;
    type: "SOS" | "DURESS" | "OVERDUE"; status: "OPEN" | "ACKNOWLEDGED" | "RESOLVED";
    reason: string; createdAt: number; acknowledgedAt?: number; acknowledgedBy?: string;
    resolvedAt?: number; resolvedBy?: string; resolutionNote?: string;
  }[];
  incidents: { id: string; routeLabel: string; type: string; severity: "LOW" | "MEDIUM" | "HIGH"; timeBucket: string; createdAt: number }[];
  routeRisk: { routeLabel: string; timeBucket: string; reportCount: number | null; displayCount: string; riskBand: "INSUFFICIENT" | "LOW" | "MODERATE" | "HIGH" }[];
  employerSubscriptions: { employerName: string; maskedMsisdn: string; subscribed: boolean; otpPending: boolean; planName: string; pricePerWorkerDay: string; updatedAt: number }[];
}

interface ApiCall {
  id: string;
  timestamp: string;
  endpoint: string;
  request: Record<string, unknown>;
  response: { statusCode?: string; statusDetail?: string };
}

interface RuntimeConfig {
  applicationId: string;
  applinkMode: "live" | "mock";
  caasEnabled: boolean;
  demoData: boolean;
}

interface ApiReport {
  ok: boolean;
  mode?: string;
  count?: number;
  message?: string;
  calls?: ApiCall[];
}

const DEMO_PINS: Record<string, { safe: string; duress: string }> = {
  "tel:8801911000001": { safe: "1234", duress: "9999" },
  "tel:8801911000002": { safe: "2580", duress: "0000" },
  "tel:8801911000003": { safe: "4321", duress: "8888" },
};

const ROUTES = [
  "RMG Gate-3 → Board Bazar Bus Stand",
  "Emergency Ward B → Mohakhali",
  "Tongi Mill Gate → Cherag Ali",
];

function phoneIdentityKey(value: string) {
  let digits = value.replace(/\D/g, "");
  if (digits.startsWith("880")) digits = digits.slice(3);
  if (digits.startsWith("0")) digits = digits.slice(1);
  return digits;
}

/**
 * Keep the browser GPS watcher outside the page component so Next.js route
 * changes do not accidentally terminate a worker's explicitly consented share.
 * The watcher is stopped only by the worker's Stop button or operator logout.
 */
type BrowserGpsRuntime = {
  watchId: number | null;
  pollTimer: number | null;
  workerMsisdn: string | null;
  lastPostedAt: number;
  sending: boolean;
  statusHandler: ((message: string) => void) | null;
};

const browserGpsRuntime: BrowserGpsRuntime = {
  watchId: null,
  pollTimer: null,
  workerMsisdn: null,
  lastPostedAt: 0,
  sending: false,
  statusHandler: null,
};

function stopBrowserGpsTracking(targetMsisdn?: string) {
  if (targetMsisdn && browserGpsRuntime.workerMsisdn && browserGpsRuntime.workerMsisdn !== targetMsisdn) return;
  if (typeof navigator !== "undefined" && navigator.geolocation && browserGpsRuntime.watchId !== null) {
    navigator.geolocation.clearWatch(browserGpsRuntime.watchId);
  }
  if (typeof window !== "undefined" && browserGpsRuntime.pollTimer !== null) {
    window.clearInterval(browserGpsRuntime.pollTimer);
  }
  browserGpsRuntime.watchId = null;
  browserGpsRuntime.pollTimer = null;
  browserGpsRuntime.workerMsisdn = null;
  browserGpsRuntime.lastPostedAt = 0;
  browserGpsRuntime.sending = false;
}

function requestBrowserPosition(options: PositionOptions): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, reject, options);
  });
}

function describeGeolocationError(error: GeolocationPositionError): string {
  if (error.code === 1) return "Location permission was denied. Allow location access for localhost in your browser settings, then try again.";
  if (error.code === 2) return "The device could not determine a location. Turn on Windows/device location services and Wi-Fi, then retry.";
  if (error.code === 3) return "Location lookup timed out. The browser did not receive a fix in time; retry with Wi-Fi enabled or test on a smartphone.";
  return error.message || "The browser could not determine your location.";
}

async function acquireInitialBrowserPosition(onStatus: (message: string) => void): Promise<GeolocationPosition> {
  // Network-assisted location is often more reliable on laptops without a GPS chip.
  try {
    const networkPosition = await requestBrowserPosition({
      enableHighAccuracy: false,
      maximumAge: 60_000,
      timeout: 25_000,
    });

    // If the first fix is coarse, try device GPS. Keep the first fix if the
    // high-accuracy attempt is unavailable so a usable location is not lost.
    if (networkPosition.coords.accuracy > 750) {
      onStatus("A broad location was found. Trying the device GPS for better accuracy…");
      try {
        return await requestBrowserPosition({
          enableHighAccuracy: true,
          maximumAge: 30_000,
          timeout: 20_000,
        });
      } catch {
        return networkPosition;
      }
    }
    return networkPosition;
  } catch (firstError) {
    const geoError = firstError as GeolocationPositionError;
    if (geoError && geoError.code === 1) throw geoError;
    onStatus("Network-based location did not respond. Retrying with device GPS; this may take a little longer…");
    return requestBrowserPosition({
      enableHighAccuracy: true,
      maximumAge: 120_000,
      timeout: 35_000,
    });
  }
}

function startBrowserGpsTracking(workerMsisdn: string) {
  stopBrowserGpsTracking();
  browserGpsRuntime.workerMsisdn = workerMsisdn;
  browserGpsRuntime.lastPostedAt = Date.now();

  const sendLocation = async (position: GeolocationPosition) => {
    const now = Date.now();
    if (browserGpsRuntime.workerMsisdn !== workerMsisdn || browserGpsRuntime.sending) return;
    if (now - browserGpsRuntime.lastPostedAt < 15_000) return;
    browserGpsRuntime.sending = true;
    try {
      const response = await fetch("/api/dashboard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          msisdn: workerMsisdn,
          action: "update_location",
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy: position.coords.accuracy,
        }),
      });
      const result = await response.json() as { ok?: boolean; message?: string };
      if (!response.ok || !result.ok) throw new Error(result.message ?? "The server did not accept the location update.");
      browserGpsRuntime.lastPostedAt = Date.now();
      browserGpsRuntime.statusHandler?.(`Location updated · ±${Math.round(position.coords.accuracy)} m accuracy · ${new Date().toLocaleTimeString()}.`);
    } catch (error) {
      browserGpsRuntime.statusHandler?.(error instanceof Error ? `Location update failed: ${error.message}` : "Location update failed. Check your connection and retry.");
    } finally {
      browserGpsRuntime.sending = false;
    }
  };

  browserGpsRuntime.watchId = navigator.geolocation.watchPosition(
    (position) => { void sendLocation(position); },
    (error) => {
      browserGpsRuntime.statusHandler?.(`GPS signal temporarily unavailable: ${describeGeolocationError(error)} The last known location remains visible and the browser will keep retrying.`);
    },
    { enableHighAccuracy: true, maximumAge: 30_000, timeout: 60_000 }
  );

  // watchPosition may not fire again while a worker is stationary. A low-power
  // periodic read keeps the timestamp fresh without relying on movement alone.
  browserGpsRuntime.pollTimer = window.setInterval(() => {
    if (browserGpsRuntime.workerMsisdn !== workerMsisdn || browserGpsRuntime.sending) return;
    if (Date.now() - browserGpsRuntime.lastPostedAt < 25_000) return;
    navigator.geolocation.getCurrentPosition(
      (position) => { void sendLocation(position); },
      (error) => {
        browserGpsRuntime.statusHandler?.(`GPS refresh delayed: ${describeGeolocationError(error)} Keep the page open and check device location settings.`);
      },
      { enableHighAccuracy: false, maximumAge: 30_000, timeout: 25_000 }
    );
  }, 30_000);
}

type AppView = "dashboard" | "workers" | "worker" | "journeys" | "alerts" | "community" | "employers" | "map" | "reports" | "integrations" | "settings";

const NAV_ITEMS: { id: AppView; label: string; icon: string; group: string }[] = [
  { id: "dashboard", label: "Overview", icon: "◫", group: "WORKSPACE" },
  { id: "workers", label: "Workers", icon: "♙", group: "WORKSPACE" },
  { id: "worker", label: "Worker experience", icon: "▣", group: "WORKSPACE" },
  { id: "journeys", label: "Journeys", icon: "⌁", group: "WORKSPACE" },
  { id: "alerts", label: "SOS & Alerts", icon: "⚑", group: "RESPONSE" },
  { id: "community", label: "Community safety", icon: "⌖", group: "RESPONSE" },
  { id: "employers", label: "Employers", icon: "▤", group: "MANAGEMENT" },
  { id: "map", label: "Live safety map", icon: "◎", group: "MANAGEMENT" },
  { id: "reports", label: "Reports & activity", icon: "▥", group: "INSIGHTS" },
  { id: "integrations", label: "AppLink integration", icon: "⇄", group: "SYSTEM" },
  { id: "settings", label: "Settings", icon: "⚙", group: "SYSTEM" },
];

const PAGE_META: Record<AppView, { title: string; eyebrow: string; description: string }> = {
  dashboard: { title: "Safety overview", eyebrow: "COMMAND CENTRE", description: "A live operational snapshot of worker journeys, safety alerts and response activity." },
  workers: { title: "Worker management", eyebrow: "WORKFORCE", description: "Register workers, maintain trusted contacts and review safety enrolment." },
  worker: { title: "Worker experience preview", eyebrow: "FRONTLINE ACCESS", description: "Demonstrate the feature-phone and SMS-first worker journey. This is an operator-controlled simulator, not a separate worker login." },
  journeys: { title: "Journey operations", eyebrow: "SHIFT-TO-HOME", description: "Manage journey check-ins, pickup verification, safe arrival and feature-phone simulations." },
  alerts: { title: "SOS & escalation desk", eyebrow: "RESPONSE CENTRE", description: "Acknowledge, manage and document SOS, duress and overdue safety cases." },
  community: { title: "Community safety intelligence", eyebrow: "ROUTE INTELLIGENCE", description: "Collect safety reports and review aggregated corridor risk patterns." },
  employers: { title: "Employer management", eyebrow: "DUTY OF CARE", description: "Review employer coverage and manage the AppLink subscription workflow." },
  map: { title: "Live safety map", eyebrow: "CONSENT-BASED LOCATION", description: "View only worker locations explicitly shared through the optional GPS feature." },
  reports: { title: "Reports & activity", eyebrow: "AUDIT TRAIL", description: "Review safety events and demonstration transaction records." },
  integrations: { title: "AppLink integration", eyebrow: "TELECOM CONNECTIVITY", description: "Inspect provider mode, API requests and callback readiness." },
  settings: { title: "Platform settings", eyebrow: "CONFIGURATION", description: "Review deployment mode, privacy boundaries and operational readiness." },
};

export default function NirapottaApp({ view }: { view: AppView }) {
  const [authStatus, setAuthStatus] = useState<"checking" | "logged-out" | "authenticated">("checking");
  const [loginPassword, setLoginPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [data, setData] = useState<DashboardData | null>(null);
  const [apiReport, setApiReport] = useState<ApiReport | null>(null);
  const [runtimeConfig, setRuntimeConfig] = useState<RuntimeConfig | null>(null);
  const [selectedMsisdn, setSelectedMsisdn] = useState("tel:8801911000001");
  const [routeLabel, setRouteLabel] = useState(ROUTES[0]);
  const [pinInput, setPinInput] = useState("");
  const [otpInput, setOtpInput] = useState("");
  const [escortOtpRequested, setEscortOtpRequested] = useState(false);
  const [workerPlanOtpRequested, setWorkerPlanOtpRequested] = useState(false);
  const [phoneScreen, setPhoneScreen] = useState(
    "Welcome to Nirapotta.\nSimulate *213*99# to begin.\nNo mobile data. No GPS."
  );
  const [banner, setBanner] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [showDemoPins, setShowDemoPins] = useState(false);
  const [gpsSharingActive, setGpsSharingActive] = useState(false);
  const [gpsMessage, setGpsMessage] = useState("");
  const [workerForm, setWorkerForm] = useState({
    name: "", workerMsisdn: "", unit: "", shiftWindow: "08:00 PM - 06:00 AM",
    guardianMsisdn: "", supervisorMsisdn: "", safePin: "", duressPin: "", vehicleCode: "",
  });
  const [shiftPromptConsent, setShiftPromptConsent] = useState(false);
  const [pickupCodeInput, setPickupCodeInput] = useState("");
  const [ussdSessionId, setUssdSessionId] = useState<string | null>(null);
  const [ussdStage, setUssdStage] = useState<"idle" | "root" | "route" | "pin" | "checkpoint" | "pickup_code" | "closed">("idle");

  const loadDashboard = useCallback(async () => {
    try {
      const response = await fetch("/api/dashboard", { cache: "no-store" });
      if (response.status === 401) { setAuthStatus("logged-out"); return; }
      if (!response.ok) return;
      const json = (await response.json()) as DashboardData;
      setData(json);
      const currentWorker = json.workers.find((worker) => worker.msisdn === selectedMsisdn);
      setWorkerPlanOtpRequested(Boolean(currentWorker?.subscriptionOtpPending));
      setEscortOtpRequested(Boolean(currentWorker?.pendingEscortOtp));
      if (!json.workers.some((worker) => worker.msisdn === selectedMsisdn) && json.workers[0]) {
        setSelectedMsisdn(json.workers[0].msisdn);
      }
    } catch {
      // The UI remains usable while a background refresh retries.
    }
  }, [selectedMsisdn]);

  const loadApiReport = useCallback(async () => {
    try {
      const response = await fetch("/api/demo/applink-report", { cache: "no-store" });
      if (response.status === 401) { setAuthStatus("logged-out"); return; }
      const json = (await response.json()) as ApiReport;
      setApiReport(json);
    } catch {
      setApiReport({ ok: false, mode: "UNAVAILABLE", calls: [] });
    }
  }, []);

  useEffect(() => {
    fetch("/api/public-config", { cache: "no-store" })
      .then((response) => response.json())
      .then((result: RuntimeConfig) => {
        setRuntimeConfig(result);
        if (result.applinkMode === "mock") setOtpInput((current) => current || "123456");
      })
      .catch(() => setRuntimeConfig({ applicationId: "APP_NIRAPOTTA_DEMO", applinkMode: "mock", caasEnabled: false, demoData: false }));
  }, []);

  useEffect(() => {
    fetch("/api/auth/session", { cache: "no-store" })
      .then((response) => response.json())
      .then((result: { authenticated?: boolean }) => setAuthStatus(result.authenticated ? "authenticated" : "logged-out"))
      .catch(() => setAuthStatus("logged-out"));
  }, []);

  useEffect(() => {
    if (authStatus !== "authenticated") return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial sync after successful authentication
    void loadDashboard();
    void loadApiReport();
    const dashboardTimer = window.setInterval(() => void loadDashboard(), 4000);
    const reportTimer = window.setInterval(() => void loadApiReport(), 5000);
    return () => {
      window.clearInterval(dashboardTimer);
      window.clearInterval(reportTimer);
    };
  }, [authStatus, loadDashboard, loadApiReport]);

  useEffect(() => {
    browserGpsRuntime.statusHandler = setGpsMessage;
    if (browserGpsRuntime.workerMsisdn) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- restore the active GPS status after route navigation
      setGpsSharingActive(true);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- restore the GPS status message after route navigation
      setGpsMessage("GPS sharing is continuing while you navigate between Nirapotta pages.");
    }
    return () => {
      if (browserGpsRuntime.statusHandler === setGpsMessage) browserGpsRuntime.statusHandler = null;
    };
  }, []);

  const submitLogin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setAuthBusy(true);
    setAuthError("");
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: loginPassword }),
      });
      const result = await response.json() as { ok?: boolean; message?: string };
      if (!response.ok || !result.ok) throw new Error(result.message ?? "Login failed.");
      setLoginPassword("");
      setAuthStatus("authenticated");
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : "Login failed.");
    } finally {
      setAuthBusy(false);
    }
  };

  const logout = async () => {
    const sharingWorkers = data?.workers.filter((worker) => worker.gpsSharing) ?? [];
    await Promise.all(sharingWorkers.map((worker) => fetch("/api/dashboard", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "stop_gps_sharing", msisdn: worker.msisdn }),
    }).catch(() => undefined)));
    stopBrowserGpsTracking();
    await fetch("/api/auth/logout", { method: "POST" });
    setData(null);
    setApiReport(null);
    setGpsSharingActive(false);
    setAuthStatus("logged-out");
  };

  const runAction = async (
    payload: Record<string, unknown>,
    updatePhoneText?: (result: Record<string, unknown>) => string
  ) => {
    setBusy(true);
    setBanner(null);
    try {
      const response = await fetch("/api/dashboard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ msisdn: selectedMsisdn, ...payload }),
      });
      const result = (await response.json()) as Record<string, unknown>;
      const success = Boolean(result.ok);
      setBanner({
        type: success ? "ok" : "err",
        text: String(result.message ?? (success ? "Action completed." : "Action failed.")),
      });
      if (updatePhoneText) setPhoneScreen(updatePhoneText(result));
      await Promise.all([loadDashboard(), loadApiReport()]);
      return result;
    } catch (error) {
      const message = error instanceof Error ? error.message : "Request failed";
      setBanner({ type: "err", text: message });
      return null;
    } finally {
      setBusy(false);
    }
  };

  const requestEscortOtp = async () => {
    const result = await runAction({ action: "request_escort_otp" }, (response) => String(response.message ?? "Escort Pass OTP requested."));
    if (result?.ok) setEscortOtpRequested(true);
  };

  const requestWorkerPlanOtp = async () => {
    const result = await runAction({ action: "request_worker_subscription_otp" }, (response) => String(response.message ?? "Safety Plan OTP requested."));
    if (result?.ok) setWorkerPlanOtpRequested(true);
  };

  const confirmEscortPurchase = async () => {
    const result = await runAction({ action: "confirm_escort_purchase", otp: otpInput }, (response) => String(response.message ?? "Payment verification processed."));
    if (result?.ok) setEscortOtpRequested(false);
  };

  const activateWorkerPlan = async () => {
    const result = await runAction({ action: "toggle_subscription", otp: otpInput });
    if (result?.ok) setWorkerPlanOtpRequested(false);
  };

  const postDashboardAction = async (payload: Record<string, unknown>, targetMsisdn = selectedMsisdn) => {
    const response = await fetch("/api/dashboard", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ msisdn: targetMsisdn, ...payload }),
    });
    const result = await response.json() as Record<string, unknown>;
    if (!response.ok || !result.ok) throw new Error(String(result.message ?? "Request failed."));
    return result;
  };

  const stopGpsSharing = async (targetMsisdn = selectedMsisdn) => {
    stopBrowserGpsTracking(targetMsisdn);
    setGpsSharingActive(false);
    try {
      await postDashboardAction({ action: "stop_gps_sharing" }, targetMsisdn);
      setGpsMessage("GPS sharing stopped. The shared live location has been cleared.");
      await loadDashboard();
    } catch (error) {
      setGpsMessage(error instanceof Error ? error.message : "Could not stop GPS sharing.");
    }
  };

  const startGpsSharing = async () => {
    if (!navigator.geolocation) {
      setGpsMessage("This browser does not support location services. Use a smartphone browser with location enabled.");
      return;
    }
    const hostname = window.location.hostname;
    if (!window.isSecureContext && hostname !== "localhost" && hostname !== "127.0.0.1") {
      setGpsMessage("GPS requires HTTPS on a public website. Localhost is supported for development.");
      return;
    }

    setBusy(true);
    setGpsMessage("Requesting location permission. Network-assisted location will be tried before device GPS…");
    let serverSharingEnabled = false;
    try {
      const firstPosition = await acquireInitialBrowserPosition(setGpsMessage);
      await postDashboardAction({ action: "enable_gps_sharing" }, selectedMsisdn);
      serverSharingEnabled = true;
      await postDashboardAction({
        action: "update_location",
        latitude: firstPosition.coords.latitude,
        longitude: firstPosition.coords.longitude,
        accuracy: firstPosition.coords.accuracy,
      }, selectedMsisdn);

      browserGpsRuntime.lastPostedAt = Date.now();
      startBrowserGpsTracking(selectedMsisdn);
      setGpsSharingActive(true);
      setGpsMessage(`GPS sharing is ON. First location received with ±${Math.round(firstPosition.coords.accuracy)} m accuracy. Updates continue while this browser remains open.`);
      await loadDashboard();
    } catch (error) {
      const geoError = error as GeolocationPositionError;
      if (typeof geoError?.code === "number") {
        setGpsMessage(describeGeolocationError(geoError));
      } else {
        setGpsMessage(error instanceof Error ? error.message : "Could not enable GPS sharing.");
      }
      if (serverSharingEnabled) {
        stopBrowserGpsTracking(selectedMsisdn);
        try { await postDashboardAction({ action: "stop_gps_sharing" }, selectedMsisdn); } catch { /* preserve the original error */ }
      }
      setGpsSharingActive(false);
    } finally {
      setBusy(false);
    }
  };

  const saveWorker = async () => {
    setBusy(true);
    setBanner(null);
    try {
      const existingWorker = data?.workers.find((worker) => phoneIdentityKey(worker.msisdn) === phoneIdentityKey(workerForm.workerMsisdn));
      const consentPayload = existingWorker ? {} : { shiftPromptEnabled: shiftPromptConsent };
      const result = await postDashboardAction({ action: "save_worker", ...workerForm, ...consentPayload }, selectedMsisdn);
      if (typeof result.msisdn === "string") setSelectedMsisdn(result.msisdn);
      setBanner({ type: "ok", text: String(result.message ?? "Worker profile saved.") });
      setWorkerForm({ name: "", workerMsisdn: "", unit: "", shiftWindow: "08:00 PM - 06:00 AM", guardianMsisdn: "", supervisorMsisdn: "", safePin: "", duressPin: "", vehicleCode: "" });
      setShiftPromptConsent(false);
      await loadDashboard();
    } catch (error) {
      setBanner({ type: "err", text: error instanceof Error ? error.message : "Could not save worker." });
    } finally {
      setBusy(false);
    }
  };

  // GPS tracking is intentionally not stopped on page unmount: Next.js route
  // navigation remounts this page component. The module-level watcher continues
  // until the user explicitly stops sharing or signs out.

  const dialUssd = async () => {
    setBusy(true);
    setBanner(null);
    try {
      const sessionId = `NIRA-USSD-${Date.now()}`;
      setUssdSessionId(sessionId);
      const response = await fetch("/api/applink/ussd/receive", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          applicationId: runtimeConfig?.applicationId ?? "APP_NIRAPOTTA_DEMO",
          sessionId,
          requestId: `REQ-${Date.now()}`,
          sourceAddress: selectedMsisdn,
          ussdOperation: "mo-init",
          message: "*213*99#",
        }),
      });
      const result = await response.json();
      if (!response.ok || result.statusCode !== "S1000") {
        throw new Error(result.statusDetail ?? "USSD callback was not accepted.");
      }
      setUssdStage("root");
      setPhoneScreen(
        "NIRAPOTTA SAFETY\n\n1. Start Journey\n2. Arrival PIN\n3. Escort Pass (mock preview)\n4. Emergency SOS\n5. Pickup / Checkpoint\n0. Exit\n\n[USSD menu requested]"
      );
      setBanner({
        type: "ok",
        text: "Inbound USSD callback accepted. The app has requested the menu through the Applink USSD Send API.",
      });
      await loadApiReport();
    } catch (error) {
      setBanner({
        type: "err",
        text: error instanceof Error ? error.message : "USSD demo failed",
      });
    } finally {
      setBusy(false);
    }
  };

  const sendUssdInput = async (key: string) => {
    if (!ussdSessionId) {
      setBanner({ type: "err", text: "Simulate *213*99# first to open a USSD session." });
      return;
    }
    const currentStage = ussdStage;
    if (currentStage === "pin" && /^\d{4}$/.test(key)) {
      setBusy(true);
      setBanner(null);
      try {
        const response = await fetch("/api/dashboard", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "verify_pin", msisdn: selectedMsisdn, pin: key }),
        });
        const result = await response.json() as Record<string, unknown>;
        setPhoneScreen(String(result.message ?? "Check-in processed."));
        if (result.ok) setUssdStage("closed");
        setPinInput("");
        setBanner({ type: result.ok ? "ok" : "err", text: String(result.message ?? "PIN processed.") });
        await Promise.all([loadDashboard(), loadApiReport()]);
      } catch (error) {
        setBanner({ type: "err", text: error instanceof Error ? error.message : "PIN verification failed." });
      } finally {
        setBusy(false);
      }
      return;
    }
    if (currentStage === "checkpoint") {
      if (key === "0") {
        setUssdStage("root");
        setPhoneScreen("NIRAPOTTA SAFETY\n\n1. Start Journey\n2. Arrival PIN\n3. Escort Pass\n4. Emergency SOS\n5. Pickup / Checkpoint\n0. Exit");
      } else if (key === "1") {
        if (selectedWorker?.vehicleCode) {
          setUssdStage("pickup_code");
          setPhoneScreen("PICKUP VERIFICATION\n\nEnter the assigned vehicle code.");
        } else {
          const result = await postDashboardAction({ action: "confirm_pickup" });
          setPhoneScreen(String(result.message ?? "Pickup confirmation processed."));
          setUssdStage("closed");
          await loadDashboard();
        }
      } else if (key === "2") {
        const result = await postDashboardAction({ action: "confirm_checkpoint" });
        setPhoneScreen(String(result.message ?? "Checkpoint processed."));
        setUssdStage("closed");
        await loadDashboard();
      } else {
        setPhoneScreen("Invalid option.\nPress 1, 2 or 0.");
      }
      return;
    }
    if (currentStage === "pickup_code") {
      try {
        const result = await postDashboardAction({ action: "confirm_pickup", vehicleCode: key });
        setPhoneScreen(String(result.message ?? "Pickup confirmed."));
        setUssdStage("closed");
        await loadDashboard();
      } catch (error) {
        setPhoneScreen(error instanceof Error ? error.message : "Vehicle code did not match.");
      }
      return;
    }
    setBusy(true);
    setBanner(null);
    try {
      const response = await fetch("/api/applink/ussd/receive", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          applicationId: runtimeConfig?.applicationId ?? "APP_NIRAPOTTA_DEMO",
          sessionId: ussdSessionId,
          requestId: `REQ-${Date.now()}`,
          sourceAddress: selectedMsisdn,
          ussdOperation: "mo-cont",
          message: key,
        }),
      });
      const result = await response.json();
      if (!response.ok || result.statusCode !== "S1000") {
        throw new Error(result.statusDetail ?? "USSD input was not accepted.");
      }

      if (currentStage === "root") {
        if (key === "1") {
          setUssdStage("route");
          setPhoneScreen("SELECT TRANSIT ROUTE\n\n1. Factory Gate → Bus Stand\n2. Hospital → Main Road\n3. Night Shift Corridor\n0. Back");
        } else if (key === "2") {
          setUssdStage("pin");
          setPhoneScreen("ARRIVAL CHECK-IN\n\nEnter your 4-digit Safety PIN.\nUse the same PIN keypad below.");
        } else if (key === "3") {
          setUssdStage("closed");
          setPhoneScreen("ESCORT PASS\n\nBDT 5 · 24-hour pass.\nCaaS mock preview only; no real charge is made.");
        } else if (key === "4") {
          setUssdStage("closed");
          setPhoneScreen("EMERGENCY REQUEST RECEIVED.\nTrusted contacts are being alerted.");
        } else if (key === "5") {
          setUssdStage("checkpoint");
          setPhoneScreen("JOURNEY CHECKPOINT\n\n1. Confirm pickup\n2. Mid-route check-in\n0. Back");
        } else if (key === "0") {
          setUssdStage("closed");
          setPhoneScreen("Thank you.\nNirapotta session closed.");
        } else {
          setPhoneScreen("Invalid choice.\nPress 1, 2, 3, 4, 5 or 0.");
        }
      } else if (currentStage === "route") {
        if (key === "0") {
          setUssdStage("root");
          setPhoneScreen("NIRAPOTTA SAFETY\n\n1. Start Journey\n2. Arrival PIN\n3. Escort Pass (mock preview)\n4. Emergency SOS\n5. Pickup / Checkpoint\n0. Exit");
        } else {
          const routeNames: Record<string, string> = {
            "1": "Factory Gate → Bus Stand",
            "2": "Hospital → Main Road",
            "3": "Night Shift Corridor",
          };
          if (!routeNames[key]) {
            setPhoneScreen("Invalid route.\nPress 1, 2, 3 or 0.");
          } else {
            setUssdStage("closed");
            setPhoneScreen(`TRANSIT SEAL ACTIVE\n\n${routeNames[key]}\n30-minute check-in window.\nGuardian SMS requested.`);
          }
        }
      } else if (currentStage === "pin") {
        if (key === "0") {
          setUssdStage("closed");
          setPhoneScreen("Check-in cancelled.\nYour Transit Seal remains active.");
        } else if (DEMO_PINS[selectedMsisdn] && (key === DEMO_PINS[selectedMsisdn].safe || key === DEMO_PINS[selectedMsisdn].duress)) {
          setUssdStage("closed");
          setPhoneScreen("Check-in confirmed.\nSafe arrival logged.\nStay safe!");
          setPinInput("");
        } else {
          setPhoneScreen("Invalid PIN.\nEnter your 4-digit PIN again.");
        }
      }
      setBanner({ type: "ok", text: "USSD keypress accepted by the inbound callback." });
      await Promise.all([loadDashboard(), loadApiReport()]);
    } catch (error) {
      setBanner({ type: "err", text: error instanceof Error ? error.message : "USSD input failed" });
    } finally {
      setBusy(false);
    }
  };

  const selectedWorker = data?.workers.find((worker) => worker.msisdn === selectedMsisdn);
  const selectedPins = DEMO_PINS[selectedMsisdn];
  const activeCount = data?.trips.filter((trip) => trip.status === "ACTIVE").length ?? 0;
  const alertCount = data?.escalations.filter((item) => item.status !== "RESOLVED").length ?? 0;
  const safeCount = data?.trips.filter((trip) => trip.status === "SAFE_ARRIVAL").length ?? 0;
  const totalBdt = data?.charges
    .filter((charge) => charge.status === "CHARGED")
    .reduce((sum, charge) => sum + Number(charge.amount || 0), 0) ?? 0;

  const latestApiCalls = useMemo(() => (apiReport?.calls ?? []).slice(0, 7), [apiReport]);

  const statusClass = (status: TripItem["status"]) => {
    if (status === "ACTIVE") return "border-sky-400/30 bg-sky-400/10 text-[#17617a]";
    if (status === "SAFE_ARRIVAL") return "border-emerald-400/30 bg-emerald-400/10 text-emerald-800";
    if (status === "CANCELLED") return "border-slate-400/20 bg-slate-400/5 text-[#766a6c]";
    return "border-rose-400/30 bg-rose-400/10 text-rose-800";
  };

  if (authStatus !== "authenticated") {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#fffaf7] px-5 py-10 text-[#251b1e]">
        <section className="w-full max-w-md rounded-3xl border border-[#eadbd4] bg-white p-7 shadow-2xl shadow-black/30">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl brand-mark bg-gradient-to-br from-[#F36F21] to-[#C52B80] text-2xl font-black text-white shadow-lg shadow-orange-950/30">N</div>
          <h1 className="mt-5 text-center text-2xl font-bold text-[#251b1e]">Nirapotta</h1>
          <p className="mt-2 text-center text-sm leading-6 text-[#766a6c]">Worker safety operations · Restricted operator access</p>
          {authStatus === "checking" ? (
            <p className="mt-7 text-center text-sm text-[#5e5255]">Checking secure session…</p>
          ) : (
            <form onSubmit={submitLogin} className="mt-7 space-y-4">
              <label className="block text-xs font-semibold text-[#5e5255]">
                Dashboard password
                <input type="password" autoComplete="current-password" value={loginPassword} onChange={(event) => setLoginPassword(event.target.value)} required className="mt-2 w-full rounded-xl border border-[#eadbd4] bg-[#fffaf7] px-4 py-3 text-sm text-[#251b1e] outline-none focus:border-emerald-300/60" placeholder="Enter dashboard password" />
              </label>
              {authError && <p role="alert" className="rounded-xl border border-rose-300/20 bg-rose-300/5 p-3 text-xs text-[#a51f42]">{authError}</p>}
              <button type="submit" disabled={authBusy || !loginPassword} className="w-full rounded-xl bg-[#F36F21] px-4 py-3 text-sm font-bold text-white hover:bg-[#ff8742] disabled:opacity-50">{authBusy ? "Signing in…" : "Sign in to Nirapotta"}</button>
              <p className="text-center text-[10px] leading-5 text-[#8b7e80]">Use the private operator password configured by the deployment administrator. This operations console is not a worker login portal; workers interact through SMS/USSD and optional consent-based GPS.</p>
            </form>
          )}
        </section>
      </main>
    );
  }

  return (
    <div className="app-shell min-h-screen">
      <aside className="app-sidebar">
        <Link href="/dashboard" className="brand-lockup">
          <span className="brand-mark">N</span>
          <span className="brand-copy"><strong>Nirapotta</strong><small>WORKER SAFETY NETWORK</small></span>
        </Link>
        <div className="sidebar-caption">OPERATIONS WORKSPACE</div>
        <nav className="sidebar-nav" aria-label="Main navigation">
          {NAV_ITEMS.map((item) => (
            <Link key={item.id} href={`/${item.id}`} className={`sidebar-link ${view === item.id ? "active" : ""}`}>
              <span className="sidebar-icon" aria-hidden="true">{item.icon}</span>
              <span>{item.label}</span>
              {item.id === "alerts" && alertCount > 0 && <span className="nav-count">{alertCount}</span>}
            </Link>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-status"><span className={`status-dot ${runtimeConfig?.applinkMode === "live" ? "is-live" : "is-demo"}`} />{runtimeConfig?.applinkMode === "live" ? "Live endpoint mode" : "Demo environment"}</div>
          <div className="sidebar-footnote">SMS-first · GPS by consent<br/>Designed for Bangladesh</div>
        </div>
      </aside>

      <div className="app-main min-w-0">
      <header className="app-topbar">
        <div className="topbar-heading">
          <div className="topbar-eyebrow">NIRAPOTTA / {PAGE_META[view].eyebrow}</div>
          <h1>{PAGE_META[view].title}</h1>
          <p>{PAGE_META[view].description}</p>
        </div>
        <div className="topbar-actions">
          <span className={`mode-pill ${runtimeConfig?.applinkMode === "live" ? "mode-live" : "mode-demo"}`}>{runtimeConfig?.applinkMode === "live" ? "LIVE MODE" : "MOCK DEMO"}</span>
          <button type="button" disabled={busy} onClick={() => void runAction({ action: "smoke_test" })} className="utility-button">Ping AppLink</button>
          <button type="button" onClick={() => void logout()} className="utility-button">Sign out</button>
        </div>
      </header>

      <main className="app-content space-y-6">
        {view === "dashboard" ? (
          <section className="hero-banner">
            <div className="hero-copy">
              <div className="hero-kicker">A SAFER JOURNEY AFTER EVERY SHIFT</div>
              <h2>One safety network.<br/><span>Every phone. Every shift.</span></h2>
              <p>Nirapotta connects shift-end check-ins, SMS-first journey verification, Silent Duress PIN, SOS and supervisor escalation. Smartphone users may opt into GPS sharing; feature-phone users can use the core SMS workflow without mobile data or location tracking.</p>
              <div className="hero-tags"><span>SMS FIRST</span><span>ZERO-GPS READY</span><span>CONSENT-BASED</span></div>
            </div>
            <div className="hero-side-card">
              <div className="hero-side-label">APPQUEST 2.0</div>
              <strong>Human Potential, Health & Society</strong>
              <span>Accessibility · Assistive Tech · Inclusion</span>
              <div className="hero-side-divider"/>
              <p>{runtimeConfig?.applinkMode === "live" ? "Live endpoint mode selected. Verify credentials and carrier transactions before real-world use." : "Demonstration mode: telecom responses are simulated. No real SMS or charges are processed."}</p>
              {runtimeConfig?.demoData && <small>SYNTHETIC SAMPLE RECORDS</small>}
            </div>
          </section>
        ) : (
          <section className="page-intro-card">
            <div><span>{PAGE_META[view].eyebrow}</span><h2>{PAGE_META[view].title}</h2><p>{PAGE_META[view].description}</p></div>
            <div className="page-intro-mark">N</div>
          </section>
        )}

        {banner && (
          <div role="status" aria-live="polite" className={`rounded-2xl border px-4 py-3 text-sm ${banner.type === "ok" ? "border-emerald-400/30 bg-emerald-400/10 text-[#126c42]" : "border-rose-400/30 bg-rose-400/10 text-[#a51f42]"}`}>
            {banner.text}
          </div>
        )}

        {view === "dashboard" && (
        <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <KpiCard label="Active transit seals" value={activeCount} detail="Timed check-in windows" accent="sky" />
          <KpiCard label="Safety escalations" value={alertCount} detail="Duress or overdue events" accent="rose" />
          <KpiCard label="Safe arrivals" value={safeCount} detail="Verified check-ins" accent="emerald" />
          <KpiCard label="Demo pass revenue" value={`${totalBdt.toFixed(2)} BDT`} detail="Synthetic demonstration ledger" accent="amber" />
        </section>

        )}

        {view === "dashboard" && (
          <section className="dashboard-overview-grid">
            <div className="surface-card">
              <div className="card-heading-row"><div><span className="section-kicker">RESPONSE PRIORITY</span><h2 className="section-title">Open safety cases</h2></div><Link href="/alerts" className="text-link">View response desk →</Link></div>
              <div className="priority-list">
                {(data?.escalations ?? []).filter((item) => item.status !== "RESOLVED").slice(0, 4).map((item) => (
                  <div key={item.id} className="priority-row"><span className={`priority-icon ${item.type === "SOS" ? "priority-danger" : "priority-warn"}`}>{item.type === "SOS" ? "!" : "↗"}</span><div className="priority-copy"><strong>{item.type} · {item.workerName}</strong><small>{item.unit} · {item.reason}</small></div><span className="status-tag status-alert">{item.status}</span></div>
                ))}
                {!alertCount && <div className="empty-state">No open safety cases. New SOS, duress or overdue events will appear here.</div>}
              </div>
            </div>
            <div className="surface-card">
              <div className="card-heading-row"><div><span className="section-kicker">PLATFORM HEALTH</span><h2 className="section-title">Service snapshot</h2></div><Link href="/integrations" className="text-link">Integration details →</Link></div>
              <div className="service-grid">
                <div><span>Registered workers</span><strong>{data?.workers.length ?? 0}</strong></div>
                <div><span>Active journeys</span><strong>{activeCount}</strong></div>
                <div><span>Community reports</span><strong>{data?.incidents.length ?? 0}</strong></div>
                <div><span>AppLink mode</span><strong className="service-mode">{runtimeConfig?.applinkMode === "live" ? "LIVE" : "MOCK"}</strong></div>
              </div>
              <div className="dashboard-shortcuts">
                <Link href="/workers">+ Register worker</Link><Link href="/journeys">Open journey controls</Link><Link href="/community">Review route intelligence</Link>
              </div>
            </div>
          </section>
        )}

        <div className="space-y-6">
          <section className={(view === "journeys" || view === "worker") ? "space-y-5" : "hidden"}>
            <div className="rounded-3xl border border-[#eadbd4] bg-white p-5 shadow-xl shadow-black/10">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#a91c69]">Worker side</p>
                  <h2 className="mt-1 text-lg font-semibold text-[#251b1e]">Feature-phone journey simulator</h2>
                </div>
                <button type="button" disabled={busy} onClick={() => void dialUssd()} className="rounded-xl bg-[#F36F21] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-[#ff8742] disabled:opacity-50">Simulate *213*99#</button>
              </div>

              <div className="mt-4">
                <label htmlFor="worker" className="mb-1.5 block text-xs font-medium text-[#766a6c]">Test worker / SIM</label>
                <select id="worker" value={selectedMsisdn} onChange={(event) => { const previous = selectedMsisdn; if (browserGpsRuntime.workerMsisdn === previous || data?.workers.some((worker) => worker.msisdn === previous && worker.gpsSharing)) void stopGpsSharing(previous); setSelectedMsisdn(event.target.value); setUssdSessionId(null); setUssdStage("idle"); setWorkerPlanOtpRequested(false); setEscortOtpRequested(false); }} className="w-full rounded-xl border border-[#eadbd4] bg-[#fffaf7] px-3 py-3 text-sm text-[#251b1e] outline-none focus:border-emerald-300/60">
                  {data?.workers.map((worker) => (
                    <option key={worker.msisdn} value={worker.msisdn}>{worker.name} · {worker.maskedMsisdn} · {worker.unit}</option>
                  ))}
                </select>
                {selectedWorker && (
                  <div className="mt-2 flex flex-wrap gap-2 text-[11px]">
                    <span className="rounded-lg bg-[#fff4ef] px-2.5 py-1 text-[#5e5255]">Shift: {selectedWorker.shiftWindow}</span>
                    <span className={`rounded-lg px-2.5 py-1 ${selectedWorker.subscribed ? "bg-emerald-300/10 text-emerald-800" : "bg-slate-700 text-[#5e5255]"}`}>Safety plan: {selectedWorker.subscribed ? "Active" : "Off"}</span>
                    <span className={`rounded-lg px-2.5 py-1 ${selectedWorker.escortPassActive ? "bg-amber-300/10 text-[#80500c]" : "bg-slate-700 text-[#5e5255]"}`}>Escort pass: {selectedWorker.escortPassActive ? "Active" : "None"}</span>
                    <span className="rounded-lg bg-[#fff4ef] px-2.5 py-1 text-[#766a6c]">Guardian: {selectedWorker.guardianMasked}</span>
                    <span className="rounded-lg bg-[#fff4ef] px-2.5 py-1 text-[#766a6c]">Supervisor: {selectedWorker.supervisorMasked}</span>
                  </div>
                )}
              </div>

              <div className="mt-4 rounded-2xl border-[3px] border-slate-600/70 bg-[#d9e7ce] p-4 text-[#1d3525] shadow-inner">
                <div className="mb-2 flex items-center justify-between border-b border-[#8ca18a] pb-2 text-[10px] font-bold uppercase tracking-wider text-[#46634a]">
                  <span>Banglalink · 2G / USSD</span>
                  <span>Signal ●●●</span>
                </div>
                <pre className="min-h-[142px] whitespace-pre-wrap font-mono text-xs leading-6">{phoneScreen}</pre>
                <div className="mt-2 flex items-center justify-between border-t border-[#8ca18a] pt-2 text-[9px] font-bold uppercase tracking-wider text-[#46634a]">
                  <span>Feature phone view</span>
                  <span>No GPS · No data</span>
                </div>
              </div>

              {ussdStage !== "idle" && ussdStage !== "closed" && (
                <div className="mt-4 rounded-2xl border border-pink-300/20 bg-pink-300/5 p-3.5">
                  <div className="mb-2 flex items-center justify-between"><span className="text-xs font-semibold text-[#8f1557]">USSD keypad · {ussdStage.toUpperCase()}</span><span className="text-[10px] text-[#a91c69]/70">Simulated handset input</span></div>
                  {ussdStage === "root" && <div className="grid grid-cols-2 gap-2"><button type="button" disabled={busy} onClick={() => void sendUssdInput("1")} className="rounded-lg border border-[#eadbd4] bg-white px-3 py-2 text-xs text-[#251b1e]">1 · Start Journey</button><button type="button" disabled={busy} onClick={() => void sendUssdInput("2")} className="rounded-lg border border-[#eadbd4] bg-white px-3 py-2 text-xs text-[#251b1e]">2 · Arrival PIN</button><button type="button" disabled={busy} onClick={() => void sendUssdInput("3")} className="rounded-lg border border-[#eadbd4] bg-white px-3 py-2 text-xs text-[#251b1e]">3 · Escort Pass</button><button type="button" disabled={busy} onClick={() => void sendUssdInput("4")} className="rounded-lg border border-rose-300/20 bg-rose-400/10 px-3 py-2 text-xs text-[#a51f42]">4 · Emergency SOS</button><button type="button" disabled={busy} onClick={() => void sendUssdInput("5")} className="rounded-lg border border-sky-300/20 bg-sky-400/10 px-3 py-2 text-xs text-[#17617a]">5 · Pickup / Checkpoint</button><button type="button" disabled={busy} onClick={() => void sendUssdInput("0")} className="rounded-lg border border-[#eadbd4] bg-white px-3 py-2 text-xs text-[#251b1e]">0 · Exit</button></div>}
                  {ussdStage === "route" && <div className="grid grid-cols-2 gap-2"><button type="button" disabled={busy} onClick={() => void sendUssdInput("1")} className="rounded-lg border border-[#eadbd4] bg-white px-3 py-2 text-xs text-[#251b1e]">1 · Factory → Bus Stand</button><button type="button" disabled={busy} onClick={() => void sendUssdInput("2")} className="rounded-lg border border-[#eadbd4] bg-white px-3 py-2 text-xs text-[#251b1e]">2 · Hospital → Main Road</button><button type="button" disabled={busy} onClick={() => void sendUssdInput("3")} className="rounded-lg border border-[#eadbd4] bg-white px-3 py-2 text-xs text-[#251b1e]">3 · Night Shift</button><button type="button" disabled={busy} onClick={() => void sendUssdInput("0")} className="rounded-lg border border-[#eadbd4] bg-white px-3 py-2 text-xs text-[#251b1e]">0 · Back</button></div>}
                  {ussdStage === "checkpoint" && <div className="grid grid-cols-2 gap-2"><button type="button" disabled={busy} onClick={() => void sendUssdInput("1")} className="rounded-lg border border-[#eadbd4] bg-white px-3 py-2 text-xs text-[#251b1e]">1 · Confirm pickup</button><button type="button" disabled={busy} onClick={() => void sendUssdInput("2")} className="rounded-lg border border-[#eadbd4] bg-white px-3 py-2 text-xs text-[#251b1e]">2 · Mid-route</button><button type="button" disabled={busy} onClick={() => void sendUssdInput("0")} className="rounded-lg border border-[#eadbd4] bg-white px-3 py-2 text-xs text-[#251b1e]">0 · Back</button></div>}
                  {ussdStage === "pickup_code" && <div className="flex gap-2"><input value={pickupCodeInput} onChange={(event) => setPickupCodeInput(event.target.value.toUpperCase().slice(0, 20))} placeholder="Vehicle code" className="min-w-0 flex-1 rounded-lg border border-[#eadbd4] bg-white px-3 py-2 text-xs text-[#251b1e]"/><button type="button" disabled={busy || !pickupCodeInput.trim()} onClick={() => { const code = pickupCodeInput; setPickupCodeInput(""); void sendUssdInput(code); }} className="rounded-lg bg-[#C52B80] px-3 py-2 text-xs font-bold text-[#251b1e]">Send</button></div>}
                  {ussdStage === "pin" && <div className="flex flex-col gap-2 sm:flex-row"><input aria-label="USSD PIN" inputMode="numeric" maxLength={4} value={pinInput} onChange={(event) => setPinInput(event.target.value.replace(/\D/g, "").slice(0, 4))} placeholder="Enter 4-digit PIN" className="min-w-0 flex-1 rounded-lg border border-[#eadbd4] bg-white px-3 py-2 text-sm font-mono text-[#251b1e]" /><button type="button" disabled={busy || pinInput.length !== 4} onClick={() => void sendUssdInput(pinInput)} className="rounded-lg bg-[#C52B80] px-4 py-2 text-xs font-bold text-[#251b1e] disabled:opacity-40">Send PIN via USSD</button><button type="button" disabled={busy} onClick={() => void sendUssdInput("0")} className="rounded-lg border border-[#eadbd4] px-3 py-2 text-xs text-[#251b1e]">Cancel</button></div>}
                </div>
              )}

              <div className="mt-5 grid gap-3 sm:grid-cols-2">
                <div className="rounded-2xl border border-[#eadbd4] bg-[#fff3ec] p-3.5 sm:col-span-2">
                  <div className="text-xs font-semibold text-[#251b1e]">1 · Start a 30-minute Transit Seal</div>
                  <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                    <select value={routeLabel} onChange={(event) => setRouteLabel(event.target.value)} className="min-w-0 flex-1 rounded-xl border border-[#eadbd4] bg-white px-3 py-2.5 text-xs text-[#251b1e]">
                      {ROUTES.map((route) => <option key={route} value={route}>{route}</option>)}
                    </select>
                    <button type="button" disabled={busy} onClick={() => void runAction({ action: "start_seal", routeLabel, durationMinutes: 30 }, (result) => `TRANSIT SEAL ACTIVE\n${String(result.trip && (result.trip as { id?: string }).id ? `Trip ${(result.trip as { id: string }).id}` : "30-minute window")}\nGuardian SMS requested.\nCheck in with your PIN.`)} className="rounded-xl bg-[#F36F21] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#ff8742] disabled:opacity-50">Start seal</button>
                  </div>
                </div>

                <div className="rounded-2xl border border-[#eadbd4] bg-[#fff3ec] p-3.5">
                  <div className="text-xs font-semibold text-[#251b1e]">2 · Arrival check-in</div>
                  <p className="mt-1 text-[11px] leading-5 text-[#766a6c]">Safe and Duress PINs display the same confirmation.</p>
                  <input aria-label="Four digit safety PIN" inputMode="numeric" maxLength={4} value={pinInput} onChange={(event) => setPinInput(event.target.value.replace(/\D/g, "").slice(0, 4))} placeholder="4-digit PIN" className="mt-3 w-full rounded-xl border border-[#eadbd4] bg-white px-3 py-2.5 font-mono text-sm text-[#251b1e] outline-none focus:border-emerald-300/60" />
                  <button type="button" disabled={busy || pinInput.length !== 4} onClick={() => { const pin = pinInput; setPinInput(""); void runAction({ action: "verify_pin", pin }, (result) => String(result.message ?? "Check-in processed.")); }} className="mt-2 w-full rounded-xl bg-emerald-500 px-3 py-2.5 text-xs font-bold text-[#062018] hover:bg-emerald-400 disabled:opacity-40">Verify PIN</button>
                </div>

                {runtimeConfig?.caasEnabled && <div className="rounded-2xl border border-[#eadbd4] bg-[#fff3ec] p-3.5">
                  <div className="text-xs font-semibold text-[#251b1e]">3 · Optional Escort Pass {runtimeConfig?.applinkMode === "mock" ? "(mock preview)" : ""}</div>
                  <p className="mt-1 text-[11px] leading-5 text-[#766a6c]">{runtimeConfig?.applinkMode === "mock" ? "Mock OTP: 123456. No real SMS is sent." : "Enter the OTP sent to the registered mobile number."}</p>
                  <input aria-label="Applink OTP" inputMode="numeric" maxLength={8} value={otpInput} onChange={(event) => setOtpInput(event.target.value.replace(/\D/g, "").slice(0, 8))} placeholder="Enter OTP" className="mt-3 w-full rounded-xl border border-[#eadbd4] bg-white px-3 py-2.5 font-mono text-sm text-[#251b1e] outline-none focus:border-amber-300/60" />
                  <button type="button" disabled={busy || escortOtpRequested || selectedWorker?.pendingEscortOtp} onClick={() => void requestEscortOtp()} className="mt-2 w-full rounded-xl border border-amber-300/30 bg-amber-300/10 px-3 py-2.5 text-xs font-bold text-[#80500c] disabled:opacity-40">{escortOtpRequested || selectedWorker?.pendingEscortOtp ? "OTP requested · waiting for code" : "1 · Request Escort Pass OTP"}</button>
                  <button type="button" disabled={busy || !(escortOtpRequested || selectedWorker?.pendingEscortOtp) || otpInput.length < 4} onClick={() => void confirmEscortPurchase()} className="mt-2 w-full rounded-xl bg-amber-400 px-3 py-2.5 text-xs font-bold text-[#2b1a00] hover:bg-amber-300 disabled:opacity-40">2 · Verify OTP & confirm payment</button>
                  <p className="mt-2 text-[10px] leading-4 text-[#80500c]/80">CaaS is a prototype add-on. In mock mode no money is deducted; live charging requires separate AppLink provisioning and settlement verification.</p>
                </div>}

                <button type="button" disabled={busy} onClick={() => void runAction({ action: "force_overdue" }, () => "NO CHECK-IN RECEIVED\n\nDEAD-MAN'S SWITCH TRIGGERED\nGuardian and supervisor alert requested.")} className="rounded-xl border border-rose-300/25 bg-rose-400/10 px-3 py-3 text-left text-xs font-semibold text-[#a51f42] transition hover:bg-rose-400/15 disabled:opacity-50">Trigger Dead-Man’s Switch <span className="mt-1 block text-[10px] font-normal text-rose-800/70">Demo: simulate an expired check-in window</span></button>
                <button type="button" disabled={busy} onClick={() => void runAction({ action: "panic_sos" }, () => "PANIC SOS SENT\n\nEmergency assistance requested.\nTrusted contacts have been alerted.")} className="rounded-xl border border-rose-500/40 bg-rose-600 px-3 py-3 text-left text-xs font-bold text-[#251b1e] transition hover:bg-rose-500 disabled:opacity-50">Emergency SOS <span className="mt-1 block text-[10px] font-normal text-[#a51f42]">Immediately alert guardian + supervisor</span></button>
                <div className="rounded-xl border border-[#eadbd4] bg-[#fff4ef] p-3">
                  <div className="text-xs font-semibold text-[#251b1e]">{selectedWorker?.subscribed ? "Safety Plan active" : "Worker Safety Plan"}</div>
                  {selectedWorker?.subscribed ? (
                    <button type="button" disabled={busy} onClick={() => void runAction({ action: "toggle_subscription" })} className="mt-2 w-full rounded-lg border border-rose-300/20 bg-rose-300/10 px-3 py-2 text-[10px] font-bold text-[#a51f42] disabled:opacity-50">Cancel Safety Plan</button>
                  ) : (
                    <>
                      <button type="button" disabled={busy || workerPlanOtpRequested || selectedWorker?.subscriptionOtpPending} onClick={() => void requestWorkerPlanOtp()} className="mt-2 w-full rounded-lg border border-sky-300/20 bg-sky-300/10 px-3 py-2 text-[10px] font-bold text-[#17617a] disabled:opacity-50">{workerPlanOtpRequested || selectedWorker?.subscriptionOtpPending ? "OTP requested · waiting for code" : "1 · Send worker OTP"}</button>
                      <button type="button" disabled={busy || !(workerPlanOtpRequested || selectedWorker?.subscriptionOtpPending) || otpInput.length < 4} onClick={() => void activateWorkerPlan()} className="mt-2 w-full rounded-lg bg-emerald-400 px-3 py-2 text-[10px] font-bold text-[#062018] disabled:opacity-40">2 · Verify & activate</button>
                    </>
                  )}
                </div>
              </div>

              <div className="mt-4 rounded-2xl border border-sky-300/20 bg-sky-300/5 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-[#251b1e]">Optional GPS safety sharing · Smartphone only</div>
                    <p className="mt-1 text-[11px] leading-5 text-[#766a6c]">GPS is opt-in. Network-assisted location is tried first, then device GPS. Updates continue across Nirapotta pages and stop only when you switch sharing off. Feature-phone USSD/SMS users do not need GPS.</p>
                  </div>
                  {selectedWorker?.gpsSharing || gpsSharingActive ? (
                    <button type="button" disabled={busy} onClick={() => void stopGpsSharing()} className="rounded-xl border border-rose-300/30 bg-rose-400/10 px-3 py-2 text-xs font-bold text-[#a51f42] disabled:opacity-50">Stop GPS sharing</button>
                  ) : (
                    <button type="button" disabled={busy} onClick={() => void startGpsSharing()} className="rounded-xl bg-[#F36F21] px-3 py-2 text-xs font-bold text-[#251b1e] disabled:opacity-50">Enable GPS sharing</button>
                  )}
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-[10px]">
                  <span className={`h-2 w-2 rounded-full ${selectedWorker?.gpsSharing || gpsSharingActive ? "bg-emerald-400" : "bg-slate-500"}`} />
                  <span className="text-[#5e5255]">{selectedWorker?.gpsSharing || gpsSharingActive ? "Location sharing consent active" : "Location sharing off"}</span>
                  {selectedWorker?.gpsSharing && !selectedWorker.location && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-amber-800">Awaiting a recent location</span>}
                  {selectedWorker?.location && (() => {
                    const ageMs = Math.max(0, Date.now() - selectedWorker.location.updatedAt);
                    const stale = ageMs > 90_000;
                    const ageLabel = ageMs < 60_000 ? `${Math.max(1, Math.round(ageMs / 1000))} sec ago` : `${Math.round(ageMs / 60_000)} min ago`;
                    return <>
                      <span className={`rounded-full px-2 py-0.5 ${stale ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-800"}`}>{stale ? "Last known · stale" : "Location current"}</span>
                      <span className="text-[#8b7e80]">±{Math.round(selectedWorker.location.accuracy)}m · {ageLabel}</span>
                    </>;
                  })()}
                </div>
                {gpsMessage && <p role="status" className="mt-2 text-[11px] leading-5 text-[#17617a]">{gpsMessage}</p>}
                {selectedWorker?.location && <p className="mt-1 break-all font-mono text-[10px] text-[#8b7e80]">{selectedWorker.location.latitude.toFixed(5)}, {selectedWorker.location.longitude.toFixed(5)}</p>}
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#eadbd4] pt-4">
                <button type="button" onClick={() => setShowDemoPins((visible) => !visible)} className="text-xs font-medium text-[#766a6c] underline decoration-slate-600 underline-offset-4 hover:text-[#251b1e]">{showDemoPins ? "Hide" : "Show"} local test PIN reference</button>
                {process.env.NODE_ENV !== "production" && <button type="button" disabled={busy} onClick={() => { void runAction({ action: "reset_demo" }, () => "Demo data reset. Ready for another walkthrough."); setPinInput(""); }} className="rounded-lg border border-[#eadbd4] px-3 py-1.5 text-[11px] font-semibold text-[#5e5255] hover:bg-[#fff4ef] disabled:opacity-50">Reset demo data</button>}
              </div>
              {showDemoPins && selectedPins && (
                <div className="mt-3 rounded-xl border border-amber-300/20 bg-amber-300/5 p-3 text-xs text-[#80500c]">
                  <strong>Test account only:</strong> Safe PIN <code className="font-bold">{selectedPins.safe}</code> · Duress PIN <code className="font-bold">{selectedPins.duress}</code>. Never expose or reuse these seeded PINs in production.
                </div>
              )}
            </div>
          </section>

          <section className="space-y-5">
            <div className={view === "map" ? "rounded-3xl border border-[#eadbd4] bg-white p-5 shadow-xl shadow-black/10" : "hidden"}>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#b84b0c]">Consent-based location</p>
                  <h2 className="mt-1 text-lg font-semibold text-[#251b1e]">Live safety map</h2>
                </div>
                <span className="rounded-lg bg-[#fff4ef] px-2.5 py-1 text-[10px] text-[#766a6c]">GPS optional · USSD/SMS remains available</span>
              </div>
              <LiveSafetyMap points={(data?.workers ?? []).filter((worker) => worker.gpsSharing && worker.location).map((worker) => ({
                msisdn: worker.msisdn, name: worker.name, unit: worker.unit,
                latitude: worker.location!.latitude, longitude: worker.location!.longitude,
                accuracy: worker.location!.accuracy, updatedAt: worker.location!.updatedAt,
              })) as SafetyMapPoint[]} />
            </div>

            <div className={view === "journeys" ? "rounded-3xl border border-[#eadbd4] bg-white p-5 shadow-xl shadow-black/10" : "hidden"}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#16754a]">Employer side</p>
                  <h2 className="mt-1 text-lg font-semibold text-[#251b1e]">Duty-of-care command centre</h2>
                </div>
                <span className="rounded-lg bg-[#fff4ef] px-2.5 py-1 text-[10px] text-[#766a6c]">Auto-refresh · 4 sec</span>
              </div>
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[560px] text-left text-xs">
                  <thead><tr className="border-b border-[#eadbd4] text-[10px] uppercase tracking-wider text-[#8b7e80]"><th className="pb-3 font-semibold">Worker</th><th className="pb-3 font-semibold">Route</th><th className="pb-3 font-semibold">Status</th><th className="pb-3 font-semibold">Window</th></tr></thead>
                  <tbody className="divide-y divide-white/5">
                    {data?.trips.map((trip) => {
                      const minutesLeft = Math.max(0, Math.ceil((trip.expiresAt - data.now) / 60_000));
                      return (
                        <tr key={trip.id}>
                          <td className="py-3 pr-3"><div className="font-semibold text-[#251b1e]">{trip.workerName}</div><div className="mt-1 text-[10px] text-[#8b7e80]">{trip.unit} · {trip.maskedMsisdn}</div></td>
                          <td className="py-3 pr-3 text-[#5e5255]">{trip.routeLabel}</td>
                          <td className="py-3 pr-3"><span className={`inline-flex rounded-full border px-2 py-1 text-[9px] font-bold tracking-wide ${statusClass(trip.status)}`}>{trip.status.replaceAll("_", " ")}</span></td>
                          <td className="py-3 font-mono text-[#766a6c]">{trip.status === "ACTIVE" ? `${minutesLeft}m left` : trip.status === "SOS_ALERT" ? "SOS active" : "Closed"}</td>
                        </tr>
                      );
                    })}
                    {!data?.trips.length && <tr><td colSpan={4} className="py-8 text-center text-[#8b7e80]">No transit sessions yet.</td></tr>}
                  </tbody>
                </table>
              </div>
            </div>

            {(view === "journeys" || view === "alerts" || view === "community" || view === "employers") && <NirapottaOperations
              view={view}
              workers={data?.workers ?? []}
              trips={data?.trips ?? []}
              escalations={data?.escalations ?? []}
              incidents={data?.incidents ?? []}
              routeRisk={data?.routeRisk ?? []}
              employerSubscriptions={data?.employerSubscriptions ?? []}
              selectedMsisdn={selectedMsisdn}
              onRefresh={loadDashboard}
              onShiftPromptChanged={setShiftPromptConsent}
            />}

            {view === "workers" && <div className="rounded-3xl border border-[#eadbd4] bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div><p className="section-kicker">WORKFORCE DIRECTORY</p><h2 className="section-title">Registered workers</h2></div>
                <span className="metric-chip">{data?.workers.length ?? 0} profiles</span>
              </div>
              <div className="mt-4 overflow-x-auto">
                <table className="data-table">
                  <thead><tr><th>Worker</th><th>Workplace / unit</th><th>Shift</th><th>Safety plan</th><th>GPS consent</th></tr></thead>
                  <tbody>
                    {data?.workers.map((worker) => <tr key={worker.msisdn}>
                      <td><strong>{worker.name}</strong><small>{worker.maskedMsisdn}</small></td>
                      <td>{worker.unit}</td><td>{worker.shiftWindow}</td>
                      <td><span className={worker.subscribed ? "status-tag status-safe" : "status-tag status-muted"}>{worker.subscribed ? "Active" : "Not active"}</span></td>
                      <td><span className={worker.gpsSharing ? "status-tag status-safe" : "status-tag status-muted"}>{worker.gpsSharing ? "Sharing" : "Off"}</span></td>
                    </tr>)}
                    {!data?.workers.length && <tr><td colSpan={5}>No workers registered yet.</td></tr>}
                  </tbody>
                </table>
              </div>
            </div>}

            <div className={view === "workers" ? "rounded-3xl border border-[#eadbd4] bg-white p-5" : "hidden"}>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#a91c69]">Employer administration</p>
                <h2 className="mt-1 text-lg font-semibold text-[#251b1e]">Worker registration & trusted contacts</h2>
                <p className="mt-1 text-[11px] leading-5 text-[#766a6c]">Register a worker or update their profile and guardian/supervisor phone numbers. Existing PINs are retained when the PIN fields are left blank.</p>
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {([
                  ["name", "Worker full name", "e.g. Ayesha Akter"],
                  ["workerMsisdn", "Worker mobile number", "01XXXXXXXXX or +8801XXXXXXXXX"],
                  ["unit", "Workplace / unit", "Factory, hospital or department"],
                  ["shiftWindow", "Shift window", "08:00 PM - 06:00 AM"],
                  ["guardianMsisdn", "Guardian mobile", "Required for new worker; blank keeps existing"],
                  ["supervisorMsisdn", "Supervisor mobile", "Required for new worker; blank keeps existing"],
                  ["vehicleCode", "Assigned vehicle code (optional)", "Example: BL-204"],
                  ["safePin", "Safe PIN (4 digits)", "Required for new worker; blank keeps existing"],
                  ["duressPin", "Silent Duress PIN (4 digits)", "Must differ from Safe PIN"],
                ] as const).map(([key, label, placeholder]) => (
                  <label key={key} className="block text-[11px] font-medium text-[#5e5255]">
                    {label}
                    <input
                      value={workerForm[key]}
                      onChange={(event) => setWorkerForm((current) => ({ ...current, [key]: key === "safePin" || key === "duressPin" ? event.target.value.replace(/\D/g, "").slice(0, 4) : event.target.value }))}
                      placeholder={placeholder}
                      inputMode={key.toLowerCase().includes("msisdn") ? "tel" : key.toLowerCase().includes("pin") ? "numeric" : "text"}
                      maxLength={key.toLowerCase().includes("pin") ? 4 : 100}
                      className="mt-1.5 w-full rounded-xl border border-[#eadbd4] bg-[#fffaf7] px-3 py-2.5 text-xs text-[#251b1e] outline-none placeholder:text-[#9d9092] focus:border-violet-300/50"
                    />
                  </label>
                ))}
              </div>
              <label className="mt-3 flex items-start gap-2 rounded-xl border border-[#eadbd4] bg-[#fff3ec] p-3 text-[10px] leading-4 text-[#5e5255]">
                <input type="checkbox" checked={shiftPromptConsent} onChange={(event) => setShiftPromptConsent(event.target.checked)} className="mt-0.5 accent-emerald-400" />
                <span>For a new worker only: they have explicitly consented to receive an automatic SMS prompt at the end of their scheduled shift. Existing prompt settings are managed separately in Shift-end operations.</span>
              </label>
              <button type="button" disabled={busy} onClick={() => void saveWorker()} className="mt-4 w-full rounded-xl bg-[#C52B80] px-4 py-3 text-xs font-bold text-white hover:bg-[#df4296] disabled:opacity-50">Save worker & trusted contacts</button>
              <p className="mt-2 text-[10px] leading-4 text-[#8b7e80]">Records are encrypted at rest on this single host. A real worker pilot still requires managed database infrastructure, individual role-based accounts, durable job processing and a formal response protocol.</p>
            </div>

            <div className={view === "reports" ? "rounded-3xl border border-[#eadbd4] bg-white p-5" : "hidden"}>
              <div className="flex items-center justify-between gap-2"><h2 className="text-sm font-semibold text-[#251b1e]">Safety event timeline</h2><span className="text-[10px] text-[#8b7e80]">Latest first</span></div>
              <div className="mt-3 max-h-[260px] space-y-2 overflow-y-auto pr-1">
                {data?.events.map((event) => (
                  <div key={event.id} className={`rounded-xl border p-3 ${event.severity === "CRITICAL" ? "border-rose-300/20 bg-rose-300/5" : event.severity === "SUCCESS" ? "border-emerald-300/15 bg-emerald-300/5" : "border-[#f1e8e3] bg-[#fff3ec]"}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2"><div className="flex items-center gap-2"><span className="rounded-md bg-[#f5e8e2] px-2 py-1 text-[9px] font-bold uppercase tracking-wider text-[#5e5255]">{event.channel}</span><span className="font-mono text-[10px] text-[#8b7e80]">{event.workerMasked}</span></div><time className="text-[10px] text-[#9d9092]">{new Date(event.timestamp).toLocaleTimeString()}</time></div>
                    <p className={`mt-2 text-xs leading-5 ${event.severity === "CRITICAL" ? "text-[#a51f42]" : event.severity === "SUCCESS" ? "text-[#126c42]" : "text-[#5e5255]"}`}>{event.summary}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className={view === "integrations" ? "rounded-3xl border border-[#eadbd4] bg-white p-5" : "hidden"}>
              <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-sm font-semibold text-[#251b1e]">AppLink API request trace</h2><span className="text-[10px] text-[#8b7e80]">{apiReport?.count ?? 0} API calls captured</span></div>
              <div className="mt-2 flex items-center gap-2 text-[10px]">
                <span className={`h-2 w-2 rounded-full ${apiReport?.ok ? "bg-emerald-400" : "bg-rose-400"}`} />
                <span className="text-[#766a6c]">{apiReport?.ok ? "Local Applink mock online" : apiReport?.mode === "LIVE_OR_UNCONFIGURED" ? "Mock trace disabled in live mode" : "Mock server not reachable — start npm run mock:applink"}</span>
              </div>
              <div className="mt-3 space-y-2">
                {latestApiCalls.map((call) => (
                  <div key={call.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#f1e8e3] bg-[#fff3ec] px-3 py-2">
                    <div><div className="font-mono text-xs text-[#a91c69]">{call.endpoint}</div><div className="mt-1 text-[10px] text-[#9d9092]">{new Date(call.timestamp).toLocaleTimeString()}</div></div>
                    <span className={`rounded-md px-2 py-1 font-mono text-[10px] font-bold ${call.response?.statusCode === "S1000" ? "bg-emerald-300/10 text-emerald-800" : call.response?.statusCode === "P1003" ? "bg-amber-300/10 text-[#80500c]" : "bg-rose-300/10 text-rose-800"}`}>{call.response?.statusCode ?? "—"}</span>
                  </div>
                ))}
                {!latestApiCalls.length && <p className="rounded-xl bg-[#fff3ec] px-3 py-5 text-center text-xs text-[#8b7e80]">No outbound API calls yet. Dial USSD or press “Ping Applink API”.</p>}
              </div>
            </div>

            {runtimeConfig?.caasEnabled && view === "integrations" && <div className="rounded-3xl border border-[#eadbd4] bg-white p-5">
              <div className="flex items-center justify-between gap-2"><h2 className="text-sm font-semibold text-[#251b1e]">CaaS transaction ledger · {runtimeConfig?.applinkMode === "mock" ? "mock" : "live"}</h2><span className="text-[10px] text-[#8b7e80]">BDT</span></div>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[460px] text-left text-xs">
                  <thead><tr className="border-b border-[#eadbd4] text-[10px] uppercase tracking-wider text-[#8b7e80]"><th className="pb-2">Transaction</th><th className="pb-2">Subscriber</th><th className="pb-2">Amount</th><th className="pb-2">Status</th></tr></thead>
                  <tbody className="divide-y divide-white/5">
                    {data?.charges.map((charge) => <tr key={charge.externalTrxId}><td className="py-3 pr-2 font-mono text-[10px] text-[#766a6c]">{charge.externalTrxId.slice(0, 12)}…<div className="mt-1 font-sans text-[10px] text-[#9d9092]">{charge.purpose}</div></td><td className="py-3 pr-2 font-mono text-[10px] text-[#8b7e80]">{charge.maskedMsisdn}</td><td className="py-3 pr-2 font-semibold text-amber-800">{charge.amount}</td><td className="py-3"><span className={`rounded-md px-2 py-1 text-[9px] font-bold ${charge.status === "CHARGED" ? "bg-emerald-300/10 text-emerald-800" : charge.status === "PENDING" ? "bg-amber-300/10 text-[#80500c]" : "bg-rose-300/10 text-rose-800"}`}>{charge.status}</span></td></tr>)}
                    {!data?.charges.length && <tr><td colSpan={4} className="py-6 text-center text-[#8b7e80]">No transactions yet.</td></tr>}
                  </tbody>
                </table>
              </div>
            </div>}
          </section>
        </div>

        {view === "integrations" && (
          <section className="surface-card">
            <span className="section-kicker">APPLINK CONFIGURATION</span><h2 className="section-title">Application and callback configuration</h2>
            <div className="service-grid">
              <div><span>Application ID</span><strong>{runtimeConfig?.applicationId ?? "Loading…"}</strong></div>
              <div><span>Provider mode</span><strong>{runtimeConfig?.applinkMode === "live" ? "Live endpoints" : "Local mock"}</strong></div>
              <div><span>SMS keyword</span><strong>nirapod</strong></div>
              <div><span>SMS shortcode</span><strong>21213</strong></div>
            </div>
            <div className="callback-list">
              <div><span>SMS receiving</span><code>/api/applink/sms/receive</code></div>
              <div><span>SMS delivery report</span><code>/api/applink/sms/report</code></div>
              <div><span>Subscription notification</span><code>/api/applink/subscription/notify</code></div>
            </div>
            <p className="helper-note">These are callback paths, not proof of live carrier delivery. Production use requires AppLink approval, credentials, approved callback host and end-to-end testing.</p>
          </section>
        )}

        {view === "settings" && (
          <section className="settings-grid">
            <div className="surface-card"><span className="section-kicker">APPLICATION</span><h2 className="section-title">Platform configuration</h2>
              <dl className="settings-list"><div><dt>Product</dt><dd>Nirapotta Worker Safety Network</dd></div><div><dt>Application ID</dt><dd>{runtimeConfig?.applicationId ?? "Loading…"}</dd></div><div><dt>Integration mode</dt><dd>{runtimeConfig?.applinkMode === "live" ? "Live endpoints configured" : "Mock demonstration"}</dd></div><div><dt>Sample data</dt><dd>{runtimeConfig?.demoData ? "Enabled · synthetic records" : "Disabled"}</dd></div><div><dt>GPS policy</dt><dd>Optional and consent-based</dd></div><div><dt>Worker channel</dt><dd>SMS-first; feature-phone friendly</dd></div></dl>
            </div>
            <div className="surface-card"><span className="section-kicker">SAFETY & PRIVACY</span><h2 className="section-title">Operating boundaries</h2>
              <ul className="settings-bullets"><li>Location is shared only after browser permission and can be stopped.</li><li>Community route cells with fewer than three reports are suppressed.</li><li>Safe and Duress PINs are stored as keyed hashes.</li><li>SMS, OTP and charging are simulated while AppLink mock mode is active.</li><li>SOS creates an escalation case; it does not dispatch emergency services automatically.</li></ul>
            </div>
          </section>
        )}

        <footer className="rounded-2xl border border-amber-300/20 bg-amber-300/5 px-4 py-3 text-xs leading-5 text-[#80500c]/90">
          <strong>Prototype and privacy disclosure:</strong> {runtimeConfig?.applinkMode === "live" ? "Live endpoint mode is selected; production operation still depends on AppLink approval, valid provider credentials, verified callbacks and end-to-end carrier testing." : "This deployment uses a local AppLink mock server; carrier SMS, USSD and charging are simulated."} GPS is collected only after explicit browser permission and can be stopped at any time. Demo records are stored in an encrypted local file for a single-host demonstration; this is not a multi-instance production database. A real pilot requires individual employer/worker authentication, managed encrypted storage, retention controls, reliable scheduled jobs and security testing.
        </footer>
      </main>
      </div>
    </div>
  );
}

function KpiCard({ label, value, detail, accent }: { label: string; value: string | number; detail: string; accent: "sky" | "rose" | "emerald" | "amber" }) {
  const accents = {
    sky: "text-[#17617a] bg-sky-300/10 border-sky-300/15",
    rose: "text-rose-800 bg-rose-300/10 border-rose-300/15",
    emerald: "text-emerald-800 bg-emerald-300/10 border-emerald-300/15",
    amber: "text-[#80500c] bg-amber-300/10 border-amber-300/15",
  };
  return (
    <div className="rounded-2xl border border-[#eadbd4] bg-white p-4">
      <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#8b7e80]">{label}</div>
      <div className={`mt-3 inline-flex rounded-xl border px-3 py-2 text-2xl font-bold tabular-nums ${accents[accent]}`}>{value}</div>
      <div className="mt-2 text-[11px] text-[#8b7e80]">{detail}</div>
    </div>
  );
}
