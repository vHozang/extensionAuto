import { parseShopifyAdminUrl } from './shared/policy';
import type { NavigationResult } from './shared/types';

export interface ExecuteNavigationMessage {
  type: 'EXECUTE_SAFE_NAVIGATION';
  tabId: number;
  expectedStoreId: string;
  previousHref?: string | null;
  command?:
    | { kind: 'discover'; scope: 'main' | 'settings' }
    | { kind: 'discover-children'; mainHref: string; excludedHrefs: string[] }
    | { kind: 'navigate'; href: string }
    | { kind: 'ping' };
}

export interface BackgroundChromeApi {
  getTab(tabId: number): Promise<{ id?: number; url?: string } | undefined>;
  sendToTab(tabId: number, message: unknown): Promise<NavigationResult>;
  injectScript?(tabId: number, file: string): Promise<void>;
}

function isMessage(value: unknown): value is ExecuteNavigationMessage {
  if (!value || typeof value !== 'object') return false;
  const message = value as Record<string, unknown>;
  if (!message.command || typeof message.command !== 'object') return false;
  const command = message.command as Record<string, unknown>;
  const validCommand =
    command.kind === 'ping' ||
    (command.kind === 'navigate' && typeof command.href === 'string') ||
    (command.kind === 'discover' && (command.scope === 'main' || command.scope === 'settings')) ||
    (command.kind === 'discover-children' && typeof command.mainHref === 'string' &&
      Array.isArray(command.excludedHrefs) && command.excludedHrefs.every((href) => typeof href === 'string'));
  return (
    message.type === 'EXECUTE_SAFE_NAVIGATION' &&
    typeof message.tabId === 'number' &&
    Number.isInteger(message.tabId) &&
    message.tabId > 0 &&
    typeof message.expectedStoreId === 'string' &&
    (message.previousHref === undefined || message.previousHref === null || typeof message.previousHref === 'string') &&
    validCommand
  );
}

const unsupported = (message: string): NavigationResult => ({
  ok: false,
  code: 'UNSUPPORTED_TAB',
  message,
});

export async function handleMessage(
  message: unknown,
  chromeApi: BackgroundChromeApi,
): Promise<NavigationResult> {
  if (!isMessage(message)) return unsupported('Invalid navigation command');
  let tab: { id?: number; url?: string } | undefined;
  try {
    tab = await chromeApi.getTab(message.tabId);
  } catch {
    return unsupported('Pinned tab is unavailable');
  }
  const location = tab?.url ? parseShopifyAdminUrl(tab.url) : null;
  if (!location || location.storeId !== message.expectedStoreId) {
    return unsupported('Pinned tab is unavailable or left the selected Shopify store');
  }
  try {
    return await chromeApi.sendToTab(message.tabId, {
      type: 'RUN_SAFE_NAVIGATION',
      expectedStoreId: message.expectedStoreId,
      previousHref: message.previousHref ?? null,
      command: message.command,
    });
  } catch {
    if (chromeApi.injectScript) {
      try {
        await chromeApi.injectScript(message.tabId, 'src/content/listener.js');
        await new Promise((resolve) => setTimeout(resolve, 150));
        return await chromeApi.sendToTab(message.tabId, {
          type: 'RUN_SAFE_NAVIGATION',
          expectedStoreId: message.expectedStoreId,
          previousHref: message.previousHref ?? null,
          command: message.command,
        });
      } catch {
        // Fall through to error
      }
    }
    return {
      ok: false,
      code: 'INJECTION_FAILED',
      message: 'Chưa kết nối được với tab Shopify. Hãy tải lại tab Shopify rồi bấm Bắt đầu.',
    };
  }
}

if (typeof chrome !== 'undefined') {
  if (chrome.sidePanel?.setPanelBehavior) {
    chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
  }
  if (chrome.runtime?.onInstalled) {
    chrome.runtime.onInstalled.addListener(() => {
      chrome.sidePanel?.setPanelBehavior?.({ openPanelOnActionClick: true })?.catch?.(() => {});
    });
  }
  if (chrome.runtime?.onMessage) {
    const chromeApi: BackgroundChromeApi = {
      getTab: (tabId) => chrome.tabs.get(tabId),
      sendToTab: (tabId, message) => chrome.tabs.sendMessage(tabId, message),
      injectScript: async (tabId, file) => {
        if (chrome.scripting?.executeScript) {
          await chrome.scripting.executeScript({
            target: { tabId },
            files: [file],
          });
        }
      },
    };
    chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
      if (message?.type !== 'EXECUTE_SAFE_NAVIGATION') return false;
      void handleMessage(message, chromeApi).then(sendResponse);
      return true;
    });
  }
}
