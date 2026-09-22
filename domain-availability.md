# Domain availability check log, 2026-09-20 and 2026-09-21

Every name tested for the project on 2026-09-20 and 2026-09-21, with the source that
answered. Prices are the registrar's at that date and are not re-verified.
This file is data. The decision that used it is in [naming.md](naming.md).

## Sources

- Porkbun API `domain/checkDomain`, authenticated with the account key pair.
  Porkbun sells 909 TLDs and does not sell `.is`, `.es`, `.it`, `.at`,
  `.so`, `.li`, `.ly`, or `.st`.
- ISNIC `whois.isnic.is` for `.is`, queried directly. The system `whois`
  client falls back to IANA and returns the TLD's own record, which is not
  an answer about the domain.
- IANA's delegated TLD list for `.list`, which is not a top-level domain.

## Available, 28 of 134

| Domain | First year | Renewal | Tier |
|---|---|---|---|
| gether.quest | $1.54 | $14.21 | standard |
| datum.lol | $1.54 | $26.26 | standard |
| gether.cloud | $3.88 | $21.11 | standard |
| cardbox.fyi | $5.66 | $5.66 | standard |
| entities.fyi | $5.66 | $5.66 | standard |
| itemized.fyi | $5.66 | $5.66 | standard |
| gether.fyi | $5.66 | $5.66 | standard |
| regulars.fyi | $5.66 | $5.66 | standard |
| sundry.fyi | $5.66 | $5.66 | standard |
| anthology.fyi | $8.47 | $16.90 | premium |
| collections.fyi | $8.47 | $16.90 | premium |
| goodstuff.fyi | $8.47 | $16.90 | premium |
| rated.fyi | $8.47 | $16.90 | premium |
| collected.place | $18.02 | $18.02 | standard |
| shortlist.place | $18.02 | $18.02 | standard |
| brooklyn.place | $18.30 | $36.55 | premium |
| curated.is | EUR 44.90 | EUR 44.90 | ISNIC direct |
| lists.is | EUR 44.90 | EUR 44.90 | ISNIC direct |
| item.club | $55.11 | $16.90 | premium |
| brooklyn.cafe | $54.36 | $108.60 | premium |
| entity.page | $64.93 | $64.93 | premium |
| things.club | $109.69 | $16.90 | premium |
| index.cards | $218.80 | $437.19 | premium |
| places.page | $272.35 | $272.35 | premium |
| item.one | $546.35 | $546.35 | premium |
| collection.club | $2,729.67 | $16.90 | premium |
| list.link | $3,821.33 | $3,821.33 | premium |
| collect.ing | $10,917.11 | $10,917.11 | premium |

ISNIC prices exclude VAT and come from the published rate effective
2025-11-07. Every dollar figure is Porkbun's.

## Registered, 106 of 134

`.fyi`: brooklyn, blobs, cairn, trove, stash, shelf, marginalia,
commonplace, waypoint, gloss, corpus, curio, tiers, stuff, curate,
collection, shortlist, watchlist, recs, picks, faves, worth, spots, places,
haunts, nearby, local, saved, collected, curated, listed, lists, things,
ranked, better, versus, best, friends, ours, mine, card, cards, item,
items, entity, rolodex.

`.place`: first, third, take, some, any, every, our, this, stuff,
collection, curate, curated, wishlist.

`.is`: list, collect, shortlist, oas, bas, prax, th, stuff, items,
collections.

`.st`: shortli, wishli, watchli, setli, hitli.

Other: brooklyn.house, curate.house, stuff.house, sta.sh, wi.sh, lis.to,
jo.in, curate.me, list.me, collected.me, curate.page, shortlist.cc,
stuff.cc, brooklyn.coffee, brooklyn.city, brooklyn.guide, items.club,
place.cards, post.cards, dex.cards, my.cards, item.id, entity.id,
entities.id, entity.one, item.link, items.page, cards.cc, items.cc.

Off-registrar hacks, checked by RDAP and DNS on 2026-09-21: ite.ms,
thin.gs, entiti.es. The `.ms`, `.gs`, and `.es` whois servers all timed
out; `.es` has no RDAP service, so `entiti.es` is inferred registered from
its nameservers alone.

## Two results were retracted

`.list` is not delegated. It appears in none of IANA's 1,439 TLDs and has
no RDAP service, so ten "available" results from `rdap.org` were the
absence of a server, not the absence of a registrant.

The first `.is` batch queried IANA rather than ISNIC and returned the
`.is` TLD record for all nine names, including a 1987 creation date that
belongs to the registry. Re-run against ISNIC, two of those names were
free and seven were taken.

## Notable pricing

Porkbun prices `.ty` and `.rd` at $7.52 a year. Neither is a delegated
top-level domain, so `enti.ty` and `reco.rd` cannot exist.

`shortlist.is` was registered on 2026-07-09, ten weeks before this check.

Premium `.club` names charge more in year one than in any year after.
`collection.club` costs $2,729.67 to register and $16.90 to keep.
