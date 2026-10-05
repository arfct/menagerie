# Menagerie

*A proposal for one home for the things people love: kept once, shown as themselves, shared on their owner's terms.*

## The proposal in brief

We propose building **Menagerie**, a place where people keep the things they care about (restaurants, recipes, color palettes, the gear on their desk) in lists they own, annotate in their own words, and share with exactly the people they choose.

Menagerie would be a project of **Artifact**: open source, non-commercial, and friends-first. It would make three promises that most apps don't: *your lists are private until you share them*, *anything you save can leave with you*, and *nothing about the product is designed to keep you scrolling*.

A working prototype already runs. This document explains the problem, describes what Menagerie would be and how it would feel to use, sets out the principles it would hold to, and closes with the four decisions we're asking for.

## Our favorite things are trapped in other people's apps

Most people already keep lists; they just don't think of them that way. The restaurants worth the wait are saved in Google Maps. The weeknight recipes are bookmarks, or links in a notes app. The desk setup that took a year to get right lives in a screenshot, and the colors for the kitchen repaint live in someone's camera roll.

Each of those lists is locked inside the app that made it, and that creates three everyday problems:

- **They can't be combined.** A trip plan that needs places, a packing list, and a few recipes for the rental kitchen has to span three apps.
- **They're awkward to share.** Sending a list to a friend usually means sending a link into an app they may not use, often behind a sign-up.
- **They're fragile.** When an app shuts down, changes its rules, or quietly drops a feature, years of careful curation can disappear. Few apps let you take your lists with you in a form anything else can read.

The notes people attach to their lists are the most valuable part, and the most likely to be lost. *"Get the tsukemen, not the ramen."* *"Walk-in only; go before six."* *"Recommended by Kate."* That's the knowledge friends actually want from each other, and today it has nowhere durable to live.

## The idea: keep each thing once, in its own shape

Menagerie is built on three simple ideas.

**Every thing is shown as what it is.** A place appears as a pin on a map. A recipe appears as a recipe, with ingredients and steps. A palette appears as swatches. Menagerie knows *what kind of thing* each item is and presents it the way that kind of thing should look, not as a generic card with a title and a link.

**Every thing is kept once.** When two friends save the same coffee shop, Menagerie knows it's the same place. Their lists point at one shared entry, and each keeps their own notes. That makes it easy to compare lists, merge them, or see that three of your friends all recommend the same noodle shop.

**A list is an ordered set of things, each with a note.** *"Seattle restaurants worth the wait."* *"What's on my desk and why."* *"Palettes for the living room."* Lists can be hand-ordered, ranked, or arranged as a "setup": the products and apps someone uses, with the reasoning behind each choice.

The homepage makes these ideas visible before a visitor reads a word. It's a small gallery with one hand-made miniature for each kind of thing Menagerie can hold. Each one lifts when you point at it, and new kinds light up as they're ready, so the page shows what Menagerie does today and what's coming.

![The Menagerie homepage gallery: one miniature for each kind of thing, from places and recipes to film, music, and books.](menagerie-proposal.jpg)

## What it would feel like to use

A few moments show the product better than a feature list.

**Bringing a list over.** Priya has spent years saving restaurants in Google Maps. She asks her AI assistant to bring the list into Menagerie. It matches each entry to the right restaurant, keeps her notes, and asks her about the handful it isn't sure of. Ten minutes later she has the same list, now with her notes beside each place and a map of all of them.

**Sharing with a visitor.** A friend is visiting Seattle for the weekend. Priya sends a link to her list. The friend opens it on her phone and sees the map, the places, and Priya's notes, without downloading an app or creating an account.

**Deciding together.** Two roommates are furnishing an apartment. They start a shared "setup" list for the living room, and both can add items and leave comments. When one of them adds a lamp, the other gets a single note about it in that day's digest, not a stream of pings.

**Ranking without scores.** Menagerie never asks anyone to rate a taco stand 7.5 out of 10. When Priya adds a new place to her ranked "best tacos" list, it asks a simpler question a few times: *"Better or worse than this one?"* After three to six answers, the new place lands in the right spot.

**Capturing on the go.** A friend mentions a ramen spot in the group chat. Priya tells her assistant to save it, with a note about who recommended it. It appears in her list, labeled as added by her assistant, so she can always tell what she did from what it did for her.

## The principles Menagerie would hold to

What Menagerie refuses matters as much as what it builds. These principles would be written into the product, not just the marketing.

- **Private by default.** Every list starts private. Its owner decides who sees it (specific people, a group, friends, anyone with the link, or everyone) and what each person can do: look, comment, or help edit.
- **Friends-first, not a social network.** There's a friends list because sharing needs one. There would be no algorithmic feed, no trending page, no follower counts, and no public discovery in the first version. People arrive because someone they know sent them something worth keeping.
- **Everything can leave.** Any list can be exported as a spreadsheet, as map files other tools understand, or in each item's native format. Any list can also become a self-contained link that carries the whole list inside it, so it opens without an account and doesn't depend on anything stored in Menagerie.
- **Assistants act as you, visibly.** An AI assistant connected to Menagerie can see and change only what its person can, and every change it makes is labeled.
- **No ads and no growth tricks.** Menagerie wouldn't sell or mine what people save, offer referral rewards, or upload contacts unless asked. Activity would arrive in plain time order, with notifications batched into digests.

## What we'd build first

The first version would support four kinds of things:

- **Places**: restaurants, shops, trails, and anything else with a location. This is the most common kind of list people keep, and it's where the problems above are most painful.
- **Recipes**: pasted from any site and shown as clean, readable recipes without the life story and pop-ups.
- **Colors**: palettes shown as swatches, for anyone planning a room, a brand, or a project.
- **Setups**: how someone arranged their desk, home, or network, with the reasoning behind each choice. Nothing else handles this well, and it's the kind of list people most enjoy sharing.

Together these four test the idea that one product can hold very different kinds of things, each shown in its own form. Films, music, and books would come next, followed by the rest of the gallery.

## Where it stands today

The prototype is live. People can sign in with Google, create and share lists, and save places, recipes, and colors, each shown in its own form. Sharing controls work, lists export, and AI assistants can connect with a person's permission and work on their behalf. The homepage gallery is in place, with its miniatures and their lift-on-hover.

Some important pieces aren't finished:

1. **Maps with full street detail.** Places currently appear as pins on a plain background.
2. **More ways to sign in**, including Sign in with Apple and email links.
3. **Smoother imports.** We're refining how imported places are matched, after finding cases where two restaurants that share a website were treated as one.
4. **The next kinds of things**: films, music, and books.

## Who runs it and what it costs

Menagerie would be run by Artifact as an open-source, non-commercial project. It runs on low-cost infrastructure that needs little ongoing maintenance, and because it sells nothing, it has no revenue targets and doesn't need to grow at any particular pace to survive. The main recurring costs are hosting and the map and place data that keeps restaurant details accurate.

## Risks and open questions

- **Importing has to be excellent.** People won't retype years of lists. Matching every imported entry to the right place is harder than it looks, and mistakes erode trust quickly. Imports will get the most testing attention.
- **Friends-first means slow growth.** Without a feed or discovery, Menagerie will spread only as fast as people share lists with each other. We think that's the right trade, but it's a deliberate one.
- **Place details depend on outside data.** Restaurant names, addresses, and hours come from Google's place data, which has costs and terms we'll need to watch.
- **The name isn't settled.** Menagerie is proposed here. It still needs a domain and a check that nothing nearby causes confusion.

## What we're asking for

We're asking for four decisions:

1. **The direction**: one home for many kinds of things, each kept once and shown in its own form, private by default and friends-first.
2. **The first four kinds**: places, recipes, colors, and setups, with films, music, and books next.
3. **The name**: adopting Menagerie, pending a domain and a conflict check.
4. **A first group of people**: a few dozen friends to try it with real lists over the coming weeks and tell us what breaks.

## How we'll know it's working

For the product: a new kind of thing can be added without rebuilding what exists, every list can move to another tool, and a link someone sends opens for its recipient on the first try.

For the people using it: friends start sending each other Menagerie lists instead of screenshots and long text threads, and the notes in those lists (the *"go before six"* and *"get the tsukemen"*) are what they come back for.
