"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

interface WorkerItem {
  msisdn: string;
  maskedMsisdn: string;
  name: string;
  unit: string;
  shiftWindow: string;
  subscribed: boolean;
  escortPassActive: boolean;
}

interface TripItem {
  id: string;
  maskedMsisdn: string;
  workerName: string;
  unit: string;
  routeLabel: string;
  startedAt: number;
  expiresAt: number;
  status: "ACTIVE" | "SAFE_ARRIVAL" | "DURESS_ALERT" | "OVERDUE_ESCALATED" | "CANCELLED";
  closedAt?: number;
}

interface ChargeItem {
  externalTrxId: string;
  requestCorrelator?: string;
  maskedMsisdn: string;
  amount: string;
  purpose: string;
  status: "PENDING" | "CHARGED" | "FAILED";
  createdAt: number;
}

interface EventItem {
  id: string;
  timestamp: number;
  channel: "USSD" | "SMS" | "CAAS" | "SUBSCRIPTION" | "TIMER";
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
}

interface ApiCall {
  id: string;
  timestamp: string;
  endpoint: string;
  request: Record<string, unknown>;
  response: { statusCode?: string; statusDetail?: string };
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

export default function NirapottaDashboard() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [apiReport, setApiReport] = useState<ApiReport | null>(null);
  const [selectedMsisdn, setSelectedMsisdn] = useState("tel:8801911000001");
  const [routeLabel, setRouteLabel] = useState(ROUTES[0]);
  const [pinInput, setPinInput] = useState("");
  const [otpInput, setOtpInput] = useState(process.env.NEXT_PUBLIC_DEMO_OTP ?? "");
  const [phoneScreen, setPhoneScreen] = useState(
    "Welcome to Nirapotta.\nDial *213*99# to begin.\nNo mobile data. No GPS."
  );
  const [banner, setBanner] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [showDemoPins, setShowDemoPins] = useState(false);
  const [ussdSessionId, setUssdSessionId] = useState<string | null>(null);
  const [ussdStage, setUssdStage] = useState<"idle" | "root" | "route" | "pin" | "closed">("idle");

  const loadDashboard = useCallback(async () => {
    try {
      const response = await fetch("/api/dashboard", { cache: "no-store" });
      if (!response.ok) return;
      const json = (await response.json()) as DashboardData;
      setData(json);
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
      const json = (await response.json()) as ApiReport;
      setApiReport(json);
    } catch {
      setApiReport({ ok: false, mode: "UNAVAILABLE", calls: [] });
    }
  }, []);

  useEffect(() => {
    // Initial data load synchronises the client dashboard with server state.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadDashboard();
    void loadApiReport();
    const dashboardTimer = window.setInterval(() => void loadDashboard(), 4000);
    const reportTimer = window.setInterval(() => void loadApiReport(), 5000);
    return () => {
      window.clearInterval(dashboardTimer);
      window.clearInterval(reportTimer);
    };
  }, [loadDashboard, loadApiReport]);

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
          applicationId: process.env.NEXT_PUBLIC_APPLINK_APP_ID ?? "APP_NIRAPOTTA_DEMO",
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
        "NIRAPOTTA SAFETY\n\n1. Start Transit Seal\n2. Arrival Check-In\n3. Escort Pass (5 BDT)\n0. Exit\n\n[USSD menu requested]"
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
      setBanner({ type: "err", text: "Dial *213*99# first to open a USSD session." });
      return;
    }
    const currentStage = ussdStage;
    setBusy(true);
    setBanner(null);
    try {
      const response = await fetch("/api/applink/ussd/receive", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          applicationId: process.env.NEXT_PUBLIC_APPLINK_APP_ID ?? "APP_NIRAPOTTA_DEMO",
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
          setPhoneScreen("ESCORT PASS\n\nBDT 5 · 24-hour pass.\nUse the payment control below to activate in the demo.");
        } else if (key === "0") {
          setUssdStage("closed");
          setPhoneScreen("Thank you.\nNirapotta session closed.");
        } else {
          setPhoneScreen("Invalid choice.\nPress 1, 2, 3 or 0.");
        }
      } else if (currentStage === "route") {
        if (key === "0") {
          setUssdStage("root");
          setPhoneScreen("NIRAPOTTA SAFETY\n\n1. Start Transit Seal\n2. Arrival Check-In\n3. Escort Pass (5 BDT)\n0. Exit");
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
  const alertCount = data?.trips.filter(
    (trip) => trip.status === "DURESS_ALERT" || trip.status === "OVERDUE_ESCALATED"
  ).length ?? 0;
  const safeCount = data?.trips.filter((trip) => trip.status === "SAFE_ARRIVAL").length ?? 0;
  const totalBdt = data?.charges
    .filter((charge) => charge.status === "CHARGED")
    .reduce((sum, charge) => sum + Number(charge.amount || 0), 0) ?? 0;

  const latestApiCalls = useMemo(() => (apiReport?.calls ?? []).slice(0, 7), [apiReport]);

  const statusClass = (status: TripItem["status"]) => {
    if (status === "ACTIVE") return "border-sky-400/30 bg-sky-400/10 text-sky-200";
    if (status === "SAFE_ARRIVAL") return "border-emerald-400/30 bg-emerald-400/10 text-emerald-200";
    if (status === "CANCELLED") return "border-slate-400/20 bg-slate-400/5 text-slate-400";
    return "border-rose-400/30 bg-rose-400/10 text-rose-200";
  };

  return (
    <div className="min-h-screen bg-[#07111f] text-slate-100">
      <header className="border-b border-white/10 bg-[#0a1728]/90">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4 px-5 py-4 lg:px-8">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-400 text-lg font-black text-[#07111f]">N</div>
            <div>
              <div className="text-xl font-bold tracking-tight text-white">Nirapotta</div>
              <div className="text-xs text-slate-400">Night-shift transit safety · Bangladesh</div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-emerald-300/30 bg-emerald-300/10 px-3 py-1.5 text-[11px] font-semibold tracking-wide text-emerald-200">ZERO-GPS DESIGN</span>
            <span className="rounded-full border border-amber-300/30 bg-amber-300/10 px-3 py-1.5 text-[11px] font-semibold tracking-wide text-amber-100">LOCAL MOCK DEMO</span>
            <button
              type="button"
              disabled={busy}
              onClick={() => void runAction({ action: "smoke_test" })}
              className="rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-white/10 disabled:opacity-50"
            >
              Ping Applink API
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] space-y-6 px-5 py-7 lg:px-8">
        <section className="overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-br from-[#10263a] via-[#102033] to-[#0c1929] p-6 shadow-2xl shadow-black/20 lg:p-8">
          <div className="grid gap-6 lg:grid-cols-[1.4fr_0.6fr] lg:items-center">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-emerald-300">A safer journey after every shift</p>
              <h1 className="mt-3 max-w-3xl text-3xl font-bold leading-tight tracking-tight text-white md:text-4xl">Safety support that works without GPS or mobile data.</h1>
              <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-300">Nirapotta helps night-shift women workers check in during their commute using basic-phone USSD and SMS. A silent Duress PIN and an overdue timer can alert trusted contacts without revealing the worker’s location.</p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-black/20 p-4">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">AppQuest 2.0 classification</div>
              <div className="mt-3 text-sm font-semibold text-white">Theme 2 · Human Potential, Health & Society</div>
              <div className="mt-1 text-sm text-emerald-200">Category 06 · Accessibility, Assistive Tech & Inclusion</div>
              <div className="mt-4 border-t border-white/10 pt-3 text-xs leading-5 text-slate-400">Prototype status: local API simulation. Production access awaits Applink account and application approval.</div>
            </div>
          </div>
        </section>

        {banner && (
          <div role="status" aria-live="polite" className={`rounded-2xl border px-4 py-3 text-sm ${banner.type === "ok" ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-100" : "border-rose-400/30 bg-rose-400/10 text-rose-100"}`}>
            {banner.text}
          </div>
        )}

        <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <KpiCard label="Active transit seals" value={activeCount} detail="Timed check-in windows" accent="sky" />
          <KpiCard label="Safety escalations" value={alertCount} detail="Duress or overdue events" accent="rose" />
          <KpiCard label="Safe arrivals" value={safeCount} detail="Verified check-ins" accent="emerald" />
          <KpiCard label="Demo pass revenue" value={`${totalBdt.toFixed(2)} BDT`} detail="Local mock ledger only" accent="amber" />
        </section>

        <div className="grid gap-6 xl:grid-cols-[0.92fr_1.08fr]">
          <section className="space-y-5">
            <div className="rounded-3xl border border-white/10 bg-[#0d1b2c] p-5 shadow-xl shadow-black/10">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-indigo-300">Worker side</p>
                  <h2 className="mt-1 text-lg font-semibold text-white">Feature-phone simulator</h2>
                </div>
                <button type="button" disabled={busy} onClick={() => void dialUssd()} className="rounded-xl bg-indigo-500 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-indigo-400 disabled:opacity-50">Dial *213*99#</button>
              </div>

              <div className="mt-4">
                <label htmlFor="worker" className="mb-1.5 block text-xs font-medium text-slate-400">Test worker / SIM</label>
                <select id="worker" value={selectedMsisdn} onChange={(event) => { setSelectedMsisdn(event.target.value); setUssdSessionId(null); setUssdStage("idle"); }} className="w-full rounded-xl border border-white/10 bg-[#07111f] px-3 py-3 text-sm text-white outline-none focus:border-emerald-300/60">
                  {data?.workers.map((worker) => (
                    <option key={worker.msisdn} value={worker.msisdn}>{worker.name} · {worker.maskedMsisdn} · {worker.unit}</option>
                  ))}
                </select>
                {selectedWorker && (
                  <div className="mt-2 flex flex-wrap gap-2 text-[11px]">
                    <span className="rounded-lg bg-white/5 px-2.5 py-1 text-slate-300">Shift: {selectedWorker.shiftWindow}</span>
                    <span className={`rounded-lg px-2.5 py-1 ${selectedWorker.subscribed ? "bg-emerald-300/10 text-emerald-200" : "bg-slate-700 text-slate-300"}`}>Safety plan: {selectedWorker.subscribed ? "Active" : "Off"}</span>
                    <span className={`rounded-lg px-2.5 py-1 ${selectedWorker.escortPassActive ? "bg-amber-300/10 text-amber-100" : "bg-slate-700 text-slate-300"}`}>Escort pass: {selectedWorker.escortPassActive ? "Active" : "None"}</span>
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
                <div className="mt-4 rounded-2xl border border-indigo-300/20 bg-indigo-300/5 p-3.5">
                  <div className="mb-2 flex items-center justify-between"><span className="text-xs font-semibold text-indigo-100">USSD keypad · {ussdStage.toUpperCase()}</span><span className="text-[10px] text-indigo-200/60">Simulated handset input</span></div>
                  {ussdStage === "root" && <div className="grid grid-cols-2 gap-2"><button type="button" disabled={busy} onClick={() => void sendUssdInput("1")} className="rounded-lg border border-white/10 bg-[#0d1b2c] px-3 py-2 text-xs text-white">1 · Start Transit</button><button type="button" disabled={busy} onClick={() => void sendUssdInput("2")} className="rounded-lg border border-white/10 bg-[#0d1b2c] px-3 py-2 text-xs text-white">2 · Check-In</button><button type="button" disabled={busy} onClick={() => void sendUssdInput("3")} className="rounded-lg border border-white/10 bg-[#0d1b2c] px-3 py-2 text-xs text-white">3 · Escort Pass</button><button type="button" disabled={busy} onClick={() => void sendUssdInput("0")} className="rounded-lg border border-white/10 bg-[#0d1b2c] px-3 py-2 text-xs text-white">0 · Exit</button></div>}
                  {ussdStage === "route" && <div className="grid grid-cols-2 gap-2"><button type="button" disabled={busy} onClick={() => void sendUssdInput("1")} className="rounded-lg border border-white/10 bg-[#0d1b2c] px-3 py-2 text-xs text-white">1 · Factory → Bus Stand</button><button type="button" disabled={busy} onClick={() => void sendUssdInput("2")} className="rounded-lg border border-white/10 bg-[#0d1b2c] px-3 py-2 text-xs text-white">2 · Hospital → Main Road</button><button type="button" disabled={busy} onClick={() => void sendUssdInput("3")} className="rounded-lg border border-white/10 bg-[#0d1b2c] px-3 py-2 text-xs text-white">3 · Night Shift</button><button type="button" disabled={busy} onClick={() => void sendUssdInput("0")} className="rounded-lg border border-white/10 bg-[#0d1b2c] px-3 py-2 text-xs text-white">0 · Back</button></div>}
                  {ussdStage === "pin" && <div className="flex flex-col gap-2 sm:flex-row"><input aria-label="USSD PIN" inputMode="numeric" maxLength={4} value={pinInput} onChange={(event) => setPinInput(event.target.value.replace(/\D/g, "").slice(0, 4))} placeholder="Enter 4-digit PIN" className="min-w-0 flex-1 rounded-lg border border-white/10 bg-[#0d1b2c] px-3 py-2 text-sm font-mono text-white" /><button type="button" disabled={busy || pinInput.length !== 4} onClick={() => void sendUssdInput(pinInput)} className="rounded-lg bg-indigo-400 px-4 py-2 text-xs font-bold text-[#10182b] disabled:opacity-40">Send PIN via USSD</button><button type="button" disabled={busy} onClick={() => void sendUssdInput("0")} className="rounded-lg border border-white/10 px-3 py-2 text-xs text-white">Cancel</button></div>}
                </div>
              )}

              <div className="mt-5 grid gap-3 sm:grid-cols-2">
                <div className="rounded-2xl border border-white/10 bg-[#091525] p-3.5 sm:col-span-2">
                  <div className="text-xs font-semibold text-white">1 · Start a 30-minute Transit Seal</div>
                  <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                    <select value={routeLabel} onChange={(event) => setRouteLabel(event.target.value)} className="min-w-0 flex-1 rounded-xl border border-white/10 bg-[#0d1b2c] px-3 py-2.5 text-xs text-white">
                      {ROUTES.map((route) => <option key={route} value={route}>{route}</option>)}
                    </select>
                    <button type="button" disabled={busy} onClick={() => void runAction({ action: "start_seal", routeLabel, durationMinutes: 30 }, (result) => `TRANSIT SEAL ACTIVE\n${String(result.trip && (result.trip as { id?: string }).id ? `Trip ${(result.trip as { id: string }).id}` : "30-minute window")}\nGuardian SMS requested.\nCheck in with your PIN.`)} className="rounded-xl bg-sky-500 px-4 py-2.5 text-xs font-bold text-white hover:bg-sky-400 disabled:opacity-50">Start seal</button>
                  </div>
                </div>

                <div className="rounded-2xl border border-white/10 bg-[#091525] p-3.5">
                  <div className="text-xs font-semibold text-white">2 · Arrival check-in</div>
                  <p className="mt-1 text-[11px] leading-5 text-slate-400">Safe and Duress PINs display the same confirmation.</p>
                  <input aria-label="Four digit safety PIN" inputMode="numeric" maxLength={4} value={pinInput} onChange={(event) => setPinInput(event.target.value.replace(/\D/g, "").slice(0, 4))} placeholder="4-digit PIN" className="mt-3 w-full rounded-xl border border-white/10 bg-[#0d1b2c] px-3 py-2.5 font-mono text-sm text-white outline-none focus:border-emerald-300/60" />
                  <button type="button" disabled={busy || pinInput.length !== 4} onClick={() => { const pin = pinInput; setPinInput(""); void runAction({ action: "verify_pin", pin }, (result) => String(result.message ?? "Check-in processed.")); }} className="mt-2 w-full rounded-xl bg-emerald-500 px-3 py-2.5 text-xs font-bold text-[#062018] hover:bg-emerald-400 disabled:opacity-40">Verify PIN</button>
                </div>

                <div className="rounded-2xl border border-white/10 bg-[#091525] p-3.5">
                  <div className="text-xs font-semibold text-white">3 · OTP for paid services</div>
                  <p className="mt-1 text-[11px] leading-5 text-slate-400">Local mock OTP: 123456. Real users receive their own OTP.</p>
                  <input aria-label="Applink OTP" inputMode="numeric" maxLength={8} value={otpInput} onChange={(event) => setOtpInput(event.target.value.replace(/\D/g, "").slice(0, 8))} placeholder="Enter OTP" className="mt-3 w-full rounded-xl border border-white/10 bg-[#0d1b2c] px-3 py-2.5 font-mono text-sm text-white outline-none focus:border-amber-300/60" />
                  <button type="button" disabled={busy || otpInput.length < 4} onClick={() => void runAction({ action: "buy_escort_pass", otp: otpInput }, (result) => String(result.message ?? "Charge request processed."))} className="mt-2 w-full rounded-xl bg-amber-400 px-3 py-2.5 text-xs font-bold text-[#2b1a00] hover:bg-amber-300 disabled:opacity-40">Buy 5 BDT Escort Pass</button>
                </div>

                <button type="button" disabled={busy} onClick={() => void runAction({ action: "force_overdue" }, () => "NO CHECK-IN RECEIVED\n\nDEAD-MAN'S SWITCH TRIGGERED\nGuardian and supervisor alert requested.")} className="rounded-xl border border-rose-300/25 bg-rose-400/10 px-3 py-3 text-left text-xs font-semibold text-rose-100 transition hover:bg-rose-400/15 disabled:opacity-50">Trigger Dead-Man’s Switch <span className="mt-1 block text-[10px] font-normal text-rose-200/70">Demo: simulate an expired check-in window</span></button>
                <button type="button" disabled={busy || (selectedWorker?.subscribed === false && otpInput.length < 4)} onClick={() => void runAction({ action: "toggle_subscription", otp: otpInput })} className="rounded-xl border border-white/10 bg-white/5 px-3 py-3 text-left text-xs font-semibold text-slate-100 transition hover:bg-white/10 disabled:opacity-50">{selectedWorker?.subscribed ? "Turn off Safety Plan" : "Activate Safety Plan"}<span className="mt-1 block text-[10px] font-normal text-slate-400">OTP + Applink Subscription API</span></button>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-4">
                <button type="button" onClick={() => setShowDemoPins((visible) => !visible)} className="text-xs font-medium text-slate-400 underline decoration-slate-600 underline-offset-4 hover:text-white">{showDemoPins ? "Hide" : "Show"} local test PIN reference</button>
                <button type="button" disabled={busy} onClick={() => { void runAction({ action: "reset_demo" }, () => "Demo data reset. Ready for another walkthrough."); setPinInput(""); }} className="rounded-lg border border-white/10 px-3 py-1.5 text-[11px] font-semibold text-slate-300 hover:bg-white/5 disabled:opacity-50">Reset demo data</button>
              </div>
              {showDemoPins && selectedPins && (
                <div className="mt-3 rounded-xl border border-amber-300/20 bg-amber-300/5 p-3 text-xs text-amber-100">
                  <strong>Test account only:</strong> Safe PIN <code className="font-bold">{selectedPins.safe}</code> · Duress PIN <code className="font-bold">{selectedPins.duress}</code>. Never expose or reuse these seeded PINs in production.
                </div>
              )}
            </div>
          </section>

          <section className="space-y-5">
            <div className="rounded-3xl border border-white/10 bg-[#0d1b2c] p-5 shadow-xl shadow-black/10">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-emerald-300">Employer side</p>
                  <h2 className="mt-1 text-lg font-semibold text-white">Duty-of-care command centre</h2>
                </div>
                <span className="rounded-lg bg-white/5 px-2.5 py-1 text-[10px] text-slate-400">Auto-refresh · 4 sec</span>
              </div>
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[560px] text-left text-xs">
                  <thead><tr className="border-b border-white/10 text-[10px] uppercase tracking-wider text-slate-500"><th className="pb-3 font-semibold">Worker</th><th className="pb-3 font-semibold">Route</th><th className="pb-3 font-semibold">Status</th><th className="pb-3 font-semibold">Window</th></tr></thead>
                  <tbody className="divide-y divide-white/5">
                    {data?.trips.map((trip) => {
                      const minutesLeft = Math.max(0, Math.ceil((trip.expiresAt - data.now) / 60_000));
                      return (
                        <tr key={trip.id}>
                          <td className="py-3 pr-3"><div className="font-semibold text-white">{trip.workerName}</div><div className="mt-1 text-[10px] text-slate-500">{trip.unit} · {trip.maskedMsisdn}</div></td>
                          <td className="py-3 pr-3 text-slate-300">{trip.routeLabel}</td>
                          <td className="py-3 pr-3"><span className={`inline-flex rounded-full border px-2 py-1 text-[9px] font-bold tracking-wide ${statusClass(trip.status)}`}>{trip.status.replaceAll("_", " ")}</span></td>
                          <td className="py-3 font-mono text-slate-400">{trip.status === "ACTIVE" ? `${minutesLeft}m left` : "Closed"}</td>
                        </tr>
                      );
                    })}
                    {!data?.trips.length && <tr><td colSpan={4} className="py-8 text-center text-slate-500">No transit sessions yet.</td></tr>}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="rounded-3xl border border-white/10 bg-[#0d1b2c] p-5">
              <div className="flex items-center justify-between gap-2"><h2 className="text-sm font-semibold text-white">Safety event timeline</h2><span className="text-[10px] text-slate-500">Latest first</span></div>
              <div className="mt-3 max-h-[260px] space-y-2 overflow-y-auto pr-1">
                {data?.events.map((event) => (
                  <div key={event.id} className={`rounded-xl border p-3 ${event.severity === "CRITICAL" ? "border-rose-300/20 bg-rose-300/5" : event.severity === "SUCCESS" ? "border-emerald-300/15 bg-emerald-300/5" : "border-white/5 bg-[#091525]"}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2"><div className="flex items-center gap-2"><span className="rounded-md bg-white/10 px-2 py-1 text-[9px] font-bold uppercase tracking-wider text-slate-300">{event.channel}</span><span className="font-mono text-[10px] text-slate-500">{event.workerMasked}</span></div><time className="text-[10px] text-slate-600">{new Date(event.timestamp).toLocaleTimeString()}</time></div>
                    <p className={`mt-2 text-xs leading-5 ${event.severity === "CRITICAL" ? "text-rose-100" : event.severity === "SUCCESS" ? "text-emerald-100" : "text-slate-300"}`}>{event.summary}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-3xl border border-white/10 bg-[#0d1b2c] p-5">
              <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-sm font-semibold text-white">Applink API request trace</h2><span className="text-[10px] text-slate-500">{apiReport?.count ?? 0} mock calls captured</span></div>
              <div className="mt-2 flex items-center gap-2 text-[10px]">
                <span className={`h-2 w-2 rounded-full ${apiReport?.ok ? "bg-emerald-400" : "bg-rose-400"}`} />
                <span className="text-slate-400">{apiReport?.ok ? "Local Applink mock online" : apiReport?.mode === "LIVE_OR_UNCONFIGURED" ? "Mock trace disabled in live mode" : "Mock server not reachable — start npm run mock:applink"}</span>
              </div>
              <div className="mt-3 space-y-2">
                {latestApiCalls.map((call) => (
                  <div key={call.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/5 bg-[#091525] px-3 py-2">
                    <div><div className="font-mono text-xs text-indigo-200">{call.endpoint}</div><div className="mt-1 text-[10px] text-slate-600">{new Date(call.timestamp).toLocaleTimeString()}</div></div>
                    <span className={`rounded-md px-2 py-1 font-mono text-[10px] font-bold ${call.response?.statusCode === "S1000" ? "bg-emerald-300/10 text-emerald-200" : call.response?.statusCode === "P1003" ? "bg-amber-300/10 text-amber-100" : "bg-rose-300/10 text-rose-200"}`}>{call.response?.statusCode ?? "—"}</span>
                  </div>
                ))}
                {!latestApiCalls.length && <p className="rounded-xl bg-[#091525] px-3 py-5 text-center text-xs text-slate-500">No outbound API calls yet. Dial USSD or press “Ping Applink API”.</p>}
              </div>
            </div>

            <div className="rounded-3xl border border-white/10 bg-[#0d1b2c] p-5">
              <div className="flex items-center justify-between gap-2"><h2 className="text-sm font-semibold text-white">CaaS transaction ledger</h2><span className="text-[10px] text-slate-500">BDT</span></div>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[460px] text-left text-xs">
                  <thead><tr className="border-b border-white/10 text-[10px] uppercase tracking-wider text-slate-500"><th className="pb-2">Transaction</th><th className="pb-2">Subscriber</th><th className="pb-2">Amount</th><th className="pb-2">Status</th></tr></thead>
                  <tbody className="divide-y divide-white/5">
                    {data?.charges.map((charge) => <tr key={charge.externalTrxId}><td className="py-3 pr-2 font-mono text-[10px] text-slate-400">{charge.externalTrxId.slice(0, 12)}…<div className="mt-1 font-sans text-[10px] text-slate-600">{charge.purpose}</div></td><td className="py-3 pr-2 font-mono text-[10px] text-slate-500">{charge.maskedMsisdn}</td><td className="py-3 pr-2 font-semibold text-amber-200">{charge.amount}</td><td className="py-3"><span className={`rounded-md px-2 py-1 text-[9px] font-bold ${charge.status === "CHARGED" ? "bg-emerald-300/10 text-emerald-200" : charge.status === "PENDING" ? "bg-amber-300/10 text-amber-100" : "bg-rose-300/10 text-rose-200"}`}>{charge.status}</span></td></tr>)}
                    {!data?.charges.length && <tr><td colSpan={4} className="py-6 text-center text-slate-500">No transactions yet.</td></tr>}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        </div>

        <footer className="rounded-2xl border border-amber-300/20 bg-amber-300/5 px-4 py-3 text-xs leading-5 text-amber-100/90">
          <strong>Demo disclosure:</strong> This build uses a local Applink mock server. SMS, USSD responses and CaaS transactions are simulated; no real messages are delivered and no real money is deducted. Live integration requires Applink SP account activation, application approval and production credentials.
        </footer>
      </main>
    </div>
  );
}

function KpiCard({ label, value, detail, accent }: { label: string; value: string | number; detail: string; accent: "sky" | "rose" | "emerald" | "amber" }) {
  const accents = {
    sky: "text-sky-200 bg-sky-300/10 border-sky-300/15",
    rose: "text-rose-200 bg-rose-300/10 border-rose-300/15",
    emerald: "text-emerald-200 bg-emerald-300/10 border-emerald-300/15",
    amber: "text-amber-100 bg-amber-300/10 border-amber-300/15",
  };
  return (
    <div className="rounded-2xl border border-white/10 bg-[#0d1b2c] p-4">
      <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500">{label}</div>
      <div className={`mt-3 inline-flex rounded-xl border px-3 py-2 text-2xl font-bold tabular-nums ${accents[accent]}`}>{value}</div>
      <div className="mt-2 text-[11px] text-slate-500">{detail}</div>
    </div>
  );
}
