import { Keyboard, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "../i18n";
import {
  DEFAULT_SHORTCUTS,
  formatShortcut,
  globalShortcutFromEvent,
  isModifierCode,
  maskToDragShortcut,
  modifierMask,
  type ShortcutField,
} from "../lib/shortcuts";
import { IS_MAC } from "../lib/utils";
import type { Shortcuts } from "../types";
import { Button, Section, SectionTitle } from "../ui/primitives";

interface ShortcutSettingsPanelProps {
  shortcuts: Shortcuts;
  onSave: (next: Shortcuts) => Promise<boolean>;
  onError: (code: string) => void;
}

interface ShortcutRow {
  field: ShortcutField;
  label: string;
  drag: boolean;
}

const ROWS: ShortcutRow[] = [
  { field: "capture", label: "shortcutCapture", drag: false },
  { field: "record", label: "shortcutRecord", drag: false },
  { field: "fullscreen", label: "shortcutFullscreen", drag: false },
  { field: "formats", label: "shortcutConvert", drag: true },
  { field: "tools", label: "shortcutTools", drag: true },
];

export function ShortcutSettingsPanel({
  shortcuts,
  onSave,
  onError,
}: ShortcutSettingsPanelProps) {
  const { t } = useI18n();
  const [recording, setRecording] = useState<ShortcutField | null>(null);
  const [pressedMask, setPressedMask] = useState(0);
  const [pending, setPending] = useState<Shortcuts | null>(null);
  const [saving, setSaving] = useState(false);

  const saveRef = useRef<(next: Shortcuts) => Promise<void>>(async () => undefined);
  const shortcutsRef = useRef(shortcuts);
  const onErrorRef = useRef(onError);
  const accumulatedMaskRef = useRef(0);
  const sawModifierRef = useRef(false);

  shortcutsRef.current = shortcuts;
  onErrorRef.current = onError;

  async function save(next: Shortcuts) {
    setRecording(null);
    setPressedMask(0);
    setPending(next);
    setSaving(true);
    try {
      await onSave(next);
    } finally {
      setSaving(false);
      setPending(null);
    }
  }
  saveRef.current = save;

  function beginRecording(field: ShortcutField) {
    if (saving) return;
    accumulatedMaskRef.current = 0;
    sawModifierRef.current = false;
    setPressedMask(0);
    setRecording((current) => (current === field ? null : field));
  }

  useEffect(() => {
    if (!recording) return;
    const drag = recording === "formats" || recording === "tools";
    let finished = false;

    const stop = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopImmediatePropagation();
    };

    const cancel = () => {
      finished = true;
      setRecording(null);
      setPressedMask(0);
    };

    const submit = (next: Shortcuts) => {
      if (finished) return;
      finished = true;
      void saveRef.current(next);
    };

    const onKeyDown = (event: KeyboardEvent) => {
      stop(event);
      if (finished || event.repeat) return;
      if (event.key === "Escape" || event.code === "Escape") {
        cancel();
        return;
      }
      if (drag) {
        if (event.metaKey) {
          finished = true;
          setRecording(null);
          setPressedMask(0);
          onErrorRef.current("errShortcutDragModifiers");
          return;
        }
        if (isModifierCode(event.code)) {
          sawModifierRef.current = true;
          accumulatedMaskRef.current |= modifierMask(event);
          setPressedMask(accumulatedMaskRef.current);
          return;
        }
        finished = true;
        setRecording(null);
        setPressedMask(0);
        onErrorRef.current("errShortcutDragModifiers");
        return;
      }
      if (isModifierCode(event.code)) return;
      const result = globalShortcutFromEvent(event);
      if (!result.ok) {
        onErrorRef.current(result.error);
        return;
      }
      submit({ ...shortcutsRef.current, [recording]: result.shortcut });
    };

    const onKeyUp = (event: KeyboardEvent) => {
      stop(event);
      if (finished || !drag || !isModifierCode(event.code)) return;
      if (modifierMask(event) === 0 && sawModifierRef.current) {
        submit({
          ...shortcutsRef.current,
          [recording]: maskToDragShortcut(accumulatedMaskRef.current),
        });
      }
    };

    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("keyup", onKeyUp, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("keyup", onKeyUp, true);
    };
  }, [recording]);

  const displayed = pending ?? shortcuts;

  return (
    <Section>
      <SectionTitle icon={<Keyboard size={17} />}>{t("shortcuts")}</SectionTitle>
      <p className="shortcut-intro">{t("shortcutIntro")}</p>
      <div className="shortcut-list">
        {ROWS.map((row) => {
          const active = recording === row.field;
          const value = active
            ? row.drag
              ? pressedMask > 0
                ? formatShortcut(maskToDragShortcut(pressedMask), IS_MAC)
                : t("shortcutPressModifiers")
              : t("shortcutPress")
            : formatShortcut(displayed[row.field], IS_MAC);
          return (
            <div className={`shortcut-row${active ? " is-recording" : ""}`} key={row.field}>
              <div className="shortcut-row-copy">
                <span className="shortcut-row-label">{t(row.label)}</span>
                {row.drag ? (
                  <span className="shortcut-row-hint">{t("shortcutDragHint")}</span>
                ) : null}
              </div>
              <Button
                variant="secondary"
                size="sm"
                className={`shortcut-record-button${active ? " is-recording" : ""}`}
                aria-label={`${t(row.label)}: ${value}`}
                aria-pressed={active}
                disabled={saving}
                onClick={() => beginRecording(row.field)}
              >
                {value}
              </Button>
            </div>
          );
        })}
      </div>
      <div className="shortcut-footer">
        <Button
          variant="secondary"
          size="md"
          onClick={() => void save(DEFAULT_SHORTCUTS)}
          disabled={saving || recording !== null}
        >
          <RotateCcw size={15} />
          {t("shortcutRestore")}
        </Button>
      </div>
    </Section>
  );
}
