import { lazy, Suspense, type ComponentType } from "react";
import { Sidebar } from "../components/Sidebar";
import { useSessionStore } from "../stores/sessionStore";
import { useEffect } from "react";
import { useUiStore } from "../stores/uiStore";
import { TitleBar } from "../components/TitleBar";
import { HostsScreen } from "../features/hosts/HostsScreen";
import { SectionScreen } from "../features/workspace/SectionScreen";

import { SnippetRunner } from "../features/snippets/SnippetRunner";
import { MultiHostRunDialog } from "../features/snippets/MultiHostRunDialog";
import { McpApprovalDialog } from "../features/mcp/McpApprovalDialog";
import { ShareWithAgentDialog } from "../features/mcp/ShareWithAgentDialog";
import { AnalyticsConsentDialog } from "../features/privacy/AnalyticsConsentDialog";
import { CommandPalette } from "../features/palette/CommandPalette";
import { deferredDialog } from "../components/deferredDialog";
import { CollaborationDialog } from "../features/collaboration/CollaborationDialog";
import { CollaborationViewer } from "../features/collaboration/CollaborationViewer";
import { WebPreviewDialog } from "../features/webPreview/WebPreviewDialog";
import { DockerDialog } from "../features/docker/DockerDialog";
import { MultiplexerDialog } from "../features/multiplexer/MultiplexerDialog";
import { RepoDialog } from "../features/repo/RepoDialog";
import { VoiceComposerDialog } from "../features/voiceComposer/VoiceComposerDialog";

// The cold host browser needs neither a terminal workspace nor secondary screens.
const named = <T extends string>(loader: () => Promise<Record<T, ComponentType>>, name: T) =>
  lazy(() => loader().then((m) => ({ default: m[name] })));

// Load serial setup on first use, then keep line settings between scans.
const SerialConnectDialog = deferredDialog(
  () => import("../features/terminal/SerialConnectDialog").then((m) => m.SerialConnectDialog),
  { title: "Serial terminal", keepMounted: true },
);
const Workspace = named(() => import("../features/terminal/Workspace"), "Workspace");
const SnippetsScreen = named(() => import("../features/snippets/SnippetsScreen"), "SnippetsScreen");
const KeychainScreen = named(() => import("../features/keychain/KeychainScreen"), "KeychainScreen");
const SftpScreen = named(() => import("../features/sftp/SftpScreen"), "SftpScreen");
const KnownHostsScreen = named(
  () => import("../features/knownHosts/KnownHostsScreen"),
  "KnownHostsScreen",
);
const ServerStatsScreen = named(
  () => import("../features/serverStats/ServerStatsScreen"),
  "ServerStatsScreen",
);
const FleetOverviewScreen = named(
  () => import("../features/fleet/FleetOverviewScreen"),
  "FleetOverviewScreen",
);
const SyncDialogs = named(() => import("../features/sync/SyncDialogs"), "SyncDialogs");
const UpdateBanner = named(() => import("../features/updater/UpdateBanner"), "UpdateBanner");

/** Minimal centered fallback shown while a lazy screen chunk loads. */
function ScreenFallback() {
  return (
    <div className="flex h-full items-center justify-center bg-background text-sm text-muted">
      Loadingâ€¦
    </div>
  );
}

// Keep Escape working during a cold import. The launcher handles dismissal
// itself once mounted. A foreground dialog always has first claim to Escape.
function WorkspaceFallback() {
  useEffect(() => {
    const dismiss = (event: KeyboardEvent) => {
      const ui = useUiStore.getState();
      if (
        event.key !== "Escape" ||
        event.isComposing ||
        ui.mainView !== "terminal" ||
        !ui.activePageTabId ||
        document.querySelector('[role="dialog"]')
      )
        return;
      if (ui.pageTabs.find((tab) => tab.id === ui.activePageTabId)?.kind !== "new") return;
      event.preventDefault();
      ui.closePageTab(ui.activePageTabId);
    };
    window.addEventListener("keydown", dismiss, true);
    return () => window.removeEventListener("keydown", dismiss, true);
  }, []);
  return <ScreenFallback />;
}

function DesktopWorkspace() {
  const hasTabs = useSessionStore((s) => s.tabs.length > 0);
  const hasPages = useUiStore((s) => s.pageTabs.length > 0);
  const visible = useUiStore((s) => s.mainView === "terminal");
  if (!visible && !hasTabs && !hasPages) return null;
  return (
    <div className={visible ? "h-full" : "hidden"}>
      <Suspense fallback={<WorkspaceFallback />}>
        <Workspace />
      </Suspense>
    </div>
  );
}

export function DesktopLayout() {
  const mainView = useUiStore((s) => s.mainView);
  const serialOpen = useUiStore((s) => s.serialConnectOpen);
  const closeSerial = useUiStore((s) => s.closeSerialConnect);
  const navOpen = useUiStore((s) => s.navOpen);
  const collabOpen = useUiStore((s) => s.collabOpen);
  const closeCollab = useUiStore((s) => s.closeCollab);
  const webPreviewHostId = useUiStore((s) => s.webPreviewHostId);
  const webPreviewHostLabel = useUiStore((s) => s.webPreviewHostLabel);
  const webPreviewSessionId = useUiStore((s) => s.webPreviewSessionId);
  const closeWebPreview = useUiStore((s) => s.closeWebPreview);
  const multiplexerHostId = useUiStore((s) => s.multiplexerHostId);
  const multiplexerHostLabel = useUiStore((s) => s.multiplexerHostLabel);
  const closeMultiplexer = useUiStore((s) => s.closeMultiplexer);
  const dockerHostId = useUiStore((s) => s.dockerHostId);
  const dockerHostLabel = useUiStore((s) => s.dockerHostLabel);
  const closeDocker = useUiStore((s) => s.closeDocker);
  const repoTarget = useUiStore((s) => s.repoTarget);
  const closeRepo = useUiStore((s) => s.closeRepo);
  const voiceTarget = useUiStore((s) => s.voiceTarget);
  const closeVoice = useUiStore((s) => s.closeVoice);

  return (
    <div className="flex h-full flex-col">
      <a href="#main-content" className="skip-link">
        Skip to content
      </a>
      <TitleBar />
      <div className="flex min-h-0 flex-1">
        {navOpen && <Sidebar />}
        <main
          id="main-content"
          tabIndex={-1}
          className="flex min-w-0 flex-1 flex-col bg-background"
        >
          <div className="relative min-h-0 flex-1">
            {/* Keep the workspace mounted (hidden) under other views so terminals
                stay attached and refit cleanly when switching back. */}
            <DesktopWorkspace />
            {mainView === "hosts" && <HostsScreen />}
            {mainView === "logs" && <SectionScreen section="logs" />}
            {mainView === "sftp" && (
              <Suspense fallback={<ScreenFallback />}>
                <SftpScreen />
              </Suspense>
            )}
            {mainView === "snippets" && (
              <Suspense fallback={<ScreenFallback />}>
                <SnippetsScreen />
              </Suspense>
            )}
            {mainView === "keychain" && (
              <Suspense fallback={<ScreenFallback />}>
                <KeychainScreen />
              </Suspense>
            )}
            {mainView === "known-hosts" && (
              <Suspense fallback={<ScreenFallback />}>
                <KnownHostsScreen />
              </Suspense>
            )}
            {mainView === "server-stats" && (
              <Suspense fallback={<ScreenFallback />}>
                <ServerStatsScreen />
              </Suspense>
            )}
            {mainView === "fleet" && (
              <Suspense fallback={<ScreenFallback />}>
                <FleetOverviewScreen />
              </Suspense>
            )}
            {/* Shared-terminal viewer overlay: shown only while joining a room,
                covering whichever main view is active (a viewer has no local
                tabs of its own). */}
            <CollaborationViewer />
          </div>
        </main>
      </div>
      <CommandPalette />
      <CollaborationDialog open={collabOpen} onOpenChange={(o) => !o && closeCollab()} />
      <SerialConnectDialog open={serialOpen} onOpenChange={(open) => !open && closeSerial()} />
      <WebPreviewDialog
        open={webPreviewHostId !== null}
        onOpenChange={(o) => !o && closeWebPreview()}
        hostId={webPreviewHostId}
        hostLabel={webPreviewHostLabel ?? undefined}
        sessionId={webPreviewSessionId}
      />
      <MultiplexerDialog
        open={multiplexerHostId !== null}
        onOpenChange={(o) => !o && closeMultiplexer()}
        hostId={multiplexerHostId}
        hostLabel={multiplexerHostLabel ?? undefined}
      />
      <DockerDialog
        open={dockerHostId !== null}
        onOpenChange={(o) => !o && closeDocker()}
        hostId={dockerHostId}
        hostLabel={dockerHostLabel ?? undefined}
      />
      <RepoDialog
        open={repoTarget !== null}
        onOpenChange={(o) => !o && closeRepo()}
        hostId={repoTarget?.hostId ?? null}
        cwd={repoTarget?.cwd ?? null}
        sessionId={repoTarget?.sessionId ?? null}
        label={repoTarget?.label}
      />
      <VoiceComposerDialog
        open={voiceTarget !== null}
        onOpenChange={(o) => !o && closeVoice()}
        sessionId={voiceTarget?.sessionId ?? null}
        label={voiceTarget?.label}
      />
      <SnippetRunner />
      <MultiHostRunDialog />
      {/* Eager: an agent's call is blocked waiting on this prompt, so it must
          not sit behind a lazy chunk. */}
      <McpApprovalDialog />
      <ShareWithAgentDialog />
      {/* Eager, not lazy: the first-run consent prompt must paint on the first
          frame rather than after a chunk loads. */}
      <AnalyticsConsentDialog />
      {/* Always mounted but idle until triggered; a null fallback keeps them
          invisible while their chunks load. */}
      <Suspense fallback={null}>
        <SyncDialogs />
        <UpdateBanner />
      </Suspense>
    </div>
  );
}
