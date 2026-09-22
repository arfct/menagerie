// Plain text and code: a preformatted block that wraps. Markdown is shown
// as text too until a markdown renderer lands.
const body = window.params.body || "";
document.body.replaceChildren(el("pre.text", body));
if (window.params.title) document.title = window.params.title;
