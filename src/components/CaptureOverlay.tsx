import { convertFileSrc, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { Check, Gauge, LoaderCircle, Mic, MicOff, ScanLine, Square, X } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useI18n } from "../i18n";
import { api } from "../lib/api";
import { messageFrom, normalizeSelection } from "../lib/utils";
import { FEEDBACK } from "../lib/feedback";
import type { CaptureSession, RecordingCapabilities } from "../types";
import { CaptureLoupe } from "./CaptureLoupe";
import {
  cursorAt,
  gripCursor,
  gripAt,
  gestureBox,
  MIN_EDIT_SIZE,
  pressAction,
  type Box,
  type Gesture,
  type Grip,
} from "../lib/selectionEdit";
import { Button, IconButton, Kbd, Surface, Toolbar } from "../ui/primitives";

interface Point {
  x: number;
  y: number;
}

/** Choices the frame-rate chip cycles through, low to high. */
const FRAME_RATES = [15, 24, 30];

/** What counts as a double-click, in milliseconds and pixels of slop. */
const DOUBLE_CLICK_MS = 280;
const DOUBLE_CLICK_SLOP = 6;

function toNormalized(box: Box) {
  return {
    x: box.left / window.innerWidth,
    y: box.top / window.innerHeight,
    width: box.width / window.innerWidth,
    height: box.height / window.innerHeight,
  };
}

function cursorForGesture(gesture: Gesture | null): string {
  if (!gesture) return "crosshair";
  if (gesture.kind === "move") return "move";
  if (gesture.kind === "new") return "crosshair";
  return gripCursor(gesture.grip);
}

export function CaptureOverlay() {
  const { t } = useI18n();
  const [session, setSession] = useState<CaptureSession | null>(null);
  const [start, setStart] = useState<Point | null>(null);
  const [end, setEnd] = useState<Point | null>(null);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [audio, setAudio] = useState(false);
  // Which recording switches this platform actually implements. Offering a control the
  // backend ignores would promise something the file cannot deliver, so the toolbar
  // only renders what the platform reports.
  const [capabilities, setCapabilities] = useState<RecordingCapabilities>({
    audio: true,
    fps: false,
  });
  // Frame rate is only sent where the capture backend accepts one, so this is a real
  // request rather than a number that gets dropped on the floor.
  const [fps, setFps] = useState(30);
  const stageRef = useRef<HTMLDivElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const [toolbarWidth, setToolbarWidth] = useState(260);
  // The frozen frame as an element, so the magnifier can sample it, and the
  // pointer position the magnifier and colour readout follow.
  const frameRef = useRef<HTMLImageElement>(null);
  const [frame, setFrame] = useState<HTMLImageElement | null>(null);
  const [pointer, setPointer] = useState({ x: 0, y: 0 });
  /** When and where the last press landed, so a second one in place is a finish. */
  const lastClick = useRef<{ at: number; x: number; y: number } | null>(null);

  useEffect(() => {
    if (!isTauri()) {
      setSession({
        mode: "screenshot",
        source: {
          path: "/demo-preview.svg",
          width: 1200,
          height: 800,
          monitorX: 0,
          monitorY: 0,
          scaleFactor: 1,
        },
      });
      return;
    }
    void api.getCaptureSession().then((next) => {
      if (next) setSession(next);
    });
    void api.recordingCapabilities().then(setCapabilities).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!isTauri()) return;
    let unlisten: (() => void) | undefined;
    void listen<CaptureSession>("capture://ready", (event) => {
      setSession(event.payload);
      setStart(null);
      setEnd(null);
      setDragging(false);
      setBusy(false);
      setStatus(null);
      setAudio(false);
      // A new capture starts with nothing selected, so the box a double-click
      // could confirm has to go with it.
      settled.current = null;
      confirmed.current = null;
    }).then((stop) => {
      unlisten = stop;
    });
    return () => unlisten?.();
  }, []);

  const selection = useMemo(() => {
    if (!start || !end || !stageRef.current) return null;
    const bounds = stageRef.current.getBoundingClientRect();
    return normalizeSelection(start.x, start.y, end.x, end.y, bounds.width, bounds.height);
  }, [start, end]);

  /** Latest settled box in state terms, readable inside pointer handlers without
   * waiting for React to re-render (a double-click's second press runs before it). */
  const settled = useRef<Box | null>(null);
  /** Last real selection, kept through a single click outside it so the second
   * click of a double-click can still confirm that selection. */
  const confirmed = useRef<Box | null>(null);
  useEffect(() => {
    const box =
      !dragging && selection && selection.width >= MIN_EDIT_SIZE && selection.height >= MIN_EDIT_SIZE
        ? { left: selection.left, top: selection.top, width: selection.width, height: selection.height }
        : null;
    settled.current = box;
    if (box) confirmed.current = box;
  }, [dragging, selection]);

  const gesture = useRef<Gesture | null>(null);
  const [cursor, setCursor] = useState("crosshair");

  function isActiveGrip(grip: Grip): boolean {
    const active = gesture.current;
    if (active?.kind === "resize") return active.grip === grip;
    if (!active && selection && selection.width >= MIN_EDIT_SIZE && selection.height >= MIN_EDIT_SIZE) {
      const box: Box = {
        left: selection.left,
        top: selection.top,
        width: selection.width,
        height: selection.height,
      };
      return gripAt(pointer.x, pointer.y, box) === grip;
    }
    return false;
  }

  function applyBox(next: Box) {
    setStart({ x: next.left, y: next.top });
    setEnd({ x: next.left + next.width, y: next.top + next.height });
  }

  async function cancel() {
    if (busy) return;
    if (!isTauri()) {
      setStatus(t("cancel"));
      return;
    }
    await api.cancelCapture().catch(() => undefined);
  }

  /**
   * Take the selection as it stands, or as `box` when the caller is acting on one
   * the live selection no longer holds: a double-click confirms the box that was
   * there before the second press collapsed it to a point.
   */
  async function confirm(box?: NonNullable<typeof selection>) {
    const chosen = box ?? selection;
    if (busy || !chosen || chosen.width < 8 || chosen.height < 8) {
      setStatus(t("dragSelect"));
      window.setTimeout(() => setStatus(null), FEEDBACK.hint);
      return;
    }
    if (!isTauri()) {
      setBusy(true);
      setStatus(
        `${t("confirm")} ${Math.round(chosen.width)} × ${Math.round(chosen.height)}`,
      );
      window.setTimeout(() => {
        setBusy(false);
        setStatus(null);
      }, 1200);
      return;
    }
    setBusy(true);
    setStatus(t("processing"));
    try {
      if (session?.mode === "recording") {
        // Only the switches this platform honours are sent, so nothing in the
        // toolbar can promise a recording option the backend would drop.
        await api.startRecording(chosen.normalized, {
          audio: capabilities.audio ? audio : false,
          ...(capabilities.fps ? { fps } : {}),
        });
      } else {
        await api.captureCrop(chosen.normalized);
      }
    } catch (error) {
      setBusy(false);
      setStatus(t(messageFrom(error)));
      window.setTimeout(() => setStatus(null), FEEDBACK.error);
    }
  }

  /** Move the selection by whole pixels, or move its dragged corner.
   *
   * The last few pixels of a selection are the ones a mouse is bad at landing on,
   * and a keyboard is exact about them. Plain arrows move the whole box; `Shift`
   * moves only the end the drag is heading towards, so the other corner stays put
   * and the box resizes. */
  function nudge(dx: number, dy: number, resize: boolean) {
    if (!start || !end) return;
    if (!resize) {
      setStart({ x: start.x + dx, y: start.y + dy });
      setEnd({ x: end.x + dx, y: end.y + dy });
      return;
    }
    setEnd({ x: end.x + dx, y: end.y + dy });
  }

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") void cancel();
      if (event.key === "Enter") void confirm();
      const arrows: Record<string, [number, number]> = {
        ArrowLeft: [-1, 0],
        ArrowRight: [1, 0],
        ArrowUp: [0, -1],
        ArrowDown: [0, 1],
      };
      const move = arrows[event.key];
      if (!move || !start || !end) return;
      // The browser scrolls on arrows; this window has nothing to scroll.
      event.preventDefault();
      // A single pixel is the fine adjustment; Alt covers the distance.
      const step = event.altKey ? 10 : 1;
      nudge(move[0] * step, move[1] * step, event.shiftKey);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  useLayoutEffect(() => {
    const node = toolbarRef.current;
    if (!node) return;
    // Keep the measured width so the clamping below centres the toolbar wherever the
    // selection sits, without hard-coding how many chips the platform shows.
    setToolbarWidth((current) => (current === node.offsetWidth ? current : node.offsetWidth));
  });

  if (!session) {
    return <div className="capture-loading" />;
  }

  const imageUrl = isTauri() ? convertFileSrc(session.source.path) : session.source.path;
  const selectionStyle = selection
    ? {
        left: selection.left,
        top: selection.top,
        width: selection.width,
        height: selection.height,
      }
    : undefined;

  const toolbarTop = selection
    ? Math.min(
        Math.max(12, selection.top + selection.height + 14),
        Math.max(12, window.innerHeight - 68),
      )
    : 0;
  const toolbarLeft = selection
    ? Math.min(
        Math.max(12, selection.left + selection.width / 2 - toolbarWidth / 2),
        Math.max(12, window.innerWidth - toolbarWidth - 12),
      )
    : 0;

  return (
    <div
      ref={stageRef}
      className={`capture-stage ${dragging ? "is-dragging" : ""}`}
      style={{ cursor: dragging ? cursorForGesture(gesture.current) : cursor }}
      onPointerDown={(event) => {
        if (busy || event.button !== 0) return;
        // The toolbar is a child of this stage on some layouts; never start a
        // gesture from a press meant for one of its buttons.
        if ((event.target as Element | null)?.closest(".capture-toolbar")) return;

        const point = { x: event.clientX, y: event.clientY };
        const existing = settled.current;
        const previousBox = confirmed.current;
        const action = pressAction(point.x, point.y, existing);

        // A double-click away from the existing box confirms that box. Checked
        // BEFORE collapsing the box for a new drag, because a double-click's
        // first press outside the box starts collapsing it immediately.
        if (action.kind === "new" && previousBox) {
          const previous = lastClick.current;
          const now = performance.now();
          const twice =
            previous !== null &&
            now - previous.at < DOUBLE_CLICK_MS &&
            Math.abs(previous.x - point.x) <= DOUBLE_CLICK_SLOP &&
            Math.abs(previous.y - point.y) <= DOUBLE_CLICK_SLOP;
          lastClick.current = { at: now, x: point.x, y: point.y };
          if (twice) {
            lastClick.current = null;
            gesture.current = null;
            setDragging(false);
            setStart({ x: previousBox.left, y: previousBox.top });
            setEnd({
              x: previousBox.left + previousBox.width,
              y: previousBox.top + previousBox.height,
            });
            const bounds = stageRef.current?.getBoundingClientRect();
            const normalized = bounds
              ? normalizeSelection(
                  previousBox.left,
                  previousBox.top,
                  previousBox.left + previousBox.width,
                  previousBox.top + previousBox.height,
                  bounds.width,
                  bounds.height,
                ).normalized
              : toNormalized(previousBox);
            void confirm({ ...previousBox, normalized });
            return;
          }
        } else {
          lastClick.current = null;
        }

        event.preventDefault();
        event.currentTarget.focus({ preventScroll: true });
        let next: Gesture;
        if (action.kind === "resize" && existing) {
          next = { kind: "resize", grip: action.grip, origin: point, box: existing };
        } else if (action.kind === "move" && existing) {
          next = { kind: "move", origin: point, box: existing };
        } else {
          next = { kind: "new", origin: point };
          setStart(point);
          setEnd(point);
        }
        gesture.current = next;
        setDragging(true);
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        setPointer({ x: event.clientX, y: event.clientY });
        const active = gesture.current;
        if (!active) {
          const nextCursor = cursorAt(event.clientX, event.clientY, settled.current);
          setCursor((current) => (current === nextCursor ? current : nextCursor));
          return;
        }
        applyBox(
          gestureBox(
            active,
            event.clientX,
            event.clientY,
            window.innerWidth,
            window.innerHeight,
          ),
        );
      }}
      onPointerUp={(event) => {
        const active = gesture.current;
        if (!active) return;
        // Apply the release coordinates too: a fast drag's last pointermove is
        // often coalesced and never delivered before pointerup.
        const next = gestureBox(
          active,
          event.clientX,
          event.clientY,
          window.innerWidth,
          window.innerHeight,
        );
        if (
          active.kind === "new" &&
          (next.width < MIN_EDIT_SIZE || next.height < MIN_EDIT_SIZE)
        ) {
          // A plain click on empty screen starts a fresh aim, leaving nothing to drag.
          setStart(null);
          setEnd(null);
          settled.current = null;
        } else {
          applyBox(next);
          settled.current = next;
          confirmed.current = next;
        }
        gesture.current = null;
        setDragging(false);
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
          event.currentTarget.releasePointerCapture(event.pointerId);
        }
      }}
      onPointerCancel={(event) => {
        gesture.current = null;
        setDragging(false);
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
          event.currentTarget.releasePointerCapture(event.pointerId);
        }
      }}
    >
      <img
        ref={frameRef}
        className="capture-screen"
        src={imageUrl}
        alt=""
        draggable={false}
        onDragStart={(event) => event.preventDefault()}
        onLoad={(event) => setFrame(event.currentTarget)}
      />
      <div className="capture-dim" />
      {/* The magnifier follows the pointer while aiming, and steps aside once a
          selection is being committed so it cannot cover the toolbar. */}
      {session.mode === "screenshot" && !busy && !dragging ? (
        <CaptureLoupe
          image={frame}
          path={isTauri() ? session.source.path : ""}
          x={pointer.x}
          y={pointer.y}
          viewportWidth={window.innerWidth}
          viewportHeight={window.innerHeight}
        />
      ) : null}
      {selection ? (
        <>
          <div
            className="capture-selection"
            style={{
              ...selectionStyle,
              cursor: "inherit",
            }}
          >
            <span className="capture-corner capture-corner-tl" />
            <span className="capture-corner capture-corner-tr" />
            <span className="capture-corner capture-corner-bl" />
            <span className="capture-corner capture-corner-br" />
            {/* One grip per edge and corner: the edges are what make a selection
                adjustable after the drag, which a four-corner-only box is not. */}
            {(["n", "s", "e", "w", "nw", "ne", "sw", "se"] as const).map((grip) => (
              <span
                key={grip}
                className={`capture-grip capture-grip-${grip} ${isActiveGrip(grip) ? "is-hot" : ""}`}
              />
            ))}
            <div className="capture-size-chip">
              {Math.max(0, Math.round(selection.width))} × {Math.max(0, Math.round(selection.height))}
            </div>
          </div>
          <Toolbar
            ref={toolbarRef}
            tone="dark"
            className="capture-toolbar"
            style={{ top: toolbarTop, left: toolbarLeft }}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => event.stopPropagation()}
          >
            {session.mode === "recording" ? (
              <>
                {capabilities.audio ? (
                  <IconButton
                    label={t("audio")}
                    variant="toolbar"
                    size="md"
                    active={audio}
                    onClick={() => setAudio((value) => !value)}
                  >
                    {audio ? <Mic size={17} /> : <MicOff size={17} />}
                  </IconButton>
                ) : null}
                {capabilities.fps ? (
                  <Button
                    variant="toolbar"
                    size="md"
                    className="capture-fps"
                    onClick={() =>
                      setFps(
                        FRAME_RATES[
                          (FRAME_RATES.indexOf(fps) + 1) % FRAME_RATES.length
                        ] ?? 30,
                      )
                    }
                    title={t("frameRate")}
                  >
                    <Gauge size={15} />
                    {fps}
                  </Button>
                ) : null}
                <Button variant="toolbar-danger" size="md" onClick={() => void confirm()}>
                  <Square size={14} fill="currentColor" />
                  {t("startRecording")}
                </Button>
              </>
            ) : (
              <Button variant="toolbar-primary" size="md" onClick={() => void confirm()}>
                <Check size={18} strokeWidth={2.4} />
                {t("confirm")}
              </Button>
            )}
            <IconButton
              label={t("cancel")}
              variant="toolbar"
              size="md"
              onClick={() => void cancel()}
            >
              <X size={17} />
            </IconButton>
          </Toolbar>
        </>
      ) : (
        <Surface variant="dark" radius="lg" className="capture-start-hint">
          <span className="capture-icon">
            {session.mode === "recording" ? <ScanLine size={22} /> : <ScanLine size={22} />}
          </span>
          <div>
            <strong>{t("dragSelect")}</strong>
            {/* The keyboard and double-click affordances are invisible until tried,
                and none of them are guessable from a frozen screen. */}
            {session.mode === "screenshot" ? (
              <small>{t("nudgeHint")}</small>
            ) : null}
          </div>
          <Kbd tone="dark">ESC</Kbd>
        </Surface>
      )}
      {busy ? (
        <Surface variant="dark" radius="md" className="capture-processing" role="status" aria-live="polite">
          <LoaderCircle size={20} className="spin" />
          {status || t("processing")}
        </Surface>
      ) : status ? (
        <Surface variant="dark" radius="md" className="capture-status" role="status" aria-live="polite">
          {status}
        </Surface>
      ) : null}
    </div>
  );
}
