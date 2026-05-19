import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
} from "@aws-sdk/client-s3";
import type { Session } from "./session-store.js";

export class S3SessionClient {
  private readonly client: S3Client;
  private readonly bucket: string;

  constructor(bucket: string, region: string) {
    this.bucket = bucket;
    this.client = new S3Client({ region });
  }

  async saveSession(session: Session): Promise<void> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: `sessions/${session.session_id}.json`,
        Body: JSON.stringify(session),
        ContentType: "application/json",
      }),
    );
  }

  async saveSnapshot(sessions: Session[]): Promise<void> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: "snapshot/latest.json",
        Body: JSON.stringify(sessions),
        ContentType: "application/json",
      }),
    );
  }

  async loadSnapshot(): Promise<Session[] | null> {
    try {
      await this.client.send(
        new HeadObjectCommand({
          Bucket: this.bucket,
          Key: "snapshot/latest.json",
        }),
      );
      const response = await this.client.send(
        new GetObjectCommand({
          Bucket: this.bucket,
          Key: "snapshot/latest.json",
        }),
      );
      const body = await response.Body!.transformToString();
      return JSON.parse(body) as Session[];
    } catch (err) {
      const error = err as Error & { name?: string };
      if (error.name === "NoSuchKey" || error.name === "NotFound") {
        return null;
      }
      throw err;
    }
  }
}
