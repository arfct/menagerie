# Marbles as gifts and karma

_Plan 21. 2026-10-05. Proposal, abstract: a concept to decide on before any schema. Siblings: [12](12-marbles.md) (marbles as things), [03](03-social-fabric.md) (the social fabric)._

## The idea

Marbles are the one thing in Menagerie that's unique. Each one is drawn from a color and a seed, and no two are the same. That makes them a natural unit of thanks: you can give one to someone, and they keep it.

The proposal is that marbles do two jobs:
- **Gifts.** A specific marble passes from one person to another, with a note.
- **Karma.** A person accrues a count of marbles from what others appreciate. Most of that count stays virtual. Some of it can be minted into actual, unique marbles.

## Two forms, one count

**Virtual marbles** are a number on a person, like a balance. They're earned, cheap, and plentiful. They're never shown as individual objects.

**Minted marbles** are entities: drawn, unique, held by one person at a time, and visible in collections like any other thing. Minting turns some of the count into one real marble.

| | Virtual | Minted |
|---|---|---|
| What it is | A count | A unique entity |
| How you get it | Earned from others' actions | Minted from your count, or given to you |
| Can be given | No, or only as a count | Yes, as a whole marble |
| Visible | As a number on your profile | In your jar, on your collections |

The long tail stays virtual. Only the marbles people choose to mint become objects, so the system never fills with millions of unremarkable marbles.

## Earning

A person's count rises when others value their work. Candidate sources:
- **Saves.** Someone saves a thing from your collection.
- **Follows.** Someone follows your collection.
- **Recommendations.** Someone marks a thing you added as "recommend".
- **Gifts received.** A minted marble given to you adds to your jar, not your count.

Rules that keep it honest:
- **No self-earning.** Your own actions never earn you marbles.
- **Diminishing returns.** One person can't pump another's count. Each giver's contribution to a given person decays, and so do bursts.
- **Recent and total.** Show "earned recently" next to the total, so an old reputation doesn't drown out current work.

## Minting

Minting spends part of the count to draw a new marble. Open questions for the design:
- **Price.** A fixed price, or rising with how many you've minted, so the first few are easy and a hoard is expensive.
- **Choice.** Keep the current maker: shuffle seeds for the chosen color until one feels like yours. Minting just commits it.
- **Rarity.** Some patterns, like cat's eyes or ribbon cores, could need a higher count to mint.

## Gifting

Giving a marble moves it from your jar to someone else's, with a short note. Lessons from del.icio.us's `for:` tag, which sent a link to a person:
- **Reuse the existing motion.** Giving should feel like adding a thing to someone's collection, not like a separate payments flow.
- **An inbox and a mute.** Gifts arrive in an inbox. Recipients can mute a sender from the start.
- **A note travels with it.** A marble with a sentence means more than a marble alone. Schachter said leaving out comments was del.icio.us's biggest mistake.
- **Agents only on instruction.** An agent gives a marble only when its person explicitly says to, as del.icio.us required of API clients.

A given marble keeps its history: who made it, who gave it to whom, and when. That provenance is part of what makes it special.

## What to avoid

- **A currency people trade.** Marbles are thanks, not money. No buying, no selling, and no exchange rate.
- **Global leaderboards.** Popularity at scale gets gamed, as del.icio.us found. Show counts on people and things, not ranked lists.
- **Pressure to perform.** Counts stay modest on profiles, and nothing nags anyone to earn.

## Open questions

1. Can a virtual count be given, or only minted marbles?
2. Is a minted marble ever destroyed, or held forever?
3. Do recipients have to accept a gift, or does it arrive directly?
4. Does a marble's history show to everyone, or only to its holder?
5. Do agents earn marbles for their people, and if so, at what rate?

## First step

Before any schema: add counts for saves and follows that a person receives, shown only to them. That shows what the numbers look like before they mean anything.
