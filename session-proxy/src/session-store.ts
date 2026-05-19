import { v4 as uuidv4 } from "uuid";

export interface OpenAIMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface Session {
  session_id: string;
  created_at: string;
  updated_at: string;
  model: string;
  messages: OpenAIMessage[];
  metadata: {
    client_hint?: string;
    total_tokens: number;
    request_count: number;
  };
}

export class SessionStore {
  private readonly sessions = new Map<string, Session>();

  create(model: string, clientHint?: string): Session {
    const now = new Date().toISOString();
    const session: Session = {
      session_id: uuidv4(),
      created_at: now,
      updated_at: now,
      model,
      messages: [],
      metadata: { client_hint: clientHint, total_tokens: 0, request_count: 0 },
    };
    this.sessions.set(session.session_id, session);
    return session;
  }

  get(sessionId: string): Session | undefined {
    return this.sessions.get(sessionId);
  }

  appendMessages(
    sessionId: string,
    messages: OpenAIMessage[],
    tokensUsed: number,
  ): Session | null {
    const session = this.sessions.get(sessionId);
    if (!session) return null;

    session.messages.push(...messages);
    session.metadata.total_tokens += tokensUsed;
    session.metadata.request_count += 1;
    const now = Date.now();
    const createdMs = new Date(session.created_at).getTime();
    session.updated_at = new Date(Math.max(now, createdMs + 1)).toISOString();
    return session;
  }

  list(limit: number, offset: number): Session[] {
    const all = Array.from(this.sessions.values());
    return all.slice(offset, offset + limit);
  }

  delete(sessionId: string): boolean {
    return this.sessions.delete(sessionId);
  }

  getAll(): Session[] {
    return Array.from(this.sessions.values());
  }

  toJSON(): Session[] {
    return this.getAll();
  }

  fromJSON(sessions: Session[]): void {
    this.sessions.clear();
    for (const session of sessions) {
      this.sessions.set(session.session_id, session);
    }
  }
}
