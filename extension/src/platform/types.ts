export interface KeyValue {
  get<T>(key: string): Promise<T | undefined>;
  set(key: string, value: unknown): Promise<void>;
  remove(key: string): Promise<void>;
  /** Calls the handler whenever the key is set or removed, from any extension page. */
  watch(key: string, handler: () => void): void;
}

export interface Tab {
  id?: number;
  windowId?: number;
  url?: string;
  title?: string;
}

export type MenuContext = "page" | "link" | "selection" | "image" | "action";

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
    /** The active tab of one window. */
    activeIn(windowId: number): Promise<Tab | undefined>;
    get(id: number): Promise<Tab | undefined>;
    create(url: string): Promise<Tab>;
    remove(id: number): Promise<void>;
    sendMessage<T>(tabId: number, message: unknown): Promise<T>;
    inject(tabId: number, file: string): Promise<void>;
    /** The person switched to another tab. */
    onActivated(handler: (tabId: number, windowId: number) => void): void;
    /** A tab's URL or title changed, or it finished loading. */
    onUpdated(handler: (tab: Tab) => void): void;
  };
  /** Permissions asked for only when needed (Chrome's optional permissions); elsewhere always refused. */
  permissions: {
    has(name: string): Promise<boolean>;
    /** Asks the person; must run from their click. */
    request(name: string): Promise<boolean>;
  };
  windows: {
    /** The id of the window the calling page belongs to. */
    current(): Promise<number | undefined>;
  };
  runtime: {
    sendMessage<T>(message: unknown): Promise<T>;
    onMessage(handler: MessageHandler): void;
    /** Opens the extension's settings page. */
    openOptions(): Promise<void>;
  };
  /** The manifest's keyboard commands; the handler gets the command's name and the tab it was pressed in. */
  commands: { onCommand(handler: (name: string, tab?: Tab) => void): void } | null;
  contextMenus: {
    reset(items: readonly MenuItem[]): Promise<void>;
    onClicked(handler: (click: MenuClick, tab?: Tab) => void): void;
  };
  action: {
    /** False where the browser cannot open the popup from code. */
    openPopup(): Promise<boolean>;
    setBadge(text: string): Promise<void>;
    /** The page the toolbar button opens; "" opens none, so a click goes to the side panel instead. */
    setPopup(path: string): Promise<void>;
  };
  /**
   * Null where the browser has no side panel (Safari). `open` needs a user
   * gesture, so call it first in a click handler, before any await.
   */
  sidePanel: {
    open(windowId: number): Promise<void>;
    /** Whether a click on the toolbar button opens the side panel (when the button has no popup). */
    setOpenOnAction(open: boolean): Promise<void>;
  } | null;
  onInstalled(handler: () => void): void;
  onStartup(handler: () => void): void;
}
