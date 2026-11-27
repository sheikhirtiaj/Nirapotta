import {
  maskAddress,
  sendSms,
  toTelAddress,
  generateExternalTrxId,
} from "./applink/applink-client";

export type TripStatus =
  | "ACTIVE"
  | "SAFE_ARRIVAL"
  | "DURESS_ALERT"
  | "OVERDUE_ESCALATED"
  | "CANCELLED";

export interface WorkerProfile {
  msisdn: string;
  name: string;
  unit: string;
  shiftWindow: string;
  safePin: string;
  duressPin: string;
  guardianMsisdn: string;
  supervisorMsisdn: string;
  subscribed: boolean;
  escortPassActive: boolean;
}

export interface TransitSession {
  id: string;
  workerMsisdn: string;
  workerName: string;
  unit: string;
  routeLabel: string;
  startedAt: number;
  expiresAt: number;
  status: TripStatus;
  closedAt?: number;
  escalationSent: boolean;
}

export interface ChargeRecord {
  externalTrxId: string;
  requestCorrelator?: string;
  workerMsisdn: string;
  amount: string;
  purpose: string;
  status: "PENDING" | "CHARGED" | "FAILED";
  createdAt: number;
}

export interface SafetyEvent {
  id: string;
  timestamp: number;
  channel: "USSD" | "SMS" | "CAAS" | "SUBSCRIPTION" | "TIMER";
  workerMasked: string;
  summary: string;
  severity: "INFO" | "SUCCESS" | "CRITICAL";
}

interface NirapottaState {
  workers: Map<string, WorkerProfile>;
  trips: Map<string, TransitSession>;
  charges: Map<string, ChargeRecord>;
  events: SafetyEvent[];
}

const globalForNirapotta = globalThis as unknown as {
  __nirapottaState?: NirapottaState;
};

function createInitialState(): NirapottaState {
  const now = Date.now();
  const workers = new Map<string, WorkerProfile>();

  const seedWorkers: WorkerProfile[] = [
    {
      msisdn: "tel:8801911000001",
      name: "Fatema Akter",
      unit: "RMG Line-4 (Gazipur)",
      shiftWindow: "02:00 PM - 10:00 PM",
      safePin: "1234",
      duressPin: "9999",
      guardianMsisdn: "tel:8801911000091",
      supervisorMsisdn: "tel:8801911000099",
      subscribed: true,
      escortPassActive: true,
    },
    {
      msisdn: "tel:8801911000002",
      name: "Nusrat Jahan",
      unit: "Emergency Ward B (Dhaka)",
      shiftWindow: "08:00 PM - 06:00 AM",
      safePin: "2580",
      duressPin: "0000",
      guardianMsisdn: "tel:8801911000092",
      supervisorMsisdn: "tel:8801911000099",
      subscribed: true,
      escortPassActive: false,
    },
    {
      msisdn: "tel:8801911000003",
      name: "Sadia Islam",
      unit: "Packaging Floor-2 (Tongi)",
      shiftWindow: "03:00 PM - 11:00 PM",
      safePin: "4321",
      duressPin: "8888",
      guardianMsisdn: "tel:8801911000093",
      supervisorMsisdn: "tel:8801911000099",
      subscribed: true,
      escortPassActive: true,
    },
  ];

  for (const w of seedWorkers) {
    workers.set(w.msisdn, w);
  }

  const trips = new Map<string, TransitSession>();
  trips.set("TRP-1001", {
    id: "TRP-1001",
    workerMsisdn: "tel:8801911000001",
    workerName: "Fatema Akter",
    unit: "RMG Line-4 (Gazipur)",
    routeLabel: "Gate-3 -> Board Bazar Bus Stand",
    startedAt: now - 12 * 60_000,
    expiresAt: now + 18 * 60_000,
    status: "ACTIVE",
    escalationSent: false,
  });
  trips.set("TRP-1002", {
    id: "TRP-1002",
    workerMsisdn: "tel:8801911000003",
    workerName: "Sadia Islam",
    unit: "Packaging Floor-2 (Tongi)",
    routeLabel: "Mill Gate -> Cherag Ali",
    startedAt: now - 35 * 60_000,
    expiresAt: now - 5 * 60_000,
    status: "SAFE_ARRIVAL",
    closedAt: now - 7 * 60_000,
    escalationSent: false,
  });

  const charges = new Map<string, ChargeRecord>();
  charges.set("TRX-SEED-01", {
    externalTrxId: "TRX-SEED-01",
    requestCorrelator: "CORR-SEED-01",
    workerMsisdn: "tel:8801911000001",
    amount: "5.00",
    purpose: "Late-Night Escort Pass (24h)",
    status: "CHARGED",
    createdAt: now - 40 * 60_000,
  });

  const events: SafetyEvent[] = [
    {
      id: "EVT-1",
      timestamp: now - 12 * 60_000,
      channel: "USSD",
      workerMasked: maskAddress("tel:8801911000001"),
      summary: "1-Step Transit Seal activated: Gate-3 -> Board Bazar (30m)",
      severity: "INFO",
    },
    {
      id: "EVT-2",
      timestamp: now - 7 * 60_000,
      channel: "USSD",
      workerMasked: maskAddress("tel:8801911000003"),
      summary: "Safe PIN verified ? arrival confirmed at Cherag Ali",
      severity: "SUCCESS",
    },
  ];

  return { workers, trips, charges, events };
}

export function getStore(): NirapottaState {
  if (!globalForNirapotta.__nirapottaState) {
    globalForNirapotta.__nirapottaState = createInitialState();
  }
  return globalForNirapotta.__nirapottaState;
}

export function logEvent(
  channel: SafetyEvent["channel"],
  msisdn: string,
  summary: string,
  severity: SafetyEvent["severity"] = "INFO"
): void {
  const store = getStore();
  store.events.unshift({
    id: `EVT-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    timestamp: Date.now(),
    channel,
    workerMasked: maskAddress(msisdn),
    summary,
    severity,
  });
  if (store.events.length > 50) store.events.length = 50;
}

export function getOrCreateWorker(rawMsisdn: string): WorkerProfile {
  const msisdn = toTelAddress(rawMsisdn);
  const store = getStore();
  let worker = store.workers.get(msisdn);
  if (!worker) {
    worker = {
      msisdn,
      name: `Worker ${msisdn.slice(-4)}`,
      unit: "Night Shift Unit",
      shiftWindow: "08:00 PM - 06:00 AM",
      safePin: "1234",
      duressPin: "9999",
      guardianMsisdn: "tel:8801911000091",
      supervisorMsisdn: "tel:8801911000099",
      subscribed: true,
      escortPassActive: false,
    };
    store.workers.set(msisdn, worker);
  }
  return worker;
}

export function getActiveTrip(rawMsisdn: string): TransitSession | undefined {
  const msisdn = toTelAddress(rawMsisdn);
  const store = getStore();
  return Array.from(store.trips.values()).find(
    (t) => t.workerMsisdn === msisdn && t.status === "ACTIVE"
  );
}

export async function startTransitSeal(
  rawMsisdn: string,
  routeLabel = "Shift Exit -> Home Corridor",
  durationMinutes = 30
): Promise<TransitSession> {
  const worker = getOrCreateWorker(rawMsisdn);
  const store = getStore();

  // Close any stale active trip for the same worker
  for (const trip of store.trips.values()) {
    if (trip.workerMsisdn === worker.msisdn && trip.status === "ACTIVE") {
      trip.status = "CANCELLED";
      trip.closedAt = Date.now();
    }
  }

  const now = Date.now();
  const id = `TRP-${Math.floor(1000 + Math.random() * 9000)}`;
  const session: TransitSession = {
    id,
    workerMsisdn: worker.msisdn,
    workerName: worker.name,
    unit: worker.unit,
    routeLabel,
    startedAt: now,
    expiresAt: now + durationMinutes * 60_000,
    status: "ACTIVE",
    escalationSent: false,
  };

  store.trips.set(id, session);
  logEvent(
    "USSD",
    worker.msisdn,
    `Transit Seal started (${routeLabel}, ${durationMinutes}m)`,
    "INFO"
  );

  try {
    await sendSms(
      worker.guardianMsisdn,
      `[Nirapotta] ${worker.name} started transit (${routeLabel}). Expected check-in within ${durationMinutes} min. No GPS tracked.`
    );
  } catch (err) {
    console.warn("[nirapotta] guardian start SMS skipped/failed", err);
  }

  return session;
}

export async function verifyArrivalPin(
  rawMsisdn: string,
  pin: string
): Promise<{ ok: boolean; mode: "SAFE" | "DURESS" | "INVALID"; message: string }> {
  const worker = getOrCreateWorker(rawMsisdn);
  const activeTrip = getActiveTrip(worker.msisdn);
  const cleanPin = pin.trim();

  if (cleanPin === worker.safePin) {
    if (activeTrip) {
      activeTrip.status = "SAFE_ARRIVAL";
      activeTrip.closedAt = Date.now();
    }
    logEvent(
      "USSD",
      worker.msisdn,
      "Safe PIN verified — transit closed safely",
      "SUCCESS"
    );
    try {
      await sendSms(
        worker.guardianMsisdn,
        `[Nirapotta] ${worker.name} checked in SAFE. Transit seal closed.`
      );
    } catch (err) {
      console.warn("[nirapotta] safe SMS failed", err);
    }
    return {
      ok: true,
      mode: "SAFE",
      message: "Check-in confirmed. Safe arrival logged. Stay safe!",
    };
  }

  if (cleanPin === worker.duressPin) {
    if (activeTrip) {
      activeTrip.status = "DURESS_ALERT";
      activeTrip.closedAt = Date.now();
      activeTrip.escalationSent = true;
    }
    logEvent(
      "USSD",
      worker.msisdn,
      "SILENT DURESS PIN triggered — covert alerts dispatched",
      "CRITICAL"
    );
    const alertMsg = `URGENT [Nirapotta SILENT DURESS]: ${worker.name} (${worker.unit}) entered Duress PIN on route "${
      activeTrip?.routeLabel ?? "Night Transit"
    }". Call immediately or dispatch security!`;
    try {
      await sendSms([worker.guardianMsisdn, worker.supervisorMsisdn], alertMsg);
    } catch (err) {
      console.warn("[nirapotta] duress SMS failed", err);
    }
    // Identical calm screen to protect the user from coercion
    return {
      ok: true,
      mode: "DURESS",
      message: "Check-in confirmed. Safe arrival logged. Stay safe!",
    };
  }

  return {
    ok: false,
    mode: "INVALID",
    message: "Invalid PIN. Reply with your 4-digit PIN (or 0 to exit):",
  };
}

export async function runDeadManSweep(): Promise<number> {
  const store = getStore();
  const now = Date.now();
  let escalated = 0;

  for (const trip of store.trips.values()) {
    if (
      trip.status === "ACTIVE" &&
      now > trip.expiresAt &&
      !trip.escalationSent
    ) {
      trip.status = "OVERDUE_ESCALATED";
      trip.escalationSent = true;
      escalated++;

      const worker = getOrCreateWorker(trip.workerMsisdn);
      logEvent(
        "TIMER",
        worker.msisdn,
        `Dead-Man's Switch triggered (${trip.routeLabel}) — overdue check-in`,
        "CRITICAL"
      );

      try {
        await sendSms(
          [worker.guardianMsisdn, worker.supervisorMsisdn],
          `ALERT [Nirapotta Dead-Man Switch]: ${worker.name} (${worker.unit}) missed check-in on "${trip.routeLabel}". Please verify safety immediately.`
        );
      } catch (err) {
        console.warn("[nirapotta] escalation SMS failed", err);
      }
    }
  }

  return escalated;
}

export function createPendingCharge(
  rawMsisdn: string,
  amount = "5.00",
  purpose = "Late-Night Escort Pass (24h)"
): ChargeRecord {
  const msisdn = toTelAddress(rawMsisdn);
  const externalTrxId = generateExternalTrxId();
  const record: ChargeRecord = {
    externalTrxId,
    workerMsisdn: msisdn,
    amount,
    purpose,
    status: "PENDING",
    createdAt: Date.now(),
  };
  getStore().charges.set(externalTrxId, record);
  logEvent("CAAS", msisdn, `Initiated ${amount} BDT charge (${externalTrxId})`, "INFO");
  return record;
}

export function settleCharge(
  externalTrxId: string,
  charged: boolean,
  requestCorrelator?: string
): void {
  const store = getStore();
  const record = store.charges.get(externalTrxId);
  if (!record) return;
  if (requestCorrelator) record.requestCorrelator = requestCorrelator;
  record.status = charged ? "CHARGED" : "FAILED";
  if (charged) {
    const worker = getOrCreateWorker(record.workerMsisdn);
    worker.escortPassActive = true;
    logEvent(
      "CAAS",
      record.workerMsisdn,
      `Settled ${record.amount} BDT Escort Pass (${externalTrxId})`,
      "SUCCESS"
    );
  }
}

export function updateSubscriptionMirror(
  rawMsisdn: string,
  subscribed: boolean
): void {
  const worker = getOrCreateWorker(rawMsisdn);
  worker.subscribed = subscribed;
  logEvent(
    "SUBSCRIPTION",
    worker.msisdn,
    subscribed ? "B2B/Worker Safety Plan ACTIVE" : "Unsubscribed via STOP/API",
    subscribed ? "SUCCESS" : "INFO"
  );
}


/** Reset the in-memory demo ledger to its seeded state. Never expose in production. */
export function resetStore(): void {
  globalForNirapotta.__nirapottaState = createInitialState();
}
