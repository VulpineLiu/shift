//! Validation and normalization for the shortcut bindings stored in settings.
//!
//! The three capture shortcuts are global hotkeys registered with the OS. The two
//! file shortcuts are modifier-only combinations read while a drag is in flight.

use std::str::FromStr;

use tauri_plugin_global_shortcut::{Code, Modifiers, Shortcut};

use crate::settings::Shortcuts;

pub const SHIFT: u8 = 1;
pub const CONTROL: u8 = 2;
pub const ALT: u8 = 4;

pub fn globals(shortcuts: &Shortcuts) -> [&str; 3] {
    [&shortcuts.capture, &shortcuts.record, &shortcuts.fullscreen]
}

pub fn normalize(shortcuts: &Shortcuts) -> Result<Shortcuts, String> {
    let capture = normalize_global(&shortcuts.capture)?;
    let record = normalize_global(&shortcuts.record)?;
    let fullscreen = normalize_global(&shortcuts.fullscreen)?;
    if capture == record || capture == fullscreen || record == fullscreen {
        return Err("errShortcutConflict".into());
    }
    let formats = normalize_drag(&shortcuts.formats)?;
    let tools = normalize_drag(&shortcuts.tools)?;
    if formats == tools {
        return Err("errShortcutConflict".into());
    }
    Ok(Shortcuts {
        capture,
        record,
        fullscreen,
        formats,
        tools,
    })
}

fn normalize_global(value: &str) -> Result<String, String> {
    let shortcut =
        Shortcut::from_str(value.trim()).map_err(|_| "errShortcutInvalid".to_string())?;
    let modifiers =
        shortcut.mods & (Modifiers::SHIFT | Modifiers::CONTROL | Modifiers::ALT | Modifiers::SUPER);
    if !modifiers.intersects(Modifiers::CONTROL | Modifiers::ALT | Modifiers::SUPER) {
        return Err("errShortcutNeedsModifier".into());
    }
    Ok(canonical_global(shortcut))
}

fn canonical_global(shortcut: Shortcut) -> String {
    let mut parts = Vec::new();
    if shortcut.mods.contains(Modifiers::SHIFT) {
        parts.push("shift".to_string());
    }
    if shortcut.mods.contains(Modifiers::CONTROL) {
        parts.push("control".to_string());
    }
    if shortcut.mods.contains(Modifiers::ALT) {
        parts.push("alt".to_string());
    }
    if shortcut.mods.contains(Modifiers::SUPER) {
        parts.push("super".to_string());
    }
    parts.push(friendly_key(shortcut.key));
    parts.join("+")
}

fn friendly_key(code: Code) -> String {
    let raw = code.to_string();
    if let Some(digit) = raw.strip_prefix("Digit") {
        return digit.to_string();
    }
    if let Some(letter) = raw.strip_prefix("Key") {
        return letter.to_ascii_lowercase();
    }
    raw.to_ascii_lowercase()
}

pub fn normalize_drag(value: &str) -> Result<String, String> {
    Ok(mask_to_string(drag_mask(value)?))
}

pub fn drag_mask(value: &str) -> Result<u8, String> {
    let mut mask = 0;
    for raw in value.split('+') {
        match raw.trim().to_ascii_lowercase().as_str() {
            "shift" => mask |= SHIFT,
            "control" | "ctrl" => mask |= CONTROL,
            "alt" | "option" | "opt" => mask |= ALT,
            "" => return Err("errShortcutInvalid".into()),
            _ => return Err("errShortcutDragModifiers".into()),
        }
    }
    if mask == 0 {
        return Err("errShortcutInvalid".into());
    }
    Ok(mask)
}

pub fn drag_masks(shortcuts: &Shortcuts) -> (u8, u8) {
    (
        drag_mask(&shortcuts.formats).unwrap_or(SHIFT),
        drag_mask(&shortcuts.tools).unwrap_or(SHIFT | CONTROL),
    )
}

fn mask_to_string(mask: u8) -> String {
    let mut parts = Vec::new();
    if mask & SHIFT != 0 {
        parts.push("shift");
    }
    if mask & CONTROL != 0 {
        parts.push("control");
    }
    if mask & ALT != 0 {
        parts.push("alt");
    }
    parts.join("+")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn defaults_use_control_and_shift() {
        let normalized = normalize(&Shortcuts::default()).unwrap();
        assert_eq!(normalized.capture, "shift+control+2");
        assert_eq!(normalized.record, "shift+control+3");
        assert_eq!(normalized.fullscreen, "shift+control+4");
        assert_eq!(normalized.formats, "shift");
        assert_eq!(normalized.tools, "shift+control");
        assert_eq!(drag_masks(&normalized), (SHIFT, SHIFT | CONTROL));
    }

    #[test]
    fn a_capture_shortcut_needs_a_modifier_beyond_shift() {
        let mut shortcuts = Shortcuts::default();
        shortcuts.capture = "shift+2".into();
        assert_eq!(
            normalize(&shortcuts).unwrap_err(),
            "errShortcutNeedsModifier"
        );
    }

    #[test]
    fn duplicate_capture_bindings_are_rejected() {
        let mut shortcuts = Shortcuts::default();
        shortcuts.record = shortcuts.capture.clone();
        assert_eq!(normalize(&shortcuts).unwrap_err(), "errShortcutConflict");
    }

    #[test]
    fn drag_bindings_accept_only_modifiers_and_must_differ() {
        assert_eq!(drag_mask("Option+Shift").unwrap(), SHIFT | ALT);
        assert_eq!(drag_mask("Ctrl+Shift").unwrap(), SHIFT | CONTROL);
        assert_eq!(
            drag_mask("super+shift").unwrap_err(),
            "errShortcutDragModifiers"
        );
        assert_eq!(drag_mask("").unwrap_err(), "errShortcutInvalid");

        let mut shortcuts = Shortcuts::default();
        shortcuts.tools = shortcuts.formats.clone();
        assert_eq!(normalize(&shortcuts).unwrap_err(), "errShortcutConflict");
    }
}
