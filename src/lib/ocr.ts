import { plausibility, tidyOcrText } from "./ocrText.ts";

type OcrProgress = (progress: number, status: string) => void;

let workerPromise: Promise<any> | null = null;

/** Ceiling on an upscaled attempt, so a large selection cannot allocate a
 * canvas the tab cannot hold. Over the ceiling the attempt is skipped rather
 * than shrunk, which the caller detects by the missing result. */
const MAX_UPSCALED_PIXELS = 24_000_000;

/** White border around the crop. A glyph touching the edge of a selection is
 * half a glyph as far as the engine is concerned and gets clipped; the border
 * gives it a context to close against. */
const PAD = 8;

/** Above this area a second attempt is not worth its time. A screenshot
 * selection is small and a second pass costs tens of milliseconds; a rendered
 * PDF page is not, and the radial ring reads every page of a document in a
 * loop, where doubling would double a long job. */
const DOUBLE_RUN_MAX_PIXELS = 1_500_000;

/** Scales to try, in the order they are run. 2x is the usual win on small
 * text; 3x occasionally reads better, and which one does depends on how the
 * subpixel colour fringing lands after resampling. */
export function scalesFor(width: number, height: number): number[] {
  return width * height <= DOUBLE_RUN_MAX_PIXELS ? [2, 3] : [2];
}

/** Target size for one scale, or null when it would exceed the ceiling. */
export function targetSize(width: number, height: number, scale: number) {
  const target = {
    width: (width + PAD * 2) * scale,
    height: (height + PAD * 2) * scale,
  };
  return target.width * target.height > MAX_UPSCALED_PIXELS ? null : target;
}

/** The crop upscaled onto a white canvas, ready for the engine.
 *
 * Bilinear is what `drawImage` does by default and what the point of the
 * exercise is: nearest-neighbour would preserve the aliasing that upscaling
 * is meant to smooth out. */
function prepareCanvas(
  source: CanvasImageSource,
  width: number,
  height: number,
  target: { width: number; height: number },
) {
  const canvas = document.createElement("canvas");
  canvas.width = target.width;
  canvas.height = target.height;
  const context = canvas.getContext("2d");
  if (!context) return null;
  // Stated explicitly: WebView has flipped this default before, and a
  // nearest-neighbour resample would defeat the comparison.
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, target.width, target.height);
  const drawn = {
    width: (width / (width + PAD * 2)) * target.width,
    height: (height / (height + PAD * 2)) * target.height,
  };
  context.drawImage(
    source,
    (target.width - drawn.width) / 2,
    (target.height - drawn.height) / 2,
    drawn.width,
    drawn.height,
  );
  return canvas;
}

interface Attempt {
  text: string;
  confidence: number;
}

/** Which slice of the bar the pass in flight belongs to.
 *
 * The engine's logger is fixed when the worker is created, so it cannot be
 * handed per attempt; this is the seam that lets one logger serve several
 * passes. Each pass reports 0→1 and is folded into its own slice, so the bar
 * only ever advances — running back to zero reads as a hang and a restart. */
let slice = { share: 1, offset: 0 };
let progressSink: OcrProgress | undefined;

function reportProgress(message: { progress?: number; status?: string }) {
  progressSink?.(
    slice.offset + (message.progress ?? 0) * slice.share,
    message.status ?? "",
  );
}

/** One recognition pass, with the engine's spaces tidied out. */
async function attempt(worker: any, image: CanvasImageSource | string): Promise<Attempt> {
  const result = await worker.recognize(image);
  return {
    text: tidyOcrText(String(result.data.text || "")),
    confidence: Number(result.data.confidence || 0),
  };
}

/**
 * Read an image, trying more than one scale and keeping the better reading.
 *
 * Small CJK text resampled at different scales misreads in different ways, and
 * the two answers are not equally good, so the one that looks more like text
 * wins. A tie keeps the cheaper scale. A later scale that fails cannot lose an
 * answer that already succeeded.
 */
async function recognizeAtScales(
  worker: any,
  image: CanvasImageSource,
  width: number,
  height: number,
  original: string,
): Promise<Attempt> {
  const scales = scalesFor(width, height);
  let best: Attempt | null = null;
  for (const [index, scale] of scales.entries()) {
    const target = targetSize(width, height, scale);
    if (!target) continue;
    const canvas = prepareCanvas(image, width, height, target);
    if (!canvas) continue;
    slice = { share: 1 / scales.length, offset: index / scales.length };
    let next: Attempt;
    try {
      next = await attempt(worker, canvas);
    } catch {
      // A canvas the tab cannot hold must not discard a reading already in hand.
      continue;
    }
    if (!best || plausibility(next.text) > plausibility(best.text)) best = next;
  }
  if (best) return best;
  // Nothing could be upscaled. Hand back the source itself rather than the
  // decoded element, which the engine would fetch a second time to read.
  slice = { share: 1, offset: 0 };
  return attempt(worker, original);
}

/** The worker is created once and reused: initialization is the expensive part,
 * and the radial ring reads a whole document through this one instance. */
async function getWorker() {
  if (workerPromise) return workerPromise;
  workerPromise = (async () => {
    const { createWorker, OEM } = await import("tesseract.js");
    return createWorker(["eng", "chi_sim"], OEM.LSTM_ONLY, {
      workerPath: "/tesseract/worker.min.js",
      corePath: "/tesseract/core/",
      langPath: "/tesseract/lang/",
      workerBlobURL: true,
      logger: (message: { progress?: number; status?: string }) => {
        reportProgress(message);
      },
    });
  })();
  return workerPromise;
}

export async function recognizeImage(
  imageSource: string,
  onProgress?: OcrProgress,
): Promise<{ text: string; confidence: number }> {
  progressSink = onProgress;
  const worker = await getWorker();
  slice = { share: 1, offset: 0 };
  const loaded = await loadImage(imageSource);
  if (!loaded) {
    const result = await worker.recognize(imageSource);
    return {
      text: tidyOcrText(String(result.data.text || "")).trim(),
      confidence: Number(result.data.confidence || 0),
    };
  }
  const best = await recognizeAtScales(
    worker,
    loaded,
    loaded.naturalWidth,
    loaded.naturalHeight,
    imageSource,
  );
  return { text: best.text.trim(), confidence: best.confidence };
}

/** Decode a path into an element the canvas can sample from.
 *
 * Null means "hand the path to the engine and let it decode", which is the
 * behaviour before this existed and stays the fallback. */
async function loadImage(source: string): Promise<HTMLImageElement | null> {
  if (typeof document === "undefined") return null;
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = source;
  });
}
