"use client";

import { useEffect, useMemo, useState } from "react";

interface WorkerItem {
  msisdn: string;
  maskedMsisdn: string;
  name: string;
  unit: string;
  shiftWindow: string;
  shiftPromptEnabled: boolean;
  vehicleCode: string | null;
}

interface TripItem {
  id: string;
  maskedMsisdn: string;
  workerName: string;
  unit: string;
  routeLabel: string;
  status: string;
  expiresAt: number;
  pickupConfirmedAt?: number;
  midpointConfirmedAt?: number;
}

interface EscalationItem {
  id: string;
  tripId?: string;
  workerName: string;
  unit: string;
  workerMasked: string;
  type: "SOS" | "DURESS" | "OVERDUE";
  status: "OPEN" | "ACKNOWLEDGED" | "RESOLVED";
  reason: string;
  createdAt: number;
  acknowledgedAt?: number;
  acknowledgedBy?: string;
  resolvedAt?: number;
  resolvedBy?: string;
  resolutionNote?: string;
}

interface IncidentItem {
  id: string;
  routeLabel: string;
  type: string;
  severity: "LOW" | "MEDIUM" | "HIGH";
  timeBucket: string;
  createdAt: number;
}

interface RiskCell {
  routeLabel: string;
  timeBucket: string;
  reportCount: number | null;
  displayCount: string;
  riskBand: "INSUFFICIENT" | "LOW" | "MODERATE" | "HIGH";
}

interface EmployerPlan {
  employerName: string;
  maskedMsisdn: string;
  subscribed: boolean;
  otpPending: boolean;
  planName: string;
  pricePerWorkerDay: string;
  updatedAt: number;
}

type OperationsView = "journeys" | "alerts" | "community" | "employers";

interface Props {
  view: OperationsView;
  workers: WorkerItem[];
  trips: TripItem[];
  escalations: EscalationItem[];
  incidents: IncidentItem[];
  routeRisk: RiskCell[];
  employerSubscriptions: EmployerPlan[];
  selectedMsisdn: string;
  onRefresh: () => Promise<void>;
  onShiftPromptChanged: (enabled: boolean) => void;
}

const ROUTES = [
  "RMG Gate-3 -> Board Bazar Bus Stand",
  "Tongi Mill Gate -> Cherag Ali",
  "Emergency Ward B -> Mohakhali",
  "Factory Gate -> Main Road",
];

const INCIDENT_TYPES = [
  ["POOR_LIGHTING", "Poor street lighting"],
  ["HARASSMENT", "Harassment / intimidation"],
  ["UNSAFE_TRANSPORT", "Unsafe or unverified transport"],
  ["ROAD_OBSTRUCTION", "Road obstruction / isolated area"],
  ["OTHER", "Other safety concern"],
] as const;

function formatTime(timestamp: number) {
  return new Date(timestamp).toLocaleString("en-BD", { dateStyle: "medium", timeStyle: "short" });
}

function normalisePhone(value: string) {
  const digits = value.replace(/\D/g, "");
  return digits.startsWith("0") ? `880${digits.slice(1)}` : digits;
}

function maskPhone(value: string) {
  const digits = normalisePhone(value);
  if (digits.length <= 6) return "tel:***";
  return `tel:${digits.slice(0, 3)}${"*".repeat(digits.length - 6)}${digits.slice(-3)}`;
}

export default function NirapottaOperations({
  view,
  workers,
  trips,
  escalations,
  incidents,
  routeRisk,
  employerSubscriptions,
  selectedMsisdn,
  onRefresh,
  onShiftPromptChanged,
}: Props) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [vehicleCode, setVehicleCode] = useState("");
  const [supervisorName, setSupervisorName] = useState("Factory safety supervisor");
  const [resolutionNotes, setResolutionNotes] = useState<Record<string, string>>({});
  const [incidentRoute, setIncidentRoute] = useState(ROUTES[0]);
  const [incidentType, setIncidentType] = useState<(typeof INCIDENT_TYPES)[number][0]>("POOR_LIGHTING");
  const [incidentSeverity, setIncidentSeverity] = useState<"LOW" | "MEDIUM" | "HIGH">("MEDIUM");
  const [incidentDescription, setIncidentDescription] = useState("");
  const [employerName, setEmployerName] = useState(employerSubscriptions[0]?.employerName ?? "Gazipur Demo Factory");
  const [employerPhone, setEmployerPhone] = useState("01911000099");
  const [employerOtp, setEmployerOtp] = useState("123456");
  const [otpRequested, setOtpRequested] = useState(false);

  const selectedWorker = workers.find((worker) => worker.msisdn === selectedMsisdn);
  const activeTrip = trips.find((trip) => trip.status === "ACTIVE" && trip.maskedMsisdn === selectedWorker?.maskedMsisdn);
  const employerPlan = employerSubscriptions.find((plan) => plan.maskedMsisdn === maskPhone(employerPhone));
  useEffect(() => {
    setOtpRequested(Boolean(employerPlan?.otpPending));
  }, [employerPlan?.otpPending, employerPhone]);
  const openEscalations = escalations.filter((item) => item.status !== "RESOLVED");
  const routeNames = useMemo(() => [...new Set([...ROUTES, ...trips.map((trip) => trip.routeLabel)])], [trips]);

  const post = async (payload: Record<string, unknown>, targetMsisdn = selectedMsisdn) => {
    setBusy(true);
    setNotice(null);
    try {
      const response = await fetch("/api/dashboard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ msisdn: targetMsisdn, ...payload }),
      });
      const result = await response.json() as Record<string, unknown>;
      if (!response.ok || !result.ok) throw new Error(String(result.message ?? "Action failed."));
      setNotice({ ok: true, text: String(result.message ?? "Action completed.") });
      await onRefresh();
      return result;
    } catch (error) {
      setNotice({ ok: false, text: error instanceof Error ? error.message : "Request failed." });
      return null;
    } finally {
      setBusy(false);
    }
  };

  const toggleShiftPrompt = async () => {
    if (!selectedWorker) return;
    const enable = !selectedWorker.shiftPromptEnabled;
    if (enable && !window.confirm("Confirm that this worker has agreed to receive an SMS when their scheduled shift ends.")) return;
    const result = await post({ action: "set_shift_prompt", enabled: enable, consentRecorded: enable });
    if (result) onShiftPromptChanged(enable);
  };

  const submitIncident = async () => {
    const result = await post({
      action: "submit_incident",
      routeLabel: incidentRoute,
      type: incidentType,
      severity: incidentSeverity,
      description: incidentDescription,
    });
    if (result) setIncidentDescription("");
  };

  const requestEmployerOtp = async () => {
    const result = await post({ action: "request_employer_otp", employerMsisdn: employerPhone });
    if (result) setOtpRequested(true);
  };

  const toggleEmployerPlan = async () => {
    if (!employerName.trim() || !employerPhone.trim()) {
      setNotice({ ok: false, text: "Enter the employer name and billing mobile number." });
      return;
    }
    if (!employerPlan?.subscribed && !(otpRequested || employerPlan?.otpPending)) {
      setNotice({ ok: false, text: "Request an OTP before activating the employer subscription." });
      return;
    }
    const result = await post({
      action: "toggle_employer_subscription",
      employerName,
      employerMsisdn: employerPhone,
      otp: employerOtp,
    }, selectedMsisdn);
    if (result) setOtpRequested(false);
  };

  const riskClass = (band: RiskCell["riskBand"]) => {
    if (band === "HIGH") return "border-rose-300/30 bg-rose-400/20 text-[#a51f42]";
    if (band === "MODERATE") return "border-amber-300/30 bg-amber-300/15 text-[#80500c]";
    if (band === "LOW") return "border-emerald-300/25 bg-emerald-300/10 text-[#126c42]";
    return "border-[#eadbd4] bg-[#fff4ef] text-[#766a6c]";
  };

  return (
    <section className="space-y-5" data-ops-view={view}>
      {notice && (
        <div role="status" aria-live="polite" className={`rounded-2xl border px-4 py-3 text-xs leading-5 ${notice.ok ? "border-emerald-300/25 bg-emerald-300/10 text-[#126c42]" : "border-rose-300/25 bg-rose-300/10 text-[#a51f42]"}`}>
          {notice.text}
        </div>
      )}

      <div className="grid gap-5 xl:grid-cols-2">
        <div data-ops-module="journeys" className="rounded-3xl border border-[#eadbd4] bg-white p-5">
          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#b84b0c]">Worker safety · shift-to-home</p>
          <h2 className="mt-1 text-lg font-semibold text-[#251b1e]">Shift-end prompts & journey checkpoints</h2>
          {selectedWorker ? (
            <>
              <div className="mt-3 rounded-xl border border-[#eadbd4] bg-[#fff3ec] p-3 text-xs">
                <div className="font-semibold text-[#251b1e]">{selectedWorker.name}</div>
                <div className="mt-1 text-[#766a6c]">{selectedWorker.unit} · {selectedWorker.shiftWindow}</div>
                <div className="mt-1 text-[#8b7e80]">Assigned vehicle code: {selectedWorker.vehicleCode || "Not configured"}</div>
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#eadbd4] bg-[#fff3ec] p-3">
                <div>
                  <div className="text-xs font-semibold text-[#251b1e]">Automatic shift-end SMS prompt</div>
                  <p className="mt-1 max-w-sm text-[10px] leading-4 text-[#766a6c]">Uses the saved shift window and Bangladesh time. The worker replies START to begin a journey; Nirapotta never starts tracking automatically.</p>
                </div>
                <button type="button" disabled={busy} onClick={() => void toggleShiftPrompt()} className={`rounded-lg px-3 py-2 text-[10px] font-bold ${selectedWorker.shiftPromptEnabled ? "border border-emerald-300/30 bg-emerald-300/10 text-[#126c42]" : "bg-[#F36F21] text-[#251b1e]"}`}>
                  {selectedWorker.shiftPromptEnabled ? "Prompts ON · turn off" : "Enable prompts"}
                </button>
              </div>
              {activeTrip ? (
                <div className="mt-3 rounded-xl border border-orange-300/20 bg-orange-300/5 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-xs font-semibold text-[#251b1e]">Active journey · {activeTrip.id}</span><span className="text-[10px] text-[#8a3b11]">{activeTrip.routeLabel}</span></div>
                  <div className="mt-3 grid grid-cols-2 gap-2 text-[10px]">
                    <div className={`rounded-lg p-2 ${activeTrip.pickupConfirmedAt ? "bg-emerald-300/10 text-[#126c42]" : "bg-[#fff4ef] text-[#766a6c]"}`}>Pickup: {activeTrip.pickupConfirmedAt ? "Confirmed" : "Pending"}</div>
                    <div className={`rounded-lg p-2 ${activeTrip.midpointConfirmedAt ? "bg-emerald-300/10 text-[#126c42]" : "bg-[#fff4ef] text-[#766a6c]"}`}>Mid-route: {activeTrip.midpointConfirmedAt ? "Confirmed" : "Pending"}</div>
                  </div>
                  {!activeTrip.pickupConfirmedAt && (
                    <div className="mt-3 flex gap-2">
                      <input value={vehicleCode} onChange={(event) => setVehicleCode(event.target.value.toUpperCase().slice(0, 20))} placeholder={selectedWorker.vehicleCode ? "Enter vehicle code" : "Vehicle code (optional)"} className="min-w-0 flex-1 rounded-lg border border-[#eadbd4] bg-[#fffaf7] px-3 py-2 text-xs text-[#251b1e] outline-none" />
                      <button type="button" disabled={busy} onClick={() => void post({ action: "confirm_pickup", vehicleCode })} className="rounded-lg bg-[#F36F21] px-3 py-2 text-[10px] font-bold text-[#251b1e] disabled:opacity-50">Confirm pickup</button>
                    </div>
                  )}
                  {activeTrip.pickupConfirmedAt && !activeTrip.midpointConfirmedAt && (
                    <button type="button" disabled={busy} onClick={() => void post({ action: "confirm_checkpoint" })} className="mt-3 w-full rounded-lg border border-orange-300/30 bg-orange-300/10 px-3 py-2.5 text-[10px] font-bold text-[#8a3b11] disabled:opacity-50">Confirm mid-route checkpoint</button>
                  )}
                </div>
              ) : (
                <p className="mt-3 rounded-xl border border-dashed border-[#eadbd4] p-3 text-[11px] text-[#8b7e80]">No active journey for this worker. Start one from the feature-phone simulator or the worker controls.</p>
              )}
            </>
          ) : <p className="mt-3 text-xs text-[#8b7e80]">Select a worker to manage their shift safety settings.</p>}
        </div>

        <div data-ops-module="alerts" className="rounded-3xl border border-[#eadbd4] bg-white p-5">
          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#b4234d]">Employer operations</p>
          <h2 className="mt-1 text-lg font-semibold text-[#251b1e]">Supervisor escalation desk</h2>
          <p className="mt-1 text-[11px] leading-5 text-[#766a6c]">A supervisor acknowledges an alert, contacts or assists the worker, then records the outcome. Acknowledging is not the same as resolving it.</p>
          <label className="mt-3 block text-[10px] text-[#766a6c]">Supervisor name / role
            <input value={supervisorName} onChange={(event) => setSupervisorName(event.target.value)} className="mt-1 w-full rounded-lg border border-[#eadbd4] bg-[#fffaf7] px-3 py-2 text-xs text-[#251b1e]" />
          </label>
          <div className="mt-3 max-h-[370px] space-y-2 overflow-y-auto pr-1">
            {openEscalations.map((item) => (
              <div key={item.id} className="rounded-xl border border-rose-300/15 bg-[#fff3ec] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-xs font-bold text-[#251b1e]">{item.type} · {item.workerName}</span><span className={`rounded-md px-2 py-1 text-[9px] font-bold ${item.status === "OPEN" ? "bg-rose-300/10 text-[#a51f42]" : "bg-amber-300/10 text-[#80500c]"}`}>{item.status}</span></div>
                <p className="mt-1 text-[10px] leading-4 text-[#766a6c]">{item.unit} · {item.workerMasked} · {formatTime(item.createdAt)}</p>
                <p className="mt-2 text-xs leading-5 text-[#44393c]">{item.reason}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {item.status === "OPEN" && <button type="button" disabled={busy} onClick={() => void post({ action: "acknowledge_escalation", escalationId: item.id, acknowledgedBy: supervisorName })} className="rounded-lg bg-amber-400 px-3 py-2 text-[10px] font-bold text-[#241800] disabled:opacity-50">Acknowledge alert</button>}
                </div>
                <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                  <input value={resolutionNotes[item.id] ?? ""} onChange={(event) => setResolutionNotes((current) => ({ ...current, [item.id]: event.target.value }))} placeholder="Action taken / worker safety confirmation" className="min-w-0 flex-1 rounded-lg border border-[#eadbd4] bg-[#fffaf7] px-3 py-2 text-[10px] text-[#251b1e]" />
                  <button type="button" disabled={busy || item.status !== "ACKNOWLEDGED" || (resolutionNotes[item.id] ?? "").trim().length < 5} onClick={() => void post({ action: "resolve_escalation", escalationId: item.id, resolutionNote: resolutionNotes[item.id], resolvedBy: supervisorName })} className="rounded-lg border border-emerald-300/25 bg-emerald-300/10 px-3 py-2 text-[10px] font-bold text-[#126c42] disabled:opacity-40">Resolve case</button>
                </div>
              </div>
            ))}
            {!openEscalations.length && <p className="rounded-xl border border-dashed border-[#eadbd4] p-5 text-center text-xs text-[#8b7e80]">No unresolved escalation cases. SOS, Duress and missed check-ins will appear here.</p>}
          </div>
          <div className="mt-3 border-t border-[#eadbd4] pt-3">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#8b7e80]">Recently resolved</div>
            <div className="mt-2 space-y-2">
              {escalations.filter((item) => item.status === "RESOLVED").slice(0, 3).map((item) => (
                <div key={item.id} className="rounded-lg bg-emerald-300/5 px-3 py-2 text-[10px] text-[#5e5255]"><span className="font-semibold text-[#126c42]">{item.workerName}</span> · {item.type} · {item.resolutionNote}</div>
              ))}
              {!escalations.some((item) => item.status === "RESOLVED") && <p className="text-[10px] text-[#9d9092]">No cases resolved yet.</p>}
            </div>
          </div>
        </div>
      </div>

      <div data-ops-module="community" className="grid gap-5 xl:grid-cols-[0.9fr_1.1fr]">
        <div className="rounded-3xl border border-[#eadbd4] bg-white p-5">
          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#a91c69]">Community safety intelligence</p>
          <h2 className="mt-1 text-lg font-semibold text-[#251b1e]">Submit a route-safety report</h2>
          <p className="mt-1 text-[11px] leading-5 text-[#766a6c]">Reports capture a corridor and time band, not a worker's live location. The free-text description is kept server-side and is not shown on the shared dashboard.</p>
          <div className="mt-4 space-y-3">
            <label className="block text-[10px] font-medium text-[#5e5255]">Route / corridor
              <select value={incidentRoute} onChange={(event) => setIncidentRoute(event.target.value)} className="mt-1 w-full rounded-lg border border-[#eadbd4] bg-[#fffaf7] px-3 py-2.5 text-xs text-[#251b1e]">
                {routeNames.map((route) => <option key={route} value={route}>{route}</option>)}
              </select>
            </label>
            <label className="block text-[10px] font-medium text-[#5e5255]">Incident type
              <select value={incidentType} onChange={(event) => setIncidentType(event.target.value as typeof incidentType)} className="mt-1 w-full rounded-lg border border-[#eadbd4] bg-[#fffaf7] px-3 py-2.5 text-xs text-[#251b1e]">
                {INCIDENT_TYPES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
            <label className="block text-[10px] font-medium text-[#5e5255]">Severity
              <select value={incidentSeverity} onChange={(event) => setIncidentSeverity(event.target.value as typeof incidentSeverity)} className="mt-1 w-full rounded-lg border border-[#eadbd4] bg-[#fffaf7] px-3 py-2.5 text-xs text-[#251b1e]">
                <option value="LOW">Low</option><option value="MEDIUM">Medium</option><option value="HIGH">High</option>
              </select>
            </label>
            <label className="block text-[10px] font-medium text-[#5e5255]">What happened?
              <textarea value={incidentDescription} onChange={(event) => setIncidentDescription(event.target.value)} rows={3} maxLength={500} placeholder="Describe the safety concern without sharing another person's private information." className="mt-1 w-full resize-y rounded-lg border border-[#eadbd4] bg-[#fffaf7] px-3 py-2.5 text-xs text-[#251b1e] placeholder:text-[#9d9092]" />
            </label>
            <button type="button" disabled={busy || incidentDescription.trim().length < 8} onClick={() => void submitIncident()} className="w-full rounded-xl bg-fuchsia-500 px-4 py-3 text-xs font-bold text-[#251b1e] disabled:opacity-40">Submit privacy-protected route report</button>
          </div>
          <p className="mt-3 text-[9px] leading-4 text-[#8b7e80]">For an immediate threat, use SOS instead. Community reports are not emergency dispatch and do not replace police or emergency services.</p>
        </div>

        <div className="rounded-3xl border border-[#eadbd4] bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#a65b16]">Aggregated route intelligence</p><h2 className="mt-1 text-lg font-semibold text-[#251b1e]">Route / time risk heatmap</h2></div><span className="rounded-lg bg-[#fff4ef] px-2.5 py-1 text-[9px] text-[#766a6c]">Bangladesh time</span></div>
          <p className="mt-1 text-[10px] leading-4 text-[#8b7e80]">Risk bands are calculated from worker-submitted reports. Cells with fewer than three reports are suppressed; no incident should be interpreted as proof that a route is safe.</p>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[540px] text-left text-[10px]">
              <thead><tr className="border-b border-[#eadbd4] text-[#8b7e80]"><th className="pb-2 pr-2">Route</th><th className="pb-2">Evening</th><th className="pb-2">Night</th><th className="pb-2">Early AM</th><th className="pb-2">Day</th></tr></thead>
              <tbody className="divide-y divide-white/5">
                {[...new Set(routeRisk.map((cell) => cell.routeLabel))].map((route) => (
                  <tr key={route}><td className="py-3 pr-3 text-[#5e5255]">{route}</td>{(["EVENING", "NIGHT", "EARLY_MORNING", "DAYTIME"] as const).map((bucket) => {
                    const cell = routeRisk.find((item) => item.routeLabel === route && item.timeBucket === bucket);
                    return <td key={bucket} className="py-2 pr-1"><span className={`inline-flex min-w-[58px] justify-center rounded-lg border px-2 py-2 font-semibold ${riskClass(cell?.riskBand ?? "INSUFFICIENT")}`}>{cell?.riskBand === "INSUFFICIENT" || !cell ? "<3" : `${cell.riskBand} · ${cell.displayCount}`}</span></td>;
                  })}</tr>
                ))}
                {!routeRisk.length && <tr><td colSpan={5} className="py-8 text-center text-[#8b7e80]">No community reports yet. Submit a report to begin building route intelligence.</td></tr>}
              </tbody>
            </table>
          </div>
          <div className="mt-4 border-t border-[#eadbd4] pt-3">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#8b7e80]">Recent report categories · no reporter identities</div>
            <div className="mt-2 space-y-2">
              {incidents.slice(0, 5).map((incident) => <div key={incident.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#fff3ec] px-3 py-2 text-[10px]"><span className="text-[#44393c]">{incident.type.replaceAll("_", " ")} · {incident.routeLabel}</span><span className="text-[#8b7e80]">{incident.severity} · {incident.timeBucket}</span></div>)}
              {!incidents.length && <p className="text-[10px] text-[#9d9092]">No submitted reports.</p>}
            </div>
          </div>
        </div>
      </div>

      <div data-ops-module="employers" className="rounded-3xl border border-[#eadbd4] bg-white p-5">
        <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#16754a]">Banglalink · AppLink monetisation</p>
        <h2 className="mt-1 text-lg font-semibold text-[#251b1e]">Employer Duty-of-Care subscription</h2>
        <p className="mt-1 max-w-3xl text-[11px] leading-5 text-[#766a6c]">The factory is the paying customer. The proposed commercial rate is BDT 1 per covered worker per day. This screen verifies and activates an Applink Subscription against the employer billing number; actual per-worker invoicing and commercial terms must be agreed with Banglalink.</p>
        <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <label className="text-[10px] font-medium text-[#5e5255]">Factory / employer name<input value={employerName} onChange={(event) => setEmployerName(event.target.value)} className="mt-1 w-full rounded-lg border border-[#eadbd4] bg-[#fffaf7] px-3 py-2.5 text-xs text-[#251b1e]" /></label>
          <label className="text-[10px] font-medium text-[#5e5255]">Employer billing mobile<input value={employerPhone} onChange={(event) => { setEmployerPhone(event.target.value); setOtpRequested(false); }} inputMode="tel" className="mt-1 w-full rounded-lg border border-[#eadbd4] bg-[#fffaf7] px-3 py-2.5 text-xs text-[#251b1e]" /></label>
          <label className="text-[10px] font-medium text-[#5e5255]">OTP<input value={employerOtp} onChange={(event) => setEmployerOtp(event.target.value.replace(/\D/g, "").slice(0, 8))} inputMode="numeric" className="mt-1 w-full rounded-lg border border-[#eadbd4] bg-[#fffaf7] px-3 py-2.5 text-xs font-mono text-[#251b1e]" /></label>
          <div className="flex flex-col justify-end gap-2"><button type="button" disabled={busy || !employerPhone.trim() || otpRequested || employerPlan?.otpPending} onClick={() => void requestEmployerOtp()} className="rounded-lg border border-orange-300/25 bg-orange-300/10 px-3 py-2.5 text-[10px] font-bold text-[#8a3b11] disabled:opacity-50">{otpRequested || employerPlan?.otpPending ? "OTP requested · waiting for code" : "1 · Send verification OTP"}</button><button type="button" disabled={busy || (!employerPlan?.subscribed && (!otpRequested || employerOtp.length < 4))} onClick={() => void toggleEmployerPlan()} className="rounded-lg bg-[#C52B80] px-3 py-2.5 text-[10px] font-bold text-white disabled:opacity-50">{employerPlan?.subscribed ? "Cancel employer plan" : "2 · Activate employer plan"}</button></div>
        </div>
        <div className="mt-3 flex flex-wrap gap-2 text-[10px] text-[#766a6c]"><span className="rounded-lg bg-[#fff4ef] px-2.5 py-1">Plan: {employerPlan?.planName ?? "Factory Duty-of-Care Plan"}</span><span className="rounded-lg bg-[#fff4ef] px-2.5 py-1">Rate: BDT {employerPlan?.pricePerWorkerDay ?? "1.00"} / worker / day</span><span className={`rounded-lg px-2.5 py-1 ${employerPlan?.subscribed ? "bg-emerald-300/10 text-[#126c42]" : "bg-amber-300/10 text-[#80500c]"}`}>Status: {employerPlan?.subscribed ? "Subscribed" : "Not subscribed"}</span><span className="rounded-lg bg-[#fff4ef] px-2.5 py-1">OTP status: {otpRequested || employerPlan?.otpPending ? "Requested · enter received code" : "Not requested"}</span></div>
        {employerSubscriptions.length > 0 && <p className="mt-2 text-[9px] text-[#8b7e80]">Stored employer subscriptions: {employerSubscriptions.map((plan) => `${plan.employerName} (${plan.subscribed ? "active" : "inactive"})`).join(" · ")}</p>}
      </div>
    </section>
  );
}
