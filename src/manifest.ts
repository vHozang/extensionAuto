import { defineManifest } from '@crxjs/vite-plugin';

export default defineManifest({
  manifest_version: 3,
  name: 'Shopify Safe Navigator',
  version: '0.1.0',
  description: 'Visible, allowlisted navigation checks for an authorized Shopify Admin store.',
  permissions: ['sidePanel', 'storage', 'tabs', 'scripting'],
  host_permissions: ['https://admin.shopify.com/*'],
  action: {
    default_title: 'Shopify Safe Navigator',
  },
  background: {
    service_worker: 'src/background.ts',
    type: 'module',
  },
  content_scripts: [
    {
      matches: ['https://admin.shopify.com/store/*'],
      js: ['src/content/listener.ts'],
      run_at: 'document_idle',
    },
  ],
  side_panel: {
    default_path: 'src/sidepanel/index.html',
  },
});
