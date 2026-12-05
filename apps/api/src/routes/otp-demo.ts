import { randomBytes, randomInt } from "node:crypto";
import type { FastifyInstance } from "fastify";
import type { Redis } from "ioredis";
import type { PgClient } from "@otp-router/db/client";
import { findActiveRoutingPolicy } from "@otp-router/db/repositories/routing-policies";
import { DEMO_ACCOUNT_ID } from "@otp-router/core/demo";
import {
  CHANNELS,
  MAX_FALLBACK_CHANNELS,
  nextChannel,
} from "@otp-router/core/fallback/channel-chain";
import { buildRoutingPlan } from "@otp-router/core/routing/build-plan";
import { matchPolicy } from "@otp-router/core/routing/match-policy";
import { rankChannels } from "@otp-router/core/routing/rank-by-score";
import { DEFAULT_ROUTING_POLICY, routingPolicySchema } from "@otp-router/core/routing/policy";
import { z } from "zod";
import {
  checkDemoActRateLimit,
  checkDemoReadRateLimit,
  checkDemoStartRateLimits,
} from "../services/rate-limit.js";

const DEMO_CHANNELS = [...CHANNELS, "email"] as const;
type Channel = (typeof DEMO_CHANNELS)[number];
const demoChannel = z.enum(DEMO_CHANNELS);
const DEMO_OTP_TTL_MS = 30_000;
const stateSchema = z.object({
  order: z.array(demoChannel),
  attempted: z.array(demoChannel),
  code: z.string(),
  expiresAt: z.number().int().nonnegative().default(0),
  status: z.enum(["active", "verified", "failed"]),
  sent: z.record(z.number()),
  verified: z.record(z.number()),
  total: z.number(),
  outcomes: z
    .array(z.object({ delivered: demoChannel, verifiedWith: demoChannel.nullable() }))
    .default([]),
});
type State = z.infer<typeof stateSchema>;
const key = (id: string) => `demo:otp:${id}`;
const sessionIdSchema = z.string().regex(/^[A-Za-z0-9_-]{22}$/);

export function registerOtpDemoRoutes(app: FastifyInstance, pg: PgClient, redis: Redis): void {
  async function load(id: string): Promise<State | null> {
    if (!sessionIdSchema.safeParse(id).success) return null;
    const raw = await redis.get(key(id));
    return raw ? stateSchema.parse(JSON.parse(raw)) : null;
  }
  async function save(id: string, state: State): Promise<void> {
    await redis.setex(key(id), 1800, JSON.stringify(state));
  }
  function response(id: string, state: State, deliver = false, verificationChannel?: Channel) {
    const channel = state.attempted.at(-1) ?? null;
    return {
      sessionId: id,
      status: state.status,
      channel,
      verificationChannel: verificationChannel ?? null,
      expiresAt: state.expiresAt,
      serverNow: Date.now(),
      order: state.order,
      attempted: state.attempted,
      delivery: deliver && channel ? { channel, code: state.code } : null,
      sent: state.sent,
      verified: state.verified,
      total: state.total,
      outcomes: state.outcomes,
      completed: state.outcomes.length,
    };
  }
  async function planFor(previous: State | null) {
    const row = await findActiveRoutingPolicy(pg, DEMO_ACCOUNT_ID);
    const policy = row ? routingPolicySchema.parse(row.policyJson) : DEFAULT_ROUTING_POLICY;
    const input = {
      accountId: DEMO_ACCOUNT_ID,
      phoneHash: "simulation",
      country: "",
      prefix: "",
      metadata: {},
      now: new Date(),
    };
    const basePlan = buildRoutingPlan(
      policy,
      input,
      [],
      CHANNELS.filter(
        (channel) => (previous?.sent[channel] ?? 0) > 0 || (previous?.verified[channel] ?? 0) > 0,
      ).map((channel) => ({
        channel,
        // Verification choices can differ from delivery, so use bounded session win share.
        verificationRate: (previous?.verified[channel] ?? 0) / Math.max(1, previous?.total ?? 0),
        p50Ms: null,
      })),
      [],
    );
    // Email exists only in the simulation. A cost ceiling fails closed because
    // there is no real email provider rate to evaluate.
    const eligible: Channel[] = [...basePlan.orderedChannels];
    if (matchPolicy(policy, input).costCeilingMicros === undefined) eligible.push("email");
    const scores = DEMO_CHANNELS.filter(
      (channel) => (previous?.sent[channel] ?? 0) > 0 || (previous?.verified[channel] ?? 0) > 0,
    ).map((channel) => ({
      channel,
      verificationRate: (previous?.verified[channel] ?? 0) / Math.max(1, previous?.total ?? 0),
      p50Ms: null,
    }));
    return {
      ...basePlan,
      orderedChannels: rankChannels(eligible, scores).slice(0, MAX_FALLBACK_CHANNELS),
    };
  }
  app.post<{ Body: { sessionId?: string } }>("/v1/demo/otp/start", async (request, reply) => {
    const previousId = request.body?.sessionId;
    const previous = previousId ? await load(previousId) : null;
    if (previous) {
      if (!(await checkDemoActRateLimit(redis, request.ip)).allowed)
        return reply.code(429).send({ error: "Demo rate limit reached." });
    } else {
      const breach = await checkDemoStartRateLimits(redis, request.ip);
      if (breach)
        return reply.code(429).send({ error: "Demo rate limit reached. Please try again later." });
    }
    const id = previous && previousId ? previousId : randomBytes(16).toString("base64url");
    const plan = await planFor(previous);
    const first = nextChannel(plan.orderedChannels, []);
    const state: State = {
      order: [...plan.orderedChannels],
      attempted: first ? [first] : [],
      code: String(randomInt(0, 1_000_000)).padStart(6, "0"),
      expiresAt: Date.now() + DEMO_OTP_TTL_MS,
      status: first ? "active" : "failed",
      sent: previous?.sent ?? {},
      verified: previous?.verified ?? {},
      total: previous?.total ?? 0,
      outcomes: previous?.outcomes ?? [],
    };
    if (first) state.sent[first] = (state.sent[first] ?? 0) + 1;
    await save(id, state);
    return response(id, state, true);
  });
  app.post<{ Params: { id: string }; Body: { code?: string; channel?: string } }>(
    "/v1/demo/otp/:id/verify",
    async (request, reply) => {
      if (!(await checkDemoActRateLimit(redis, request.ip)).allowed)
        return reply.code(429).send({ error: "Demo rate limit reached." });
      const state = await load(request.params.id);
      if (!state) return reply.code(404).send({ error: "Demo session expired." });
      if (state.status !== "active")
        return reply.code(409).send({ error: "Start a new verification." });
      if (Date.now() >= state.expiresAt) return reply.code(410).send({ error: "OTP expired" });
      if (request.body?.code !== state.code)
        return reply.code(400).send({ error: "Incorrect code. Try again." });
      const requestedChannel = request.body?.channel;
      const parsedChannel = demoChannel.safeParse(requestedChannel);
      if (requestedChannel !== undefined && !parsedChannel.success)
        return reply.code(400).send({ error: "Unknown verification channel." });
      const channel = parsedChannel.success ? parsedChannel.data : state.attempted.at(-1);
      if (!channel) return reply.code(409).send({ error: "No channel available." });
      const delivered = state.attempted.at(-1);
      if (!delivered) return reply.code(409).send({ error: "No delivery available." });
      state.status = "verified";
      state.verified[channel] = (state.verified[channel] ?? 0) + 1;
      state.total += 1;
      state.outcomes.push({ delivered, verifiedWith: channel });
      await save(request.params.id, state);
      return response(request.params.id, state, false, channel);
    },
  );
  app.post<{ Params: { id: string } }>("/v1/demo/otp/:id/next", async (request, reply) => {
    if (!(await checkDemoActRateLimit(redis, request.ip)).allowed)
      return reply.code(429).send({ error: "Demo rate limit reached." });
    const state = await load(request.params.id);
    if (!state) return reply.code(404).send({ error: "Demo session expired." });
    if (state.status !== "active")
      return reply.code(409).send({ error: "Start a new verification." });
    const delivered = state.attempted.at(-1);
    if (!delivered) return reply.code(409).send({ error: "No delivery available." });
    state.outcomes.push({ delivered, verifiedWith: null });
    const channel: Channel | null = nextChannel(state.order, state.attempted);
    if (channel) {
      if (Date.now() >= state.expiresAt) {
        const previousCode = state.code;
        do {
          state.code = String(randomInt(0, 1_000_000)).padStart(6, "0");
        } while (state.code === previousCode);
        state.expiresAt = Date.now() + DEMO_OTP_TTL_MS;
      }
      state.attempted.push(channel);
      state.sent[channel] = (state.sent[channel] ?? 0) + 1;
    } else state.status = "failed";
    await save(request.params.id, state);
    return response(request.params.id, state, !!channel);
  });
  app.delete<{ Params: { id: string } }>("/v1/demo/otp/:id", async (request, reply) => {
    if (!(await checkDemoActRateLimit(redis, request.ip)).allowed)
      return reply.code(429).send({ error: "Demo rate limit reached." });
    if (!sessionIdSchema.safeParse(request.params.id).success)
      return reply.code(404).send({ error: "Demo session expired." });
    await redis.del(key(request.params.id));
    return reply.code(204).send();
  });
  app.get<{ Params: { id: string } }>("/v1/demo/otp/:id", async (request, reply) => {
    if (!(await checkDemoReadRateLimit(redis, request.ip)).allowed)
      return reply.code(429).send({ error: "Demo rate limit reached." });
    const state = await load(request.params.id);
    if (!state) return reply.code(404).send({ error: "Demo session expired." });
    const nextPlan = await planFor(state);
    return {
      ...response(request.params.id, state, state.status === "active"),
      nextOrder: nextPlan.orderedChannels,
    };
  });
}
