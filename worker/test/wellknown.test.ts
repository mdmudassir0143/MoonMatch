import { describe, expect, it } from 'vitest';
import { ANDROID_PACKAGE, SIGNING_CERT_SHA256, wellKnownRoutes } from '../src/wellknown/routes';

describe('Digital Asset Links for MWA identity verification', () => {
  it('serves assetlinks.json with the app package and its signing fingerprint', async () => {
    const res = await wellKnownRoutes().request('/.well-known/assetlinks.json');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('application/json');
    const body = (await res.json()) as Array<{ relation: string[]; target: Record<string, unknown> }>;
    expect(Array.isArray(body)).toBe(true);
    expect(body[0].relation).toContain('delegate_permission/common.handle_all_urls');
    expect(body[0].target).toEqual({
      namespace: 'android_app',
      package_name: ANDROID_PACKAGE,
      sha256_cert_fingerprints: [SIGNING_CERT_SHA256],
    });
    expect(SIGNING_CERT_SHA256).toMatch(/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
  });

  it('serves the app icon as a PNG', async () => {
    const res = await wellKnownRoutes().request('/icon.png');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('image/png');
    const bytes = new Uint8Array(await res.arrayBuffer());
    expect([...bytes.slice(0, 4)]).toEqual([0x89, 0x50, 0x4e, 0x47]);
  });
});
