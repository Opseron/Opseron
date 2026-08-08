import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import { generateKeyPairSync, createPublicKey } from "node:crypto";
import jwt from "jsonwebtoken";
import {
  verifyGatewayJwt,
  verifyGatewayJwtSync,
  clearJwksCache,
  GatewayJwtConfigError,
  GatewayJwtUnavailableError,
} from "../src/jwt.js";

const KID = "test-key-1";
const ORIGINAL_ENV: Record<string, string | undefined> = {
  JWT_SECRET: process.env["JWT_SECRET"],
  JWT_SIGNING_METHOD: process.env["JWT_SIGNING_METHOD"],
  JWT_JWKS_URL: process.env["JWT_JWKS_URL"],
  JWT_ISSUER: process.env["JWT_ISSUER"],
  JWT_AUDIENCE: process.env["JWT_AUDIENCE"],
  JWT_CLOCK_SKEW_SECONDS: process.env["JWT_CLOCK_SKEW_SECONDS"],
};

const PAYLOAD = {
  sub: "user-123",
  tenantId: "tenant-a",
  role: "admin",
  email: "admin@example.com",
};

const { publicKey, privateKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  publicKeyEncoding: { type: "spki", format: "pem" },
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
});
const privateKeyPem = privateKey;

const jwk = createPublicKey(publicKey).export({ format: "jwk" }) as { n: string; e: string };

let jwksServer: Server;
let jwksUrl = "";
const jwksKeys: unknown[] = [];

before(async () => {
  jwksServer = createServer((_req, res) => {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ keys: jwksKeys }));
  });
  await new Promise<void>((resolve) => jwksServer.listen(0, "127.0.0.1", resolve));
  const address = jwksServer.address();
  assert.ok(address && typeof address === "object");
  jwksUrl = `http://127.0.0.1:${address.port}/.well-known/jwks.json`;
  jwksKeys.push({ kid: KID, kty: "RSA", alg: "RS256", use: "sig", n: jwk.n, e: jwk.e });
});

after(async () => {
  for (const [key, value] of Object.entries(ORIGINAL_ENV)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  clearJwksCache();
  await new Promise<void>((resolve) => jwksServer.close(() => resolve()));
});

describe("JWT verification (src/jwt.ts)", () => {
  test("HS256: valid token verifies with JWT_SECRET", async () => {
    process.env["JWT_SIGNING_METHOD"] = "HS256";
    process.env["JWT_SECRET"] = "test-hs256-secret";
    delete process.env["JWT_JWKS_URL"];
    const token = jwt.sign(PAYLOAD, "test-hs256-secret", {
      issuer: "opseron-auth",
      audience: "opseron-api",
      expiresIn: "1h",
    });
    const decoded = await verifyGatewayJwt(token);
    assert.equal(decoded.sub, "user-123");
    assert.equal(decoded.tenantId, "tenant-a");
  });

  test("HS256: wrong secret → rejected", async () => {
    process.env["JWT_SIGNING_METHOD"] = "HS256";
    process.env["JWT_SECRET"] = "test-hs256-secret";
    const token = jwt.sign(PAYLOAD, "different-secret", {
      issuer: "opseron-auth",
      audience: "opseron-api",
    });
    await assert.rejects(() => verifyGatewayJwt(token), /invalid signature/i);
  });

  test("HS256: missing JWT_SECRET → GatewayJwtConfigError", async () => {
    process.env["JWT_SIGNING_METHOD"] = "HS256";
    delete process.env["JWT_SECRET"];
    const token = jwt.sign(PAYLOAD, "x", { issuer: "opseron-auth", audience: "opseron-api" });
    await assert.rejects(() => verifyGatewayJwt(token), GatewayJwtConfigError);
  });

  test("HS256: wrong issuer/audience → rejected", async () => {
    process.env["JWT_SIGNING_METHOD"] = "HS256";
    process.env["JWT_SECRET"] = "test-hs256-secret";
    const token = jwt.sign(PAYLOAD, "test-hs256-secret", {
      issuer: "someone-else",
      audience: "opseron-api",
    });
    await assert.rejects(() => verifyGatewayJwt(token), /jwt issuer invalid/i);
  });

  test("RS256: valid token verifies via JWKS (kid-based)", async () => {
    process.env["JWT_SIGNING_METHOD"] = "RS256";
    process.env["JWT_JWKS_URL"] = jwksUrl;
    process.env["JWT_SECRET"] = "ignored-in-rs256";
    clearJwksCache();

    const token = jwt.sign(PAYLOAD, privateKeyPem, {
      algorithm: "RS256",
      keyid: KID,
      issuer: "opseron-auth",
      audience: "opseron-api",
      expiresIn: "1h",
    });
    const decoded = await verifyGatewayJwt(token);
    assert.equal(decoded.sub, "user-123");
  });

  test("RS256: unknown kid → GatewayJwtUnavailableError after re-fetch", async () => {
    process.env["JWT_SIGNING_METHOD"] = "RS256";
    process.env["JWT_JWKS_URL"] = jwksUrl;
    clearJwksCache();

    const token = jwt.sign(PAYLOAD, privateKeyPem, {
      algorithm: "RS256",
      keyid: "unknown-kid",
      issuer: "opseron-auth",
      audience: "opseron-api",
    });
    await assert.rejects(() => verifyGatewayJwt(token), GatewayJwtUnavailableError);
  });

  test("RS256: token signed with a different key → rejected", async () => {
    process.env["JWT_SIGNING_METHOD"] = "RS256";
    process.env["JWT_JWKS_URL"] = jwksUrl;
    clearJwksCache();

    const other = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const token = jwt.sign(PAYLOAD, other.privateKey, {
      algorithm: "RS256",
      keyid: KID,
      issuer: "opseron-auth",
      audience: "opseron-api",
    });
    await assert.rejects(() => verifyGatewayJwt(token), /invalid signature/i);
  });

  test("RS256: unreachable JWKS → GatewayJwtUnavailableError (fail-closed)", async () => {
    process.env["JWT_SIGNING_METHOD"] = "RS256";
    process.env["JWT_JWKS_URL"] = "http://127.0.0.1:1/unreachable/jwks.json";
    clearJwksCache();

    const token = jwt.sign(PAYLOAD, privateKeyPem, {
      algorithm: "RS256",
      keyid: KID,
      issuer: "opseron-auth",
      audience: "opseron-api",
    });
    await assert.rejects(() => verifyGatewayJwt(token), GatewayJwtUnavailableError);
  });

  test("verifyGatewayJwtSync: HS256 works synchronously", () => {
    process.env["JWT_SIGNING_METHOD"] = "HS256";
    process.env["JWT_SECRET"] = "test-hs256-secret";
    const token = jwt.sign(PAYLOAD, "test-hs256-secret", {
      issuer: "opseron-auth",
      audience: "opseron-api",
    });
    const decoded = verifyGatewayJwtSync(token);
    assert.equal(decoded.sub, "user-123");
  });

  test("verifyGatewayJwtSync: refused in RS256 mode (async-only)", () => {
    process.env["JWT_SIGNING_METHOD"] = "RS256";
    process.env["JWT_JWKS_URL"] = jwksUrl;
    process.env["JWT_SECRET"] = "x";
    assert.throws(() => verifyGatewayJwtSync("a.b.c"), GatewayJwtConfigError);
  });
});
