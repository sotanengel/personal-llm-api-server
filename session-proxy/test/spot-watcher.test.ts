import { describe, it, expect, vi, afterEach } from "vitest";

const mockFetch = vi.fn();
vi.stubGlobal("fetch", mockFetch);

describe("SpotWatcher", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("returns false (not interrupted) when IMDS returns 404", async () => {
    mockFetch
      .mockResolvedValueOnce({ text: async () => "test-token", ok: true })
      .mockResolvedValueOnce({ status: 404 });

    const { SpotWatcher } = await import("../src/spot-watcher.js");
    const watcher = new SpotWatcher("http://169.254.169.254");
    const token = await watcher.getImdsToken();
    const interrupted = await watcher.checkInterruption(token);

    expect(interrupted).toBe(false);
  });

  it("returns true (interrupted) when IMDS returns 200", async () => {
    mockFetch
      .mockResolvedValueOnce({ text: async () => "test-token", ok: true })
      .mockResolvedValueOnce({
        status: 200,
        json: async () => ({ action: "terminate", time: "2026-05-20T12:00:00Z" }),
      });

    const { SpotWatcher } = await import("../src/spot-watcher.js");
    const watcher = new SpotWatcher("http://169.254.169.254");
    const token = await watcher.getImdsToken();
    const interrupted = await watcher.checkInterruption(token);

    expect(interrupted).toBe(true);
  });

  it("throws when IMDS token fetch fails", async () => {
    mockFetch.mockResolvedValueOnce({ ok: false, status: 500, text: async () => "error" });

    const { SpotWatcher } = await import("../src/spot-watcher.js");
    const watcher = new SpotWatcher("http://169.254.169.254");

    await expect(watcher.getImdsToken()).rejects.toThrow();
  });
});
