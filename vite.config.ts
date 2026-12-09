import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

/**
 * Production builds get a strict Content-Security-Policy: the page may only run its own
 * scripts and only talk to the map tiles, place search and (if configured) Supabase.
 */
function csp(env: Record<string, string>): Plugin {
  const supabase = env.VITE_SUPABASE_URL ? new URL(env.VITE_SUPABASE_URL).origin : "";
  const connect = ["'self'", "https://tiles.openfreemap.org", "https://photon.komoot.io", supabase, env.CSP_EXTRA_CONNECT]
    .filter(Boolean)
    .join(" ");
  const policy = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://tiles.openfreemap.org",
    "font-src 'self' data:",
    `connect-src ${connect}`,
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'none'",
  ].join("; ");
  return {
    name: "sidequest-csp",
    apply: "build",
    transformIndexHtml: () => [
      { tag: "meta", attrs: { "http-equiv": "Content-Security-Policy", content: policy }, injectTo: "head-prepend" },
      { tag: "meta", attrs: { name: "referrer", content: "strict-origin-when-cross-origin" }, injectTo: "head-prepend" },
    ],
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  return {
    // GitHub Pages serves the site under /<repo>/; the deploy workflow sets BASE_PATH
    base: env.BASE_PATH || "/",
    plugins: [react(), csp(env)],
  };
});
