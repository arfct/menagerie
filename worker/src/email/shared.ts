import type { Env } from "../../workers/env";
import { isBlocked } from "../access/roleFor";
import { resendMailer } from "../auth/email";
import { getPerson } from "../auth/people";
import { ensureSlug, type CollectionRow } from "../collections/store";
import { collectionIdPath } from "../slug";
import { isUnsubscribed, unsubscribeHeaders, unsubscribeLinks } from "./unsubscribe";

// Share emails (decided 2026-10-17): when a collection is shared with a
// person, by handle, by an address already on their account, or by approving
// their request, they hear by email as well as in the app. Only a share with
// one person: sharing with Friends, a group, a link, or everyone emails no
// one. Every share email can be stopped, by its footer, by the one-click
// headers, or in Settings.

/** Whether the person already holds a grant on the collection, so a role change isn't news. */
export async function holdsGrant(env: Env, collectionId: string, personId: string): Promise<boolean> {
  const row = await env.DB.prepare("SELECT 1 AS x FROM access_grant WHERE resource_kind = 'entity' AND resource_id = ? AND principal_kind = 'person' AND principal_id = ?")
    .bind(collectionId, personId)
    .first();
  return row !== null;
}

/** Emails `personId` that `sharerId` shared the collection with them, or let them in, unless they stopped share emails. */
export async function emailShare(env: Env, input: { sharerId: string; personId: string; collection: CollectionRow; approved?: boolean }): Promise<void> {
  const mailer = resendMailer(env);
  if (!mailer || input.sharerId === input.personId || (await isBlocked(env, input.sharerId, input.personId))) return;
  const to = await env.DB.prepare("SELECT email FROM auth_identity WHERE person_id = ? AND email IS NOT NULL AND email NOT LIKE '%@privaterelay.appleid.com' ORDER BY created_at LIMIT 1")
    .bind(input.personId)
    .first<{ email: string }>()
    // A relay address is the person's too; use it when it's the only one.
    ?? (await env.DB.prepare("SELECT email FROM auth_identity WHERE person_id = ? AND email IS NOT NULL ORDER BY created_at LIMIT 1").bind(input.personId).first<{ email: string }>());
  if (!to || (await isUnsubscribed(env, to.email))) return;
  const sharer = await getPerson(env, input.sharerId);
  if (!sharer) return;
  const title = (JSON.parse(input.collection.body ?? "{}") as { title?: string }).title ?? "a collection";
  // The readable address (plans/68), /@{owner}/{slug}; the permanent /c/{title-slug}-{id} when the owner is gone.
  const owner = input.collection.owner_id === sharer.id ? sharer : await getPerson(env, input.collection.owner_id);
  const link = owner ? `${env.PUBLIC_ORIGIN}/@${owner.handle}/${await ensureSlug(env, input.collection)}` : `${env.PUBLIC_ORIGIN}${collectionIdPath({ id: input.collection.id, title })}`;
  const subject = input.approved ? `${sharer.display_name} let you into “${title}”` : `${sharer.display_name} shared “${title}” with you`;
  const line = input.approved ? `${sharer.display_name} (@${sharer.handle}) said yes: you can open “${title}” on Menagerie.` : `${sharer.display_name} (@${sharer.handle}) shared “${title}” with you on Menagerie.`;
  const { page: stop } = await unsubscribeLinks(env, to.email);
  await mailer
    .send({
      to: to.email,
      subject,
      text: `${line}\n\n${link}\n\nDon't want these emails? Unsubscribe: ${stop}\n`,
      html: `<p>${line}</p><p><a href="${link}">${link}</a></p><p style="color:#888">Don't want these emails? <a href="${stop}">Unsubscribe</a>, or turn them off in Settings.</p>`,
      headers: await unsubscribeHeaders(env, to.email),
    })
    .catch((err) => console.error("share email failed", err));
}
