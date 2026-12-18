import { NextRequest, NextResponse } from "next/server";

import { isDashboardAuthenticated } from "@/lib/dashboard-auth";
import {
  confirmCharge,
  maskAddress,
  queryBase,
  register,
  requestOtp,
  startCharge,
  unregister,
  verifyOtp,
} from "@/lib/applink/applink-client";
import {
  createPendingCharge,
  clearStaleGpsLocations,
  getOrCreateWorker,
  markTripCheckpoint,
  acknowledgeEscalation,
  resolveEscalation,
  createIncidentReport,
  getRouteRiskMatrix,
  runShiftEndPromptSweep,
  setShiftPromptEnabled,
  upsertEmployerSubscription,
  storeOtpChallenge,
  getOtpChallenge,
  recordOtpAttempt,
  clearOtpChallenge,
  getLatestPendingCharge,
  getLatestUnsettledCharge,
  markChargeOtpVerified,
  updatePendingChargeCorrelator,
  getStore,
  logEvent,
  resetStore,
  runDeadManSweep,
  settleCharge,
  startTransitSeal,
  triggerPanicSOS,
  setGpsSharing,
  updateWorkerLocation,
  upsertWorkerProfile,
  updateSubscriptionMirror,
  verifyArrivalPin,
} from "@/lib/nirapotta-store";

export const runtime = "nodejs";

const otpLimiterGlobal = globalThis as unknown as { __nirapottaOtpLimiter?: Map<string, number[]> };
function enforceOtpRateLimit(rawMsisdn: string): void {
  const digits = rawMsisdn.replace(/\D/g, "");
  const key = digits.startsWith("0") ? `880${digits.slice(1)}` : digits;
  const now = Date.now();
  const limiter = otpLimiterGlobal.__nirapottaOtpLimiter ?? new Map<string, number[]>();
  otpLimiterGlobal.__nirapottaOtpLimiter = limiter;
  const recent = (limiter.get(key) ?? []).filter((timestamp) => now - timestamp < 60 * 60_000);
  if (recent.length >= 5 || (recent.length > 0 && now - recent[recent.length - 1] < 60_000)) {
    throw new Error("OTP rate limit reached. Wait at least one minute before requesting another code (maximum five per hour). ");
  }
  recent.push(now);
  limiter.set(key, recent);
}

export async function GET(request: NextRequest) {
  if (!isDashboardAuthenticated(request)) {
    return NextResponse.json({ ok: false, message: "Dashboard login required." }, { status: 401 });
  }
  await runDeadManSweep();
  await runShiftEndPromptSweep();
  clearStaleGpsLocations();
  const store = getStore();

  // Only return the minimum dashboard fields. PINs, guardian numbers and
  // supervisor numbers stay server-side and are never sent to the browser.
  const workers = Array.from(store.workers.values()).map((worker) => ({
    msisdn: worker.msisdn,
    maskedMsisdn: maskAddress(worker.msisdn),
    name: worker.name,
    unit: worker.unit,
    shiftWindow: worker.shiftWindow,
    subscribed: worker.subscribed,
    escortPassActive: worker.escortPassActive,
    gpsSharing: worker.gpsSharing,
    shiftPromptEnabled: worker.shiftPromptEnabled,
    subscriptionOtpPending: Boolean(getOtpChallenge(worker.msisdn)),
    pendingEscortOtp: Boolean(getLatestPendingCharge(worker.msisdn)?.requestCorrelator),
    vehicleCode: worker.vehicleCode ?? null,
    location: worker.gpsSharing ? worker.location ?? null : null,
    guardianMasked: maskAddress(worker.guardianMsisdn),
    supervisorMasked: maskAddress(worker.supervisorMsisdn),
  }));

  const trips = Array.from(store.trips.values())
    .sort((a, b) => b.startedAt - a.startedAt)
    .map((trip) => {
      const { workerMsisdn, ...safeTrip } = trip;
      return { ...safeTrip, maskedMsisdn: maskAddress(workerMsisdn) };
    });

  const charges = Array.from(store.charges.values())
    .sort((a, b) => b.createdAt - a.createdAt)
    .map((charge) => {
      const { workerMsisdn, requestCorrelator, ...safeCharge } = charge;
      return { ...safeCharge, hasCorrelator: Boolean(requestCorrelator), maskedMsisdn: maskAddress(workerMsisdn) };
    });

  const escalations = Array.from(store.escalations.values())
    .sort((a, b) => b.createdAt - a.createdAt)
    .map((item) => {
      const { workerMsisdn, ...safeCase } = item;
      return { ...safeCase, workerMasked: maskAddress(workerMsisdn) };
    });

  // The dashboard receives categories and route/time aggregates, never free-text
  // incident descriptions or precise reporter identities.
  const incidents = Array.from(store.incidents.values())
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 30)
    .map(({ id, routeLabel, type, severity, timeBucket, createdAt }) => ({
      id, routeLabel, type, severity, timeBucket, createdAt,
    }));

  const employerSubscriptions = Array.from(store.employerSubscriptions.values()).map((item) => ({
    employerName: item.employerName,
    maskedMsisdn: maskAddress(item.msisdn),
    subscribed: item.subscribed,
    otpPending: Boolean(getOtpChallenge(item.msisdn)),
    planName: item.planName,
    pricePerWorkerDay: item.pricePerWorkerDay,
    updatedAt: item.updatedAt,
  }));

  return NextResponse.json({
    ok: true,
    now: Date.now(),
    workers,
    trips,
    charges,
    events: store.events,
    escalations,
    incidents,
    routeRisk: getRouteRiskMatrix(),
    employerSubscriptions,
  });
}

export async function POST(req: NextRequest) {
  if (!isDashboardAuthenticated(req)) {
    return NextResponse.json({ ok: false, message: "Dashboard login required." }, { status: 401 });
  }
  try {
    const body = await req.json();
    const action = String(body.action ?? "");
    const msisdn = String(body.msisdn ?? "tel:8801911000001");

    if (action === "save_worker") {
      const workerMsisdn = String(body.workerMsisdn ?? body.msisdn ?? "").trim();
      const name = String(body.name ?? "").trim();
      const unit = String(body.unit ?? "").trim();
      const shiftWindow = String(body.shiftWindow ?? "").trim();
      const guardianMsisdn = String(body.guardianMsisdn ?? "").trim();
      const supervisorMsisdn = String(body.supervisorMsisdn ?? "").trim();
      const safePin = String(body.safePin ?? "").trim();
      const duressPin = String(body.duressPin ?? "").trim();
      if (!workerMsisdn || !name || !unit || !shiftWindow) {
        return NextResponse.json({ ok: false, message: "Worker phone, name, workplace/unit and shift window are required." }, { status: 400 });
      }
      const worker = upsertWorkerProfile({
        msisdn: workerMsisdn,
        name,
        unit,
        shiftWindow,
        guardianMsisdn,
        supervisorMsisdn,
        safePin: safePin || undefined,
        duressPin: duressPin || undefined,
        vehicleCode: String(body.vehicleCode ?? ""),
        shiftPromptEnabled: body.shiftPromptEnabled === undefined ? undefined : Boolean(body.shiftPromptEnabled),
      });
      return NextResponse.json({
        ok: true,
        msisdn: worker.msisdn,
        message: `Worker profile saved for ${worker.name}. Trusted contacts are stored securely on the server.`,
      });
    }

    if (action === "set_shift_prompt") {
      const enabled = Boolean(body.enabled);
      if (enabled && body.consentRecorded !== true) {
        return NextResponse.json({ ok: false, message: "Record the worker's explicit consent before enabling shift-end SMS prompts." }, { status: 400 });
      }
      setShiftPromptEnabled(msisdn, enabled);
      return NextResponse.json({ ok: true, message: enabled
        ? "Shift-end SMS prompt enabled. The worker must have consented to receive these prompts."
        : "Shift-end SMS prompt disabled." });
    }

    if (action === "confirm_pickup" || action === "confirm_checkpoint") {
      const result = await markTripCheckpoint(
        msisdn,
        action === "confirm_pickup" ? "PICKUP" : "MIDPOINT",
        String(body.vehicleCode ?? "")
      );
      return NextResponse.json(result, { status: result.ok ? 200 : 409 });
    }

    if (action === "acknowledge_escalation") {
      const escalation = acknowledgeEscalation(String(body.escalationId ?? ""), String(body.acknowledgedBy ?? "Factory safety supervisor"));
      return NextResponse.json({ ok: true, escalation, message: "Escalation acknowledged. Record the action taken and resolve it when the worker's safety is confirmed." });
    }

    if (action === "resolve_escalation") {
      const escalation = resolveEscalation(String(body.escalationId ?? ""), String(body.resolutionNote ?? ""), String(body.resolvedBy ?? "Factory safety supervisor"));
      return NextResponse.json({ ok: true, escalation, message: "Escalation resolved and the supervisor's action has been recorded." });
    }

    if (action === "submit_incident") {
      const incident = createIncidentReport({
        workerMsisdn: msisdn,
        routeLabel: String(body.routeLabel ?? ""),
        type: String(body.type ?? "OTHER") as "POOR_LIGHTING" | "HARASSMENT" | "UNSAFE_TRANSPORT" | "ROAD_OBSTRUCTION" | "OTHER",
        severity: String(body.severity ?? "MEDIUM") as "LOW" | "MEDIUM" | "HIGH",
        description: String(body.description ?? ""),
      });
      return NextResponse.json({ ok: true, incident: { id: incident.id }, message: "Safety report recorded. Route insights are aggregated and small groups are suppressed to protect reporter privacy." });
    }

    if (action === "request_employer_otp") {
      const employerMsisdn = String(body.employerMsisdn ?? "").trim();
      const employerDigits = employerMsisdn.replace(/\D/g, "");
      if (!/^(?:01[3-9]\d{8}|8801[3-9]\d{8})$/.test(employerDigits)) return NextResponse.json({ ok: false, message: "Enter a valid Bangladesh employer billing mobile number." }, { status: 400 });
      enforceOtpRateLimit(employerMsisdn);
      const otpRequest = await requestOtp({ subscriberId: employerMsisdn });
      if (!otpRequest.referenceNo) throw new Error("Applink did not return an OTP reference number.");
      storeOtpChallenge(employerMsisdn, otpRequest.referenceNo);
      return NextResponse.json({ ok: true, message: "Employer verification OTP requested. Enter the OTP sent to the billing mobile number. The verification reference is retained securely on the server." });
    }

    if (action === "toggle_employer_subscription") {
      const employerMsisdn = String(body.employerMsisdn ?? "").trim();
      const employerName = String(body.employerName ?? "").trim();
      if (!employerMsisdn || !employerName) return NextResponse.json({ ok: false, message: "Employer name and billing mobile number are required." }, { status: 400 });
      const store = getStore();
      const employerDigits = employerMsisdn.replace(/\D/g, "");
      const normalizedEmployer = `tel:${employerDigits.startsWith("0") ? `880${employerDigits.slice(1)}` : employerDigits}`;
      const existingPlan = store.employerSubscriptions.get(normalizedEmployer);
      if (!existingPlan?.subscribed) {
        const challenge = getOtpChallenge(employerMsisdn);
        const otp = String(body.otp ?? "").trim();
        if (!challenge || !/^\d{4,8}$/.test(otp)) return NextResponse.json({ ok: false, message: "Request an OTP first, then enter the received code. OTPs expire after five minutes." }, { status: 400 });
        if (recordOtpAttempt(employerMsisdn) > 5) {
          clearOtpChallenge(employerMsisdn);
          throw new Error("Too many incorrect OTP attempts. Request a new code.");
        }
        await verifyOtp({ referenceNo: challenge.referenceNo, otp });
        clearOtpChallenge(employerMsisdn);
        const subscription = await register(employerMsisdn);
        if (subscription.statusCode !== "S1000") throw new Error(`Employer subscription activation failed (${subscription.statusCode}).`);
        const plan = upsertEmployerSubscription({ msisdn: employerMsisdn, employerName, subscribed: true });
        return NextResponse.json({ ok: true, message: `${plan.employerName} is subscribed to the Factory Duty-of-Care Plan.` });
      }
      const subscription = await unregister(employerMsisdn);
      if (subscription.statusCode !== "S1000") throw new Error(`Employer subscription cancellation failed (${subscription.statusCode}).`);
      upsertEmployerSubscription({ msisdn: employerMsisdn, employerName: employerName || existingPlan.employerName, subscribed: false });
      return NextResponse.json({ ok: true, message: "Employer subscription cancelled." });
    }

    if (action === "enable_gps_sharing") {
      setGpsSharing(msisdn, true);
      return NextResponse.json({ ok: true, message: "GPS location sharing enabled with the worker's permission." });
    }

    if (action === "update_location") {
      const latitude = Number(body.latitude);
      const longitude = Number(body.longitude);
      const accuracy = Number(body.accuracy ?? 0);
      const location = updateWorkerLocation(msisdn, latitude, longitude, accuracy);
      return NextResponse.json({ ok: true, message: "Consented GPS location updated.", location });
    }

    if (action === "stop_gps_sharing") {
      setGpsSharing(msisdn, false);
      return NextResponse.json({ ok: true, message: "GPS sharing stopped and the shared location was cleared." });
    }

    if (action === "panic_sos") {
      await triggerPanicSOS(msisdn);
      return NextResponse.json({ ok: true, message: "Panic SOS recorded. Emergency SMS alerts were requested for the guardian and supervisor." });
    }

    if (action === "start_seal") {
      const routeLabel = String(body.routeLabel ?? "Shift Exit Ã¢â€ â€™ Home Corridor").slice(0, 120);
      const requestedDuration = Number(body.durationMinutes ?? 30);
      const durationMinutes = Math.min(120, Math.max(5, Number.isFinite(requestedDuration) ? requestedDuration : 30));
      const trip = await startTransitSeal(msisdn, routeLabel, durationMinutes);
      return NextResponse.json({
        ok: true,
        message: `Transit Seal ${trip.id} started for ${durationMinutes} minutes. Guardian notification requested via SMS.`,
        trip: { id: trip.id, routeLabel: trip.routeLabel, expiresAt: trip.expiresAt },
      });
    }

    if (action === "verify_pin") {
      const pin = String(body.pin ?? "");
      if (!/^\d{4}$/.test(pin)) {
        return NextResponse.json({ ok: false, message: "Enter a valid 4-digit PIN." }, { status: 400 });
      }
      const result = await verifyArrivalPin(msisdn, pin);
      return NextResponse.json({
        ok: result.ok,
        mode: result.mode,
        message: result.message,
      });
    }

    if (action === "force_overdue") {
      const store = getStore();
      const worker = getOrCreateWorker(msisdn);
      let activeTrip = Array.from(store.trips.values()).find(
        (trip) => trip.workerMsisdn === worker.msisdn && trip.status === "ACTIVE"
      );

      if (!activeTrip) {
        activeTrip = await startTransitSeal(
          worker.msisdn,
          "Night Shift Corridor Ã¢â€ â€™ Home",
          30
        );
      }

      activeTrip.status = "ACTIVE";
      activeTrip.expiresAt = Date.now() - 1_000;
      const escalated = await runDeadManSweep();
      return NextResponse.json({
        ok: escalated > 0,
        escalated,
        message: escalated > 0
          ? `Dead-Man's Switch triggered for ${worker.name}. Guardian and supervisor alerts requested via SMS.`
          : "No active trip was available to escalate.",
      });
    }

    if (action === "request_escort_otp") {
      const existingPending = getLatestUnsettledCharge(msisdn);
      if (existingPending) {
        const canConfirm = existingPending.status === "PENDING" && Boolean(existingPending.requestCorrelator);
        return NextResponse.json({
          ok: canConfirm,
          pending: true,
          externalTrxId: existingPending.externalTrxId,
          message: canConfirm
            ? "An Escort Pass OTP request is already pending. Enter the OTP already sent and confirm it; do not request another charge."
            : existingPending.status === "VERIFICATION_PENDING"
              ? "OTP verification has been accepted. The charge is awaiting the Applink settlement callback; do not request or confirm again."
              : "A pending CaaS request has no correlator. It needs reconciliation; do not create another charge.",
        }, { status: 202 });
      }
      enforceOtpRateLimit(msisdn);
      const record = createPendingCharge(msisdn, "5.00", "Late-Night Escort Pass (24h)");
      const generation = await startCharge({ subscriberId: msisdn, amount: "5.00", externalTrxId: record.externalTrxId });
      if (!generation.requestCorrelator) {
        return NextResponse.json({ ok: false, pending: true, externalTrxId: record.externalTrxId, message: `Applink accepted the OTP request (${generation.statusCode}) but did not return a correlator. The charge remains pending and must be reconciled; do not retry blindly.` }, { status: 202 });
      }
      updatePendingChargeCorrelator(record.externalTrxId, generation.requestCorrelator);
      return NextResponse.json({ ok: true, pending: true, externalTrxId: record.externalTrxId, message: "Escort Pass OTP requested. Enter the OTP sent to the worker, then confirm payment. No charge is complete yet." }, { status: 202 });
    }

    if (action === "confirm_escort_purchase" || action === "buy_escort_pass") {
      const otp = String(body.otp ?? "").trim();
      if (!/^\d{4,8}$/.test(otp)) {
        return NextResponse.json({ ok: false, message: "Enter the OTP sent for this charge." }, { status: 400 });
      }

      const record = getLatestPendingCharge(msisdn);
      if (!record) return NextResponse.json({ ok: false, message: "Request an Escort Pass OTP before confirming payment." }, { status: 400 });
      const correlator = record.requestCorrelator;
      if (!correlator) return NextResponse.json({ ok: false, pending: true, externalTrxId: record.externalTrxId, message: "The pending request has no correlator yet. Contact support; do not create another charge." }, { status: 202 });
      const verification = await confirmCharge({
        requestCorrelator: correlator,
        otp,
        subscriberId: msisdn,
      });

      // In production the charging notification is authoritative. The local
      // mock confirms immediately so this demo can show the complete journey.
      if (process.env.APPLINK_MODE === "mock") {
        const charged = verification.statusCode === "S1000";
        settleCharge(record.externalTrxId, charged, correlator);
        return NextResponse.json({
          ok: charged,
          externalTrxId: record.externalTrxId,
          message: charged
            ? "Demo charge verified. The 5 BDT Escort Pass is active in the local mock ledger; no real money was deducted."
            : `Demo charge was not confirmed (${verification.statusCode}).`,
        });
      }

      markChargeOtpVerified(record.externalTrxId);
      return NextResponse.json({
        ok: true,
        pending: true,
        externalTrxId: record.externalTrxId,
        message: "OTP verification was accepted. The pass will be activated after the Applink charging notification confirms settlement.",
      }, { status: 202 });
    }

    if (action === "request_worker_subscription_otp") {
      const worker = getOrCreateWorker(msisdn);
      if (worker.subscribed) return NextResponse.json({ ok: false, message: "This worker's Safety Plan is already active." }, { status: 409 });
      if (getOtpChallenge(msisdn)) return NextResponse.json({ ok: true, message: `A Safety Plan OTP is already pending for ${worker.name}. Enter the code already sent.` });
      enforceOtpRateLimit(msisdn);
      const otpRequest = await requestOtp({ subscriberId: msisdn });
      if (!otpRequest.referenceNo) throw new Error("Applink did not return an OTP reference number.");
      storeOtpChallenge(msisdn, otpRequest.referenceNo);
      return NextResponse.json({ ok: true, message: `Safety Plan OTP requested for ${worker.name}. Enter the code received by SMS.` });
    }

    if (action === "toggle_subscription") {
      const worker = getOrCreateWorker(msisdn);
      if (!worker.subscribed) {
        const otp = String(body.otp ?? "").trim();
        const challenge = getOtpChallenge(msisdn);
        if (!challenge || !/^\d{4,8}$/.test(otp)) {
          return NextResponse.json({ ok: false, message: "Send a Safety Plan OTP first, then enter the received code." }, { status: 400 });
        }
        if (recordOtpAttempt(msisdn) > 5) {
          clearOtpChallenge(msisdn);
          throw new Error("Too many incorrect OTP attempts. Request a new code.");
        }
        await verifyOtp({ referenceNo: challenge.referenceNo, otp });
        clearOtpChallenge(msisdn);
        const subscription = await register(msisdn);
        if (subscription.statusCode !== "S1000") {
          throw new Error(`Subscription activation failed (${subscription.statusCode}).`);
        }
        updateSubscriptionMirror(msisdn, true);
        return NextResponse.json({
          ok: true,
          message: `OTP verified and ${worker.name} subscribed to the Nirapotta Safety Plan.`,
        });
      }

      const subscription = await unregister(msisdn);
      if (subscription.statusCode !== "S1000") {
        throw new Error(`Unsubscribe request failed (${subscription.statusCode}).`);
      }
      updateSubscriptionMirror(msisdn, false);
      return NextResponse.json({
        ok: true,
        message: `${worker.name} opted out through the Applink Subscription API.`,
      });
    }

    if (action === "smoke_test") {
      const base = await queryBase();
      logEvent(
        "SUBSCRIPTION",
        msisdn,
        `Applink connectivity check OK (status: ${base.statusCode}, subscriber base: ${base.size})`,
        "SUCCESS"
      );
      return NextResponse.json({
        ok: true,
        message: `Applink API reachable (statusCode: ${base.statusCode}, subscriber base: ${base.size}).`,
      });
    }

    if (action === "reset_demo") {
      if (process.env.APPLINK_MODE !== "mock" || process.env.NODE_ENV === "production") {
        return NextResponse.json({ ok: false, message: "Demo reset is disabled outside local mock mode." }, { status: 403 });
      }
      resetStore();
      return NextResponse.json({ ok: true, message: "Demo data reset to its original seeded state." });
    }

    return NextResponse.json(
      { ok: false, message: `Unknown action: ${action}` },
      { status: 400 }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Action failed";
    return NextResponse.json({ ok: false, message }, { status: 500 });
  }
}
