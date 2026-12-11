import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

/**
 * Production builds get a strict Content-Security-Policy: the page may only run its own
 * scripts and only talk to the map tiles, place search and (if configured) Supabase.
 */
function csp(env: Record<string, string>): Plugin {
  const supabase = env.VITE_SUPABASE_URL ? new URL(env.VITE_SUPABASE_URL).origin : "";
  const feed = env.VITE_CALENDAR_FEED_URL ? new URL(env.VITE_CALENDAR_FEED_URL).origin : "";
  const connect = ["'self'", "https://tiles.openfreemap.org", "https://photon.komoot.io", supabase, feed, env.CSP_EXTRA_CONNECT]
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
  // link previews (WhatsApp, iMessage, Telegram) need an absolute image URL; the deploy sets SITE_URL
  const site = env.SITE_URL ? env.SITE_URL.replace(/\/?$/, "/") : "";
  const image = `${site || env.BASE_PATH || "/"}og.jpg`;
  return {
    name: "sidequest-csp",
    apply: "build",
    transformIndexHtml: () => [
      { tag: "meta", attrs: { "http-equiv": "Content-Security-Policy", content: policy }, injectTo: "head-prepend" },
      { tag: "meta", attrs: { name: "referrer", content: "strict-origin-when-cross-origin" }, injectTo: "head-prepend" },
      { tag: "meta", attrs: { property: "og:image", content: image }, injectTo: "head" },
      { tag: "meta", attrs: { property: "og:image:width", content: "1200" }, injectTo: "head" },
      { tag: "meta", attrs: { property: "og:image:height", content: "630" }, injectTo: "head" },
      { tag: "meta", attrs: { property: "og:image:alt", content: "New quest · משימה חדשה" }, injectTo: "head" },
      { tag: "meta", attrs: { name: "twitter:image", content: image }, injectTo: "head" },
      ...(site ? [{ tag: "meta", attrs: { property: "og:url", content: site }, injectTo: "head" as const }] : []),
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
