import test from "node:test";
import assert from "node:assert/strict";
import { getBookCatalog, getBookText, resetBookCache } from "../src/services/books.js";

test("live book catalog returns Open Library metadata or an honest empty state", { timeout: 60000 }, async () => {
  resetBookCache();
  const payload = await getBookCatalog({ refresh: true });
  assert.ok(payload.fetchedAt);
  if (!payload.ok) {
    assert.equal(payload.books.length, 0);
    return;
  }
  assert.ok(payload.books.length >= 20);
  for (const book of payload.books.slice(0, 8)) {
    assert.ok(book.title);
    assert.match(book.coverUrl, /^https:\/\/covers\.openlibrary\.org\//);
    assert.match(book.accessLabel, /Read free in app|Preview \/ Borrow \/ Buy/);
  }
});

test("free Pride and Prejudice text loads from Project Gutenberg", { timeout: 30000 }, async () => {
  const payload = await getBookText("pride");
  assert.match(payload.license, /Public domain/);
  assert.ok(payload.words > 1000);
  assert.match(payload.text, /truth universally acknowledged/i);
});
