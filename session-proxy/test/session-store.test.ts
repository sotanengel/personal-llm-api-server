import { describe, it, expect, beforeEach } from "vitest";
import { SessionStore } from "../src/session-store.js";

describe("SessionStore", () => {
  let store: SessionStore;

  beforeEach(() => {
    store = new SessionStore();
  });

  it("creates a new session and returns it with a UUID id", () => {
    const session = store.create("qwen2.5-coder-32b");
    expect(session.session_id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
    expect(session.model).toBe("qwen2.5-coder-32b");
    expect(session.messages).toEqual([]);
    expect(session.metadata.total_tokens).toBe(0);
    expect(session.metadata.request_count).toBe(0);
  });

  it("retrieves an existing session by id", () => {
    const created = store.create("qwen2.5-coder-32b");
    const retrieved = store.get(created.session_id);
    expect(retrieved).toEqual(created);
  });

  it("returns undefined for unknown session id", () => {
    expect(store.get("non-existent-id")).toBeUndefined();
  });

  it("appends messages and updates metadata", () => {
    const session = store.create("qwen2.5-coder-32b");
    const updated = store.appendMessages(session.session_id, [
      { role: "user", content: "Hello" },
      { role: "assistant", content: "Hi there!" },
    ], 42);

    expect(updated).not.toBeNull();
    expect(updated!.messages).toHaveLength(2);
    expect(updated!.metadata.total_tokens).toBe(42);
    expect(updated!.metadata.request_count).toBe(1);
    expect(updated!.updated_at).not.toBe(updated!.created_at);
  });

  it("returns null when appending to unknown session", () => {
    const result = store.appendMessages("unknown", [{ role: "user", content: "hi" }], 5);
    expect(result).toBeNull();
  });

  it("lists all sessions with pagination", () => {
    store.create("model-a");
    store.create("model-a");
    store.create("model-a");

    const page1 = store.list(2, 0);
    expect(page1).toHaveLength(2);

    const page2 = store.list(2, 2);
    expect(page2).toHaveLength(1);
  });

  it("deletes a session by id", () => {
    const session = store.create("qwen2.5-coder-32b");
    const deleted = store.delete(session.session_id);
    expect(deleted).toBe(true);
    expect(store.get(session.session_id)).toBeUndefined();
  });

  it("returns false when deleting non-existent session", () => {
    expect(store.delete("unknown")).toBe(false);
  });

  it("serializes and deserializes all sessions", () => {
    store.create("model-a");
    store.create("model-b");

    const snapshot = store.toJSON();
    const restored = new SessionStore();
    restored.fromJSON(snapshot);

    expect(restored.list(100, 0)).toHaveLength(2);
  });

  it("fromJSON replaces existing sessions", () => {
    store.create("model-a");
    const snapshot = store.toJSON();

    const newStore = new SessionStore();
    newStore.create("model-b");
    newStore.fromJSON(snapshot);

    const sessions = newStore.list(100, 0);
    expect(sessions.every((s) => s.model === "model-a")).toBe(true);
  });
});
