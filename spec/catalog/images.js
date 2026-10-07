/* global URL -- in every runtime that reads the catalog: browsers, Workers, and Node. */
// Sized image URLs (plans/27, Sizing). A thing's picture loads from the
// source its data names; some sources serve originals of several megabytes
// unless the URL asks for less. This rewrites URLs for hosts that take a
// size in the URL and passes every other URL through unchanged. It runs
// when a response is serialized, so a stored URL stays as the source named
// it and a better rule reaches old rows without a migration.

/** Widths Wikimedia renders; it rounds any other width up to the next one. */
const WIKIMEDIA_STEPS = [20, 40, 60, 120, 250, 330, 500, 960, 1280, 1920, 3840];

/** The largest Wikimedia step at or under the width, so a card never pulls the next size up. */
const wikimediaStep = (width) => WIKIMEDIA_STEPS.filter((s) => s <= width).pop() ?? WIKIMEDIA_STEPS[0];

const dropTracking = (u) => {
  for (const k of [...u.searchParams.keys()]) if (/^utm_/i.test(k)) u.searchParams.delete(k);
};

/**
 * The URL asking for an image about `width` pixels wide, where the host
 * allows that; otherwise the URL as given.
 * @param {string} url
 * @param {number} width
 * @returns {string}
 */
export function sizedImage(url, width) {
  let u;
  try {
    u = new URL(url);
  } catch {
    return url;
  }
  const host = u.hostname.toLowerCase();
  if (host === "m.media-amazon.com") {
    // IMDb's ._V1_ modifiers apply in order, so a width after a crop scales the cropped picture; one that already names a size is left alone.
    const imdb = u.pathname.match(/\._V1_([^/]*?)\.(jpe?g|png)$/i);
    if (imdb && !/(^|_)(UX|UY|SX|SY|SL|SR)\d/.test(imdb[1])) u.pathname = u.pathname.replace(/\.(jpe?g|png)$/i, `UX${width}_.$1`);
    // Product images carry ._SL{n}_, sometimes after _AC.
    else u.pathname = u.pathname.replace(/_SL(\d+)_\./, (m, n) => (Number(n) > width ? `_SL${width}_.` : m));
    return u.toString();
  }
  if (host === "commons.wikimedia.org" && u.pathname.startsWith("/wiki/Special:FilePath/")) {
    u.searchParams.set("width", String(wikimediaStep(width)));
    return u.toString();
  }
  if (host === "upload.wikimedia.org" || host === "thumb.wikimedia.org") {
    // Thumb paths fail when the original is narrower than asked, which non-free uploads often are; only the tracking goes.
    dropTracking(u);
    return u.toString();
  }
  return url;
}
