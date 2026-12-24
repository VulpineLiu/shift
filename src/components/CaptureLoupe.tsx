import { useEffect, useRef, useState } from "react";
import { api } from "../lib/api";
import { framePixel, loupePlacement, LOUPE_SIZE, LOUPE_SOURCE } from "../lib/loupe";

interface LoupeProps {
  /** The frozen frame the pixels come from. */
  image: HTMLImageElement | null;
  /** The frozen frame's path on disk, which is what the colour readout asks for.
   *
   * The element's `src` is an asset URL, not a path, so the two cannot be
   * interchanged: the backend reads files, not URLs. */
  path: string;
  /** Cursor position in viewport pixels, which is what the pointer events give. */
  x: number;
  y: number;
  /** Viewport size, so the box can stay on screen. */
  viewportWidth: number;
  viewportHeight: number;
}

/**
 * A magnifier and the colour under the cursor, drawn from the frozen frame.
 *
 * Both only help while aiming at small text, and both come from the pixels the
 * screenshot already holds: nothing is re-captured, and the magnifier needs no
 * round trip at all.
 *
 * The colour does come from the backend, because the canvas here has been drawn
 * to from the asset protocol's origin and is therefore unreadable.
 *
 * Nearest-neighbour sampling is deliberate: smoothing would blur the very
 * strokes this exists to make legible.
 */
export function CaptureLoupe({
  image,
  path,
  x,
  y,
  viewportWidth,
  viewportHeight,
}: LoupeProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [colour, setColour] = useState<string | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context || !image) return;
    const pixel = framePixel(
      x,
      y,
      image.naturalWidth,
      image.naturalHeight,
      viewportWidth,
      viewportHeight,
    );
    // A fixed box of frozen-frame pixels around that pixel, clamped to stay
    // inside the frame; the draw call scales whatever is left to the whole loupe.
    const left = Math.max(
      0,
      Math.min(pixel.x - LOUPE_SOURCE / 2, image.naturalWidth - LOUPE_SOURCE),
    );
    const top = Math.max(
      0,
      Math.min(pixel.y - LOUPE_SOURCE / 2, image.naturalHeight - LOUPE_SOURCE),
    );
    const sourceWidth = Math.min(LOUPE_SOURCE, image.naturalWidth - left);
    const sourceHeight = Math.min(LOUPE_SOURCE, image.naturalHeight - top);
    if (sourceWidth <= 0 || sourceHeight <= 0) return;
    context.imageSmoothingEnabled = false;
    context.clearRect(0, 0, LOUPE_SIZE, LOUPE_SIZE);
    context.drawImage(
      image,
      left,
      top,
      sourceWidth,
      sourceHeight,
      0,
      0,
      (sourceWidth / LOUPE_SOURCE) * LOUPE_SIZE,
      (sourceHeight / LOUPE_SOURCE) * LOUPE_SIZE,
    );
  }, [image, x, y, viewportWidth, viewportHeight]);

  // The readout follows the pixel under the cursor. The previous answer stays up
  // until the new one lands, so a moving pointer never blanks it.
  useEffect(() => {
    if (!image || !path) {
      setColour(null);
      return;
    }
    const pixel = framePixel(
      x,
      y,
      image.naturalWidth,
      image.naturalHeight,
      viewportWidth,
      viewportHeight,
    );
    let stale = false;
    void api
      .capturePixel(path, pixel.x, pixel.y)
      .then((sampled) => {
        if (stale) return;
        const hex = [sampled.red, sampled.green, sampled.blue]
          .map((value) => value.toString(16).padStart(2, "0"))
          .join("");
        setColour(`#${hex}`);
      })
      .catch(() => undefined);
    return () => {
      stale = true;
    };
  }, [image, path, x, y, viewportWidth, viewportHeight]);

  if (!image) return null;

  const { left: boxLeft, top: boxTop } = loupePlacement(
    x,
    y,
    viewportWidth,
    viewportHeight,
  );

  return (
    <div className="capture-loupe" style={{ left: boxLeft, top: boxTop }} aria-hidden="true">
      <canvas ref={canvasRef} width={LOUPE_SIZE} height={LOUPE_SIZE} />
      <span className="capture-loupe-cross capture-loupe-cross-v" />
      <span className="capture-loupe-cross capture-loupe-cross-h" />
      {colour ? (
        <span className="capture-loupe-readout">
          <span className="capture-loupe-swatch" style={{ background: colour }} />
          {colour}
        </span>
      ) : null}
    </div>
  );
}
