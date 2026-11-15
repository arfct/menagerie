import { redirect } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { apiCall, errorOf } from "../lib/api.server";
import type { Deleted } from "../lib/types";

// Recently deleted (plans/62, decision 4): what went in the last 30 days,
// restored or purged from here. Purging is this page's alone.

export const getDeleted = createServerFn().handler(async () => {
  const res = await apiCall<{ items: Deleted[] }>("/me/deleted");
  if (res.status === 401) throw redirect({ href: "/login?next=/deleted" });
  return { items: res.ok ? res.data.items : [] };
});

export const deletedWrite = createServerFn({ method: "POST" })
  .validator((form: FormData) => form)
  .handler(async ({ data: form }): Promise<{ error?: string | null }> => {
    const intent = String(form.get("intent"));
    const id = encodeURIComponent(String(form.get("id") ?? ""));
    if (intent === "restore") {
      const res = await apiCall(`/me/deleted/${id}/restore`, { method: "POST" });
      return res.ok ? {} : { error: errorOf(res, "Could not restore it") };
    }
    if (intent === "purge") {
      const res = await apiCall(`/me/deleted/${id}`, { method: "DELETE" });
      return res.ok ? {} : { error: errorOf(res, "Could not delete it") };
    }
    if (intent === "empty") {
      const res = await apiCall("/me/deleted", { method: "DELETE" });
      return res.ok ? {} : { error: errorOf(res, "Could not empty it") };
    }
    return { error: "Unknown action" };
  });
