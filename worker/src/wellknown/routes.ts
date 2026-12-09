import { Hono } from "hono";
import type { Env } from "../env";

/**
 * Digital Asset Links for Mobile Wallet Adapter identity verification: the app's identity uri is this Worker's
 * origin, and wallets (Phantom) check that the calling package app.moonmatch is signed with this certificate.
 * Without it Phantom flags the app as unverified, refuses to reuse a connection (reauthorize) and asks to Connect
 * before every signature.
 */
export const ANDROID_PACKAGE = "app.moonmatch";
/** SHA-256 of the EAS release signing certificate (read from the v1.1.0 APK's v2 signing block). */
export const SIGNING_CERT_SHA256 =
  "1B:8D:A6:50:9D:08:2C:29:DC:7D:F3:98:84:D9:6A:6C:A1:09:51:33:0F:80:89:11:CB:0E:FF:BC:36:53:CD:D5";

export const ASSET_LINKS = [
  {
    relation: ["delegate_permission/common.handle_all_urls"],
    target: {
      namespace: "android_app",
      package_name: ANDROID_PACKAGE,
      sha256_cert_fingerprints: [SIGNING_CERT_SHA256],
    },
  },
];

/** 128 px app icon, shown by wallets next to the app name (identity.icon = "icon.png"). */
const ICON_PNG_BASE64 =
  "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";

export function wellKnownRoutes() {
  const r = new Hono<{ Bindings: Env }>();
  r.get("/.well-known/assetlinks.json", (c) =>
    c.json(ASSET_LINKS, 200, { "Cache-Control": "public, max-age=3600" }),
  );
  r.get("/icon.png", () => {
    const bytes = Uint8Array.from(atob(ICON_PNG_BASE64), (ch) =>
      ch.charCodeAt(0),
    );
    return new Response(bytes, {
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": "public, max-age=86400",
      },
    });
  });
  return r;
}
