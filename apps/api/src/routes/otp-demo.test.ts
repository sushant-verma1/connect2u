/* Test doubles implement only the methods exercised by these routes. */
/* eslint-disable @typescript-eslint/consistent-type-assertions */
import { describe, expect, it, vi } from "vitest";
import Fastify from "fastify";
import type { Redis } from "ioredis";
import type { PgClient } from "@otp-router/db/client";
import { registerOtpDemoRoutes } from "./otp-demo.js";

vi.mock("../services/rate-limit.js", () => ({
  checkDemoStartRateLimits: vi.fn(async () => null),
  checkDemoActRateLimit: vi.fn(async () => ({ allowed: true, retryAfterMs: 0 })),
  checkDemoReadRateLimit: vi.fn(async () => ({ allowed: true, retryAfterMs: 0 })),
}));
vi.mock("@otp-router/db/repositories/routing-policies", () => ({
  findActiveRoutingPolicy: vi.fn(async () => ({
    policyJson: { version: 1, rules: [], default: { channels: ["sms", "whatsapp"] } },
  })),
}));

describe("provider-independent OTP demo", () => {
  it("deletes only the requested demo session and allows a fresh one", async () => {
    const store = new Map<string, string>();
    const redis = {
      get: async (key: string) => store.get(key) ?? null,
      setex: async (key: string, _ttl: number, value: string) => {
        store.set(key, value);
      },
      del: async (key: string) => Number(store.delete(key)),
    } as unknown as Redis;
    const app = Fastify();
    registerOtpDemoRoutes(app, {} as PgClient, redis);
    try {
      const start = async () =>
        (await app.inject({ method: "POST", url: "/v1/demo/otp/start", payload: {} })).json();
      const first = await start();
      const other = await start();
      const deleted = await app.inject({
        method: "DELETE",
        url: `/v1/demo/otp/${first.sessionId}`,
      });
      expect(deleted.statusCode).toBe(204);
      expect(
        (await app.inject({ method: "GET", url: `/v1/demo/otp/${first.sessionId}` })).statusCode,
      ).toBe(404);
      expect(
        (await app.inject({ method: "GET", url: `/v1/demo/otp/${other.sessionId}` })).statusCode,
      ).toBe(200);
      const fresh = await start();
      expect(fresh.sessionId).not.toBe(first.sessionId);
      expect(fresh.completed).toBe(0);
    } finally {
      await app.close();
    }
  });
  it("enforces the 30-second deadline and issues a fresh code after an expired card is missed", async () => {
    let now = 1_700_000_000_000;
    const clock = vi.spyOn(Date, "now").mockImplementation(() => now);
    const store = new Map<string, string>();
    const redis = {
      get: async (key: string) => store.get(key) ?? null,
      setex: async (key: string, _ttl: number, value: string) => {
        store.set(key, value);
      },
    } as unknown as Redis;
    const app = Fastify();
    try {
      registerOtpDemoRoutes(app, {} as PgClient, redis);
      const post = async (url: string, payload: object = {}) =>
        app.inject({ method: "POST", url, payload });
      const start = (await post("/v1/demo/otp/start")).json();
      expect(start.expiresAt - start.serverNow).toBe(30_000);
      now += 1_000;
      const fallback = (await post(`/v1/demo/otp/${start.sessionId}/next`)).json();
      expect(fallback.delivery.code).toBe(start.delivery.code);
      expect(fallback.expiresAt).toBe(start.expiresAt);
      now = start.expiresAt;
      const expired = await post(`/v1/demo/otp/${start.sessionId}/verify`, {
        code: start.delivery.code,
        channel: "email",
      });
      expect(expired.statusCode).toBe(410);
      expect(expired.json().error).toBe("OTP expired");
      const resumed = (
        await app.inject({ method: "GET", url: `/v1/demo/otp/${start.sessionId}` })
      ).json();
      expect(resumed.expiresAt).toBe(start.expiresAt);
      expect(resumed.completed).toBe(1);
      const renewed = (await post(`/v1/demo/otp/${start.sessionId}/next`)).json();
      expect(renewed.delivery.code).not.toBe(start.delivery.code);
      expect(renewed.expiresAt - renewed.serverNow).toBe(30_000);
      expect(renewed.completed).toBe(2);
      expect(
        (await post(`/v1/demo/otp/${start.sessionId}/verify`, { code: start.delivery.code }))
          .statusCode,
      ).toBe(400);
      expect(
        (
          await post(`/v1/demo/otp/${start.sessionId}/verify`, {
            code: renewed.delivery.code,
            channel: "email",
          })
        ).statusCode,
      ).toBe(200);
    } finally {
      await app.close();
      clock.mockRestore();
    }
  });
  it("allows email verification and ranks it using the shared router scores", async () => {
    const store = new Map<string, string>();
    const redis = {
      get: async (key: string) => store.get(key) ?? null,
      setex: async (key: string, _ttl: number, value: string) => {
        store.set(key, value);
      },
    } as unknown as Redis;
    const app = Fastify();
    registerOtpDemoRoutes(app, {} as PgClient, redis);
    const post = async (url: string, payload: object = {}) =>
      app.inject({ method: "POST", url, payload });
    const start = (await post("/v1/demo/otp/start")).json();
    const verified = (
      await post(`/v1/demo/otp/${start.sessionId}/verify`, {
        code: start.delivery.code,
        channel: "email",
      })
    ).json();
    expect(verified.verificationChannel).toBe("email");
    expect(verified.outcomes[0]).toEqual({ delivered: "sms", verifiedWith: "email" });
    const next = (await post("/v1/demo/otp/start", { sessionId: start.sessionId })).json();
    expect(next.delivery.channel).toBe("email");
    await app.close();
  });
  it("counts missed and verified cards, preserves the session, and keeps playing after ten", async () => {
    const store = new Map<string, string>();
    const redis = {
      get: async (key: string) => store.get(key) ?? null,
      setex: async (key: string, _ttl: number, value: string) => {
        store.set(key, value);
      },
    } as unknown as Redis;
    const app = Fastify();
    registerOtpDemoRoutes(app, {} as PgClient, redis);
    const post = async (url: string, payload: object = {}) =>
      app.inject({ method: "POST", url, payload });
    let state = (await post("/v1/demo/otp/start")).json();
    const id = state.sessionId;
    for (let index = 0; index < 5; index++) {
      const delivered = state.delivery.channel;
      state = (await post(`/v1/demo/otp/${id}/next`)).json();
      expect(state.outcomes.at(-1)).toEqual({ delivered, verifiedWith: null });
      state = (
        await post(`/v1/demo/otp/${id}/verify`, { code: state.delivery.code, channel: "sms" })
      ).json();
      expect(state.completed).toBe((index + 1) * 2);
      state = (await post("/v1/demo/otp/start", { sessionId: id })).json();
    }
    const resumed = (await app.inject({ method: "GET", url: `/v1/demo/otp/${id}` })).json();
    expect(resumed.completed).toBe(10);
    expect(resumed.delivery).toEqual(state.delivery);
    expect(
      resumed.outcomes.filter(
        (item: { verifiedWith: string | null }) => item.verifiedWith === null,
      ),
    ).toHaveLength(5);
    state = (
      await post(`/v1/demo/otp/${id}/verify`, { code: resumed.delivery.code, channel: "whatsapp" })
    ).json();
    expect(state.completed).toBe(11);
    expect(state.outcomes).toHaveLength(11);
    await app.close();
  });
  it("records the chosen verification channel separately from the delivery channel", async () => {
    const store = new Map<string, string>();
    const redis = {
      get: async (key: string) => store.get(key) ?? null,
      setex: async (key: string, _ttl: number, value: string) => {
        store.set(key, value);
      },
    } as unknown as Redis;
    const app = Fastify();
    registerOtpDemoRoutes(app, {} as PgClient, redis);
    const request = async (url: string, payload: object = {}) =>
      app.inject({ method: "POST", url, payload });
    const start = (await request("/v1/demo/otp/start")).json();
    expect(start.delivery.channel).toBe("sms");
    expect(
      (
        await request(`/v1/demo/otp/${start.sessionId}/verify`, {
          code: start.delivery.code,
          channel: "carrier-pigeon",
        })
      ).statusCode,
    ).toBe(400);
    const verified = (
      await request(`/v1/demo/otp/${start.sessionId}/verify`, {
        code: start.delivery.code,
        channel: "whatsapp",
      })
    ).json();
    expect(verified.channel).toBe("sms");
    expect(verified.verificationChannel).toBe("whatsapp");
    expect(verified.verified.whatsapp).toBe(1);
    const next = (await request("/v1/demo/otp/start", { sessionId: start.sessionId })).json();
    expect(next.delivery.channel).toBe("whatsapp");
    const reversed = (
      await request(`/v1/demo/otp/${start.sessionId}/verify`, {
        code: next.delivery.code,
        channel: "sms",
      })
    ).json();
    expect(reversed.channel).toBe("whatsapp");
    expect(reversed.verificationChannel).toBe("sms");
    expect(reversed.verified.sms).toBe(1);
    await app.close();
  });
  it("verifies, rejects incorrect codes, follows the router order, and exhausts channels", async () => {
    const store = new Map<string, string>();
    const redis = {
      get: async (key: string) => store.get(key) ?? null,
      setex: async (key: string, _ttl: number, value: string) => {
        store.set(key, value);
      },
    } as unknown as Redis;
    const app = Fastify();
    registerOtpDemoRoutes(app, {} as PgClient, redis);
    const request = async (url: string, payload: object = {}) =>
      app.inject({ method: "POST", url, payload });
    const start = (await request("/v1/demo/otp/start")).json();
    expect(start.order).toEqual(["sms", "whatsapp", "email"]);
    expect(start.delivery.channel).toBe("sms");
    expect(start.sent.sms).toBe(1);
    const invalid = await request(`/v1/demo/otp/${start.sessionId}/verify`, { code: "wrong" });
    expect(invalid.statusCode).toBe(400);
    const fallback = (await request(`/v1/demo/otp/${start.sessionId}/next`)).json();
    expect(fallback.delivery.channel).toBe("whatsapp");
    expect(fallback.attempted).toEqual(["sms", "whatsapp"]);
    expect(fallback.delivery.code).toBe(start.delivery.code);
    expect(fallback.sent.whatsapp).toBe(1);
    const success = (
      await request(`/v1/demo/otp/${start.sessionId}/verify`, { code: fallback.delivery.code })
    ).json();
    expect(success.status).toBe("verified");
    expect(success.verified.whatsapp).toBe(1);
    expect(success.total).toBe(1);
    expect(
      (await request(`/v1/demo/otp/${start.sessionId}/verify`, { code: fallback.delivery.code }))
        .statusCode,
    ).toBe(409);
    const again = (await request("/v1/demo/otp/start", { sessionId: start.sessionId })).json();
    expect(again.total).toBe(1);
    // SMS failed to verify and WhatsApp succeeded, so the real score ranker
    // should reorder the policy's original SMS-first chain on the next attempt.
    expect(again.order).toEqual(["whatsapp", "email", "sms"]);
    expect(again.delivery.channel).toBe("whatsapp");
    await request(`/v1/demo/otp/${start.sessionId}/next`);
    await request(`/v1/demo/otp/${start.sessionId}/next`);
    const exhausted = (await request(`/v1/demo/otp/${start.sessionId}/next`)).json();
    expect(exhausted.status).toBe("failed");
    expect(exhausted.attempted).toEqual(["whatsapp", "email", "sms"]);
    expect(exhausted.delivery).toBeNull();
    await app.close();
  });
});
