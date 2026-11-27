import http from "node:http";
import { randomUUID } from "node:crypto";

const HOST = "127.0.0.1";
const PORT = Number(process.env.MOCK_APPLINK_PORT ?? 8089);
const calls = [];

function sendJson(res, status, body) {
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  });
  res.end(JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > 1_000_000) {
        reject(new Error("Request body too large"));
        req.destroy();
      }
    });
    req.on("end", () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error("Invalid JSON body"));
      }
    });
    req.on("error", reject);
  });
}

function mockResponse(path, body) {
  const base = { version: "1.0", requestId: `MOCK-${randomUUID().slice(0, 8)}` };
  if (path === "/sms/send") {
    return { ...base, statusCode: "S1000", statusDetail: "Mock SMS accepted", destinationResponses: (body.destinationAddresses ?? []).map((address) => ({ address, statusCode: "S1000", statusDetail: "Accepted", messageId: `SMS-${randomUUID().slice(0, 8)}` })) };
  }
  if (path === "/ussd/send") {
    return { ...base, statusCode: "S1000", statusDetail: "Mock USSD screen delivered" };
  }
  if (path === "/subscription/send") {
    const status = body.action === "1" ? "REGISTERED" : "UNREGISTERED";
    return { ...base, statusCode: "S1000", statusDetail: `Mock subscription ${status.toLowerCase()}`, subscriptionStatus: `${status}.` };
  }
  if (path === "/subscription/query-base") {
    return { ...base, statusCode: "S1000", statusDetail: "Mock subscriber base returned", baseSize: "3" };
  }
  if (path === "/subscription/getSubscriberChargingInfo") {
    return { ...base, statusCode: "S1000", statusDetail: "Mock charging information returned", destinationResponses: [] };
  }
  if (path === "/otp/request") {
    return { ...base, statusCode: "S1000", statusDetail: "Mock OTP generated", referenceNo: `OTP-${randomUUID().slice(0, 8)}` };
  }
  if (path === "/otp/verify") {
    return body.otp === "123456"
      ? { ...base, statusCode: "S1000", statusDetail: "Mock OTP verified", subscriberId: body.subscriberId }
      : { ...base, statusCode: "E1850", statusDetail: "Invalid mock OTP" };
  }
  if (path === "/caas/direct/debit") {
    return { ...base, statusCode: "P1003", statusDetail: "Mock charging OTP sent; no money moved yet", externalTrxId: body.externalTrxId, requestCorrelator: `CORR-${randomUUID().slice(0, 10)}` };
  }
  if (path === "/caas/otp/verify") {
    return body.otp === "123456"
      ? { ...base, statusCode: "S1000", statusDetail: "Mock charge verified" }
      : { ...base, statusCode: "E1850", statusDetail: "Invalid mock charging OTP" };
  }
  return { ...base, statusCode: "E1309", statusDetail: `No mock handler for ${path}` };
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://${HOST}:${PORT}`);
  if (req.method === "GET" && url.pathname === "/__health") {
    return sendJson(res, 200, { ok: true, service: "Nirapotta local Applink mock", port: PORT });
  }
  if (req.method === "GET" && url.pathname === "/__report") {
    return sendJson(res, 200, { ok: true, mode: "LOCAL_MOCK", count: calls.length, calls: calls.slice(-60).reverse() });
  }
  if (req.method === "POST" && url.pathname === "/__reset") {
    calls.length = 0;
    return sendJson(res, 200, { ok: true, message: "Mock API report cleared" });
  }
  if (req.method !== "POST") {
    return sendJson(res, 405, { statusCode: "E1405", statusDetail: "Method not allowed" });
  }

  try {
    const body = await readBody(req);
    const safeRequest = { ...body };
    delete safeRequest.password;
    const response = mockResponse(url.pathname, body);
    calls.push({
      id: `CALL-${calls.length + 1}`,
      timestamp: new Date().toISOString(),
      method: req.method,
      endpoint: url.pathname,
      request: safeRequest,
      response,
    });
    if (calls.length > 200) calls.shift();
    return sendJson(res, 200, response);
  } catch (error) {
    return sendJson(res, 400, { statusCode: "E1400", statusDetail: error instanceof Error ? error.message : "Bad request" });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Nirapotta Applink mock listening at http://${HOST}:${PORT}`);
  console.log(`API trace: http://${HOST}:${PORT}/__report`);
});

function shutdown() {
  server.close(() => process.exit(0));
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
