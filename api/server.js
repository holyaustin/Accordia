/**
 * ============================================================================
 *  ACCORDIA — Disclosure & Trade-Confirmation Module
 *  (part of Accordia: Trustless Private OTC Settlement for STRK20)
 * ============================================================================
 *
 *  WHAT THIS IS
 *  ------------
 *  This module handles Accordia's compliance feature: issuing viewing keys,
 *  encrypting per-trade confirmations, and granting selective disclosure to
 *  auditors/regulators when legally required. It is one feature inside the
 *  Accordia settlement product (see /contracts for the on-chain settlement
 *  contract this eventually anchors to) — not a separate business.
 *
 *  This file is a fully self-contained MOCK/DEMO backend. It uses ONLY
 *  Node's built-in modules (http, crypto, fs) — no npm install required —
 *  so it can be run and tested immediately:
 *
 *      node api/server.js
 *
 *  IMPORTANT HONESTY NOTE
 *  -----------------------
 *  The real STRK20 standard performs viewing-key cryptography and on-chain
 *  anchoring inside Cairo contracts on Starknet (see /contracts for the
 *  Cairo blueprint). This server SIMULATES that behaviour using standard
 *  Node crypto (AES-256-GCM + SHA-256 hashing) so the end-to-end flow can
 *  be demoed today. Before going to production you would:
 *    1. Replace `mockChainAnchor()` with a real starknet.js call that
 *       writes the key-hash to the deployed AccordiaDisclosureRegistry contract.
 *    2. Replace the AES simulation with STRK20's actual viewing-key scheme
 *       once StarkWare publishes the exact cryptographic spec.
 *  Everywhere this simplification happens is marked with a comment:
 *  "// MOCK:" so it's easy to find and swap out. See BUILD_GUIDE.md for the
 *  full replacement plan.
 *
 *  NOTE ON BILLING CODE BELOW
 *  ----------------------------
 *  The usage-metering/billing logic in this file was written when this
 *  module was pitched as a standalone paid API. In Accordia's current
 *  architecture, disclosure is a feature bundled into the settlement fee
 *  (see PITCH.md §6), not billed separately — the metering code is left
 *  in place as a reference for internal cost/usage tracking, not as an
 *  external billing surface.
 * ============================================================================
 */

const http = require("http");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { URL } = require("url");

// ----------------------------------------------------------------------------
// CONFIG
// ----------------------------------------------------------------------------
const PORT = process.env.PRIVACYKEY_PORT || 4000;
const DB_FILE = path.join(__dirname, "accordia_disclosure_db.json");

// Usage-based pricing table (in USD-cents, scaled x1000 for precision).
// This directly implements the "#7 monetization" model from the business plan.
const PRICING = {
  register: 10,   // $0.010 per new viewing key registered
  rotate: 5,      // $0.005 per key rotation
  disclose: 20,   // $0.020 per disclosure grant issued (higher value action)
  report: 2,      // $0.002 per audit-report read
};

// ----------------------------------------------------------------------------
// TINY FILE-BACKED "DATABASE"
// In a real deployment this would be Postgres/Redis. For the 24h demo we
// persist to a JSON file so data survives server restarts.
// ----------------------------------------------------------------------------
function loadDB() {
  if (!fs.existsSync(DB_FILE)) {
    const empty = { keys: {}, disclosures: {}, usage: {}, apiKeys: {} };
    fs.writeFileSync(DB_FILE, JSON.stringify(empty, null, 2));
    return empty;
  }
  return JSON.parse(fs.readFileSync(DB_FILE, "utf-8"));
}
function saveDB(db) {
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2));
}

// ----------------------------------------------------------------------------
// MOCK CRYPTO LAYER
// Simulates what STRK20's native viewing-key scheme will eventually do
// on-chain. Uses AES-256-GCM so it is at least *real* encryption, even
// though the scheme itself is a stand-in for STRK20's actual primitive.
// ----------------------------------------------------------------------------

// MOCK: generate a viewing key pair. Real STRK20 keys are derived
// on-chain / client-side via the Cairo STARK-friendly curve; here we just
// use a random 32-byte symmetric key to demonstrate the encryption flow.
function generateViewingKey() {
  return crypto.randomBytes(32); // raw key material
}

// MOCK: "anchor" the key's hash on-chain. In production this calls the
// AccordiaRegistry Cairo contract (see /contracts/accordia_disclosure_registry.cairo)
// via starknet.js so the hash is publicly verifiable and tamper-proof,
// without ever exposing the key itself on-chain.
function mockChainAnchor(keyHash) {
  return {
    txHash: "0x" + crypto.createHash("sha256").update(keyHash + Date.now()).digest("hex").slice(0, 40),
    blockNumber: Math.floor(Date.now() / 1000), // fake block number for demo
    anchoredAt: new Date().toISOString(),
  };
}

// Encrypts a "transaction summary" payload with a viewing key — this is
// what an auditor/regulator would decrypt when a disclosure is granted.
function encryptWithKey(key, plaintextObj) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const plaintext = Buffer.from(JSON.stringify(plaintextObj), "utf-8");
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([iv, authTag, encrypted]).toString("base64");
}

function decryptWithKey(key, payloadB64) {
  const buf = Buffer.from(payloadB64, "base64");
  const iv = buf.subarray(0, 12);
  const authTag = buf.subarray(12, 28);
  const encrypted = buf.subarray(28);
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
  return JSON.parse(decrypted.toString("utf-8"));
}

// ----------------------------------------------------------------------------
// USAGE METERING / BILLING (the actual revenue engine)
// ----------------------------------------------------------------------------
function meterUsage(db, apiKey, action) {
  if (!db.usage[apiKey]) db.usage[apiKey] = [];
  const costCents = PRICING[action] / 1000; // convert scaled int back to cents
  db.usage[apiKey].push({
    action,
    costCents,
    timestamp: new Date().toISOString(),
  });
}

function totalOwedCents(db, apiKey) {
  const events = db.usage[apiKey] || [];
  return events.reduce((sum, e) => sum + e.costCents, 0);
}

// ----------------------------------------------------------------------------
// AUTH — every call (except developer signup) requires a valid API key.
// This is what lets us bill per-integrator, per the infra business model.
// ----------------------------------------------------------------------------
function requireApiKey(db, req) {
  const apiKey = req.headers["x-api-key"];
  if (!apiKey || !db.apiKeys[apiKey]) {
    return null;
  }
  return apiKey;
}

// ----------------------------------------------------------------------------
// HTTP HELPERS
// ----------------------------------------------------------------------------
function sendJSON(res, status, obj) {
  const body = JSON.stringify(obj, null, 2);
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*", // demo only — lock this down in prod
    "Access-Control-Allow-Headers": "Content-Type, x-api-key",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (chunk) => (data += chunk));
    req.on("end", () => {
      if (!data) return resolve({});
      try {
        resolve(JSON.parse(data));
      } catch (e) {
        reject(e);
      }
    });
    req.on("error", reject);
  });
}

// ----------------------------------------------------------------------------
// ROUTES
// ----------------------------------------------------------------------------
const server = http.createServer(async (req, res) => {
  const db = loadDB();
  const parsedUrl = new URL(req.url, `http://${req.headers.host}`);
  const pathname = parsedUrl.pathname;

  // Handle CORS preflight
  if (req.method === "OPTIONS") {
    return sendJSON(res, 200, {});
  }

  try {
    // --------------------------------------------------------------------
    // POST /v1/developers/register
    // Public endpoint — any team signs up and gets an API key.
    // This is the "customer acquisition" entry point for the infra business.
    // --------------------------------------------------------------------
    if (pathname === "/v1/developers/register" && req.method === "POST") {
      const body = await readBody(req);
      const apiKey = "pk_live_" + crypto.randomBytes(16).toString("hex");
      db.apiKeys[apiKey] = {
        projectName: body.projectName || "Unnamed Project",
        createdAt: new Date().toISOString(),
      };
      saveDB(db);
      return sendJSON(res, 201, {
        message: "API key issued. Include it as the 'x-api-key' header on all requests.",
        apiKey,
      });
    }

    // Every route below this point requires a valid API key.
    const apiKey = requireApiKey(db, req);
    if (!apiKey) {
      return sendJSON(res, 401, { error: "Missing or invalid x-api-key header." });
    }

    // --------------------------------------------------------------------
    // POST /v1/keys/register
    // Body: { ownerAddress, tokenAddress }
    // Issues a new viewing key for a wallet+token pair and anchors its
    // hash on-chain (mocked). This is the core primitive of the product.
    // --------------------------------------------------------------------
    if (pathname === "/v1/keys/register" && req.method === "POST") {
      const body = await readBody(req);
      const { ownerAddress, tokenAddress } = body;
      if (!ownerAddress || !tokenAddress) {
        return sendJSON(res, 400, { error: "ownerAddress and tokenAddress are required." });
      }

      const keyId = "vk_" + crypto.randomBytes(8).toString("hex");
      const rawKey = generateViewingKey();
      const keyHash = crypto.createHash("sha256").update(rawKey).digest("hex");
      const anchor = mockChainAnchor(keyHash);

      db.keys[keyId] = {
        keyId,
        ownerAddress,
        tokenAddress,
        // We never store the raw key server-side in a real system — it
        // would be encrypted client-side and only the hash lives here.
        // For demo purposes we store it so /disclose can decrypt reports.
        rawKeyHex: rawKey.toString("hex"), // MOCK: demo-only, do not do this in prod
        keyHash,
        version: 1,
        history: [],
        onChainAnchor: anchor,
        createdAt: new Date().toISOString(),
      };

      meterUsage(db, apiKey, "register");
      saveDB(db);

      return sendJSON(res, 201, {
        keyId,
        keyHash,
        onChainAnchor: anchor,
        note: "Viewing key generated and hash anchored on-chain. Raw key would normally never leave the client.",
      });
    }

    // --------------------------------------------------------------------
    // POST /v1/keys/:keyId/rotate
    // Rotates a viewing key (e.g. after an employee offboards, or on a
    // schedule for security hygiene). Old key is archived, not deleted,
    // so historical disclosures remain valid/auditable.
    // --------------------------------------------------------------------
    const rotateMatch = pathname.match(/^\/v1\/keys\/([^/]+)\/rotate$/);
    if (rotateMatch && req.method === "POST") {
      const keyId = rotateMatch[1];
      const keyRecord = db.keys[keyId];
      if (!keyRecord) return sendJSON(res, 404, { error: "Key not found." });

      keyRecord.history.push({
        version: keyRecord.version,
        keyHash: keyRecord.keyHash,
        retiredAt: new Date().toISOString(),
      });

      const newRawKey = generateViewingKey();
      const newHash = crypto.createHash("sha256").update(newRawKey).digest("hex");
      keyRecord.rawKeyHex = newRawKey.toString("hex");
      keyRecord.keyHash = newHash;
      keyRecord.version += 1;
      keyRecord.onChainAnchor = mockChainAnchor(newHash);

      meterUsage(db, apiKey, "rotate");
      saveDB(db);

      return sendJSON(res, 200, {
        keyId,
        newVersion: keyRecord.version,
        newKeyHash: newHash,
        onChainAnchor: keyRecord.onChainAnchor,
      });
    }

    // --------------------------------------------------------------------
    // POST /v1/keys/:keyId/disclose
    // Body: { granteeAddress, scope, expiresInHours, transactionSummary }
    // Grants selective disclosure — e.g. "let this auditor see last
    // quarter's transfers" — without exposing the wallet's full history
    // or anyone else's data. Returns a disclosure token the grantee uses
    // to pull the decrypted report.
    // --------------------------------------------------------------------
    const discloseMatch = pathname.match(/^\/v1\/keys\/([^/]+)\/disclose$/);
    if (discloseMatch && req.method === "POST") {
      const keyId = discloseMatch[1];
      const keyRecord = db.keys[keyId];
      if (!keyRecord) return sendJSON(res, 404, { error: "Key not found." });

      const body = await readBody(req);
      const { granteeAddress, scope, expiresInHours, transactionSummary } = body;

      const disclosureToken = "dt_" + crypto.randomBytes(12).toString("hex");
      const rawKey = Buffer.from(keyRecord.rawKeyHex, "hex");

      // Encrypt the transaction summary so only someone with the
      // disclosure token (which server-side maps back to the key) can
      // read it — simulating STRK20's selective-disclosure guarantee.
      const encryptedReport = encryptWithKey(
        rawKey,
        transactionSummary || { note: "Example private transaction summary for audit." }
      );

      db.disclosures[disclosureToken] = {
        disclosureToken,
        keyId,
        granteeAddress: granteeAddress || "unspecified",
        scope: scope || "full-history",
        encryptedReport,
        createdAt: new Date().toISOString(),
        expiresAt: new Date(
          Date.now() + (expiresInHours || 24) * 3600 * 1000
        ).toISOString(),
      };

      meterUsage(db, apiKey, "disclose");
      saveDB(db);

      return sendJSON(res, 201, {
        disclosureToken,
        granteeAddress,
        expiresAt: db.disclosures[disclosureToken].expiresAt,
        reportUrl: `/v1/disclosures/${disclosureToken}/report`,
      });
    }

    // --------------------------------------------------------------------
    // GET /v1/disclosures/:token/report
    // The grantee (auditor/regulator/accountant) fetches and decrypts
    // the report using the disclosure token. Expired tokens are rejected.
    // --------------------------------------------------------------------
    const reportMatch = pathname.match(/^\/v1\/disclosures\/([^/]+)\/report$/);
    if (reportMatch && req.method === "GET") {
      const token = reportMatch[1];
      const disclosure = db.disclosures[token];
      if (!disclosure) return sendJSON(res, 404, { error: "Disclosure not found." });
      if (new Date(disclosure.expiresAt) < new Date()) {
        return sendJSON(res, 410, { error: "This disclosure has expired." });
      }

      const keyRecord = db.keys[disclosure.keyId];
      const rawKey = Buffer.from(keyRecord.rawKeyHex, "hex");
      const decrypted = decryptWithKey(rawKey, disclosure.encryptedReport);

      meterUsage(db, apiKey, "report");
      saveDB(db);

      return sendJSON(res, 200, {
        keyId: disclosure.keyId,
        granteeAddress: disclosure.granteeAddress,
        scope: disclosure.scope,
        decryptedReport: decrypted,
      });
    }

    // --------------------------------------------------------------------
    // GET /v1/keys/:keyId
    // Fetch public metadata about a key (never the raw key material).
    // --------------------------------------------------------------------
    const getKeyMatch = pathname.match(/^\/v1\/keys\/([^/]+)$/);
    if (getKeyMatch && req.method === "GET") {
      const keyRecord = db.keys[getKeyMatch[1]];
      if (!keyRecord) return sendJSON(res, 404, { error: "Key not found." });
      const { rawKeyHex, ...publicFields } = keyRecord; // strip secret before responding
      return sendJSON(res, 200, publicFields);
    }

    // --------------------------------------------------------------------
    // GET /v1/billing/usage
    // Live invoice preview for the calling integrator — this is the
    // literal revenue dashboard for the infra business model.
    // --------------------------------------------------------------------
    if (pathname === "/v1/billing/usage" && req.method === "GET") {
      const events = db.usage[apiKey] || [];
      const totalCents = totalOwedCents(db, apiKey);
      return sendJSON(res, 200, {
        apiKey,
        totalEvents: events.length,
        estimatedCostUSD: (totalCents / 100).toFixed(4),
        breakdown: events.reduce((acc, e) => {
          acc[e.action] = (acc[e.action] || 0) + 1;
          return acc;
        }, {}),
      });
    }

    // --------------------------------------------------------------------
    // Fallback
    // --------------------------------------------------------------------
    return sendJSON(res, 404, { error: "Route not found.", path: pathname });
  } catch (err) {
    console.error(err);
    return sendJSON(res, 500, { error: "Internal server error.", detail: err.message });
  }
});

server.listen(PORT, () => {
  console.log(`\n🔐 Accordia API running at http://localhost:${PORT}`);
  console.log(`   Start here:  POST http://localhost:${PORT}/v1/developers/register\n`);
});

module.exports = server; // exported for testing / for the matcher service to import if run in-process
