// Same-origin /api proxy for the local verify server only. Never used by production builds.
import { preview } from "vite";
import { localApi } from "./runtime.mjs";

const [port, target] = process.argv.slice(2);
const origin = `http://127.0.0.1:${port}`;
await preview({
    preview: {
        host: "127.0.0.1",
        port: Number(port),
        strictPort: true,
        ...(target
            ? {
                  proxy: {
                      "/api/": {
                          target: localApi(target),
                          changeOrigin: true,
                          rewrite: (path) => path.replace(/^\/api\/(?!v\d+\/)/, "/api/v1/"),
                          configure(proxy) {
                              proxy.on("proxyReq", (out, req) => {
                                  // Only the same-origin browser may write. The server verify stack allows
                                  // localhost:5173; translate our random port to that local-only origin.
                                  if (req.headers.origin === origin)
                                      out.setHeader("Origin", "http://localhost:5173");
                                  out.setHeader("X-Forwarded-Proto", "https");
                              });
                          },
                      },
                  },
              }
            : {}),
    },
});
