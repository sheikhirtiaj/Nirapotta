import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  randomUUID,
  timingSafeEqual,
} from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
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
  | "SOS_ALERT"
  | "OVERDUE_ESCALATED"
  | "CANCELLED";

export type CheckpointType = "PICKUP" | "MIDPOINT";
export type EscalationType = "SOS" | "DURESS" | "OVERDUE";
export type EscalationStatus = "OPEN" | "ACKNOWLEDGED" | "RESOLVED";
export type IncidentType =
  | "POOR_LIGHTING"
  | "HARASSMENT"
  | "UNSAFE_TRANSPORT"
  | "ROAD_OBSTRUCTION"
  | "OTHER";
export type IncidentSeverity = "LOW" | "MEDIUM" | "HIGH";
export type TimeBucket = "EVENING" | "NIGHT" | "EARLY_MORNING" | "DAYTIME";

export interface WorkerLocation {
  latitude: number;
  longitude: number;
  accuracy: number;
  updatedAt: number;
}

export interface WorkerProfile {
  msisdn: string;
  name: string;
  unit: string;
  shiftWindow: string;
  safePinHash: string;
  duressPinHash: string;
  guardianMsisdn: string;
  supervisorMsisdn: string;
  subscribed: boolean;
  escortPassActive: boolean;
  gpsSharing: boolean;
  shiftPromptEnabled: boolean;
  shiftPromptConsentAt?: number;
  lastShiftPromptDate?: string;
  vehicleCode?: string;
  location?: WorkerLocation;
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
  vehicleCodeSnapshot?: string;
  pickupConfirmedAt?: number;
  midpointConfirmedAt?: number;
}

export interface EscalationCase {
  id: string;
  tripId?: string;
  workerMsisdn: string;
  workerName: string;
  unit: string;
  type: EscalationType;
  status: EscalationStatus;
  reason: string;
  createdAt: number;
  acknowledgedAt?: number;
  acknowledgedBy?: string;
  resolvedAt?: number;
  resolvedBy?: string;
  resolutionNote?: string;
}

export interface IncidentReport {
  id: string;
  workerMsisdn: string;
  routeLabel: string;
  type: IncidentType;
  severity: IncidentSeverity;
  description: string;
  timeBucket: TimeBucket;
  createdAt: number;
}

export interface OtpChallenge {
  referenceNo: string;
  expiresAt: number;
  attempts: number;
}

export interface EmployerSubscription {
  msisdn: string;
  employerName: string;
  subscribed: boolean;
  planName: string;
  pricePerWorkerDay: string;
  updatedAt: number;
}

export interface ChargeRecord {
  externalTrxId: string;
  requestCorrelator?: string;
  workerMsisdn: string;
  amount: string;
  purpose: string;
  status: "PENDING" | "VERIFICATION_PENDING" | "CHARGED" | "FAILED";
  createdAt: number;
}

export interface SafetyEvent {
  id: string;
  timestamp: number;
  channel: "USSD" | "SMS" | "CAAS" | "SUBSCRIPTION" | "TIMER" | "EMPLOYER" | "COMMUNITY";
  workerMasked: string;
  summary: string;
  severity: "INFO" | "SUCCESS" | "CRITICAL";
}

interface NirapottaState {
  workers: Map<string, WorkerProfile>;
  trips: Map<string, TransitSession>;
  charges: Map<string, ChargeRecord>;
  events: SafetyEvent[];
  escalations: Map<string, EscalationCase>;
  incidents: Map<string, IncidentReport>;
  employerSubscriptions: Map<string, EmployerSubscription>;
  otpChallenges: Map<string, OtpChallenge>;
}

const globalForNirapotta = globalThis as unknown as {
  __nirapottaState?: NirapottaState;
  __nirapottaLoaded?: boolean;
};

const DATA_FILE = process.env.NIRAPOTTA_DATA_FILE || join(process.cwd(), ".data", "nirapotta-state.enc");

function dataKey(): Buffer {
  const secret = process.env.NIRAPOTTA_DATA_ENCRYPTION_KEY ||
    (process.env.NODE_ENV === "production" ? "" : "local-only-nirapotta-encryption-key-change-me");
  if (!secret) throw new Error("Set NIRAPOTTA_DATA_ENCRYPTION_KEY before using the persistent Nirapotta store.");
  return createHash("sha256").update(secret).digest();
}

function pinHash(pin: string): string {
  const pepper = process.env.NIRAPOTTA_PIN_PEPPER ||
    process.env.NIRAPOTTA_DATA_ENCRYPTION_KEY ||
    (process.env.NODE_ENV === "production" ? "" : "local-only-nirapotta-pin-pepper-change-me");
  if (!pepper) throw new Error("Set NIRAPOTTA_PIN_PEPPER before verifying worker PINs in production.");
  return createHmac("sha256", pepper).update(pin).digest("hex");
}

function verifyPinHash(pin: string, expectedHash: string): boolean {
  const supplied = Buffer.from(pinHash(pin), "hex");
  const expected = Buffer.from(expectedHash, "hex");
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

function createInitialState(): NirapottaState {
  const now = Date.now();
  const seedDemoData = process.env.NIRAPOTTA_SEED_DEMO_DATA === "true" || process.env.NODE_ENV !== "production";
  const workers = new Map<string, WorkerProfile>();
  const seedWorkers: WorkerProfile[] = seedDemoData ? [
    {
      msisdn: "tel:8801911000001",
      name: "Fatema Akter",
      unit: "RMG Line-4 (Gazipur)",
      shiftWindow: "02:00 PM - 10:00 PM",
      safePinHash: pinHash("1234"),
      duressPinHash: pinHash("9999"),
      guardianMsisdn: "tel:8801911000091",
      supervisorMsisdn: "tel:8801911000099",
      subscribed: true,
      escortPassActive: true,
      gpsSharing: false,
      shiftPromptEnabled: true,
      vehicleCode: "BL-204",
    },
    {
      msisdn: "tel:8801911000002",
      name: "Nusrat Jahan",
      unit: "Emergency Ward B (Dhaka)",
      shiftWindow: "08:00 PM - 06:00 AM",
      safePinHash: pinHash("2580"),
      duressPinHash: pinHash("0000"),
      guardianMsisdn: "tel:8801911000092",
      supervisorMsisdn: "tel:8801911000099",
      subscribed: true,
      escortPassActive: false,
      gpsSharing: false,
      shiftPromptEnabled: true,
      vehicleCode: "HN-118",
    },
    {
      msisdn: "tel:8801911000003",
      name: "Sadia Islam",
      unit: "Packaging Floor-2 (Tongi)",
      shiftWindow: "03:00 PM - 11:00 PM",
      safePinHash: pinHash("4321"),
      duressPinHash: pinHash("8888"),
      guardianMsisdn: "tel:8801911000093",
      supervisorMsisdn: "tel:8801911000099",
      subscribed: true,
      escortPassActive: true,
      gpsSharing: false,
      shiftPromptEnabled: true,
      vehicleCode: "BL-317",
    },
  ] : [];
  for (const worker of seedWorkers) workers.set(worker.msisdn, worker);

  const trips = new Map<string, TransitSession>();
  if (seedDemoData) trips.set("TRP-1001", {
    id: "TRP-1001",
    workerMsisdn: "tel:8801911000001",
    workerName: "Fatema Akter",
    unit: "RMG Line-4 (Gazipur)",
    routeLabel: "Gate-3 -> Board Bazar Bus Stand",
    startedAt: now - 12 * 60_000,
    expiresAt: now + 18 * 60_000,
    status: "ACTIVE",
    escalationSent: false,
    vehicleCodeSnapshot: "BL-204",
  });
  if (seedDemoData) trips.set("TRP-1002", {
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
    vehicleCodeSnapshot: "BL-317",
    pickupConfirmedAt: now - 30 * 60_000,
    midpointConfirmedAt: now - 18 * 60_000,
  });

  const charges = new Map<string, ChargeRecord>();
  if (seedDemoData) charges.set("TRX-SEED-01", {
    externalTrxId: "TRX-SEED-01",
    requestCorrelator: "CORR-SEED-01",
    workerMsisdn: "tel:8801911000001",
    amount: "5.00",
    purpose: "Late-Night Escort Pass (24h)",
    status: "CHARGED",
    createdAt: now - 40 * 60_000,
  });

  const employerSubscriptions = new Map<string, EmployerSubscription>();
  if (seedDemoData) employerSubscriptions.set("tel:8801911000099", {
    msisdn: "tel:8801911000099",
    employerName: "Gazipur Demo Factory",
    subscribed: false,
    planName: "Factory Duty-of-Care Plan",
    pricePerWorkerDay: "1.00",
    updatedAt: now,
  });

  const events: SafetyEvent[] = seedDemoData ? [
    {
      id: "EVT-1",
      timestamp: now - 12 * 60_000,
      channel: "USSD",
      workerMasked: maskAddress("tel:8801911000001"),
      summary: "Transit Seal activated: Gate-3 -> Board Bazar (30m)",
      severity: "INFO",
    },
    {
      id: "EVT-2",
      timestamp: now - 7 * 60_000,
      channel: "USSD",
      workerMasked: maskAddress("tel:8801911000003"),
      summary: "Safe PIN verified; arrival confirmed at Cherag Ali",
      severity: "SUCCESS",
    },
  ] : [];

  return {
    workers,
    trips,
    charges,
    events,
    escalations: new Map(),
    incidents: new Map(),
    employerSubscriptions,
    otpChallenges: new Map(),
  };
}

function serialiseState(state: NirapottaState): string {
  return JSON.stringify({
    workers: [...state.workers.entries()],
    trips: [...state.trips.entries()],
    charges: [...state.charges.entries()],
    events: state.events,
    escalations: [...state.escalations.entries()],
    incidents: [...state.incidents.entries()],
    employerSubscriptions: [...state.employerSubscriptions.entries()],
    otpChallenges: [...state.otpChallenges.entries()],
  });
}

function hydrateState(raw: string): NirapottaState {
  const parsed = JSON.parse(raw) as Partial<{
    workers: [string, WorkerProfile][];
    trips: [string, TransitSession][];
    charges: [string, ChargeRecord][];
    events: SafetyEvent[];
    escalations: [string, EscalationCase][];
    incidents: [string, IncidentReport][];
    employerSubscriptions: [string, EmployerSubscription][];
    otpChallenges: [string, OtpChallenge][];
  }>;
  if (!Array.isArray(parsed.workers) || !Array.isArray(parsed.trips)) {
    throw new Error("The saved Nirapotta data file has an invalid structure.");
  }
  return {
    workers: new Map(parsed.workers),
    trips: new Map(parsed.trips),
    charges: new Map(parsed.charges ?? []),
    events: Array.isArray(parsed.events) ? parsed.events : [],
    escalations: new Map(parsed.escalations ?? []),
    incidents: new Map(parsed.incidents ?? []),
    employerSubscriptions: new Map(parsed.employerSubscriptions ?? []),
    otpChallenges: new Map(parsed.otpChallenges ?? []),
  };
}

export function persistStore(): void {
  const state = globalForNirapotta.__nirapottaState;
  if (!state) return;
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", dataKey(), iv);
  const encrypted = Buffer.concat([cipher.update(serialiseState(state), "utf8"), cipher.final()]);
  const payload = ["NIRA1", iv.toString("base64"), cipher.getAuthTag().toString("base64"), encrypted.toString("base64")].join(".");
  mkdirSync(dirname(DATA_FILE), { recursive: true });
  const temporary = `${DATA_FILE}.${process.pid}.tmp`;
  writeFileSync(temporary, payload, { mode: 0o600 });
  renameSync(temporary, DATA_FILE);
}

function loadPersistedState(): NirapottaState | null {
  if (!existsSync(DATA_FILE)) return null;
  try {
    const [version, ivText, tagText, cipherText] = readFileSync(DATA_FILE, "utf8").trim().split(".");
    if (version !== "NIRA1" || !ivText || !tagText || !cipherText) {
      throw new Error("Unrecognised encrypted data-file format.");
    }
    const decipher = createDecipheriv("aes-256-gcm", dataKey(), Buffer.from(ivText, "base64"));
    decipher.setAuthTag(Buffer.from(tagText, "base64"));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(cipherText, "base64")),
      decipher.final(),
    ]).toString("utf8");
    return hydrateState(decrypted);
  } catch (error) {
    console.error("[nirapotta] persistent state could not be loaded", error);
    throw new Error("Nirapotta's encrypted local data could not be opened. Check NIRAPOTTA_DATA_ENCRYPTION_KEY; the original file has been preserved.");
  }
}

export function getStore(): NirapottaState {
  if (!globalForNirapotta.__nirapottaLoaded) {
    const persisted = loadPersistedState();
    globalForNirapotta.__nirapottaState = persisted ?? createInitialState();
    globalForNirapotta.__nirapottaLoaded = true;
    if (!persisted) persistStore();
  }
  return globalForNirapotta.__nirapottaState!;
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
  if (store.events.length > 100) store.events.length = 100;
  persistStore();
}

export function findWorkerProfile(rawMsisdn: string): WorkerProfile | undefined {
  try {
    return getStore().workers.get(toTelAddress(rawMsisdn));
  } catch {
    return undefined;
  }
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
      safePinHash: pinHash("1234"),
      duressPinHash: pinHash("9999"),
      guardianMsisdn: "tel:8801911000091",
      supervisorMsisdn: "tel:8801911000099",
      subscribed: false,
      escortPassActive: false,
      gpsSharing: false,
      shiftPromptEnabled: false,
    };
    store.workers.set(msisdn, worker);
    persistStore();
  }
  return worker;
}

export interface WorkerProfileInput {
  msisdn: string;
  name: string;
  unit: string;
  shiftWindow: string;
  guardianMsisdn: string;
  supervisorMsisdn: string;
  safePin?: string;
  duressPin?: string;
  vehicleCode?: string;
  shiftPromptEnabled?: boolean;
}

function normaliseBangladeshMobile(raw: string): string {
  const address = toTelAddress(raw);
  if (!/^tel:8801[3-9]\d{8}$/.test(address)) {
    throw new Error("Enter a valid Bangladesh mobile number (01XXXXXXXXX or +8801XXXXXXXXX).");
  }
  return address;
}

export function upsertWorkerProfile(input: WorkerProfileInput): WorkerProfile {
  const msisdn = normaliseBangladeshMobile(input.msisdn);
  const store = getStore();
  const existing = store.workers.get(msisdn);
  const guardian = input.guardianMsisdn.trim() ? normaliseBangladeshMobile(input.guardianMsisdn) : existing?.guardianMsisdn;
  const supervisor = input.supervisorMsisdn.trim() ? normaliseBangladeshMobile(input.supervisorMsisdn) : existing?.supervisorMsisdn;
  if (!guardian || !supervisor) throw new Error("Guardian and supervisor phone numbers are required for a new worker.");

  const safePin = input.safePin?.trim();
  const duressPin = input.duressPin?.trim();
  const safePinHash = safePin ? pinHash(safePin) : existing?.safePinHash;
  const duressPinHash = duressPin ? pinHash(duressPin) : existing?.duressPinHash;
  if (!safePinHash || !duressPinHash || (safePin && !/^\d{4}$/.test(safePin)) || (duressPin && !/^\d{4}$/.test(duressPin))) {
    throw new Error("A new worker needs separate 4-digit Safe and Duress PINs.");
  }
  if (safePin && duressPin && safePin === duressPin) throw new Error("Safe PIN and Duress PIN must be different.");

  const worker: WorkerProfile = {
    ...(existing ?? {
      msisdn,
      subscribed: false,
      escortPassActive: false,
      gpsSharing: false,
      shiftPromptEnabled: false,
    }),
    msisdn,
    name: input.name.trim().slice(0, 80),
    unit: input.unit.trim().slice(0, 100),
    shiftWindow: input.shiftWindow.trim().slice(0, 60),
    guardianMsisdn: guardian,
    supervisorMsisdn: supervisor,
    safePinHash,
    duressPinHash,
    vehicleCode: input.vehicleCode?.trim().toUpperCase().slice(0, 20) || existing?.vehicleCode,
    shiftPromptEnabled: input.shiftPromptEnabled ?? existing?.shiftPromptEnabled ?? false,
    shiftPromptConsentAt: input.shiftPromptEnabled
      ? (existing?.shiftPromptConsentAt ?? Date.now())
      : input.shiftPromptEnabled === false ? undefined : existing?.shiftPromptConsentAt,
  };
  if (!worker.name || !worker.unit || !worker.shiftWindow) {
    throw new Error("Worker name, workplace/unit and shift window are required.");
  }
  if (!parseShiftWindow(worker.shiftWindow)) {
    throw new Error("Use a shift window such as 08:00 PM - 06:00 AM so the automatic shift-end prompt can be scheduled.");
  }
  store.workers.set(msisdn, worker);
  logEvent("EMPLOYER", msisdn, existing ? "Worker profile / trusted contacts updated" : "Worker registered in Nirapotta", "SUCCESS");
  persistStore();
  return worker;
}

export function setShiftPromptEnabled(rawMsisdn: string, enabled: boolean): void {
  const worker = getOrCreateWorker(rawMsisdn);
  worker.shiftPromptEnabled = enabled;
  worker.shiftPromptConsentAt = enabled ? Date.now() : undefined;
  if (!enabled) worker.lastShiftPromptDate = undefined;
  logEvent("EMPLOYER", worker.msisdn, enabled ? "Worker shift-end SMS prompt enabled (consent recorded by employer)" : "Worker shift-end SMS prompt disabled", "INFO");
  persistStore();
}

export function setGpsSharing(rawMsisdn: string, enabled: boolean): void {
  const worker = getOrCreateWorker(rawMsisdn);
  worker.gpsSharing = enabled;
  if (!enabled) worker.location = undefined;
  logEvent("SMS", worker.msisdn, enabled ? "Worker explicitly enabled GPS location sharing" : "Worker stopped GPS location sharing", "INFO");
  persistStore();
}

/**
 * Remove an old coordinate from the live map without silently revoking the
 * worker's GPS consent. A returning device can publish a fresh fix immediately.
 */
export function clearStaleGpsLocations(maxAgeMs = 120_000): number {
  const store = getStore();
  const now = Date.now();
  let cleared = 0;
  for (const worker of store.workers.values()) {
    if (worker.gpsSharing && worker.location && now - worker.location.updatedAt > maxAgeMs) {
      worker.location = undefined;
      logEvent("SMS", worker.msisdn, "Last GPS coordinate expired after updates stopped; sharing consent remains active", "INFO");
      cleared += 1;
    }
  }
  if (cleared) persistStore();
  return cleared;
}

export function updateWorkerLocation(
  rawMsisdn: string,
  latitude: number,
  longitude: number,
  accuracy: number
): WorkerLocation {
  const worker = getOrCreateWorker(rawMsisdn);
  if (!worker.gpsSharing) throw new Error("Location sharing is not enabled for this worker.");
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
    throw new Error("Invalid GPS coordinates.");
  }
  const location: WorkerLocation = {
    latitude,
    longitude,
    accuracy: Number.isFinite(accuracy) ? Math.max(0, Math.min(100000, accuracy)) : 0,
    updatedAt: Date.now(),
  };
  worker.location = location;
  persistStore();
  return location;
}

function createEscalationCase(
  worker: WorkerProfile,
  type: EscalationType,
  reason: string,
  trip?: TransitSession
): EscalationCase {
  const store = getStore();
  const existing = [...store.escalations.values()].find(
    (item) => item.tripId === trip?.id && item.type === type && item.status !== "RESOLVED"
  );
  if (existing) return existing;
  const escalation: EscalationCase = {
    id: `ESC-${randomUUID().slice(0, 8).toUpperCase()}`,
    tripId: trip?.id,
    workerMsisdn: worker.msisdn,
    workerName: worker.name,
    unit: worker.unit,
    type,
    status: "OPEN",
    reason,
    createdAt: Date.now(),
  };
  store.escalations.set(escalation.id, escalation);
  return escalation;
}

export async function triggerPanicSOS(rawMsisdn: string): Promise<void> {
  const worker = getOrCreateWorker(rawMsisdn);
  const activeTrip = getActiveTrip(worker.msisdn);
  if (activeTrip) activeTrip.status = "SOS_ALERT";
  createEscalationCase(worker, "SOS", "Worker activated an emergency SOS request.", activeTrip);
  logEvent("SMS", worker.msisdn, `PANIC SOS activated by ${worker.name}; guardian and supervisor alerts requested`, "CRITICAL");
  persistStore();
  const message = `URGENT [Nirapotta PANIC SOS]: ${worker.name} (${worker.unit}) requested immediate assistance. Please contact the worker and dispatch appropriate help.`;
  await sendSms([worker.guardianMsisdn, worker.supervisorMsisdn], message);
}

export function getActiveTrip(rawMsisdn: string): TransitSession | undefined {
  const msisdn = toTelAddress(rawMsisdn);
  const store = getStore();
  return Array.from(store.trips.values()).find(
    (trip) => trip.workerMsisdn === msisdn &&
      (trip.status === "ACTIVE" || trip.status === "SOS_ALERT" || trip.status === "OVERDUE_ESCALATED")
  );
}

export async function startTransitSeal(
  rawMsisdn: string,
  routeLabel = "Shift Exit -> Home Corridor",
  durationMinutes = 30
): Promise<TransitSession> {
  const worker = getOrCreateWorker(rawMsisdn);
  const store = getStore();
  for (const trip of store.trips.values()) {
    if (trip.workerMsisdn === worker.msisdn && (trip.status === "ACTIVE" || trip.status === "SOS_ALERT" || trip.status === "OVERDUE_ESCALATED")) {
      trip.status = "CANCELLED";
      trip.closedAt = Date.now();
    }
  }
  const now = Date.now();
  const id = `TRP-${randomUUID().slice(0, 8).toUpperCase()}`;
  const session: TransitSession = {
    id,
    workerMsisdn: worker.msisdn,
    workerName: worker.name,
    unit: worker.unit,
    routeLabel: routeLabel.slice(0, 120),
    startedAt: now,
    expiresAt: now + durationMinutes * 60_000,
    status: "ACTIVE",
    escalationSent: false,
    vehicleCodeSnapshot: worker.vehicleCode,
  };
  store.trips.set(id, session);
  logEvent("USSD", worker.msisdn, `Transit Seal started (${session.routeLabel}, ${durationMinutes}m)`, "INFO");
  persistStore();
  try {
    await sendSms(
      [worker.guardianMsisdn, worker.supervisorMsisdn],
      `[Nirapotta] ${worker.name} started a safety journey (${session.routeLabel}). Confirm pickup and check in within ${durationMinutes} min. GPS is shared only with consent.`
    );
  } catch (error) {
    console.warn("[nirapotta] journey start SMS skipped/failed", error);
  }
  return session;
}

export async function markTripCheckpoint(
  rawMsisdn: string,
  checkpoint: CheckpointType,
  suppliedVehicleCode?: string
): Promise<{ ok: boolean; message: string }> {
  const worker = getOrCreateWorker(rawMsisdn);
  const trip = getActiveTrip(worker.msisdn);
  if (!trip || trip.status !== "ACTIVE") {
    return { ok: false, message: "No active safety journey is available for this checkpoint." };
  }
  const now = Date.now();
  if (checkpoint === "PICKUP") {
    if (trip.pickupConfirmedAt) return { ok: true, message: "Pickup was already confirmed for this journey." };
    const expectedCode = trip.vehicleCodeSnapshot?.trim().toUpperCase();
    const actualCode = suppliedVehicleCode?.trim().toUpperCase();
    if (expectedCode && actualCode !== expectedCode) {
      logEvent("SMS", worker.msisdn, "Pickup confirmation rejected: vehicle code did not match assigned vehicle", "CRITICAL");
      return { ok: false, message: "Vehicle code did not match the assigned vehicle. Do not board; contact your supervisor." };
    }
    trip.pickupConfirmedAt = now;
    logEvent("SMS", worker.msisdn, `Pickup confirmed for ${trip.id}${expectedCode ? " with assigned vehicle code" : ""}`, "SUCCESS");
  } else {
    if (!trip.pickupConfirmedAt) return { ok: false, message: "Confirm your pickup before recording the mid-route checkpoint." };
    if (trip.midpointConfirmedAt) return { ok: true, message: "Mid-route checkpoint was already confirmed." };
    trip.midpointConfirmedAt = now;
    logEvent("SMS", worker.msisdn, `Mid-route checkpoint confirmed for ${trip.id}`, "SUCCESS");
  }
  persistStore();
  try {
    const label = checkpoint === "PICKUP" ? "pickup" : "mid-route checkpoint";
    await sendSms(
      [worker.guardianMsisdn, worker.supervisorMsisdn],
      `[Nirapotta] ${worker.name} confirmed ${label} on ${trip.routeLabel}. Journey ID: ${trip.id}.`
    );
  } catch (error) {
    console.warn("[nirapotta] checkpoint SMS skipped/failed", error);
  }
  return {
    ok: true,
    message: checkpoint === "PICKUP" ? "Pickup confirmed. Continue your journey safely." : "Mid-route checkpoint confirmed. Continue to your destination.",
  };
}

export async function verifyArrivalPin(
  rawMsisdn: string,
  pin: string
): Promise<{ ok: boolean; mode: "SAFE" | "DURESS" | "INVALID"; message: string }> {
  const worker = getOrCreateWorker(rawMsisdn);
  const activeTrip = getActiveTrip(worker.msisdn);
  const cleanPin = pin.trim();

  if (verifyPinHash(cleanPin, worker.safePinHash)) {
    if (activeTrip) {
      activeTrip.status = "SAFE_ARRIVAL";
      activeTrip.closedAt = Date.now();
    }
    logEvent("USSD", worker.msisdn, "Safe PIN verified; transit closed safely", "SUCCESS");
    persistStore();
    try {
      await sendSms(
        [worker.guardianMsisdn, worker.supervisorMsisdn],
        `[Nirapotta] ${worker.name} checked in SAFE. Safety journey closed.`
      );
    } catch (error) {
      console.warn("[nirapotta] safe-arrival SMS failed", error);
    }
    return { ok: true, mode: "SAFE", message: "Check-in confirmed. Safe arrival logged. Stay safe!" };
  }

  if (verifyPinHash(cleanPin, worker.duressPinHash)) {
    if (activeTrip) {
      activeTrip.status = "DURESS_ALERT";
      activeTrip.closedAt = Date.now();
      activeTrip.escalationSent = true;
    }
    createEscalationCase(worker, "DURESS", "Silent Duress PIN was entered during a safety journey.", activeTrip);
    logEvent("USSD", worker.msisdn, "SILENT DURESS PIN triggered; covert alerts dispatched", "CRITICAL");
    persistStore();
    const alertMsg = `URGENT [Nirapotta SILENT DURESS]: ${worker.name} (${worker.unit}) entered the Duress PIN on route "${activeTrip?.routeLabel ?? "Night Transit"}". Contact the worker discreetly and follow the factory response protocol.`;
    try {
      await sendSms([worker.guardianMsisdn, worker.supervisorMsisdn], alertMsg);
    } catch (error) {
      console.warn("[nirapotta] duress SMS failed", error);
    }
    return { ok: true, mode: "DURESS", message: "Check-in confirmed. Safe arrival logged. Stay safe!" };
  }

  return { ok: false, mode: "INVALID", message: "Invalid PIN. Reply with your 4-digit PIN (or 0 to exit):" };
}

export async function runDeadManSweep(): Promise<number> {
  const store = getStore();
  const now = Date.now();
  let escalated = 0;
  for (const trip of store.trips.values()) {
    if (trip.status !== "ACTIVE" || now <= trip.expiresAt || trip.escalationSent) continue;
    trip.status = "OVERDUE_ESCALATED";
    trip.escalationSent = true;
    escalated += 1;
    const worker = getOrCreateWorker(trip.workerMsisdn);
    createEscalationCase(worker, "OVERDUE", `Missed expected check-in for route ${trip.routeLabel}.`, trip);
    logEvent("TIMER", worker.msisdn, `Dead-Man's Switch triggered (${trip.routeLabel}); supervisor response required`, "CRITICAL");
    try {
      await sendSms(
        [worker.guardianMsisdn, worker.supervisorMsisdn],
        `ALERT [Nirapotta Dead-Man Switch]: ${worker.name} (${worker.unit}) missed check-in on "${trip.routeLabel}". Please contact the worker and verify safety immediately.`
      );
    } catch (error) {
      console.warn("[nirapotta] escalation SMS failed", error);
    }
  }
  if (escalated) persistStore();
  return escalated;
}

function localDhakaParts(timestamp: number) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Dhaka",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(timestamp));
  const value = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? 0);
  return { year: value("year"), month: value("month"), day: value("day"), hour: value("hour"), minute: value("minute") };
}

function dateKey(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function parseShiftWindow(value: string): { start: number; end: number } | null {
  const match = value.match(/(\d{1,2}):(\d{2})\s*(AM|PM)\s*[-–]\s*(\d{1,2}):(\d{2})\s*(AM|PM)/i);
  if (!match) return null;
  const toMinutes = (hourText: string, minuteText: string, period: string) => {
    let hour = Number(hourText) % 12;
    if (period.toUpperCase() === "PM") hour += 12;
    return hour * 60 + Number(minuteText);
  };
  const startHour = Number(match[1]);
  const endHour = Number(match[4]);
  const start = toMinutes(match[1], match[2], match[3]);
  const end = toMinutes(match[4], match[5], match[6]);
  if (startHour < 1 || startHour > 12 || endHour < 1 || endHour > 12 || Number(match[2]) > 59 || Number(match[5]) > 59 || start === end) return null;
  return { start, end };
}

function timestampAtDhakaMinute(year: number, month: number, day: number, minuteOfDay: number): number {
  const dateOffset = Math.floor(minuteOfDay / 1440);
  const minute = ((minuteOfDay % 1440) + 1440) % 1440;
  const date = new Date(Date.UTC(year, month - 1, day + dateOffset));
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), Math.floor(minute / 60), minute % 60) - 6 * 60 * 60 * 1000;
}

/** Sends one opt-in prompt per worker per scheduled shift, using Bangladesh local time. */
export async function runShiftEndPromptSweep(now = Date.now()): Promise<number> {
  const store = getStore();
  const local = localDhakaParts(now);
  let sent = 0;
  for (const worker of store.workers.values()) {
    if (!worker.shiftPromptEnabled) continue;
    const shift = parseShiftWindow(worker.shiftWindow);
    if (!shift) continue;
    for (const dayOffset of [0, -1]) {
      const shiftStartDate = new Date(Date.UTC(local.year, local.month - 1, local.day + dayOffset));
      const startKey = dateKey(shiftStartDate.getUTCFullYear(), shiftStartDate.getUTCMonth() + 1, shiftStartDate.getUTCDate());
      const endMinute = shift.end <= shift.start ? shift.end + 1440 : shift.end;
      const endAt = timestampAtDhakaMinute(local.year, local.month, local.day + dayOffset, endMinute);
      if (now < endAt || now > endAt + 60 * 60_000 || worker.lastShiftPromptDate === startKey) continue;
      try {
        await sendSms(
          worker.msisdn,
          `[Nirapotta] Your scheduled shift has ended. If you are starting your journey home, reply START. If already home, reply with your 4-digit Safe PIN. For urgent help, reply SOS. No GPS or mobile data is required.`
        );
        worker.lastShiftPromptDate = startKey;
        logEvent("TIMER", worker.msisdn, `Shift-end safety prompt sent for shift starting ${startKey}`, "INFO");
        sent += 1;
      } catch (error) {
        console.warn("[nirapotta] shift-end prompt could not be sent; it will retry on the next sweep", error);
      }
    }
  }
  if (sent) persistStore();
  return sent;
}

export function acknowledgeEscalation(
  escalationId: string,
  acknowledgedBy = "Factory safety supervisor"
): EscalationCase {
  const escalation = getStore().escalations.get(escalationId);
  if (!escalation) throw new Error("Escalation case was not found.");
  if (escalation.status === "RESOLVED") throw new Error("This escalation is already resolved.");
  if (escalation.status === "OPEN") {
    escalation.status = "ACKNOWLEDGED";
    escalation.acknowledgedAt = Date.now();
    escalation.acknowledgedBy = acknowledgedBy.trim().slice(0, 80) || "Factory safety supervisor";
    logEvent("EMPLOYER", escalation.workerMsisdn, `Supervisor acknowledged escalation ${escalation.id}`, "INFO");
  }
  persistStore();
  return escalation;
}

export function resolveEscalation(
  escalationId: string,
  resolutionNote: string,
  resolvedBy = "Factory safety supervisor"
): EscalationCase {
  const escalation = getStore().escalations.get(escalationId);
  if (!escalation) throw new Error("Escalation case was not found.");
  if (escalation.status === "RESOLVED") throw new Error("This escalation is already resolved.");
  const note = resolutionNote.trim().slice(0, 500);
  if (note.length < 5) throw new Error("Enter a short resolution note (at least 5 characters).");
  escalation.status = "RESOLVED";
  escalation.resolvedAt = Date.now();
  escalation.resolvedBy = resolvedBy.trim().slice(0, 80) || "Factory safety supervisor";
  escalation.resolutionNote = note;
  logEvent("EMPLOYER", escalation.workerMsisdn, `Escalation ${escalation.id} resolved: ${note}`, "SUCCESS");
  persistStore();
  return escalation;
}

function timeBucketFor(timestamp: number): TimeBucket {
  const hour = localDhakaParts(timestamp).hour;
  if (hour >= 17 && hour < 21) return "EVENING";
  if (hour >= 21 || hour < 2) return "NIGHT";
  if (hour >= 2 && hour < 7) return "EARLY_MORNING";
  return "DAYTIME";
}

export function createIncidentReport(input: {
  workerMsisdn: string;
  routeLabel: string;
  type: IncidentType;
  severity: IncidentSeverity;
  description: string;
}): IncidentReport {
  const worker = getOrCreateWorker(input.workerMsisdn);
  const routeLabel = input.routeLabel.trim().slice(0, 120);
  const description = input.description.trim().slice(0, 500);
  const validTypes: IncidentType[] = ["POOR_LIGHTING", "HARASSMENT", "UNSAFE_TRANSPORT", "ROAD_OBSTRUCTION", "OTHER"];
  const validSeverity: IncidentSeverity[] = ["LOW", "MEDIUM", "HIGH"];
  if (!routeLabel || !validTypes.includes(input.type) || !validSeverity.includes(input.severity)) {
    throw new Error("Choose a route, incident type and severity.");
  }
  if (description.length < 8) throw new Error("Add a short description (at least 8 characters).");
  const report: IncidentReport = {
    id: `INC-${randomUUID().slice(0, 8).toUpperCase()}`,
    workerMsisdn: worker.msisdn,
    routeLabel,
    type: input.type,
    severity: input.severity,
    description,
    timeBucket: timeBucketFor(Date.now()),
    createdAt: Date.now(),
  };
  getStore().incidents.set(report.id, report);
  logEvent("COMMUNITY", worker.msisdn, `Worker submitted a ${input.severity.toLowerCase()} ${input.type.toLowerCase().replaceAll("_", " ")} report for ${routeLabel}`, "INFO");
  persistStore();
  return report;
}

export function getRouteRiskMatrix() {
  const store = getStore();
  const cells = new Map<string, IncidentReport[]>();
  for (const incident of store.incidents.values()) {
    const key = `${incident.routeLabel}::${incident.timeBucket}`;
    const group = cells.get(key) ?? [];
    group.push(incident);
    cells.set(key, group);
  }
  return [...cells.entries()].map(([key, reports]) => {
    const [routeLabel, timeBucket] = key.split("::");
    const high = reports.filter((report) => report.severity === "HIGH").length;
    const medium = reports.filter((report) => report.severity === "MEDIUM").length;
    const weightedScore = high * 3 + medium * 2 + reports.filter((report) => report.severity === "LOW").length;
    const privacySafe = reports.length >= 3;
    return {
      routeLabel,
      timeBucket: timeBucket as TimeBucket,
      reportCount: privacySafe ? reports.length : null,
      displayCount: privacySafe ? String(reports.length) : "<3",
      riskBand: !privacySafe ? "INSUFFICIENT" : weightedScore >= 9 ? "HIGH" : weightedScore >= 5 ? "MODERATE" : "LOW",
    };
  }).sort((a, b) => a.routeLabel.localeCompare(b.routeLabel) || a.timeBucket.localeCompare(b.timeBucket));
}

export function upsertEmployerSubscription(input: {
  msisdn: string;
  employerName: string;
  subscribed: boolean;
}): EmployerSubscription {
  const msisdn = normaliseBangladeshMobile(input.msisdn);
  const name = input.employerName.trim().slice(0, 100);
  if (!name) throw new Error("Employer / factory name is required.");
  const store = getStore();
  const existing = store.employerSubscriptions.get(msisdn);
  const record: EmployerSubscription = {
    msisdn,
    employerName: name,
    subscribed: input.subscribed,
    planName: "Factory Duty-of-Care Plan",
    pricePerWorkerDay: "1.00",
    updatedAt: Date.now(),
  };
  store.employerSubscriptions.set(msisdn, record);
  logEvent("SUBSCRIPTION", msisdn, `${name} employer subscription ${record.subscribed ? "activated" : "cancelled"}`, record.subscribed ? "SUCCESS" : "INFO");
  persistStore();
  return record;
}

export function storeOtpChallenge(rawMsisdn: string, referenceNo: string, ttlMs = 5 * 60_000): void {
  const msisdn = toTelAddress(rawMsisdn);
  if (!referenceNo.trim()) throw new Error("Applink did not return an OTP reference number.");
  getStore().otpChallenges.set(msisdn, { referenceNo, expiresAt: Date.now() + ttlMs, attempts: 0 });
  persistStore();
}

export function getOtpChallenge(rawMsisdn: string): OtpChallenge | undefined {
  const msisdn = toTelAddress(rawMsisdn);
  const challenge = getStore().otpChallenges.get(msisdn);
  if (challenge && Date.now() > challenge.expiresAt) {
    getStore().otpChallenges.delete(msisdn);
    persistStore();
    return undefined;
  }
  return challenge;
}

export function recordOtpAttempt(rawMsisdn: string): number {
  const challenge = getOtpChallenge(rawMsisdn);
  if (!challenge) return 0;
  challenge.attempts += 1;
  persistStore();
  return challenge.attempts;
}

export function clearOtpChallenge(rawMsisdn: string): void {
  getStore().otpChallenges.delete(toTelAddress(rawMsisdn));
  persistStore();
}

export function getLatestPendingCharge(rawMsisdn: string): ChargeRecord | undefined {
  const msisdn = toTelAddress(rawMsisdn);
  return [...getStore().charges.values()]
    .filter((charge) => charge.workerMsisdn === msisdn && charge.status === "PENDING" && charge.purpose.includes("Escort Pass"))
    .sort((a, b) => b.createdAt - a.createdAt)[0];
}

export function getLatestUnsettledCharge(rawMsisdn: string): ChargeRecord | undefined {
  const msisdn = toTelAddress(rawMsisdn);
  return [...getStore().charges.values()]
    .filter((charge) => charge.workerMsisdn === msisdn && (charge.status === "PENDING" || charge.status === "VERIFICATION_PENDING") && charge.purpose.includes("Escort Pass"))
    .sort((a, b) => b.createdAt - a.createdAt)[0];
}

export function updatePendingChargeCorrelator(externalTrxId: string, requestCorrelator: string): void {
  const record = getStore().charges.get(externalTrxId);
  if (!record) throw new Error("Pending charge record was not found.");
  record.requestCorrelator = requestCorrelator;
  persistStore();
}

export function markChargeOtpVerified(externalTrxId: string): void {
  const record = getStore().charges.get(externalTrxId);
  if (!record || record.status !== "PENDING") throw new Error("A confirmable pending charge was not found.");
  record.status = "VERIFICATION_PENDING";
  persistStore();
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
  persistStore();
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
    logEvent("CAAS", record.workerMsisdn, `Settled ${record.amount} BDT Escort Pass (${externalTrxId})`, "SUCCESS");
  }
  persistStore();
}

export function updateSubscriptionMirror(rawMsisdn: string, subscribed: boolean): void {
  const msisdn = toTelAddress(rawMsisdn);
  const store = getStore();
  const worker = store.workers.get(msisdn);
  const employer = store.employerSubscriptions.get(msisdn);
  if (worker) worker.subscribed = subscribed;
  if (employer) {
    employer.subscribed = subscribed;
    employer.updatedAt = Date.now();
  }
  logEvent(
    "SUBSCRIPTION",
    msisdn,
    subscribed ? "Applink subscription status ACTIVE" : "Applink subscription status INACTIVE",
    subscribed ? "SUCCESS" : "INFO"
  );
  persistStore();
}

/** Reset the local demo ledger to its seeded state. Never expose in production. */
export function resetStore(): void {
  globalForNirapotta.__nirapottaState = createInitialState();
  globalForNirapotta.__nirapottaLoaded = true;
  persistStore();
}
