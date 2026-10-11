import { el, wordmark } from "./dom";
import { platform } from "./platform";
import { getSettings, setSettings, type Settings } from "./settings";

// The settings page (plans/41): what the toolbar button opens, and whether
// the right-click items show. The worker applies a change as it is stored.

const app = document.getElementById("app")!;

function choice(name: string, value: string, checked: boolean, label: string, onPick: () => void): HTMLElement {
  const input = el("input", { type: "radio", name, value, checked, onchange: onPick });
  return el("label", { class: "choice" }, input, el("span", {}, label));
}

function render(s: Settings): void {
  const saved = el("p", { class: "muted", ariaLive: "polite" });
  const save = async (change: Partial<Settings>) => {
    render(await setSettings(change));
    app.querySelector(".status")!.textContent = "Saved";
  };
  const sections: HTMLElement[] = [wordmark(), el("h2", {}, "Settings")];
  if (platform.sidePanel) {
    sections.push(
      el(
        "fieldset",
        {},
        el("legend", {}, "The toolbar button opens"),
        choice("toolbar", "sheet", s.toolbar === "sheet", "The share sheet, to save this page", () => void save({ toolbar: "sheet" })),
        choice("toolbar", "panel", s.toolbar === "panel", "The side panel, with your collections", () => void save({ toolbar: "panel" })),
      ),
    );
  }
  const menus = el("input", { type: "checkbox", checked: s.menus, onchange: () => void save({ menus: menus.checked }) });
  sections.push(el("label", { class: "choice" }, menus, el("span", {}, "Show Save page, link, selection, and image when you right-click")));
  sections.push(el("p", { class: "muted" }, "Shortcuts: ⌘⇧S (Ctrl+Shift+S) opens the toolbar button's choice", ...(platform.sidePanel ? [", and ⌥⇧M (Alt+Shift+M) opens the side panel"] : []), ". Change them at chrome://extensions/shortcuts."));
  saved.className = "muted status";
  sections.push(saved);
  app.replaceChildren(...sections);
}

void getSettings().then(render);
