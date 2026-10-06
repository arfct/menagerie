import { createFileRoute } from "@tanstack/react-router";
import { LegalPage } from "../components/LegalPage";
import { titleHead } from "../lib/meta";

export const Route = createFileRoute("/terms")({
  head: () => titleHead("Terms · Menagerie"),
  component: Terms,
});

function Terms() {
  return (
    <LegalPage title="Terms of service" updated="3 October 2026">
      <p>Menagerie is run by Artifact Creative Foundation. Using it means agreeing to these terms. They are short because the product is: a place to save things in collections and share them with the people you choose.</p>
      <h2 className="title-medium mt-4">Your things stay yours</h2>
      <p>You own what you add: the collections, the notes, the order. You give Artifact Creative Foundation only the permission needed to store it, show it to the people your sharing settings name, and export it when you ask. Nothing you keep is used for advertising, sold, or used to train models.</p>
      <h2 className="title-medium mt-4">Sharing is your call</h2>
      <p>Every collection starts private. You decide who sees it: named people, a group, your friends, anyone with a link, or everyone. Making a collection public means anyone can read it and search engines may index it, and that cannot be fully undone once it has been seen.</p>
      <h2 className="title-medium mt-4">What you may not do</h2>
      <p>Do not add content you have no right to share, content that targets or harasses a person, or anything unlawful where you live. Do not try to reach other people's private collections, overload the service, or misuse an assistant connected to your account. We may remove content and close accounts that do.</p>
      <h2 className="title-medium mt-4">Assistants act as you</h2>
      <p>An AI assistant you connect sees only what you can see and acts under your name, with every change it makes labeled. You are responsible for what it does with the access you give it, and you can revoke that access at any time from Settings.</p>
      <h2 className="title-medium mt-4">Leaving</h2>
      <p>Any collection can be exported in open formats at any time. Deleting your account removes your collections and notes and anonymizes comments you left on other people's collections.</p>
      <h2 className="title-medium mt-4">The service as it is</h2>
      <p>Menagerie is open source and non-commercial, provided as it is, without warranty. Artifact Creative Foundation may change or stop the service, and will give notice and an export path if it does. Artifact Creative Foundation is not liable for losses from using it, to the extent the law allows.</p>
      <h2 className="title-medium mt-4">Changes and contact</h2>
      <p>If these terms change in a way that matters, the date at the top changes and signed-in people are told. Questions go to the Support page.</p>
    </LegalPage>
  );
}
