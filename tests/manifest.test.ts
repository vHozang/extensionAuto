// @vitest-environment node
import { describe, expect, it } from 'vitest';
import manifestExport from '../src/manifest';

const manifest = await Promise.resolve(
  typeof manifestExport === 'function' ? manifestExport({ mode: 'test', command: 'build' }) : manifestExport,
);

describe('extension manifest', () => {
  it('packages only the required MV3 boundaries', () => {
    expect(manifest.manifest_version).toBe(3);
    expect(manifest.side_panel?.default_path).toBe('src/sidepanel/index.html');
    expect(manifest.background).toEqual({ service_worker: 'src/background.ts', type: 'module' });
    expect(manifest.permissions).toEqual(['sidePanel', 'storage', 'tabs', 'scripting']);
    expect(manifest.host_permissions).toEqual(['https://admin.shopify.com/*']);
    expect(manifest.action).toEqual({ default_title: 'Shopify Safe Navigator' });
    expect(manifest.externally_connectable).toBeUndefined();
  });

  it('loads the narrow content listener only on Shopify Admin store pages', () => {
    expect(manifest.content_scripts).toEqual([
      {
        matches: ['https://admin.shopify.com/store/*'],
        js: ['src/content/listener.ts'],
        run_at: 'document_idle',
      },
    ]);
  });
});
