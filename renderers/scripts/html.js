// A small HTML site: rendered in a nested iframe from srcdoc, sandboxed
// again without allow-same-origin, so it gets an opaque origin of its own.
// Module-shaped so a later body (the site editor's draft, plans/42) swaps
// the srcdoc in place instead of reloading the frame.
export default function mount(host, params) {
  const frame = el("iframe.site", {
    sandbox: "allow-scripts allow-forms allow-popups allow-modals",
    referrerpolicy: "no-referrer",
    title: params.title || "Site",
  });
  const draw = (p) => {
    frame.srcdoc = p.body || "";
    if (p.title) document.title = p.title;
  };
  draw(params);
  host.replaceChildren(frame);
  return { update: draw, unmount: () => frame.remove() };
}
