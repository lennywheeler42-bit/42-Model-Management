import { test } from "node:test";
import assert from "node:assert/strict";
import loader from "../../src/lib/image-loader.ts";

const base = "https://abc.supabase.co/storage/v1/object/public/talent-public/talent/t1/p1-1-v2.jpg";

test("public Supabase photos are resized by Supabase", () => {
  const url = new URL(loader({ src: base, width: 640, quality: 90 }));
  assert.equal(url.origin + url.pathname, "https://abc.supabase.co/storage/v1/render/image/public/talent-public/talent/t1/p1-1-v2.jpg");
  assert.equal(url.searchParams.get("width"), "640");
  assert.equal(url.searchParams.get("quality"), "90");
  assert.equal(url.searchParams.get("resize"), "contain");
});

test("widths above Supabase's limit are capped and quality defaults to 75", () => {
  const url = new URL(loader({ src: base, width: 3840 }));
  assert.equal(url.searchParams.get("width"), "2500");
  assert.equal(url.searchParams.get("quality"), "75");
});

test("the site's own files are served as they are", () => {
  assert.equal(loader({ src: "/media/hero.jpg", width: 1080 }), "/media/hero.jpg?w=1080");
  assert.equal(loader({ src: "/brand/logo.webp?v=2", width: 320 }), "/brand/logo.webp?v=2&w=320");
});
