import { defineConfig, type Connect } from "vite";
import react from "@vitejs/plugin-react";
import { POST as mcp } from "./app/mcp/route";
import { GET as job } from "./app/api/job/route";

const local: Connect.NextHandleFunction = async (req, res, next) => {
  const path = req.url?.split("?")[0];
  if (path != "/api/job" && path != "/mcp") return next();
  const host = req.headers.host || "";
  const origin = req.headers.origin;
  if (
    !/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) ||
    (origin && origin !== "http://" + host)
  ) {
    res.writeHead(403);
    res.end();
    return;
  }
  const method = req.method || "GET";
  if (method !== "POST" && !(path === "/api/job" && method === "GET")) {
    res.writeHead(405);
    res.end();
    return;
  }
  if (
    method === "POST" &&
    !req.headers["content-type"]?.startsWith("application/json")
  ) {
    res.writeHead(415);
    res.end();
    return;
  }
  try {
    let data = "";
    req.setEncoding("utf8");
    for await (const s of req) {
      data += s;
      if (data.length > 700000) {
        res.writeHead(413);
        res.end();
        return;
      }
    }
    const request = new Request("http://" + host + path, {
      method,
      headers: {
        "Content-Type": "application/json",
        "oai-authenticated-user-id": "local",
      },
      body: method === "POST" ? data : undefined,
    });
    const response = await (path === "/mcp" ? mcp : job)(request);
    res.writeHead(response.status, Object.fromEntries(response.headers));
    res.end(await response.text());
  } catch {
    res.writeHead(400);
    res.end();
  }
};
const opts = {
  host: "127.0.0.1",
  port: 5173,
  strictPort: true,
  cors: false,
  fs: { deny: [".env", ".env.*", "*.{crt,pem}", "**/.git/**", "**/.local/**"] },
};
export default defineConfig({
  server: opts,
  preview: opts,
  plugins: [
    react(),
    {
      name: "cam-local",
      configureServer(s) {
        s.middlewares.use(local);
      },
      configurePreviewServer(s) {
        s.middlewares.use(local);
      },
    },
  ],
});
