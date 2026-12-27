import test from "node:test";
import assert from "node:assert/strict";
import { extractProductQuery } from "../src/services/intent.js";
import { parseGrabOnCouponsHtml } from "../src/services/coupons.js";
import { FOOD_SEARCH_LINKS } from "../src/services/food.js";

test("extracts product names from natural English and Hinglish intent", () => {
  assert.equal(extractProductQuery("I'm thinking of buying iPhone 16"), "iPhone 16");
  assert.match(extractProductQuery("me ye lene ka soch rha hu AirPods"), /AirPods/i);
  assert.equal(extractProductQuery("best price for Nike shoes"), "Nike shoes");
});

test("GrabOn coupon parser keeps published titles and skips chrome labels", () => {
  const html = `
    <div class="gc-box" data-merchant="Swiggy" data-cid="1" data-code="DEAL ACTIVATED">
      <p class="title">Flat 50% OFF On Dineout</p>
    </div>
    <div class="gc-box" data-merchant="Swiggy" data-cid="2">
      <p class="title">Sort By Tags</p>
    </div>`;
  const items = parseGrabOnCouponsHtml(html, "Swiggy");
  assert.equal(items.length, 1);
  assert.equal(items[0].store, "Swiggy");
  assert.match(items[0].title, /50% OFF/);
});

test("food search links cover Swiggy Zomato Blinkit Zepto Instamart BigBasket EatSure Dominos", () => {
  const stores = FOOD_SEARCH_LINKS.map((row) => row.store);
  for (const store of ["Swiggy", "Zomato", "Blinkit", "Zepto", "Swiggy Instamart", "BigBasket", "EatSure", "Domino's"]) {
    assert.ok(stores.includes(store), store);
  }
  assert.match(FOOD_SEARCH_LINKS[0].url("biryani"), /swiggy\.com\/search\?query=biryani/);
});
