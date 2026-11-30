import { isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import {
  Apple,
  CircleAlert,
  File as FileIcon,
  GripVertical,
  Laptop,
  LoaderCircle,
  Monitor,
  Radar,
  RefreshCw,
  X,
} from "lucide-react";
import { useEffect, useRef, useState, type DragEvent } from "react";
import { useI18n } from "../i18n";
import { api } from "../lib/api";
import { parseSharePaths, SHARE_PATHS_TYPE } from "../lib/dragOut";
import { basename, dirname, formatBytes, messageFrom } from "../lib/utils";
import type { SharePeer, ShareTransfer } from "../types";
import {
  Banner,
  Button,
  Checkbox,
  EmptyState,
  IconButton,
  Kbd,
  ProgressBar,
  Surface,
} from "../ui/primitives";

interface SharePanelProps {
  paths: string[];
  onClose: () => void;
  onNotice: (message: string) => void;
}

const PLATFORM_LABEL: Record<string, string> = {
  macos: "shareMac",
  windows: "shareWindows",
  linux: "shareLinux",
};

function PlatformIcon({ platform }: { platform: string }) {
  if (platform === "macos") return <Apple size={20} />;
  if (platform === "windows") return <Monitor size={20} />;
  return <Laptop size={20} />;
}

/**
 * AirDrop-style picker: Shift copies that answer our LAN beacon appear as cards and
 * tapping a card sends the file straight away.
 */
export function SharePanel({ paths, onClose, onNotice }: SharePanelProps) {
  const { t } = useI18n();
  const [peers, setPeers] = useState<SharePeer[]>([]);
  const [searching, setSearching] = useState(true);
  const [busyPeer, setBusyPeer] = useState<string | null>(null);
  const [progress, setProgress] = useState<ShareTransfer | null>(null);
  /** Why the last send failed, in the user's language; the panel reports it once. */
  const [failure, setFailure] = useState<string | null>(null);
  const sendingRef = useRef(false);
  const [selectedPaths, setSelectedPaths] = useState(paths);
  const [dragOverPeer, setDragOverPeer] = useState<string | null>(null);
  // Set while the peer decides, cleared by the first progress event or the reply.
  const [waitingFor, setWaitingFor] = useState<string | null>(null);

  useEffect(() => {
    if (!isTauri()) {
      setSearching(false);
      return;
    }
    const unlisteners: Array<() => void> = [];
    void listen<SharePeer[]>("share://peers", (event) => {
      setPeers(event.payload);
      if (event.payload.length > 0) setSearching(false);
    }).then((unlisten) => unlisteners.push(unlisten));
    void listen<ShareTransfer>("share://transfer", (event) => {
      const transfer = event.payload;
      // While this panel is sending, the progress events belong to us. Inbound
      // transfers are announced by the main window, which always listens.
      if (sendingRef.current) {
        setWaitingFor(null);
        setProgress(transfer);
      }
    }).then((unlisten) => unlisteners.push(unlisten));
    void api
      .shareRefresh()
      .then((list) => {
        setPeers(list);
        if (list.length > 0) setSearching(false);
      })
      .catch(() => setSearching(false));
    // Beacons arrive within a couple of seconds; stop the spinner after that.
    const timer = window.setTimeout(() => setSearching(false), 4_000);
    return () => {
      unlisteners.forEach((unlisten) => unlisten());
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function send(peer: SharePeer, files: string[] = selectedPaths) {
    if (busyPeer || files.length === 0) return;
    setBusyPeer(peer.id);
    setFailure(null);
    setProgress(null);
    setWaitingFor(peer.name);
    sendingRef.current = true;
    try {
      const result = await api.shareSend(peer.id, files);
      setProgress(null);
      setWaitingFor(null);
      const peerName = result[0]?.peer ?? peer.name;
      onNotice(
        result.length > 1
          ? t("shareSentMany", { count: result.length, peer: peerName })
          : t("shareSent", { name: result[0]?.name ?? basename(paths[0]), peer: peerName })
      );
      onClose();
    } catch (error) {
      const message = messageFrom(error);
      setProgress(null);
      setWaitingFor(null);
      const name =
        files.length > 1
          ? t("shareFilesCount", { count: files.length })
          : basename(files[0]);
      // The peer's own answer arrives as an error, so a decline or a timeout is
      // not a failure of ours and says so. One message, in the panel that raised
      // it: it used to appear twice, once as a banner and once as a toast that
      // named a different reason.
      setFailure(
        message.includes("share-peer-gone")
          ? t("sharePeerGone")
          : message.includes("share-unreachable")
            ? t("shareUnreachable")
            : message.includes("share-declined")
              ? t("shareDeclined", { name, peer: peer.name })
              : message.includes("share-timeout")
                ? t("shareTimeout", { name, peer: peer.name })
                : t("shareFailed", { name }),
      );
    } finally {
      sendingRef.current = false;
      setBusyPeer(null);
    }
  }

  function searchAgain() {
    setSearching(true);
    setFailure(null);
    if (!isTauri()) {
      setSearching(false);
      return;
    }
    void api
      .shareRefresh()
      .then((list) => {
        setPeers(list);
        if (list.length > 0) setSearching(false);
      })
      .catch(() => setSearching(false));
    window.setTimeout(() => setSearching(false), 4_000);
  }

  const sending = progress && progress.state === "sending";
  const ratio =
    sending && progress && progress.total > 0
      ? Math.min(1, progress.sent / progress.total)
      : 0;
  // Keep the modal open while a transfer is live so the progress bar is visible.
  const closeDisabled = Boolean(busyPeer) || Boolean(sending);
  const allSelected = paths.length > 0 && selectedPaths.length === paths.length;

  function togglePath(path: string) {
    setSelectedPaths((current) =>
      current.includes(path)
        ? current.filter((candidate) => candidate !== path)
        : [...current, path],
    );
  }

  function toggleAll() {
    setSelectedPaths(allSelected ? [] : paths);
  }

  function dragPaths(event: DragEvent, fallback: string[]) {
    const raw = event.dataTransfer.getData(SHARE_PATHS_TYPE);
    return parseSharePaths(raw) ?? fallback;
  }

  return (
    <>
      <div
        className="share-backdrop"
        onClick={() => {
          if (!closeDisabled) onClose();
        }}
      />
      <Surface
        variant="solid"
        radius="xl"
        className="share-panel"
        role="dialog"
        aria-modal="true"
        aria-label={t("shareTitle")}
      >
        <header className="share-head">
          <span className="share-head-glyph">
            <Radar size={17} className={searching && peers.length === 0 ? "spin" : ""} />
          </span>
          <div className="share-head-copy">
            <h2>{t("shareTitle")}</h2>
          </div>
          <IconButton
            label={t("close")}
            variant="ghost"
            size="md"
            onClick={() => {
              if (!closeDisabled) onClose();
            }}
            disabled={closeDisabled}
          >
            <X size={16} />
          </IconButton>
        </header>

        <Surface variant="inset" radius="md" className="share-files" aria-label={t("shareFiles")}>
          <div className="share-files-head">
            <strong>{t("shareFiles")}</strong>
            <span>{t("shareSelectionCount", {
              selected: selectedPaths.length,
              total: paths.length,
            })}</span>
            {paths.length > 1 ? (
              <Checkbox
                className="share-select-all"
                checked={allSelected}
                onChange={toggleAll}
                disabled={closeDisabled}
              >
                {t("shareSelectAll")}
              </Checkbox>
            ) : null}
          </div>
          <div className="share-file-list" role="group" aria-label={t("shareFiles")}>
            {paths.map((path) => {
              const checked = selectedPaths.includes(path);
              return (
                <Checkbox
                  key={path}
                  className={`share-file-row ${checked ? "is-checked" : ""}`}
                  title={path}
                  draggable={!closeDisabled}
                  checked={checked}
                  onChange={() => togglePath(path)}
                  disabled={closeDisabled}
                  onDragStart={(event) => {
                    const files = checked ? selectedPaths : [path];
                    event.dataTransfer.effectAllowed = "copy";
                    event.dataTransfer.setData(
                      SHARE_PATHS_TYPE,
                      JSON.stringify(files),
                    );
                  }}
                >
                  <FileIcon size={13} />
                  <span className="share-file-copy">
                    <strong>{basename(path)}</strong>
                    <small>{dirname(path)}</small>
                  </span>
                  <GripVertical className="share-file-grip" size={13} aria-hidden="true" />
                </Checkbox>
              );
            })}
          </div>
        </Surface>

        {peers.length === 0 ? (
          <EmptyState
            className="share-empty"
            glyph={searching ? <LoaderCircle size={17} className="spin" /> : <Radar size={17} />}
            title={searching ? t("shareSearching") : t("shareNoPeers")}
          />
        ) : (
          <div className="share-grid">
            {peers.map((peer) => {
              const active = busyPeer === peer.id;
              const dropTarget = dragOverPeer === peer.id;
              return (
                <Button
                  key={peer.id}
                  variant="card"
                  size="lg"
                  active={active}
                  className={`share-peer ${dropTarget ? "is-drop-target" : ""}`}
                  onClick={() => void send(peer)}
                  disabled={selectedPaths.length === 0 || (closeDisabled && !active)}
                  title={peer.address}
                  onDragEnter={(event) => {
                    if (!closeDisabled) {
                      event.preventDefault();
                      setDragOverPeer(peer.id);
                    }
                  }}
                  onDragOver={(event) => {
                    if (!closeDisabled) {
                      event.preventDefault();
                      event.dataTransfer.dropEffect = "copy";
                    }
                  }}
                  onDragLeave={(event) => {
                    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                      setDragOverPeer((current) => (current === peer.id ? null : current));
                    }
                  }}
                  onDrop={(event) => {
                    event.preventDefault();
                    setDragOverPeer(null);
                    const files = dragPaths(event, selectedPaths);
                    if (files.length > 0) void send(peer, files);
                  }}
                >
                  <span className="share-peer-avatar">
                    {active ? <LoaderCircle size={20} className="spin" /> : <PlatformIcon platform={peer.platform} />}
                  </span>
                  <span className="share-peer-name">{peer.name}</span>
                  <span className="share-peer-meta">
                    {t(PLATFORM_LABEL[peer.platform] ?? "shareLinux")}
                  </span>
                </Button>
              );
            })}
          </div>
        )}

        {waitingFor ? (
          <Surface variant="inset" radius="md" className="share-progress">
            <div className="share-progress-head">
              <span className="share-progress-wait">
                <LoaderCircle size={12} className="spin" />
                {t("shareWaiting", { peer: waitingFor })}
              </span>
            </div>
            <ProgressBar indeterminate className="share-bar" />
          </Surface>
        ) : null}

        {sending && progress && !waitingFor ? (
          <Surface variant="inset" radius="md" className="share-progress">
            <div className="share-progress-head">
              <span>
                {t("shareSendingTo", {
                  name: progress.fileName,
                  peer: progress.peerName,
                })}
              </span>
              <small>
                {formatBytes(progress.sent)} / {formatBytes(progress.total)}
              </small>
            </div>
            <ProgressBar value={ratio * 100} className="share-bar" />
          </Surface>
        ) : null}

        {failure ? (
          <Banner
            tone="danger"
            icon={<CircleAlert size={13} />}
            inline
            className="share-error"
            role="alert"
          >
            {failure}
          </Banner>
        ) : null}

        <footer className="share-foot">
          <Button
            variant="outline"
            size="xs"
            onClick={searchAgain}
            disabled={closeDisabled}
            title={t("shareRefresh")}
          >
            <RefreshCw size={12} className={searching ? "spin" : ""} />
            {searching ? t("shareSearching") : t("shareRefresh")}
          </Button>
          <Kbd>Esc</Kbd>
        </footer>
      </Surface>
    </>
  );
}
