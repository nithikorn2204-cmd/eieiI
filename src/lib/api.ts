import type {RealtimeEvent} from '../types.ts';

// Session token is kept strictly in JS memory (never written to localStorage/sessionStorage).
let authToken: string | null = null;

export function setAuthToken(token: string | null): void {
  authToken = token;
}

export function getAuthToken(): string | null {
  return authToken;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function apiRequest<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
    body?: unknown;
  } = {},
): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (authToken) {
    headers['Authorization'] = `Bearer ${authToken}`;
  }

  const response = await fetch(path, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const text = await response.text();
  let data: unknown = null;
  let parsedJson = false;
  if (text) {
    try {
      data = JSON.parse(text);
      parsedJson = true;
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    const parsedError =
      parsedJson &&
      typeof data === 'object' &&
      data !== null &&
      'error' in data &&
      typeof (data as {error: unknown}).error === 'string'
        ? (data as {error: string}).error
        : null;
    const message =
      response.status === 404 && !parsedError
        ? 'ไม่พบระบบหลังบ้าน (/api) บนโดเมนนี้ กรุณาใช้งานผ่านลิงก์แอปที่มีเซิร์ฟเวอร์ Node.js รองรับ'
        : parsedError ?? (!parsedJson && text ? 'รูปแบบข้อมูลจากเซิร์ฟเวอร์ไม่ถูกต้อง' : `เกิดข้อผิดพลาด (${response.status})`);
    throw new ApiError(message, response.status);
  }

  if (!parsedJson && text) {
    throw new ApiError('รูปแบบข้อมูลจากเซิร์ฟเวอร์ไม่ถูกต้อง', response.status);
  }

  return data as T;
}

// Cross-tab synchronization across /, /technician.html, and /admin.html
const CHANNEL_NAME = 'eiei-computer-sync';
let channel: BroadcastChannel | null = null;

function getChannel(): BroadcastChannel | null {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') {
    return null;
  }
  if (!channel) {
    channel = new BroadcastChannel(CHANNEL_NAME);
  }
  return channel;
}

export function broadcastSync(topic: 'repairs' | 'payments' | 'services' | 'settings' | 'users' | 'all' = 'all'): void {
  const ch = getChannel();
  if (ch) {
    ch.postMessage({topic, at: Date.now()});
  }
}

export function subscribeSync(onSync: (topic: string) => void): () => void {
  const ch = getChannel();
  if (!ch) return () => {};
  const handler = (event: MessageEvent<{topic?: string}>) => {
    onSync(event.data?.topic ?? 'all');
  };
  ch.addEventListener('message', handler);
  return () => ch.removeEventListener('message', handler);
}

/**
 * Real-time server-sent events subscription over fetch() so the Bearer token
 * stays strictly in JS memory and works across separate browsers and devices.
 */
export function subscribeServerEvents(
  onEvent: (event: RealtimeEvent) => void,
  onReconnect?: () => void,
): () => void {
  if (typeof window === 'undefined' || !authToken) return () => {};
  let stopped = false;
  let controller: AbortController | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let hasConnectedOnce = false;
  let retryDelay = 1500;

  async function connect() {
    if (stopped || !authToken) return;
    controller = new AbortController();
    try {
      const response = await fetch('/api/events', {
        method: 'GET',
        headers: {
          Accept: 'text/event-stream',
          Authorization: `Bearer ${authToken}`,
          'Cache-Control': 'no-cache',
        },
        signal: controller.signal,
      });

      if (response.status === 401 || response.status === 403) {
        stopped = true;
        return;
      }
      if (!response.ok || !response.body) {
        throw new Error(`SSE HTTP ${response.status}`);
      }

      retryDelay = 1500;
      if (hasConnectedOnce && onReconnect) {
        onReconnect();
      }
      hasConnectedOnce = true;

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (!stopped) {
        const {done, value} = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, {stream: true});
        const frames = buffer.split('\n\n');
        buffer = frames.pop() ?? '';

        for (const frame of frames) {
          const lines = frame.split('\n');
          let dataLine = '';
          for (const line of lines) {
            if (line.startsWith('data:')) {
              dataLine += line.slice(5).trim();
            }
          }
          if (!dataLine) continue;
          try {
            const parsed = JSON.parse(dataLine) as RealtimeEvent;
            if (parsed && typeof parsed.type === 'string') {
              onEvent(parsed);
            }
          } catch {
            // Ignore malformed chunk
          }
        }
      }
    } catch {
      // Connection dropped or aborted; retry below unless stopped
    }

    if (!stopped && authToken) {
      reconnectTimer = setTimeout(() => void connect(), retryDelay);
      retryDelay = Math.min(retryDelay * 1.5, 10000);
    }
  }

  void connect();

  return () => {
    stopped = true;
    if (reconnectTimer) clearTimeout(reconnectTimer);
    controller?.abort();
  };
}

export function formatThb(amount: number): string {
  return new Intl.NumberFormat('th-TH', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatDateTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat('th-TH', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function toSafeHttpUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}
