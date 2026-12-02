// Photo uploads run several at a time. Run: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import { FinalError, runAll, withRetry } from "../../src/features/media/upload.ts";

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

test("several photos upload at once, never more than the limit, and every one is counted", async () => {
  let running = 0, most = 0;
  const counts: number[] = [];
  const failed = await runAll(Array.from({ length: 20 }, (_, index) => index), async () => {
    running += 1;
    most = Math.max(most, running);
    await pause(5);
    running -= 1;
  }, { atOnce: 6, onSettled: (finished) => counts.push(finished) });
  assert.equal(most, 6);
  assert.deepEqual(failed, []);
  assert.deepEqual(counts, Array.from({ length: 20 }, (_, index) => index + 1));
});

test("one failure does not stop the rest, and comes back with its reason", async () => {
  const done: string[] = [];
  const failed = await runAll(["a", "bad", "c"], async (name) => {
    if (name === "bad") throw new Error("not an image");
    done.push(name);
  });
  assert.deepEqual(done, ["a", "c"]);
  assert.deepEqual(failed, [{ item: "bad", reason: "not an image" }]);
});

test("a dropped connection is tried again; a file that cannot work is not", async () => {
  let calls = 0;
  assert.equal(await withRetry(async () => { calls += 1; if (calls < 3) throw new Error("offline"); return "ok"; }, { pauseMs: 1 }), "ok");
  assert.equal(calls, 3);
  calls = 0;
  await assert.rejects(withRetry(async () => { calls += 1; throw new Error("offline"); }, { pauseMs: 1 }), /offline/);
  assert.equal(calls, 3);
  calls = 0;
  await assert.rejects(withRetry(async () => { calls += 1; throw new FinalError("not an image"); }, { pauseMs: 1 }), /not an image/);
  assert.equal(calls, 1);
});
