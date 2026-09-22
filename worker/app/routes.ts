import { type RouteConfig, index, route } from "@react-router/dev/routes";

export default [
  index("routes/home.tsx"),
  route("login", "routes/login.tsx"),
  route("logout", "routes/logout.tsx"),
  route("new", "routes/new.tsx"),
  route("saved", "routes/saved.tsx"),
  route("settings", "routes/settings.tsx"),
  route("import", "routes/import.tsx"),
  route("c/:id", "routes/collection.tsx"),
  route("e/:id", "routes/entity.tsx"),
  route("p/:handle", "routes/person.tsx"),
  route("lab/gallery", "routes/lab.gallery.tsx"),
] satisfies RouteConfig;
