import { createServerFn } from "@tanstack/react-start";
import { apiCall, env } from "../lib/api.server";
import { feedbackEnabled } from "../lib/feedback/gate";
import type { Person } from "../lib/types";

// The viewer and the rail (plans/23): what every page needs, loaded once
// and kept until a write changes it.

/** A collection as the rail lists it (GET /me/nav). */
export interface NavCollection { id: string; title: string; kind: string; slug: string | null; item_type: string | null; item_subtype: string | null; updated_at: string }

export interface Session {
  me: Person | null;
  nav: NavCollection[];
  /** People who added the viewer to their Friends since the viewer last looked (plans/48), counted on Sharing in the rail. */
  waiting: number;
  /** Unread notifications that ask for attention (plans/49), shown as the bell's dot. */
  inbox: number;
  origin: string;
  renderOrigin: string;
  devLogin: boolean;
  /** Whether the viewer sees "Send feedback" (#253). */
  feedback: boolean;
  /** Where the feedback sheet sends reports. */
  feedbackRelay: string;
}

export const getSession = createServerFn().handler(async (): Promise<Session> => {
  const [me, nav] = await Promise.all([apiCall<Person>("/me"), apiCall<{ collections: NavCollection[]; waiting: { friends: number; inbox: number } }>("/me/nav")]);
  const e = env();
  return { me: me.ok ? me.data : null, nav: nav.ok ? nav.data.collections : [], waiting: nav.ok ? nav.data.waiting.friends : 0, inbox: nav.ok ? nav.data.waiting.inbox : 0, origin: e.PUBLIC_ORIGIN, renderOrigin: e.RENDER_ORIGIN, devLogin: e.DEV_LOGIN === "1", feedback: feedbackEnabled(e.FEEDBACK_HANDLES, me.ok ? me.data.handle : undefined, import.meta.env.DEV), feedbackRelay: e.FEEDBACK_RELAY ?? "https://feedback.artifact.com" };
});
