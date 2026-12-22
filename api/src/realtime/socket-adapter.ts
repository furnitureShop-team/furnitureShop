import type { INestApplicationContext } from '@nestjs/common';
import { IoAdapter } from '@nestjs/platform-socket.io';
import type { Server, ServerOptions } from 'socket.io';

/**
 * Browsers connect through the storefront origin (`/api/socket.io`, proxied by
 * Next.js like the REST API), so the API serves Socket.IO at `/socket.io`.
 */
export const SOCKET_PATH = '/socket.io';

/**
 * Server options chosen to keep the cost per connection low:
 * - WebSocket only: no long-polling requests hitting the API every few seconds;
 * - clients only listen (all writes go through REST), so tiny frames suffice;
 * - no per-message compression (CPU and memory per socket);
 * - heartbeats every 25 s keep idle connections alive behind the proxies
 *   (nginx proxy_read_timeout is 60 s) and detect dead peers within ~45 s.
 */
export const realtimeServerOptions: Partial<ServerOptions> = {
  path: SOCKET_PATH,
  // Next.js redirects "/api/socket.io/" (trailing slash) and proxies
  // "/api/socket.io?EIO=4…" as "/socket.io?EIO=4…".
  addTrailingSlash: false,
  serveClient: false,
  transports: ['websocket'],
  allowUpgrades: false,
  pingInterval: 25_000,
  pingTimeout: 20_000,
  connectTimeout: 10_000,
  maxHttpBufferSize: 4 * 1024,
  perMessageDeflate: false,
  httpCompression: false,
};

export class AppSocketAdapter extends IoAdapter {
  constructor(
    app: INestApplicationContext,
    private readonly allowedOrigins: readonly string[] = [],
  ) {
    super(app);
  }

  override createIOServer(port: number, options?: ServerOptions): Server {
    const allowedOrigins = new Set(this.allowedOrigins);

    return super.createIOServer(port, {
      ...options,
      ...realtimeServerOptions,
      // Browsers always send Origin on WebSocket handshakes: refuse other
      // sites (cross-site WebSocket hijacking). Requests without Origin are
      // non-browser clients and still need a valid token or session cookie.
      allowRequest: (request, callback) => {
        const origin = request.headers.origin;
        callback(null, !origin || allowedOrigins.has(origin));
      },
    } as ServerOptions) as Server;
  }
}
