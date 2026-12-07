import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";

const page = readFileSync(new URL("../apple.html", import.meta.url), "utf8");

class ElementFixture {
  constructor(textContent = "") {
    this.textContent = textContent;
    this.hidden = false;
    this.listeners = new Map();
    this.attributes = new Map();
  }

  addEventListener(type, listener) {
    const listeners = this.listeners.get(type) ?? [];
    listeners.push(listener);
    this.listeners.set(type, listeners);
  }

  click() { this.emit("click"); }

  emit(type, event) {
    for (const listener of this.listeners.get(type) ?? []) listener(event);
  }

  setAttribute(name, value) {
    this.attributes.set(name, value);
  }

  removeAttribute(name) {
    this.attributes.delete(name);
  }

  getAttribute(name) {
    return this.attributes.get(name) ?? null;
  }
}

function createCarouselFixture() {
  const captions = [
    "Cliente — página pública",
    "Pedidos — área administrativa",
    "Cardápio — área administrativa",
    "CRM — área administrativa",
    "Buffet — área administrativa",
    "WhatsApp — área administrativa",
    "Configurações — área administrativa",
  ];
  const slides = captions.map(caption => {
    const slide = new ElementFixture();
    slide.querySelector = selector => selector === "figcaption" ? new ElementFixture(caption) : null;
    return slide;
  });
  const indicators = captions.map(() => new ElementFixture());
  const previous = new ElementFixture();
  const next = new ElementFixture();
  const status = new ElementFixture();
  const carousel = new ElementFixture();
  const stage = new ElementFixture();

  carousel.querySelectorAll = selector => {
    if (selector === "[data-carousel-slide]") return slides;
    if (selector === "[data-carousel-indicator]") return indicators;
    return [];
  };
  carousel.querySelector = selector => ({
    "[data-carousel-previous]": previous,
    "[data-carousel-next]": next,
    "[data-carousel-status]": status,
    "[data-carousel-stage]": stage,
  })[selector] ?? null;

  return {
    document: { querySelector: selector => selector === "[data-apple-carousel]" ? carousel : null },
    slides,
    carousel,
    stage,
    indicators,
    previous,
    next,
    status,
  };
}

function startCarousel(fixture) {
  const script = page.match(/<script\b[^>]*>([\s\S]*?)<\/script>/i)?.[1];
  assert.ok(script, "apple.html exposes its carousel through a page script");
  runInNewContext(script, { document: fixture.document });
}

test("next control shows the next screen and announces its position", () => {
  const fixture = createCarouselFixture();
  startCarousel(fixture);

  fixture.next.click();

  assert.equal(fixture.slides[0].hidden, true);
  assert.equal(fixture.slides[1].hidden, false);
  assert.equal(fixture.indicators[1].getAttribute("aria-current"), "true");
  assert.match(fixture.status.textContent, /2 de 7.*Pedidos/);
});

test("previous control wraps from the first screen to the last", () => {
  const fixture = createCarouselFixture();
  startCarousel(fixture);

  fixture.previous.click();

  assert.equal(fixture.slides[0].hidden, true);
  assert.equal(fixture.slides[6].hidden, false);
  assert.equal(fixture.indicators[6].getAttribute("aria-current"), "true");
  assert.match(fixture.status.textContent, /7 de 7.*Configurações/);
});

test("a selected indicator shows its screen and announces the matching position", () => {
  const fixture = createCarouselFixture();
  startCarousel(fixture);

  fixture.indicators[3].click();

  assert.equal(fixture.slides[0].hidden, true);
  assert.equal(fixture.slides[3].hidden, false);
  assert.equal(fixture.indicators[3].getAttribute("aria-current"), "true");
  assert.match(fixture.status.textContent, /4 de 7.*CRM/);
});

test("keyboard navigation wraps and supports jump to first and last", () => {
  const f = createCarouselFixture();
  startCarousel(f);
  let count = 0;
  const go = key => f.carousel.emit("keydown", { key, preventDefault: () => count++ });
  go("End");
  assert.equal(f.slides[6].hidden, false);
  go("ArrowRight");
  assert.equal(f.slides[0].hidden, false);
  go("ArrowLeft");
  assert.equal(f.slides[6].hidden, false);
  go("Home");
  assert.equal(f.slides[0].hidden, false);
  go("Tab");
  assert.equal(count, 4);
});
test("horizontal swipe changes the slide without hijacking vertical movement or pinch", () => {
  const f = createCarouselFixture();
  startCarousel(f);
  const p = (clientX, clientY) => ({ clientX, clientY });
  const swipe = (from, to) => {
    f.stage.emit("touchstart", { touches: from });
    f.stage.emit("touchend", { changedTouches: [to] });
  };
  swipe([p(180, 100)], p(90, 110));
  assert.equal(f.slides[1].hidden, false);
  swipe([p(90, 60)], p(100, 190));
  assert.equal(f.slides[1].hidden, false);
  swipe([p(180, 100), p(145, 120)], p(40, 100));
  assert.equal(f.slides[1].hidden, false);
  swipe([p(80, 100)], p(160, 105));
  assert.equal(f.slides[0].hidden, false);
});
