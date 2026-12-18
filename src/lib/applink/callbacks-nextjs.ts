import { NextRequest, NextResponse } from "next/server";
import { config } from "./applink-config";
import { isDashboardAuthenticated } from "../dashboard-auth";
import {
  maskAddress,
  sendSms,
  sendUssd,
  unregister,
} from "./applink-client";
import {
  endSession,
  getSession,
  sanitiseUssd,
  setSession,
} from "./ussd-session";
import {
  findWorkerProfile,
  getOrCreateWorker,
  logEvent,
  markTripCheckpoint,
  createIncidentReport,
  settleCharge,
  startTransitSeal,
  triggerPanicSOS,
  updateSubscriptionMirror,
  verifyArrivalPin,
} from "../nirapotta-store";
import type {
  ChargingNotificationCallback,
  SmsReceiveCallback,
  SmsReportCallback,
  SubscriptionNotificationCallback,
  UssdReceiveCallback,
} from "./applink-types";

const ACK = { statusCode: "S1000", statusDetail: "Success" } as const;
const ack = () => NextResponse.json(ACK);

const APPLINK_SOURCE_IPS = (process.env.APPLINK_SOURCE_IPS ?? "")
  .split(",")
  .map((value) => value.trim())
  .filter(Boolean);

function isAllowedSource(req: NextRequest): boolean {
  // In mock mode only an authenticated operator can exercise the built-in
  // simulator. Live mode fails closed until AppLink supplies its source IPs.
  if (process.env.APPLINK_MODE === "mock") return isDashboardAuthenticated(req);
  if (APPLINK_SOURCE_IPS.length === 0) return process.env.NODE_ENV !== "production";
  const forwarded = req.headers.get("x-forwarded-for") ?? "";
  const ip = forwarded.split(",")[0]?.trim();
  return Boolean(ip) && APPLINK_SOURCE_IPS.includes(ip);
}

function isOurApp(applicationId: unknown): boolean {
  return applicationId === config.applicationId;
}

function redactSecrets<T extends Record<string, unknown>>(body: T): T {
  if ("password" in body) delete (body as Record<string, unknown>).password;
  return body;
}

const seen = new Set<string>();
function isDuplicate(key: string): boolean {
  if (seen.has(key)) return true;
  seen.add(key);
  setTimeout(() => seen.delete(key), 10 * 60_000).unref?.();
  return false;
}

async function readJson(req: NextRequest): Promise<Record<string, unknown> | null> {
  try {
    const body = await req.json();
    return typeof body === "object" && body !== null
      ? (body as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function enqueue(job: string, payload: unknown): void {
  void Promise.resolve().then(async () => {
    try {
      await handleJob(job, payload);
    } catch (err) {
      console.error("[applink] job failed", { job, err });
    }
  });
}

/* ?? 1. SMS receive (MO) ??????????????????????????????????????????????????? */

export async function smsReceiveHandler(req: NextRequest) {
  if (!isAllowedSource(req)) return ack();

  const body = await readJson(req);
  if (!body || !isOurApp(body.applicationId)) return ack();

  const payload = body as unknown as SmsReceiveCallback;
  if (!payload.requestId || !payload.sourceAddress || typeof payload.message !== "string") return ack();
  if (isDuplicate(`mo:${payload.requestId}`)) return ack();

  console.info("[applink] sms-receive", {
    requestId: payload.requestId,
    from: maskAddress(payload.sourceAddress),
  });

  enqueue("sms.mo", payload);
  return ack();
}

async function handleSmsMo(payload: SmsReceiveCallback): Promise<void> {
  const { sourceAddress, message } = payload;
  const rawText = message.trim();
  const configuredKeyword = (process.env.APPLINK_SMS_KEYWORD ?? "").trim();
  const keyword = configuredKeyword || "NIRAPOTTA";
  const text = rawText.toLowerCase().startsWith(keyword.toLowerCase())
    ? rawText.slice(keyword.length).trim()
    : rawText;
  const registeredWorker = findWorkerProfile(sourceAddress);

  if (/^(stop|unsub|off)\b/i.test(text)) {
    try {
      await unregister(sourceAddress);
    } catch (err) {
      console.warn("[nirapotta] unregister call skipped", err);
    }
    if (registeredWorker) updateSubscriptionMirror(sourceAddress, false);
    return;
  }

  if (!registeredWorker) {
    try {
      await sendSms(sourceAddress, "Nirapotta: This number is not registered. Please contact your employer to enrol before using the safety service.");
    } catch (err) {
      console.warn("[nirapotta] unregistered-number reply skipped", err);
    }
    return;
  }

  if (/^(sos|panic|emergency)\b/i.test(text)) {
    try {
      await triggerPanicSOS(sourceAddress);
      await sendSms(sourceAddress, "[Nirapotta] Your emergency request has been received. Stay in a safe place if possible.");
    } catch (err) {
      console.warn("[nirapotta] SMS SOS handling failed", err);
    }
    return;
  }

  const pickupMatch = text.match(/^PICKUP(?:\s+([A-Z0-9-]{2,20}))?$/i);
  if (pickupMatch) {
    const result = await markTripCheckpoint(sourceAddress, "PICKUP", pickupMatch[1]);
    try { await sendSms(sourceAddress, `[Nirapotta] ${result.message}`); } catch (err) {
      console.warn("[nirapotta] pickup reply SMS skipped", err);
    }
    return;
  }

  if (/^(check|midpoint|checkpoint)$/i.test(text)) {
    const result = await markTripCheckpoint(sourceAddress, "MIDPOINT");
    try { await sendSms(sourceAddress, `[Nirapotta] ${result.message}`); } catch (err) {
      console.warn("[nirapotta] checkpoint reply SMS skipped", err);
    }
    return;
  }

  const reportMatch = text.match(/^REPORT\s+(LIGHT|HARASSMENT|TRANSPORT|ROAD|OTHER)\s*\|\s*([^|]{3,120})\s*\|\s*(.{8,500})$/i);
  if (reportMatch) {
    const typeMap = {
      LIGHT: "POOR_LIGHTING",
      HARASSMENT: "HARASSMENT",
      TRANSPORT: "UNSAFE_TRANSPORT",
      ROAD: "ROAD_OBSTRUCTION",
      OTHER: "OTHER",
    } as const;
    createIncidentReport({
      workerMsisdn: sourceAddress,
      routeLabel: reportMatch[2],
      type: typeMap[reportMatch[1].toUpperCase() as keyof typeof typeMap],
      severity: "MEDIUM",
      description: reportMatch[3],
    });
    try { await sendSms(sourceAddress, "[Nirapotta] Your route-safety report has been recorded. Thank you. Reports are aggregated before route-risk insights are shown."); } catch (err) {
      console.warn("[nirapotta] incident confirmation SMS skipped", err);
    }
    return;
  }

  if (/^(start|seal|ncholo)\b/i.test(text)) {
    const trip = await startTransitSeal(
      sourceAddress,
      "SMS Quick Transit Seal",
      30
    );
    try {
      await sendSms(
        sourceAddress,
        `[Nirapotta] Transit Seal ${trip.id} ACTIVE for 30m. Guardian notified. Reply with your 4-digit PIN upon safe arrival.`
      );
    } catch (err) {
      console.warn("[nirapotta] start reply SMS skipped", err);
    }
    return;
  }

  const pinMatch = text.match(/^(?:safe\s+|pin\s+)?(\d{4})$/i);
  if (pinMatch) {
    const result = await verifyArrivalPin(sourceAddress, pinMatch[1]);
    try {
      await sendSms(sourceAddress, `[Nirapotta] ${result.message}`);
    } catch (err) {
      console.warn("[nirapotta] pin reply SMS skipped", err);
    }
    return;
  }

  try {
    await sendSms(
      sourceAddress,
      "Nirapotta: START begins a 30m journey; PICKUP <vehicle code> confirms boarding; CHECK marks mid-route; Safe PIN closes journey; SOS requests help; REPORT LIGHT | route | details logs a route concern; STOP opts out."
    );
  } catch (err) {
    console.warn("[nirapotta] help SMS skipped", err);
  }
}

/* ?? 2. SMS delivery status report ????????????????????????????????????????? */

const DELIVERY_STATUS: Record<string, string> = {
  DELIVRD: "DELIVERED",
  UNDELIV: "UNDELIVERABLE",
  ACCEPTD: "ACCEPTED",
  REJECTD: "REJECTED",
};

export async function smsReportHandler(req: NextRequest) {
  if (!isAllowedSource(req)) return ack();

  const body = await readJson(req);
  if (!body) return ack();

  const payload = body as unknown as SmsReportCallback;
  if (!payload.requestId || !payload.deliveryStatus) return ack();

  const status = DELIVERY_STATUS[payload.deliveryStatus] ?? payload.deliveryStatus;
  if (isDuplicate(`dlr:${payload.requestId}:${status}`)) return ack();

  enqueue("sms.dlr", { ...payload, deliveryStatus: status });
  return ack();
}

/* ?? 3. USSD receive ??????????????????????????????????????????????????????? */

const CAAS_AVAILABLE = Boolean(config.endpoints.caasOtpGeneration && config.endpoints.caasOtpVerify);
const ROOT_MENU = sanitiseUssd(
  `Nirapotta Safety\n1. Start Journey (30m)\n2. Arrival PIN\n3. ${CAAS_AVAILABLE ? "Escort Pass (BDT 5 · demo/optional)" : "Add-on unavailable"}\n4. Emergency SOS\n5. Pickup / Checkpoint\n0. Exit`
);

const ROUTE_MENU = sanitiseUssd(
  "Select Transit Route:\n1. Factory Gate -> Bus Stand\n2. Hospital -> Main Road\n3. Night Shift Corridor\n0. Back"
);

const CHECKPOINT_MENU = sanitiseUssd(
  "Journey checkpoint:\n1. Confirm pickup\n2. Mid-route check-in\n0. Back"
);

export async function ussdHandler(req: NextRequest) {
  if (!isAllowedSource(req)) return ack();

  const body = await readJson(req);
  if (!body || !isOurApp(body.applicationId)) return ack();

  const payload = body as unknown as UssdReceiveCallback;
  if (!payload.requestId || !payload.sessionId || !payload.sourceAddress) return ack();
  if (isDuplicate(`ussd:${payload.requestId}`)) return ack();

  console.info("[applink] ussd-receive", {
    sessionId: payload.sessionId,
    operation: payload.ussdOperation,
    from: maskAddress(payload.sourceAddress),
  });

  enqueue("ussd.receive", payload);
  return ack();
}

async function handleUssdInput(payload: UssdReceiveCallback): Promise<void> {
  const { sessionId, sourceAddress, message, ussdOperation } = payload;

  if (!findWorkerProfile(sourceAddress)) {
    endSession(sessionId);
    await sendUssd({
      sessionId,
      destinationAddress: sourceAddress,
      operation: "mt-fin",
      message: "This number is not registered. Please contact your employer to enrol with Nirapotta.",
    });
    return;
  }

  if (ussdOperation === "mo-init") {
    setSession(sessionId, { node: "root", sourceAddress });
    await sendUssd({
      sessionId,
      destinationAddress: sourceAddress,
      operation: "mt-cont",
      message: ROOT_MENU,
    });
    return;
  }

  const session = getSession(sessionId);
  if (!session) {
    await sendUssd({
      sessionId,
      destinationAddress: sourceAddress,
      operation: "mt-fin",
      message: "Session expired. Please dial again.",
    });
    return;
  }

  const input = message.trim();

  if (session.node === "root") {
    if (input === "0") {
      endSession(sessionId);
      await sendUssd({
        sessionId,
        destinationAddress: sourceAddress,
        operation: "mt-fin",
        message: "Stay safe. Nirapotta session closed.",
      });
      return;
    }

    if (input === "1") {
      setSession(sessionId, { ...session, node: "select_route" });
      await sendUssd({
        sessionId,
        destinationAddress: sourceAddress,
        operation: "mt-cont",
        message: ROUTE_MENU,
      });
      return;
    }

    if (input === "2") {
      setSession(sessionId, { ...session, node: "enter_pin" });
      await sendUssd({
        sessionId,
        destinationAddress: sourceAddress,
        operation: "mt-cont",
        message: "Enter your 4-digit Safety PIN to confirm arrival (or 0 to exit):",
      });
      return;
    }

    if (input === "3") {
      if (!CAAS_AVAILABLE) {
        endSession(sessionId);
        await sendUssd({ sessionId, destinationAddress: sourceAddress, operation: "mt-fin", message: "This optional add-on is not enabled on this AppLink application." });
        return;
      }
      const worker = getOrCreateWorker(sourceAddress);
      endSession(sessionId);
      await sendUssd({
        sessionId,
        destinationAddress: sourceAddress,
        operation: "mt-fin",
        message: worker.escortPassActive
          ? "Escort Pass ACTIVE (24h priority). Dial back and press 1 before leaving shift."
          : "Escort Pass: BDT 5 for 24h priority guard alert. Activate via HR portal or reply PASS.",
      });
      return;
    }

    if (input === "4") {
      endSession(sessionId);
      try {
        await triggerPanicSOS(sourceAddress);
      } catch (err) {
        console.warn("[nirapotta] USSD SOS alert request failed", err);
      }
      await sendUssd({
        sessionId,
        destinationAddress: sourceAddress,
        operation: "mt-fin",
        message: "Emergency request received. Trusted contacts are being alerted.",
      });
      return;
    }

    if (input === "5") {
      setSession(sessionId, { ...session, node: "checkpoint" });
      await sendUssd({
        sessionId,
        destinationAddress: sourceAddress,
        operation: "mt-cont",
        message: CHECKPOINT_MENU,
      });
      return;
    }

    await sendUssd({
      sessionId,
      destinationAddress: sourceAddress,
      operation: "mt-cont",
      message: sanitiseUssd("Invalid choice.\n" + ROOT_MENU),
    });
    return;
  }

  if (session.node === "select_route") {
    if (input === "0") {
      setSession(sessionId, { ...session, node: "root" });
      await sendUssd({
        sessionId,
        destinationAddress: sourceAddress,
        operation: "mt-cont",
        message: ROOT_MENU,
      });
      return;
    }

    const routes: Record<string, string> = {
      "1": "Factory Gate -> Bus Stand",
      "2": "Hospital -> Main Road",
      "3": "Night Shift Corridor",
    };

    const selectedRoute = routes[input];
    if (!selectedRoute) {
      await sendUssd({
        sessionId,
        destinationAddress: sourceAddress,
        operation: "mt-cont",
        message: sanitiseUssd("Invalid route.\n" + ROUTE_MENU),
      });
      return;
    }

    const trip = await startTransitSeal(sourceAddress, selectedRoute, 30);
    endSession(sessionId);
    await sendUssd({
      sessionId,
      destinationAddress: sourceAddress,
      operation: "mt-fin",
      message: sanitiseUssd(
        `Transit Seal ${trip.id} ACTIVE (30m): ${selectedRoute}. Guardian notified. Dial back with PIN on arrival.`
      ),
    });
    return;
  }

  if (session.node === "enter_pin") {
    if (input === "0") {
      endSession(sessionId);
      await sendUssd({
        sessionId,
        destinationAddress: sourceAddress,
        operation: "mt-fin",
        message: "Check-in cancelled. Your Transit Seal remains active.",
      });
      return;
    }

    const result = await verifyArrivalPin(sourceAddress, input);
    if (result.ok) {
      endSession(sessionId);
      await sendUssd({
        sessionId,
        destinationAddress: sourceAddress,
        operation: "mt-fin",
        message: sanitiseUssd(result.message),
      });
      return;
    }

    await sendUssd({
      sessionId,
      destinationAddress: sourceAddress,
      operation: "mt-cont",
      message: sanitiseUssd(result.message),
    });
    return;
  }

  if (session.node === "checkpoint") {
    if (input === "0") {
      setSession(sessionId, { ...session, node: "root" });
      await sendUssd({ sessionId, destinationAddress: sourceAddress, operation: "mt-cont", message: ROOT_MENU });
      return;
    }
    if (input === "1") {
      const worker = getOrCreateWorker(sourceAddress);
      if (worker.vehicleCode) {
        setSession(sessionId, { ...session, node: "pickup_code" });
        await sendUssd({ sessionId, destinationAddress: sourceAddress, operation: "mt-cont", message: "Enter assigned vehicle code:" });
        return;
      }
      const result = await markTripCheckpoint(sourceAddress, "PICKUP");
      await sendUssd({ sessionId, destinationAddress: sourceAddress, operation: result.ok ? "mt-cont" : "mt-fin", message: sanitiseUssd(result.message + (result.ok ? "\n2. Mid-route check-in\n0. Back" : "")) });
      if (!result.ok) endSession(sessionId);
      return;
    }
    if (input === "2") {
      const result = await markTripCheckpoint(sourceAddress, "MIDPOINT");
      endSession(sessionId);
      await sendUssd({ sessionId, destinationAddress: sourceAddress, operation: "mt-fin", message: sanitiseUssd(result.message) });
      return;
    }
    await sendUssd({ sessionId, destinationAddress: sourceAddress, operation: "mt-cont", message: sanitiseUssd("Invalid option.\n" + CHECKPOINT_MENU) });
    return;
  }

  if (session.node === "pickup_code") {
    if (input === "0") {
      setSession(sessionId, { ...session, node: "checkpoint" });
      await sendUssd({ sessionId, destinationAddress: sourceAddress, operation: "mt-cont", message: CHECKPOINT_MENU });
      return;
    }
    const result = await markTripCheckpoint(sourceAddress, "PICKUP", input);
    if (!result.ok) {
      await sendUssd({ sessionId, destinationAddress: sourceAddress, operation: "mt-cont", message: sanitiseUssd(result.message + "\nEnter code again or 0 to exit.") });
      return;
    }
    setSession(sessionId, { ...session, node: "checkpoint" });
    await sendUssd({ sessionId, destinationAddress: sourceAddress, operation: "mt-cont", message: sanitiseUssd(result.message + "\n2. Mid-route check-in\n0. Back") });
  }
}

/* ?? 4. Subscriber notification ???????????????????????????????????????????? */

export async function subscriptionNotificationHandler(req: NextRequest) {
  if (!isAllowedSource(req)) return ack();

  const raw = await readJson(req);
  if (!raw) return ack();
  const body = redactSecrets(raw);
  if (!isOurApp(body.applicationId)) return ack();

  const payload = body as unknown as SubscriptionNotificationCallback;
  if (!payload.subscriberId || !payload.status) return ack();
  if (isDuplicate(`sub:${payload.subscriberId}:${payload.status}:${payload.timeStamp}`)) {
    return ack();
  }

  enqueue("subscription.notification", payload);
  return ack();
}

/* ?? 5. Charging notification ?????????????????????????????????????????????? */

export async function chargingNotificationHandler(req: NextRequest) {
  if (!isAllowedSource(req)) return ack();

  const body = await readJson(req);
  if (!body) return ack();

  if (!isOurApp(body.applicationId)) return ack();
  const payload = body as unknown as ChargingNotificationCallback;
  const key = payload.externalTrxId ?? payload.internalTrxId;
  if (!key) return ack();
  if (isDuplicate(`charge:${key}:${payload.statusCode}`)) return ack();

  enqueue("charging.notification", payload);
  return ack();
}

/* ?? Job dispatch ?????????????????????????????????????????????????????????? */

async function handleJob(job: string, payload: unknown): Promise<void> {
  switch (job) {
    case "ussd.receive":
      return handleUssdInput(payload as UssdReceiveCallback);

    case "sms.mo":
      return handleSmsMo(payload as SmsReceiveCallback);

    case "sms.dlr": {
      const dlr = payload as SmsReportCallback;
      logEvent(
        "SMS",
        dlr.destinationAddress ?? "tel:8800000000000",
        `SMS Delivery Report (${dlr.requestId}): ${dlr.deliveryStatus}`,
        "INFO"
      );
      return;
    }

    case "subscription.notification": {
      const sub = payload as SubscriptionNotificationCallback;
      const isSubscribed = /^REGISTERED$/i.test(sub.status);
      updateSubscriptionMirror(sub.subscriberId, isSubscribed);
      return;
    }

    case "charging.notification": {
      const chg = payload as ChargingNotificationCallback;
      const balanceDue = Number(chg.balanceDue ?? 1);
      const isSettled = chg.statusCode === "S1000" && balanceDue === 0;
      if (chg.externalTrxId) {
        settleCharge(chg.externalTrxId, isSettled, chg.internalTrxId);
      }
      return;
    }

    default:
      console.warn("[applink] unknown job", { job });
  }
}
