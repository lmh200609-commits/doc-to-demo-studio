import "./lib/error-capture";

import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m.default ?? m) as ServerEntry,
    );
  }
  return serverEntryPromise;
}

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"} — try/catch alone never fires for those.
async function normalizeCatastrophicSsrResponse(response: Response): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!isH3SwallowedErrorBody(body)) return response;

  console.error(consumeLastCapturedError() ?? new Error(`h3 swallowed SSR error: ${body}`));
  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

function isH3SwallowedErrorBody(body: string): boolean {
  try {
    const payload = JSON.parse(body) as { unhandled?: unknown; message?: unknown };
    return payload.unhandled === true && payload.message === "HTTPError";
  } catch {
    return false;
  }
}

/** 线上（Cloudflare）把浏览器的语音连接转接到豆包 */
async function voiceProxy(request: Request, env: unknown): Promise<Response> {
  const { DOUBAO_WSS, verifyTeacher } = await import("./lib/voice-proxy");
  const vars = { ...(process.env as Record<string, string | undefined>), ...((env ?? {}) as Record<string, string | undefined>) };
  const token = new URL(request.url).searchParams.get("token");
  if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") return new Response("需要 WebSocket", { status: 426 });
  if (!(await verifyTeacher(token, vars))) return new Response("请先登录", { status: 401 });
  const key = vars["DOUBAO_API_KEY"];
  if (!key) return new Response("还没有配置豆包密钥", { status: 500 });
  const up = await fetch(DOUBAO_WSS.replace("wss://", "https://"), { headers: { Upgrade: "websocket", "X-Api-Key": key } });
  const upstream = (up as unknown as { webSocket?: any }).webSocket;
  if (!upstream) return new Response("连接豆包失败", { status: 502 });
  upstream.accept();
  const Pair = (globalThis as any).WebSocketPair;
  const [client, server] = Object.values(new Pair()) as any[];
  server.accept();
  server.addEventListener("message", (e: MessageEvent) => { try { upstream.send(e.data); } catch { /* closed */ } });
  upstream.addEventListener("message", (e: MessageEvent) => { try { server.send(e.data); } catch { /* closed */ } });
  const close = () => { try { server.close(); } catch { /* */ } try { upstream.close(); } catch { /* */ } };
  server.addEventListener("close", close); upstream.addEventListener("close", close);
  server.addEventListener("error", close); upstream.addEventListener("error", close);
  return new Response(null, { status: 101, webSocket: client } as ResponseInit);
}

export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    if (new URL(request.url).pathname === "/api/voice" && (globalThis as any).WebSocketPair) return voiceProxy(request, env);
    try {
      const handler = await getServerEntry();
      const response = await handler.fetch(request, env, ctx);
      return await normalizeCatastrophicSsrResponse(response);
    } catch (error) {
      console.error(error);
      return new Response(renderErrorPage(), {
        status: 500,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }
  },
};
