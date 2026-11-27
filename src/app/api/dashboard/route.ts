import { NextRequest, NextResponse } from "next/server";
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
  getOrCreateWorker,
  getStore,
  logEvent,
  resetStore,
  runDeadManSweep,
  settleCharge,
  startTransitSeal,
  updateSubscriptionMirror,
  verifyArrivalPin,
} from "@/lib/nirapotta-store";


export async function GET() {
  await runDeadManSweep();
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
      const { workerMsisdn, ...safeCharge } = charge;
      return { ...safeCharge, maskedMsisdn: maskAddress(workerMsisdn) };
    });

  return NextResponse.json({
    ok: true,
    now: Date.now(),
    workers,
    trips,
    charges,
    events: store.events,
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const action = String(body.action ?? "");
    const msisdn = String(body.msisdn ?? "tel:8801911000001");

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

    if (action === "buy_escort_pass") {
      const otp = String(body.otp ?? "").trim();
      if (!/^\d{4,8}$/.test(otp)) {
        return NextResponse.json({ ok: false, message: "Enter the OTP sent for this charge." }, { status: 400 });
      }

      // Persist a pending ledger row before calling the charging API.
      const record = createPendingCharge(msisdn, "5.00", "Late-Night Escort Pass (24h)");
      const generation = await startCharge({
        subscriberId: msisdn,
        amount: "5.00",
        externalTrxId: record.externalTrxId,
      });

      const correlator = generation.requestCorrelator;
      if (!correlator) {
        return NextResponse.json({
          ok: false,
          pending: true,
          externalTrxId: record.externalTrxId,
          message: `Charge request accepted (${generation.statusCode}), but no request correlator was returned. The ledger remains pending.`,
        }, { status: 202 });
      }
      record.requestCorrelator = correlator;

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
          requestCorrelator: correlator,
          message: charged
            ? "Demo charge verified. The 5 BDT Escort Pass is active in the local mock ledger; no real money was deducted."
            : `Demo charge was not confirmed (${verification.statusCode}).`,
        });
      }

      return NextResponse.json({
        ok: true,
        pending: true,
        externalTrxId: record.externalTrxId,
        requestCorrelator: correlator,
        message: "OTP verification was accepted. The pass will be activated after the Applink charging notification confirms settlement.",
      }, { status: 202 });
    }

    if (action === "toggle_subscription") {
      const worker = getOrCreateWorker(msisdn);
      if (!worker.subscribed) {
        const otp = String(body.otp ?? "").trim();
        if (!/^\d{4,8}$/.test(otp)) {
          return NextResponse.json({ ok: false, message: "Enter the OTP sent to the worker before activating the plan." }, { status: 400 });
        }
        const otpRequest = await requestOtp({ subscriberId: msisdn });
        if (!otpRequest.referenceNo) {
          throw new Error("Applink did not return an OTP reference number; subscription was not activated.");
        }
        const otpVerification = await verifyOtp({
          referenceNo: otpRequest.referenceNo,
          otp,
        });
        if (otpVerification.statusCode !== "S1000") {
          throw new Error(`OTP verification failed (${otpVerification.statusCode}).`);
        }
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
