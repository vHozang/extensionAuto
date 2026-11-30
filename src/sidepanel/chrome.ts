import type { NavigationResult, SessionState } from '../shared/types';
import { parseShopifyAdminUrl } from '../shared/policy';

const STORAGE_KEY = 'shopifySafeNavigatorSession';

export interface ShopifyTab {
  id: number;
  url: string;
  title: string;
}

export interface ChromeAdapter {
  loadSession(): Promise<unknown>;
  saveSession(state: SessionState): Promise<void>;
  getTabById(tabId: number): Promise<ShopifyTab | null>;
  getActiveShopifyTab(): Promise<ShopifyTab | null>;
  ping(tab: ShopifyTab): Promise<boolean>;
  executeNavigation(
    state: SessionState,
    command?:
      | { kind: 'discover'; scope: 'main' | 'settings' }
      | { kind: 'discover-children'; mainHref: string; excludedHrefs: string[] }
      | { kind: 'navigate'; href: string }
      | { kind: 'ping' },
  ): Promise<NavigationResult>;
}

export const chromeAdapter: ChromeAdapter = {
  async loadSession() {
    const value = await chrome.storage.local.get(STORAGE_KEY);
    return value[STORAGE_KEY];
  },
  async saveSession(state) {
    await chrome.storage.local.set({ [STORAGE_KEY]: state });
  },
  async getTabById(tabId) {
    try {
      const tab = await chrome.tabs.get(tabId);
      if (!tab.id || !tab.url?.startsWith('https://admin.shopify.com/store/')) return null;
      return { id: tab.id, url: tab.url, title: tab.title || 'Shopify Admin' };
    } catch {
      return null;
    }
  },
  async getActiveShopifyTab() {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id || !tab.url?.startsWith('https://admin.shopify.com/store/')) return null;
    return { id: tab.id, url: tab.url, title: tab.title || 'Shopify Admin' };
  },
  async ping(tab) {
    const location = parseShopifyAdminUrl(tab.url);
    if (!location) return false;
    try {
      const result: NavigationResult = await chrome.runtime.sendMessage({
        type: 'EXECUTE_SAFE_NAVIGATION',
        tabId: tab.id,
        expectedStoreId: location.storeId,
        command: { kind: 'ping' },
      });
      return result.ok;
    } catch {
      return false;
    }
  },
  async executeNavigation(state, command) {
    if (!state.targetTabId || !state.targetStoreId) {
      return { ok: false, code: 'UNSUPPORTED_TAB', message: 'No pinned Shopify tab' };
    }
    return chrome.runtime.sendMessage({
      type: 'EXECUTE_SAFE_NAVIGATION',
      tabId: state.targetTabId,
      expectedStoreId: state.targetStoreId,
      previousHref: state.previousHref,
      command,
    });
  },
};
