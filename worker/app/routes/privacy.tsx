import { createFileRoute } from "@tanstack/react-router";
import { LegalPage } from "../components/LegalPage";
import { titleHead } from "../lib/meta";

export const Route = createFileRoute("/privacy")({
  head: () => titleHead("Privacy · Menagerie"),
  component: Privacy,
});

function Privacy() {
  return (
    <LegalPage title="Privacy" updated="2 January 2027">
      <p>Menagerie is run by Artifact Creative Foundation. This page says what is stored, why, and who can see it.</p>
      <h2 className="title-medium mt-4">What is stored</h2>
      <p>Your account: a handle, a display name, an optional bio and avatar, and the sign-in identity you used (Google, Apple, or an email address). Your things: the collections you make, the items in them, your notes and statuses, and the order. Activity: who changed what and when, shown to the people who may see that collection. Nothing else is collected about you, unless you choose to send feedback.</p>
      <h2 className="title-medium mt-4">Who sees it</h2>
      <p>Only the people your sharing settings name. Private is the default. Your friends list, follows, and groups exist so sharing works, and are visible to the people involved. There is no advertising, no analytics profile, no sale of data, and no feed algorithm.</p>
      <h2 className="title-medium mt-4">Cookies</h2>
      <p>A session cookie keeps you signed in. When you open a collection shared by link, a cookie scoped to that one collection remembers the key so the link works on later visits. Your theme choice is kept in your browser. There are no third-party cookies.</p>
      <h2 className="title-medium mt-4">Fetching the web</h2>
      <p>When you add a URL, the server fetches that page once to find out what it is and to copy its preview image. The fetch comes from Artifact Creative Foundation's servers, not your device, so the site you save does not learn your address.</p>
      <h2 className="title-medium mt-4">Assistants</h2>
      <p>An assistant you connect receives a token that sees what you can see, within the scopes you choose. Every change it makes is labeled with its name. Revoking the token ends its access at once.</p>
      <h2 className="title-medium mt-4">Feedback</h2>
      <p>Feedback you send from Menagerie is handled by <a className="link" href="https://feedback.artifact.com/privacy">Revision</a>, Artifact's feedback tool, and is subject to <a className="link" href="https://feedback.artifact.com/privacy">Revision's privacy policy</a>. That policy lists what is sent, where it goes and how long it is kept. A report can include a screenshot of the page you were on. Nothing you write or capture is sent until you press Send. Reports are reviewed by our team.</p>
      <h2 className="title-medium mt-4">Where it lives, and leaving</h2>
      <p>Data is stored on Cloudflare's infrastructure. Any collection exports in open formats at any time. Deleting your account removes your collections and notes and anonymizes your comments on other people's collections; stored copies of preview images go with them.</p>
      <h2 className="title-medium mt-4">Contact</h2>
      <p>Questions about your data go to the Support page.</p>
    </LegalPage>
  );
}
