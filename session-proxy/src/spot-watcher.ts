const POLL_INTERVAL_MS = 5_000;

export class SpotWatcher {
  private readonly imdsBase: string;

  constructor(imdsBase = "http://169.254.169.254/latest") {
    this.imdsBase = imdsBase;
  }

  async getImdsToken(): Promise<string> {
    const res = await fetch(`${this.imdsBase}/api/token`, {
      method: "PUT",
      headers: { "X-aws-ec2-metadata-token-ttl-seconds": "21600" },
    });
    if (!res.ok) {
      throw new Error(`IMDS token fetch failed: HTTP ${res.status}`);
    }
    return res.text();
  }

  async checkInterruption(token: string): Promise<boolean> {
    const res = await fetch(`${this.imdsBase}/meta-data/spot/instance-action`, {
      headers: { "X-aws-ec2-metadata-token": token },
    });
    return res.status === 200;
  }

  start(onInterruption: () => Promise<void>): ReturnType<typeof setInterval> {
    let token: string | null = null;

    const poll = async () => {
      try {
        if (!token) {
          token = await this.getImdsToken();
        }
        const interrupted = await this.checkInterruption(token);
        if (interrupted) {
          console.log("[spot-watcher] Interruption detected. Initiating graceful shutdown.");
          await onInterruption();
        }
      } catch (err) {
        console.error("[spot-watcher] Poll error:", err);
        token = null;
      }
    };

    return setInterval(() => void poll(), POLL_INTERVAL_MS);
  }
}
