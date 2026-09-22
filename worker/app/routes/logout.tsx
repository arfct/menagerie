import { redirect } from "react-router";
import type { Route } from "./+types/logout";
import { apiCall } from "../lib/api.server";

export async function action({ request, context }: Route.ActionArgs) {
  const res = await apiCall(context, request, "/auth/logout", { method: "POST" });
  const out = redirect("/");
  for (const c of res.headers.getSetCookie()) out.headers.append("set-cookie", c);
  return out;
}

export function loader() {
  return redirect("/");
}
