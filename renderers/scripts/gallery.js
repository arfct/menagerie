// The gallery page's entry (src/README.md, The gallery page). The scene is
// the website's own module, bundled here from where it lives.
import { createGallery } from "../../worker/app/lib/gallery/scene.ts";
import { galleryPage } from "./gallery-page.js";
import { hostOf } from "./host.js";

const host = hostOf(window);
if (host.app) {
  window.menagerie = galleryPage({ win: window, container: document.getElementById("field"), post: host.post, createGallery });
  host.post({ ready: true });
}
