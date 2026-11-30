import {
  Check,
  Download,
  LoaderCircle,
  Monitor,
  PackageOpen,
  RefreshCw,
  Rss,
  ShieldCheck,
  Sparkle,
  X,
} from "lucide-react";
import { useI18n } from "../i18n";
import { useUpdateFlow } from "../lib/useUpdate";
import { formatBytes } from "../lib/utils";
import {
  Badge,
  Banner,
  Button,
  Code,
  ProgressBar,
  Section,
  SectionTitle,
  Surface,
  SwitchRow,
} from "../ui/primitives";

interface Props {
  /** Raw URL of the manifest, so the panel can name the feed it just queried. */
  feedUrl: string;
  autoCheck: boolean;
  onAutoCheckChange: (enabled: boolean) => void;
  /**
   * The host this build is running on. The panel needs it because the update
   * question is per-operating-system: which artifact the feed will serve, and
   * whether a download can be installed at all, both follow from it.
   */
  system: UpdateSystemInfo | null;
}

/** Operating-system facts, read from the same probe the Runtime tab uses. */
export interface UpdateSystemInfo {
  platform: string;
  osVersion: string;
  architecture: string;
  /** Version of the copy the user is looking at, so the header needs no check. */
  appVersion: string;
}

/** Rust reports `std::env::consts::ARCH`; the channel names the same thing differently. */
function architectureLabel(arch: string): string {
  if (arch === "aarch64") return "ARM64";
  if (arch === "x86_64") return "x64";
  return arch;
}

/**
 * Update channel backed by the git repository itself: the release branch carries
 * the installers plus a manifest of SHA256 hashes, and this panel is the only
 * place a download can be trusted. A hash mismatch is shown as an error and the
 * file is deleted, so a half-good download can never be launched.
 */
export function UpdatePanel({ feedUrl, autoCheck, onAutoCheckChange, system }: Props) {
  const { t } = useI18n();
  // One state machine shared with any other view of the channel, driven by the
  // events Rust already broadcasts, so two views cannot offer different actions.
  const {
    status,
    checking,
    downloading,
    installing,
    installError,
    progress,
    percent,
    check,
    download,
    install,
    clear,
  } = useUpdateFlow();

  const verified = status?.state === "ready";
  const available = status?.state === "available" || verified;
  const failed = status?.state === "error" || status?.state === "unavailable";

  return (
    <Section>
      {/* The two facts an update answer has to be read against come first: which
          machine and which Shift version is asking, then where updates come from.
          Both precede the Updates heading so a screenshot of this panel already
          says what was upgraded and from where. */}
      <div className="update-meta">
        <div className="update-meta-line">
          <Monitor size={15} />
          <span className="update-meta-label">{t("updateSystem")}</span>
          {system ? (
            <span className="update-system-host">
              <strong>{system.osVersion || system.platform}</strong>
              <Badge>{architectureLabel(system.architecture)}</Badge>
              <em>Shift {system.appVersion}</em>
            </span>
          ) : (
            <Badge className="update-system-pending">{t("updateSystemPending")}</Badge>
          )}
        </div>
        <div className="update-meta-line">
          <Rss size={15} />
          <span className="update-meta-label">{t("updateFeed")}</span>
          {/* Only a status backed by a manifest may claim anything about trust: an
              errored check has no manifest to have verified. */}
          {status && status.state !== "error" ? (
            <Badge
              tone={status.signed ? "success" : "neutral"}
              plain
              className="update-trust"
            >
              <ShieldCheck size={13} />
              {t(status.signed ? "updateSigned" : "updateUnsigned")}
            </Badge>
          ) : null}
          <Code title={feedUrl}>{feedUrl || t("updateFeedNone")}</Code>
        </div>
      </div>

      <SectionTitle
        icon={<Sparkle size={17} />}
        actions={
          <Button
            variant="quiet"
            size="xs"
            onClick={() => void check()}
            disabled={checking || downloading}
          >
            <RefreshCw size={13} className={checking ? "spin" : ""} />
            {checking ? t("updateChecking") : t("updateCheckNow")}
          </Button>
        }
      >
        {t("updates")}
      </SectionTitle>

      <div className="update-status-row">
        <span className={`update-state is-${status?.state ?? "idle"}`}>
          {status
            ? t(
                status.state === "ready"
                  ? "updateReady"
                  : status.state === "available"
                    ? "updateAvailable"
                    : status.state === "current"
                      ? "updateCurrent"
                      : "updateUnavailable",
              )
            : t("updateIdle")}
        </span>
        {available && status ? (
          <span className="update-arrow">
            <Badge tone="success" className="update-new">
              <Sparkle size={13} />
              {status.availableVersion}
            </Badge>
            <small>{status.date}</small>
          </span>
        ) : null}
      </div>

      {status?.notes ? <p className="update-notes">{status.notes}</p> : null}

      {status?.fileName ? (
        <Surface variant="inset" radius="md" className="update-artifact">
          <PackageOpen size={15} />
          <span className="update-artifact-name" title={status.fileName}>
            {status.fileName}
          </span>
          <span className="update-artifact-size">{formatBytes(status.size)}</span>
        </Surface>
      ) : null}

      {percent !== null ? (
        <ProgressBar
          value={percent}
          tone="success"
          size="lg"
          className="update-progress"
          label={
            progress ? `${formatBytes(progress.downloaded)} / ${formatBytes(progress.total)}` : ""
          }
        />
      ) : null}

      {status?.sha256 ? (
        <Code className="update-hash" title={status.sha256}>
          <ShieldCheck size={13} />
          SHA256 {verified ? status.sha256 : `${status.sha256.slice(0, 16)}…`}
        </Code>
      ) : null}

      {status?.message && (failed || verified) ? (
        <Banner
          tone={verified ? "success" : "danger"}
          icon={verified ? <ShieldCheck size={15} /> : undefined}
          compact
          className="runtime-error"
          role={verified ? "status" : "alert"}
        >
          {verified ? t("updateVerified") : status.message}
        </Banner>
      ) : null}

      {/* An install that could not run leaves the verified download in place, so it
          is reported beside the button instead of rewriting the status. */}
      {installError ? (
        <Banner tone="danger" compact className="runtime-error" role="alert">
          {installError}
        </Banner>
      ) : null}

      <div className="update-actions">
        {available && !verified ? (
          <Button
            variant="primary"
            size="md"
            onClick={() => void download()}
            disabled={downloading}
          >
            {downloading ? <LoaderCircle size={15} className="spin" /> : <Download size={15} />}
            {downloading ? t("updateDownloading") : t("updateDownload")}
          </Button>
        ) : null}
        {verified ? (
          <Button
            variant="primary"
            size="md"
            onClick={() => void install()}
            disabled={installing}
          >
            {installing ? <LoaderCircle size={15} className="spin" /> : <Check size={15} />}
            {installing ? t("updateInstalling") : t("updateInstall")}
          </Button>
        ) : null}
        {/* An install is a countdown to this process exiting, so the row drops the
            choice that only resets what is already decided. */}
        {verified && !installing ? (
          <Button variant="secondary" size="md" onClick={() => void clear()}>
            <X size={15} />
            {t("updateDiscard")}
          </Button>
        ) : null}
      </div>

      <SwitchRow
        label={t("updateAutoCheck")}
        checked={autoCheck}
        onChange={onAutoCheckChange}
        divider
      />
      <p className="runtime-summary">{t("updateBody")}</p>
    </Section>
  );
}
