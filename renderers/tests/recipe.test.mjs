import { test } from "node:test";
import assert from "node:assert/strict";
import { duration, emoji, flattenSteps, fractions, parse, pictureOf, pieces, sentences, splitIngredient, terms, text, yieldOf } from "../src/recipe.js";

test("fractions become their glyphs", () => {
  assert.equal(fractions("1 1/2 cups flour"), "1 ½ cups flour");
  assert.equal(fractions("0.5 tsp salt, 3/4 cup sugar"), "½ tsp salt, ¾ cup sugar");
  assert.equal(fractions("Bake 10 minutes"), "Bake 10 minutes");
  assert.equal(fractions("1/16 is rare"), "1/16 is rare");
});

test("ISO durations read as hours and minutes", () => {
  assert.equal(duration("PT15M"), "15 min");
  assert.equal(duration("PT1H30M"), "1 h 30 min");
  assert.equal(duration("PT90M"), "1 h 30 min");
  assert.equal(duration("PT2H"), "2 h");
  assert.equal(duration("P1DT2H"), "26 h");
  assert.equal(duration("PT45S"), "45 s");
  assert.equal(duration("overnight"), "overnight");
  assert.equal(duration(undefined), "");
});

test("text takes the last of an array, the name of an object, and strips tags", () => {
  assert.equal(text("a <b>b</b> &amp; c"), "a b & c");
  assert.equal(text(["4", "4 servings"]), "4 servings");
  assert.equal(text({ "@type": "Person", name: "Ina" }), "Ina");
  assert.equal(text({ "@value": "x" }), "x");
  assert.equal(text(null), "");
});

test("an ingredient line splits into quantity and name", () => {
  assert.deepEqual(splitIngredient("1 1/2 cups flour"), { quantity: "1 ½", name: "cups flour" });
  assert.deepEqual(splitIngredient("3 large eggs"), { quantity: "3", name: "large eggs" });
  assert.deepEqual(splitIngredient("Salt to taste"), { quantity: "", name: "Salt to taste" });
  assert.deepEqual(splitIngredient("A pinch of nutmeg"), { quantity: "", name: "A pinch of nutmeg" });
  assert.deepEqual(splitIngredient("2-3 cloves garlic"), { quantity: "2-3", name: "cloves garlic" });
  assert.deepEqual(splitIngredient("½ cup milk"), { quantity: "½", name: "cup milk" });
});

test("terms are the ingredient words the steps use, without units and directions", () => {
  const t = terms(["1 1/2 cups flour", "3 tbsp melted butter", "1 egg", "Salt to taste"], ["Whisk the flour and salt.", "Beat in the butter.", "Add the egg."]);
  assert.deepEqual(t.sort(), ["butter", "egg", "flour", "salt"]);
  assert.deepEqual(terms(["2 cups water"], ["Boil."]), []);
});

test("steps flatten from strings, HowToStep, HowToSection, and a paragraph", () => {
  assert.deepEqual(flattenSteps(["Whisk.", "Cook."]), [{ text: "Whisk." }, { text: "Cook." }]);
  assert.deepEqual(flattenSteps([{ "@type": "HowToStep", text: "Whisk." }, { "@type": "HowToStep", name: "Cook" }]), [{ text: "Whisk." }, { text: "Cook" }]);
  assert.deepEqual(flattenSteps([{ "@type": "HowToSection", name: "Batter", itemListElement: [{ text: "Whisk." }] }, { "@type": "HowToSection", name: "Cook", itemListElement: ["Fry."] }]), [{ heading: "Batter" }, { text: "Whisk." }, { heading: "Cook" }, { text: "Fry." }]);
  assert.deepEqual(flattenSteps("For the sauce:\nStir.\nServe."), [{ heading: "For the sauce" }, { text: "Stir." }, { text: "Serve." }]);
  const para = "Preheat the oven to 350 degrees and butter a 9-inch pan (see note). Whisk 1 tbsp. of sugar into the flour, then the eggs! Pour in and bake for 25 to 30 minutes until the top springs back. Cool before serving, which takes about an hour or so if you can wait that long.";
  const steps = flattenSteps(para);
  assert.equal(steps.length, 4);
  assert.equal(steps[0].text, "Preheat the oven to 350 degrees and butter a 9-inch pan (see note).");
  assert.equal(steps[1].text, "Whisk 1 tbsp. of sugar into the flour, then the eggs!");
  assert.deepEqual(flattenSteps(undefined), []);
});

test("sentences keep abbreviations and parentheticals together", () => {
  assert.deepEqual(sentences("Add 2 oz. butter. Stir (about 1 min. or so). Done."), ["Add 2 oz. butter.", "Stir (about 1 min. or so).", "Done."]);
  assert.deepEqual(sentences("Add the milk. (Water works too.) Stir."), ["Add the milk. (Water works too.)", "Stir."]);
  assert.deepEqual(sentences("Fold (don't stir!) gently. Rest."), ["Fold (don't stir!) gently.", "Rest."]);
  assert.deepEqual(sentences("1) Whisk the eggs. Add milk (cold). Stir."), ["1) Whisk the eggs.", "Add milk (cold).", "Stir."]);
});

test("sentences don't break at a step's own number or before a lowercase word", () => {
  assert.deepEqual(sentences("1. Grease a 9 in. pan. Bake at 350°F. Cool!"), ["1. Grease a 9 in. pan.", "Bake at 350°F.", "Cool!"]);
  assert.deepEqual(sentences("Bake for 1.5 hours. Émincer the leeks. 2 eggs go in last."), ["Bake for 1.5 hours.", "Émincer the leeks.", "2 eggs go in last."]);
  assert.deepEqual(sentences("One line"), ["One line"]);
});

test("a step's pieces mark linked words and times", () => {
  const p = pieces("Whisk the flour and cook 2 to 3 minutes, then rest 1 hour.", ["flour"]);
  assert.deepEqual(p, [
    "Whisk the ",
    { term: "flour", label: "flour" },
    " and cook ",
    { timer: true, minutes: 3, label: "2 to 3 minutes" },
    ", then rest ",
    { timer: true, minutes: 60, label: "1 hour" },
    ".",
  ]);
  assert.deepEqual(pieces("Flour the pan.", ["flour"]), [{ term: "flour", label: "Flour" }, " the pan."]);
  assert.deepEqual(pieces("Simmer 1 hour 30 minutes, skimming.", []), ["Simmer ", { timer: true, minutes: 90, label: "1 hour 30 minutes" }, ", skimming."]);
  assert.deepEqual(pieces("Rest 1 hr and 15 mins.", []), ["Rest ", { timer: true, minutes: 75, label: "1 hr and 15 mins" }, "."]);
  assert.deepEqual(pieces("Plain.", []), ["Plain."]);
});

test("parse finds the Recipe in a bare object, an array, or a page's @graph", () => {
  const r = { "@type": "Recipe", name: "Toast" };
  assert.deepEqual(parse(JSON.stringify(r)), r);
  assert.deepEqual(parse(JSON.stringify([{ "@type": "WebPage" }, r])), r);
  assert.deepEqual(parse(JSON.stringify({ "@context": "https://schema.org", "@graph": [{ "@type": "Organization" }, r] })), r);
  assert.deepEqual(parse(JSON.stringify({ "@type": ["Recipe", "NewsArticle"], name: "x" })), { "@type": ["Recipe", "NewsArticle"], name: "x" });
  assert.deepEqual(parse(JSON.stringify({ recipeIngredient: ["bread"] })), { recipeIngredient: ["bread"] });
  assert.equal(parse(JSON.stringify({ "@type": "Place" })), null);
  assert.equal(parse("not json"), null);
});

test("yield and emoji", () => {
  assert.equal(yieldOf({ recipeYield: "4" }), "4 servings");
  assert.equal(yieldOf({ recipeYield: ["12", "12 muffins"] }), "12 muffins");
  assert.equal(yieldOf({}), "");
  assert.equal(emoji("Blueberry Pancakes"), "🥞");
  assert.equal(emoji("Grandma's Chicken Soup"), "🍗");
  assert.equal(emoji("Something"), "🍴");
});

test("the product's sized picture and its hash come before the image the body names (plans/29)", () => {
  const r = { "@type": "Recipe", name: "Soup", image: ["https://example.com/full.jpg"] };
  assert.deepEqual(pictureOf(r, { url: "https://img.example/640.jpg", hash: "abc", width: 640, height: 480 }), { src: "https://img.example/640.jpg", hash: "abc" });
  assert.deepEqual(pictureOf(r, null), { src: "https://example.com/full.jpg", hash: null });
  assert.equal(pictureOf({ name: "Bare" }, undefined), null);
});
