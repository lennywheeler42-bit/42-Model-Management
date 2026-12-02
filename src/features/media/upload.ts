import pLimit from "p-limit";

// Photo uploads, several at a time. Pure apart from the calls it is given, so it is
// unit-tested (tests/unit/media-upload.test.mts).

// How many photos travel at once. More than this mostly makes them share the same
// connection, and each one is also read and checked on the server.
export const UPLOADS_AT_ONCE = 6;

// Thrown by a step that would fail the same way again, such as a file that is not an image.
export class FinalError extends Error {}

// A dropped connection or a busy server is tried again after a pause.
export async function withRetry<T>(step: () => Promise<T>, { tries = 3, pauseMs = 800 } = {}): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await step();
    } catch (error) {
      if (error instanceof FinalError || attempt >= tries) throw error;
      await new Promise((resolve) => setTimeout(resolve, pauseMs * attempt));
    }
  }
}

// Runs `work` for every item, `atOnce` at a time. One failure does not stop the others;
// the items that failed come back, in their original order, with the reason.
export async function runAll<T>(items: T[], work: (item: T, index: number) => Promise<unknown>, { atOnce = UPLOADS_AT_ONCE, onSettled }: { atOnce?: number; onSettled?: (finished: number) => void } = {}) {
  const limit = pLimit(atOnce);
  let finished = 0;
  const results = await Promise.all(items.map((item, index) => limit(async () => {
    try {
      await work(item, index);
      return null;
    } catch (error) {
      return { item, reason: error instanceof Error ? error.message : "Unknown error" };
    } finally {
      finished += 1;
      onSettled?.(finished);
    }
  })));
  return results.filter((result) => result !== null);
}
