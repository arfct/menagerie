// A small HTML site: rendered in a nested iframe from srcdoc, sandboxed
// again without allow-same-origin, so it gets an opaque origin of its own.
const frame = el("iframe.site", {
  sandbox: "allow-scripts allow-forms allow-popups allow-modals",
  referrerpolicy: "no-referrer",
  title: window.params.title || "Site",
});
frame.srcdoc = window.params.body || "";
document.body.replaceChildren(frame);
if (window.params.title) document.title = window.params.title;
