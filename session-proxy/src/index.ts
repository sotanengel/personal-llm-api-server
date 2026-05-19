import { Hono } from "hono";
import { serve } from "@hono/node-server";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { SessionStore } from "./session-store.js";
import { S3SessionClient } from "./s3-client.js";
import { SpotWatcher } from "./spot-watcher.js";

const S3_BUCKET = process.env.S3_BUCKET ?? "";
const AWS_REGION = process.env.AWS_REGION ?? "us-east-1";
const VLLM_BASE_URL = process.env.VLLM_BASE_URL ?? "http://localhost:8000";
const COGNITO_USER_POOL_ID = process.env.COGNITO_USER_POOL_ID ?? "";
const PORT = parseInt(process.env.PORT ?? "8001", 10);

const store = new SessionStore();
const s3 = S3_BUCKET ? new S3SessionClient(S3_BUCKET, AWS_REGION) : null;

const cognitoIssuer = COGNITO_USER_POOL_ID
  ? `https://cognito-idp.${AWS_REGION}.amazonaws.com/${COGNITO_USER_POOL_ID}`
  : null;
const jwks = cognitoIssuer
  ? createRemoteJWKSet(new URL(`${cognitoIssuer}/.well-known/jwks.json`))
  : null;

const app = new Hono();

async function verifyJwt(authHeader: string | undefined): Promise<boolean> {
  if (!jwks || !cognitoIssuer) return true;
  if (!authHeader?.startsWith("Bearer ")) return false;
  try {
    await jwtVerify(authHeader.slice(7), jwks, { issuer: cognitoIssuer });
    return true;
  } catch {
    return false;
  }
}

app.use("/v1/*", async (c, next) => {
  const authorized = await verifyJwt(c.req.header("Authorization"));
  if (!authorized) return c.json({ error: "Unauthorized" }, 401);
  return next();
});

app.get("/health", async (c) => {
  try {
    const res = await fetch(`${VLLM_BASE_URL}/health`, { signal: AbortSignal.timeout(5000) });
    return c.json({ status: res.ok ? "ok" : "degraded", vllm: res.ok });
  } catch {
    return c.json({ status: "degraded", vllm: false });
  }
});

app.get("/status", (c) => {
  return c.json({
    sessions_count: store.list(1000, 0).length,
    spot_status: "watching",
    s3_configured: !!s3,
  });
});

app.post("/v1/chat/completions", async (c) => {
  const body = await c.req.json<{
    model: string;
    messages: { role: "system" | "user" | "assistant"; content: string }[];
    [key: string]: unknown;
  }>();

  const sessionId = c.req.header("X-Session-ID");
  let session = sessionId ? store.get(sessionId) : undefined;

  if (!session) {
    session = store.create(body.model ?? "qwen2.5-coder-32b", c.req.header("User-Agent"));
  }

  const fullMessages = [...session.messages, ...body.messages];

  const vllmRes = await fetch(`${VLLM_BASE_URL}/v1/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...body, messages: fullMessages }),
  });

  if (!vllmRes.ok) {
    return c.json({ error: await vllmRes.text() }, vllmRes.status as 400 | 500);
  }

  const result = (await vllmRes.json()) as {
    choices: { message: { role: string; content: string } }[];
    usage?: { total_tokens: number };
  };

  const assistantMsg = result.choices[0]?.message;
  if (assistantMsg) {
    store.appendMessages(
      session.session_id,
      [
        ...body.messages,
        { role: assistantMsg.role as "assistant", content: assistantMsg.content },
      ],
      result.usage?.total_tokens ?? 0,
    );
  }

  if (s3) {
    const updated = store.get(session.session_id);
    if (updated) void s3.saveSession(updated);
  }

  return new Response(JSON.stringify(result), {
    status: 200,
    headers: {
      "Content-Type": "application/json",
      "X-Session-ID": session.session_id,
    },
  });
});

app.get("/sessions", (c) => {
  const limit = parseInt(c.req.query("limit") ?? "20", 10);
  const offset = parseInt(c.req.query("offset") ?? "0", 10);
  return c.json(store.list(limit, offset));
});

app.get("/sessions/:id", (c) => {
  const session = store.get(c.req.param("id"));
  if (!session) return c.json({ error: "Session not found" }, 404);
  return c.json(session);
});

app.delete("/sessions/:id", (c) => {
  if (!store.delete(c.req.param("id"))) return c.json({ error: "Session not found" }, 404);
  return c.json({ deleted: true });
});

app.post("/sessions/flush", async (c) => {
  if (!s3) return c.json({ error: "S3 not configured" }, 503);
  const sessions = store.toJSON();
  await s3.saveSnapshot(sessions);
  return c.json({ flushed: sessions.length });
});

app.post("/sessions/restore", async (c) => {
  if (!s3) return c.json({ restored: 0, source: "none" });
  const sessions = await s3.loadSnapshot();
  if (!sessions) return c.json({ restored: 0, source: "empty" });
  store.fromJSON(sessions);
  return c.json({ restored: sessions.length, source: "s3" });
});

async function startServer() {
  if (s3) {
    const sessions = await s3.loadSnapshot();
    if (sessions) {
      store.fromJSON(sessions);
      console.log(`[session-proxy] Session restored: ${sessions.length} sessions loaded`);
    }
  }

  const watcher = new SpotWatcher();
  watcher.start(async () => {
    if (s3) {
      console.log("[spot-watcher] Flushing sessions to S3...");
      await s3.saveSnapshot(store.toJSON());
      console.log("[spot-watcher] Session flush complete.");
    }
    setTimeout(() => process.exit(0), 15_000);
  });

  serve({ fetch: app.fetch, port: PORT });
  console.log(`[session-proxy] Listening on port ${PORT}`);
}

void startServer();

export default app;
