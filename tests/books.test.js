import test from "node:test";
import assert from "node:assert/strict";
import { BOOK_CATALOG, BOOK_CATEGORIES, catalogStats } from "../src/data/bookCatalog.js";
import { stripGutenberg, stripMarkup } from "../src/services/books.js";

test("book catalog covers every requested category with real titles", () => {
  assert.equal(BOOK_CATEGORIES.length, 15);
  for (const category of BOOK_CATEGORIES) {
    const rows = BOOK_CATALOG.filter((book) => book.category === category.id);
    assert.ok(rows.length >= 5, category.id);
    for (const book of rows) {
      assert.ok(book.title);
      assert.ok(book.author);
      assert.ok(book.why);
      assert.equal(book.ideas.length, 2);
    }
  }
  const stats = catalogStats();
  assert.ok(stats.total >= 75);
  assert.ok(stats.free >= 10);
});

test("copyrighted books have no full-text source", () => {
  const habits = BOOK_CATALOG.find((book) => book.title === "Atomic Habits");
  const money = BOOK_CATALOG.find((book) => book.title === "The Psychology of Money");
  assert.equal(habits.free, null);
  assert.equal(money.free, null);
});

test("free books declare a license and a source", () => {
  for (const book of BOOK_CATALOG.filter((row) => row.free)) {
    assert.ok(book.free.license);
    assert.ok(book.free.source);
  }
});

test("Gutenberg and markup strippers keep body text only", () => {
  const raw = "Header\n*** START OF THE PROJECT GUTENBERG EBOOK PRIDE ***\nIt is a truth.\n*** END OF THE PROJECT GUTENBERG EBOOK PRIDE ***\nLicense";
  assert.equal(stripGutenberg(raw), "It is a truth.");
  assert.equal(stripMarkup("# Title\n\nHello [world](https://example.com)"), "Title\n\nHello world");
});
