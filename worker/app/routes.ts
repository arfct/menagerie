import { type RouteConfig, index, prefix, route } from "@react-router/dev/routes";

// The route table from plans/10: a collection's readable form is canonical,
// /c/{id} redirects, the open item and each mode are child routes, and the
// same children serve Saved, which is a collection.

const collectionChildren = (id: string) => [
  route("e/:entityId", "routes/collection.item.tsx", { id: `${id}-item` }),
  route("select", "routes/collection.select.tsx", { id: `${id}-select` }),
  route("reorder", "routes/collection.reorder.tsx", { id: `${id}-reorder` }),
  route("add", "routes/collection.add.tsx", { id: `${id}-add` }),
  route("share", "routes/collection.share.tsx", { id: `${id}-share` }),
];

export default [
  index("routes/home.tsx"),
  route("login", "routes/login.tsx"),
  route("logout", "routes/logout.tsx"),
  route("about", "routes/about.tsx"),
  route("collections", "routes/collections.tsx"),
  route("new", "routes/new.tsx"),
  route("add", "routes/add.tsx"),
  route("share", "routes/share.tsx"),
  route("search", "routes/search.tsx"),
  route("following", "routes/following.tsx"),
  route("settings", "routes/settings.tsx"),
  route("terms", "routes/terms.tsx"),
  route("privacy", "routes/privacy.tsx"),
  route("support", "routes/support.tsx"),
  route("import", "routes/import.tsx"),
  route("saved", "routes/saved.tsx", { id: "saved" }, collectionChildren("saved")),
  route("c/:id/*", "routes/collection-id.tsx"),
  route("e/:id", "routes/entity.tsx"),
  route("p/:handle", "routes/person-redirect.tsx"),
  route("lab/gallery", "routes/lab.gallery.tsx"),
  route("lab/marbles", "routes/lab.marbles.tsx"),
  ...prefix(":handleAt", [
    index("routes/person.tsx"),
    route(":slug", "routes/collection.tsx", { id: "collection" }, collectionChildren("collection")),
  ]),
] satisfies RouteConfig;
