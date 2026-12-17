import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import sharp from "sharp";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { log } from "@/lib/log";
import { PORTFOLIO_CATEGORIES, QUALITY_FLAGS, resolutionFlag, type PortfolioCategory, type QualityFlag } from "./portfolio";

// Reviews a talent's photos for the "Organize portfolio" tool. Two parts:
// - measured checks on the original file (size, sharpness, exposure), and
// - Claude's judgement: category, strength, quality issues, which photos are the
//   same look or a near-duplicate.
// Read only: nothing here writes a photo or changes a file. The agent approves
// or overrides every suggestion before anything is saved.

export const REVIEW_BATCH = 10;
const REVIEW_EDGE = 1024;
const MODEL = "claude-opus-5-5";

export function aiReviewConfigured() {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

type ReviewPhoto = { id: string; storage_bucket: string; storage_path: string; width: number | null; height: number | null };

export type PhotoReview = {
  id: string;
  category: PortfolioCategory | null;
  score: number;
  flags: QualityFlag[];
  group: string | null;
  note: string;
  sharpness: number | null;
  width: number | null;
  height: number | null;
};

const categories = PORTFOLIO_CATEGORIES.map((item) => item.value) as [PortfolioCategory, ...PortfolioCategory[]];
const flags = Object.keys(QUALITY_FLAGS) as [QualityFlag, ...QualityFlag[]];

const Verdicts = z.object({
  photos: z.array(z.object({
    photo: z.number().int().describe("The photo's number, as labelled"),
    category: z.enum(categories),
    strength: z.number().int().min(1).max(10).describe("How strongly this photo sells the model to a luxury client, 1-10"),
    issues: z.array(z.enum(flags)),
    look: z.string().describe("Short label for the shoot or look (outfit, set, light). Photos of the same look share the label"),
    duplicate_of: z.number().int().nullable().describe("Number of an earlier photo this is a near-duplicate of, or null"),
    note: z.string().describe("One short sentence for the booking agent"),
  })),
});

const SYSTEM = `You are the photo editor at a luxury model management agency (New York, Paris, Milan, London standard).
You review a model's existing photographs so a booking agent can curate their portfolio. You never suggest editing or retouching a photo; you only judge and sort it.

For each photo:
- category: ${PORTFOLIO_CATEGORIES.map((item) => `${item.value} (${item.hint})`).join("; ")}.
- strength 1-10: sharpness, composition, expression, lighting and professional finish; how much a casting director would want to book this model from it.
- issues: only real problems a client would notice: ${Object.entries(QUALITY_FLAGS).map(([key, label]) => `${key} (${label})`).join("; ")}. Use "duplicate" when the photo is nearly the same frame as an earlier one.
- look: a short label for the shoot or look; photos from the same shoot share it exactly.
- duplicate_of: the earlier photo's number when it is a near-duplicate, else null.
- note: one plain sentence, written for the agent.
Judge the photographs, not the person: never comment on the model's body, weight or attractiveness.`;

// Spread of a Laplacian on a 512 px grey copy: low means soft (sharp studio work
// measures about 11-25, a heavily blurred copy 4-12). Mean grey level for exposure.
// Both measured on the original file, which is never changed.
async function measure(bytes: Buffer) {
  const base = sharp(bytes, { limitInputPixels: 120_000_000 }).rotate();
  const meta = await base.metadata();
  const grey = base.clone().resize({ width: 512, height: 512, fit: "inside" }).greyscale();
  const [edges, tone] = await Promise.all([
    grey.clone().convolve({ width: 3, height: 3, kernel: [0, 1, 0, 1, -4, 1, 0, 1, 0], offset: 128 }).raw().toBuffer(),
    grey.clone().raw().toBuffer(),
  ]);
  const swap = (meta.orientation ?? 1) >= 5;
  return {
    width: (swap ? meta.height : meta.width) ?? null,
    height: (swap ? meta.width : meta.height) ?? null,
    sharpness: spread(edges),
    brightness: tone.length ? tone.reduce((sum, value) => sum + value, 0) / tone.length : 128,
    preview: await base.clone().resize({ width: REVIEW_EDGE, height: REVIEW_EDGE, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 82 }).toBuffer(),
  };
}

function spread(values: Uint8Array) {
  let sum = 0, squares = 0;
  for (const value of values) { sum += value; squares += value * value; }
  const mean = sum / Math.max(values.length, 1);
  return Math.sqrt(Math.max(0, squares / Math.max(values.length, 1) - mean * mean));
}

export async function reviewPhotos(supabase: SupabaseClient, photos: ReviewPhoto[], options: { ai: boolean }): Promise<PhotoReview[]> {
  const measured = await Promise.all(photos.map(async (photo) => {
    const { data, error } = await supabase.storage.from(photo.storage_bucket).download(photo.storage_path);
    if (error || !data) return { photo, result: null };
    try {
      return { photo, result: await measure(Buffer.from(await data.arrayBuffer())) };
    } catch (failure) {
      log.error("media", "photo review could not read a file", failure, { photo_id: photo.id });
      return { photo, result: null };
    }
  }));

  const verdicts = new Map<number, z.infer<typeof Verdicts>["photos"][number]>();
  const readable = measured.filter((item) => item.result);
  if (options.ai && readable.length) {
    const client = new Anthropic();
    const content: Anthropic.Beta.BetaContentBlockParam[] = readable.flatMap(({ result }, index) => [
      { type: "text" as const, text: `Photo ${index + 1}:` },
      { type: "image" as const, source: { type: "base64" as const, media_type: "image/jpeg" as const, data: result!.preview.toString("base64") } },
    ]);
    content.push({ type: "text", text: `Review all ${readable.length} photos above, one entry per photo.` });
    const response = await client.beta.messages.parse({
      model: MODEL,
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "medium", format: betaZodOutputFormat(Verdicts) },
      system: SYSTEM,
      messages: [{ role: "user", content }],
    });
    if (response.stop_reason === "refusal") throw new Error("The photo review was declined.");
    for (const item of response.parsed_output?.photos ?? []) verdicts.set(item.photo, item);
  }

  return measured.map(({ photo, result }) => {
    const index = readable.findIndex((item) => item.photo.id === photo.id);
    const verdict = index >= 0 ? verdicts.get(index + 1) : undefined;
    const width = result?.width ?? photo.width;
    const height = result?.height ?? photo.height;
    const found = new Set<QualityFlag>(verdict?.issues ?? []);
    const small = resolutionFlag(width, height);
    if (small) found.add(small);
    // Only the clearly soft here; the dashboard also compares each photo with the
    // rest of the model's set (softBlur in portfolio.ts).
    if (result && result.sharpness < 5) found.add("blurry");
    if (result && (result.brightness < 35 || result.brightness > 225)) found.add("poor_exposure");
    const duplicateOf = verdict?.duplicate_of ? readable[verdict.duplicate_of - 1]?.photo.id : null;
    return {
      id: photo.id,
      category: verdict?.category ?? null,
      score: verdict?.strength ?? 5,
      flags: [...found],
      // A near-duplicate joins the group of the photo it repeats.
      group: duplicateOf ? `dup-${duplicateOf}` : verdict?.look ? `look-${verdict.look.trim().toLowerCase()}` : null,
      note: result ? verdict?.note ?? "" : "The file could not be read.",
      sharpness: result ? Math.round(result.sharpness * 10) / 10 : null,
      width,
      height,
    };
  }).map((review, _, all) => {
    // The photo a duplicate points at carries the same group, so they stay apart.
    const twins = all.filter((other) => other.group === `dup-${review.id}`);
    return twins.length ? { ...review, group: `dup-${review.id}` } : review;
  });
}
