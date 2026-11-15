# Google Maps shared-list fixtures

Recorded 2026-11-15 from Google, unedited, for `tests/google-maps-list.test.ts` (issue #107).

- `east-village-trending.getlist.txt`: the answer of
  `https://www.google.com/maps/preview/entitylist/getlist?authuser=0&hl=en&gl=us&pb=!1m4!1stiPxjJQ8RBGwKODo4SpMYQ!2e1!3m1!1e1!2e2!3e2!4i500!16b1`
  for the public list "East Village: Trending", made by Google Maps itself (so it names no private person).
  It is the list behind `https://maps.app.goo.gl/Had5wHRNPtCDD75w7?g_st=ic`.
- `missing.getlist.txt`: the same request for a list id that does not exist (`AAAAnotarealid000000`); a private or deleted list answers the same way.
- The short links' redirects, as `curl -A x -w '%{redirect_url}'` read them, are in the test itself.
