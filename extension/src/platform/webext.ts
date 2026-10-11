import type { KeyValue, MessageHandler, Platform } from "./types";

type Api = typeof chrome;

/** What runtime.sendMessage carries, so a handler's throw reaches the caller as a rejection. */
type Envelope = { ok: true; value: unknown } | { ok: false; error: string };

function keyValue(area: chrome.storage.StorageArea): KeyValue {
  return {
    async get<T>(key: string) {
      const got = await area.get(key);
      return got[key] as T | undefined;
    },
    set: (key, value) => area.set({ [key]: value }),
    remove: (key) => area.remove(key),
    watch(key, handler) {
      area.onChanged?.addListener((changes) => {
        if (key in changes) handler();
      });
    },
  };
}

export function createPlatform(api: Api): Platform {
  const identity = api.identity?.launchWebAuthFlow
    ? {
        async launchWebAuthFlow(url: string) {
          const returned = await api.identity.launchWebAuthFlow({ url, interactive: true });
          if (!returned) throw new Error("Sign-in was cancelled");
          return returned;
        },
        redirectUrl: (path: string) => api.identity.getRedirectURL(path),
      }
    : null;

  return {
    local: keyValue(api.storage.local),
    session: keyValue(api.storage.session ?? api.storage.local),
    identity,
    tabs: {
      async active() {
        const [tab] = await api.tabs.query({ active: true, lastFocusedWindow: true });
        return tab;
      },
      async activeIn(windowId) {
        const [tab] = await api.tabs.query({ active: true, windowId });
        return tab;
      },
      get: (id) => api.tabs.get(id),
      create: (url) => api.tabs.create({ url }),
      remove: (id) => api.tabs.remove(id),
      sendMessage: <T>(tabId: number, message: unknown) => api.tabs.sendMessage(tabId, message) as Promise<T>,
      async inject(tabId, file) {
        await api.scripting.executeScript({ target: { tabId }, files: [file] });
      },
      onActivated(handler) {
        api.tabs.onActivated.addListener((info) => handler(info.tabId, info.windowId));
      },
      onUpdated(handler) {
        api.tabs.onUpdated.addListener((_id, change, tab) => {
          if (change.url !== undefined || change.title !== undefined || change.status === "complete") handler(tab);
        });
      },
    },
    permissions: {
      has: (name) => (api.permissions?.contains ? api.permissions.contains({ permissions: [name as chrome.runtime.ManifestPermission] }) : Promise.resolve(false)),
      request: (name) => (api.permissions?.request ? api.permissions.request({ permissions: [name as chrome.runtime.ManifestPermission] }).catch(() => false) : Promise.resolve(false)),
    },
    windows: {
      async current() {
        return (await api.windows.getCurrent()).id;
      },
    },
    runtime: {
      async sendMessage<T>(message: unknown) {
        const reply = (await api.runtime.sendMessage(message)) as Envelope | undefined;
        if (!reply) throw new Error("The extension did not answer");
        if (!reply.ok) throw new Error(reply.error);
        return reply.value as T;
      },
      onMessage(handler: MessageHandler) {
        api.runtime.onMessage.addListener((message: unknown, sender, sendResponse) => {
          const result = handler(message, { tabId: sender.tab?.id });
          if (result === undefined) return false;
          result.then(
            (value) => sendResponse({ ok: true, value } satisfies Envelope),
            (e: unknown) => sendResponse({ ok: false, error: e instanceof Error ? e.message : String(e) } satisfies Envelope),
          );
          // Chrome keeps the channel open only when the listener returns true.
          return true;
        });
      },
      openOptions: () => api.runtime.openOptionsPage(),
    },
    commands: api.commands?.onCommand ? { onCommand: (handler) => api.commands.onCommand.addListener((name, tab) => handler(name, tab)) } : null,
    contextMenus: {
      async reset(items) {
        await api.contextMenus.removeAll();
        for (const item of items) api.contextMenus.create({ id: item.id, title: item.title, contexts: [...item.contexts] });
      },
      onClicked(handler) {
        api.contextMenus.onClicked.addListener((info, tab) => handler(info, tab));
      },
    },
    action: {
      async openPopup() {
        const open = (api.action as { openPopup?: () => Promise<void> }).openPopup;
        if (typeof open !== "function") return false;
        try {
          await open.call(api.action);
          return true;
        } catch {
          return false;
        }
      },
      setBadge: (text) => api.action.setBadgeText({ text }),
      setPopup: (path) => api.action.setPopup({ popup: path }),
    },
    // No await before open: the browser checks for the user gesture when it is called.
    sidePanel: api.sidePanel?.open
      ? {
          open: (windowId) => api.sidePanel.open({ windowId }),
          setOpenOnAction: (open) => api.sidePanel.setPanelBehavior({ openPanelOnActionClick: open }),
        }
      : null,
    onInstalled: (handler) => api.runtime.onInstalled.addListener(() => handler()),
    onStartup: (handler) => api.runtime.onStartup.addListener(() => handler()),
  };
}
