import { useState, useSyncExternalStore } from "react";
import { useRoot } from "../lib/session";
import { useSeen } from "../lib/seen";
import { useFramed } from "../lib/framed";
import { Icon } from "./Icon";

// "Save from anywhere" (#128; plans/38, item 4): after a person's first
// save, on the Gallery and Collections, until it is dismissed. Installing
// the app makes /add the share target on Android and desktop (the manifest's
// share_target); the bookmarklet saves the page it is pressed on; an agent
// saves for you. On an iPhone the web cannot be a share target, so it says
// so and points at the bookmarklet in Safari. The browser extension joins
// this list when it ships (plans/14). Not in a frame (plans/70): installing the app
// and a bookmarklet are about the browser, not the host the page sits in.

interface InstallPrompt extends Event { prompt(): Promise<void> }

// The browser offers installing once, early; kept from the moment this module loads.
let offered: InstallPrompt | null = null;
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    offered = e as InstallPrompt;
  });
}

const noSubscribe = () => () => {};
/** What the device can do, read on the client; the server renders as if nothing is known. */
function deviceNow(): string {
  const iphone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1);
  const installed = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
  return [iphone ? "iphone" : "", installed ? "installed" : "", offered ? "prompt" : ""].join(",");
}

/** The bookmarklet: opens Add with the page it was pressed on. */
export function bookmarklet(origin: string): string {
  return `javascript:(()=>{location.href=${JSON.stringify(`${origin}/add?url=`)}+encodeURIComponent(location.href)})()`;
}

export function SaveAnywhere({ className = "" }: { className?: string }) {
  const { origin } = useRoot();
  const seen = useSeen();
  const framed = useFramed();
  const known = useSyncExternalStore(noSubscribe, deviceNow, () => null);
  const [prompted, setPrompted] = useState(false);
  const device = known === null ? null : { iphone: known.includes("iphone"), installed: known.includes("installed"), canPrompt: known.includes("prompt") && !prompted };
  const [copied, setCopied] = useState(false);
  const code = bookmarklet(origin);

  if (framed || !seen.signedIn || !seen.has("first_save") || seen.has("save_anywhere")) return null;

  const install = async () => {
    if (!offered) return;
    await offered.prompt();
    offered = null;
    setPrompted(true);
  };

  return (
    <section className={`type-card save-anywhere ${className}`} aria-labelledby="save-anywhere-title">
      <div className="flex items-start gap-2">
        <h2 id="save-anywhere-title" className="title-serif grow text-[20px] leading-tight">Save from anywhere</h2>
        <button type="button" className="btn btn-icon -mr-2 -mt-2" aria-label="Dismiss" title="Dismiss" onClick={() => void seen.mark("save_anywhere", { refresh: true })}><Icon name="close" /></button>
      </div>
      <ul className="mt-3 flex flex-col gap-3 body-medium">
        {device?.iphone ? (
          <li>On an iPhone, the web can't be a share target. Until there's an app, use the bookmarklet in Safari.</li>
        ) : (
          !device?.installed && (
            <li>
              {device?.canPrompt ? <button type="button" className="link-button" onClick={() => void install()}>Install Menagerie</button> : <>Install Menagerie from your browser's menu</>}
              <span className="muted">, then share to it from any app.</span>
            </li>
          )
        )}
        <li>
          {device?.iphone ? (
            <>
              <button type="button" className="link-button" onClick={() => void navigator.clipboard.writeText(code).then(() => setCopied(true))}>{copied ? "Copied" : "Copy the bookmarklet"}</button>
              <span className="muted">, bookmark any page, and paste it as the bookmark's address.</span>
            </>
          ) : (
            <>
              {/* React refuses javascript: addresses in props, so the link gets its address as it mounts. */}
              <a ref={(el) => { el?.setAttribute("href", code); }} className="btn btn-tonal bookmarklet" draggable onClick={(e) => e.preventDefault()}>Save to Menagerie</a>
              <span className="muted mt-1 block">Drag it to your bookmarks bar, then press it on any page to save that page.</span>
            </>
          )}
        </li>
        <li>
          {/* The page at /mcp is the agent-connection page: one-line setup for each host. */}
          <a href="/mcp" className="link">Connect your agent</a>
          <span className="muted">: Claude, ChatGPT, or the command line saves for you.</span>
        </li>
      </ul>
    </section>
  );
}
