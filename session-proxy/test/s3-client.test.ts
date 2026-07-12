import { describe, it, expect, vi, beforeEach } from "vitest";
import type { Session } from "../src/session-store.js";

const mockSend = vi.fn();
vi.mock("@aws-sdk/client-s3", () => ({
  S3Client: vi.fn(function MockS3Client() {
    return { send: mockSend };
  }),
  PutObjectCommand: vi.fn(function PutObjectCommand(this: Record<string, unknown>, args: Record<string, unknown>) {
    Object.assign(this, { _type: "PutObject", ...args });
  }),
  GetObjectCommand: vi.fn(function GetObjectCommand(this: Record<string, unknown>, args: Record<string, unknown>) {
    Object.assign(this, { _type: "GetObject", ...args });
  }),
  HeadObjectCommand: vi.fn(function HeadObjectCommand(this: Record<string, unknown>, args: Record<string, unknown>) {
    Object.assign(this, { _type: "HeadObject", ...args });
  }),
}));

const makeSession = (id: string): Session => ({
  session_id: id,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
  model: "qwen2.5-coder-32b",
  messages: [{ role: "user", content: "test" }],
  metadata: { total_tokens: 10, request_count: 1 },
});

describe("S3Client", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("saves a single session to S3", async () => {
    mockSend.mockResolvedValue({});
    const { S3SessionClient } = await import("../src/s3-client.js");
    const client = new S3SessionClient("test-bucket", "us-east-1");

    await client.saveSession(makeSession("session-1"));

    expect(mockSend).toHaveBeenCalledOnce();
    const call = mockSend.mock.calls[0][0];
    expect(call.Key).toBe("sessions/session-1.json");
  });

  it("saves a snapshot of all sessions", async () => {
    mockSend.mockResolvedValue({});
    const { S3SessionClient } = await import("../src/s3-client.js");
    const client = new S3SessionClient("test-bucket", "us-east-1");

    const sessions = [makeSession("s1"), makeSession("s2")];
    await client.saveSnapshot(sessions);

    expect(mockSend).toHaveBeenCalledOnce();
    const call = mockSend.mock.calls[0][0];
    expect(call.Key).toBe("snapshot/latest.json");
  });

  it("loads snapshot when it exists", async () => {
    const sessions = [makeSession("s1")];
    const bodyContent = JSON.stringify(sessions);

    mockSend
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({
        Body: {
          transformToString: async () => bodyContent,
        },
      });

    const { S3SessionClient } = await import("../src/s3-client.js");
    const client = new S3SessionClient("test-bucket", "us-east-1");
    const loaded = await client.loadSnapshot();

    expect(loaded).toHaveLength(1);
    expect(loaded![0].session_id).toBe("s1");
  });

  it("returns null when snapshot does not exist", async () => {
    const err = new Error("NoSuchKey");
    (err as Error & { name: string }).name = "NoSuchKey";
    mockSend.mockRejectedValueOnce(err);

    const { S3SessionClient } = await import("../src/s3-client.js");
    const client = new S3SessionClient("test-bucket", "us-east-1");
    const loaded = await client.loadSnapshot();

    expect(loaded).toBeNull();
  });
});
