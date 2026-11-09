// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import type { Plugin } from "vite";

/** 开发预览里的语音中转（线上由 src/server.ts 处理） */
function devVoiceProxy(): Plugin {
  return {
    name: "dev-voice-proxy",
    apply: "serve",
    async configureServer(server) {
      const { WebSocketServer, WebSocket } = await import("ws");
      const { DOUBAO_WSS, VOICE_PATH, verifyTeacher } = await import("./src/lib/voice-proxy");
      const wss = new WebSocketServer({ noServer: true });
      server.httpServer?.on("upgrade", async (req, socket, head) => {
        const url = new URL(req.url ?? "/", "http://x");
        if (url.pathname !== VOICE_PATH) return;
        const ok = await verifyTeacher(url.searchParams.get("token"), process.env);
        const key = process.env["DOUBAO_API_KEY"];
        if (!ok || !key) { socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n"); socket.destroy(); return; }
        wss.handleUpgrade(req, socket, head, (client) => {
          const up = new WebSocket(DOUBAO_WSS, { headers: { "X-Api-Key": key } });
          const early: string[] = [];
          client.on("message", (d) => { const s = d.toString(); if (up.readyState === WebSocket.OPEN) up.send(s); else early.push(s); });
          up.on("open", () => { early.splice(0).forEach((s) => up.send(s)); });
          up.on("message", (d) => client.readyState === WebSocket.OPEN && client.send(d.toString()));
          const close = () => { client.close(); up.close(); };
          up.on("close", close); up.on("error", close); client.on("close", close); client.on("error", close);
        });
      });
    },
  };
}

export default defineConfig({
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
  vite: { plugins: [devVoiceProxy()] },
});
