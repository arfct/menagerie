export interface KeyValue {
  get<T>(key: string): Promise<T | undefined>;
  set(key: string, value: unknown): Promise<void>;
  remove(key: string): Promise<void>;
}

export interface Tab {
  id?: number;
  url?: string;
  title?: string;
}

export type MenuContext = "page" | "link" | "selection" | "image";

export interface MenuItem {
  id: string;
  title: string;
  contexts: readonly [MenuContext, ...MenuContext[]];
}

export interface MenuClick {
  menuItemId: string | number;
  pageUrl?: string;
  linkUrl?: string;
  srcUrl?: string;
  selectionText?: string;
}

export interface Sender {
  tabId?: number;
}

/** Returns a promise to answer the message, or undefined to leave it to another listener. */
export type MessageHandler = (message: unknown, sender: Sender) => Promise<unknown> | undefined;

/** The browser behind one interface: `chrome.*` in Chrome, `browser.*` in Safari. */
export interface Platform {
  local: KeyValue;
  /** Lives for the browser session; falls back to local where the area is missing. */
  session: KeyValue;
  /** Null where the browser has no identity API (Safari). */
  identity: { launchWebAuthFlow(url: string): Promise<string>; redirectUrl(path: string): string } | null;
  tabs: {
    active(): Promise<Tab | undefined>;
    get(id: number): Promise<Tab | undefined>;
    create(url: string): Promise<Tab>;
    remove(id: number): Promise<void>;
    sendMessage<T>(tabId: number, message: unknown): Promise<T>;
    inject(tabId: number, file: string): Promise<void>;
  };
  runtime: {
    sendMessage<T>(message: unknown): Promise<T>;
    onMessage(handler: MessageHandler): void;
  };
  contextMenus: {
    reset(items: readonly MenuItem[]): Promise<void>;
    onClicked(handler: (click: MenuClick, tab?: Tab) => void): void;
  };
  action: {
    /** False where the browser cannot open the popup from code. */
    openPopup(): Promise<boolean>;
    setBadge(text: string): Promise<void>;
  };
  onInstalled(handler: () => void): void;
  onStartup(handler: () => void): void;
}
