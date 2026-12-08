import { MarkdownView, Plugin, TAbstractFile, TFile, WorkspaceLeaf } from "obsidian";
import { AudioEngine, makeLoopKey } from "./audio-engine";
import { InlinePlayerManager } from "./inline-player";
import { NoteAudioPlaylistSettingTab } from "./settings";
import {
  AUDIO_PLAYLIST_VIEW_TYPE,
  AudioPlaylistSidebarView,
} from "./sidebar-view";
import { StatusBarPlayer } from "./status-bar";
import { DEFAULT_SETTINGS, type PluginSettings } from "./types";

export default class NoteAudioPlaylistPlugin extends Plugin {
  settings: PluginSettings = { ...DEFAULT_SETTINGS };
  engine!: AudioEngine;
  private playerManager!: InlinePlayerManager;
  private statusBarPlayer!: StatusBarPlayer;

  async onload(): Promise<void> {
    await this.loadSettings();

    this.engine = new AudioEngine({
      resolveResourceUrl: (filePath: string) => {
        const abstract = this.app.vault.getAbstractFileByPath(filePath);
        if (abstract instanceof TFile) {
          return this.app.vault.getResourcePath(abstract);
        }
        return null;
      },
      isTrackLooped: (notePath: string, trackPath: string) => {
        return Boolean(this.settings.loopedTracks[makeLoopKey(notePath, trackPath)]);
      },
      setTrackLooped: (notePath: string, trackPath: string, looped: boolean) => {
        const key = makeLoopKey(notePath, trackPath);
        if (looped) {
          this.settings.loopedTracks[key] = true;
        } else {
          delete this.settings.loopedTracks[key];
        }
        void this.saveSettings();
      },
      getVolume: () => this.settings.volume,
      setVolume: (volume: number) => {
        this.settings.volume = volume;
        void this.saveSettings();
      },
      getRepeatAll: () => this.settings.repeatAll,
      setRepeatAll: (repeatAll: boolean) => {
        this.settings.repeatAll = repeatAll;
        void this.saveSettings();
      },
    });

    this.playerManager = new InlinePlayerManager(
      this.engine,
      () => this.settings.expandTrackListByDefault
    );

    const statusBarEl = this.addStatusBarItem();
    this.statusBarPlayer = new StatusBarPlayer(statusBarEl, this.engine);

    this.registerView(
      AUDIO_PLAYLIST_VIEW_TYPE,
      (leaf: WorkspaceLeaf) => new AudioPlaylistSidebarView(leaf, this)
    );

    this.addRibbonIcon("music", "Open Audio Playlist Sidebar", () => {
      void this.activateSidebarView();
    });

    this.addCommand({
      id: "open-audio-playlist-sidebar",
      name: "Open Audio Playlist Sidebar",
      callback: () => {
        void this.activateSidebarView();
      },
    });

    this.addSettingTab(new NoteAudioPlaylistSettingTab(this.app, this));

    this.registerEvent(
      this.app.workspace.on("active-leaf-change", (leaf) => {
        const activeFile =
          leaf?.view instanceof MarkdownView ? leaf.view.file ?? null : null;

        if (this.settings.stopOnNoteSwitch) {
          const activeSource = this.engine.getState().sourceNotePath;
          if (activeSource && activeFile?.path !== activeSource) {
            this.engine.stop();
          }
        }

        this.refreshAllMarkdownLeaves();
        if (activeFile) {
          this.notifySidebarActiveNote(activeFile);
        }
      })
    );

    this.registerEvent(
      this.app.workspace.on("layout-change", () => {
        this.refreshAllMarkdownLeaves();
      })
    );

    this.registerEvent(
      this.app.metadataCache.on("changed", (file) => {
        this.refreshLeavesForFile(file);
        this.refreshSidebarViews(false);
      })
    );

    this.registerEvent(
      this.app.vault.on("rename", (file, oldPath) => {
        this.migrateLoopKeysOnRename(file, oldPath);
        this.refreshAllMarkdownLeaves();
        this.refreshSidebarViews(false);
      })
    );

    this.registerEvent(
      this.app.vault.on("create", () => {
        this.refreshSidebarViews(false);
      })
    );

    this.registerEvent(
      this.app.vault.on("delete", () => {
        this.refreshAllMarkdownLeaves();
        this.refreshSidebarViews(false);
      })
    );

    this.app.workspace.onLayoutReady(() => {
      this.refreshAllMarkdownLeaves();
      this.refreshSidebarViews(true);
    });
  }

  onunload(): void {
    this.playerManager?.dispose();
    this.statusBarPlayer?.dispose();
    this.engine?.dispose();
  }

  async loadSettings(): Promise<void> {
    const loaded = (await this.loadData()) as Partial<PluginSettings> | null;
    this.settings = {
      ...DEFAULT_SETTINGS,
      ...(loaded ?? {}),
      loopedTracks: {
        ...(loaded?.loopedTracks ?? {}),
      },
    };
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
  }

  refreshEngineSettings(): void {
    this.engine.setVolume(this.settings.volume);
  }

  async activateSidebarView(): Promise<void> {
    const { workspace } = this.app;
    let leaf: WorkspaceLeaf | null =
      workspace.getLeavesOfType(AUDIO_PLAYLIST_VIEW_TYPE)[0] ?? null;

    if (!leaf) {
      leaf = workspace.getRightLeaf(false);
      if (!leaf) {
        return;
      }
      await leaf.setViewState({
        type: AUDIO_PLAYLIST_VIEW_TYPE,
        active: true,
      });
    }

    await workspace.revealLeaf(leaf);
  }

  async openNoteInWorkspace(filePath: string): Promise<void> {
    const abstract = this.app.vault.getAbstractFileByPath(filePath);
    if (!(abstract instanceof TFile)) {
      return;
    }

    const existingMarkdownLeaf = this.app.workspace
      .getLeavesOfType("markdown")
      .find(
        (leaf) => leaf.view instanceof MarkdownView && leaf.view.file?.path === filePath
      );

    if (existingMarkdownLeaf) {
      await this.app.workspace.revealLeaf(existingMarkdownLeaf);
      return;
    }

    const leaf = this.app.workspace.getLeaf(false);
    await leaf.openFile(abstract);
  }

  refreshAllMarkdownLeaves(): void {
    if (!this.settings.showInlinePlayer) {
      this.playerManager.refreshAllLeaves([]);
      return;
    }
    const leaves = this.app.workspace.getLeavesOfType("markdown");
    this.playerManager.refreshAllLeaves(leaves);
  }

  private refreshLeavesForFile(file: TFile): void {
    if (!this.settings.showInlinePlayer) {
      this.playerManager.refreshAllLeaves([]);
      return;
    }
    const leaves = this.app.workspace.getLeavesOfType("markdown");
    for (const leaf of leaves) {
      if (leaf.view instanceof MarkdownView && leaf.view.file?.path === file.path) {
        this.playerManager.refreshLeaf(leaf);
      }
    }
  }

  private refreshSidebarViews(followActive: boolean): void {
    const leaves = this.app.workspace.getLeavesOfType(AUDIO_PLAYLIST_VIEW_TYPE);
    for (const leaf of leaves) {
      if (leaf.view instanceof AudioPlaylistSidebarView) {
        leaf.view.refreshNotes(followActive);
      }
    }
  }

  private notifySidebarActiveNote(file: TFile): void {
    const leaves = this.app.workspace.getLeavesOfType(AUDIO_PLAYLIST_VIEW_TYPE);
    for (const leaf of leaves) {
      if (leaf.view instanceof AudioPlaylistSidebarView) {
        leaf.view.onActiveNoteChanged(file);
      }
    }
  }

  private migrateLoopKeysOnRename(file: TAbstractFile, oldPath: string): void {
    const newPath = file.path;
    const updated: Record<string, boolean> = {};
    let changed = false;

    for (const [key, value] of Object.entries(this.settings.loopedTracks)) {
      const separatorIdx = key.indexOf("::");
      if (separatorIdx < 0) {
        updated[key] = value;
        continue;
      }

      const notePath = key.slice(0, separatorIdx);
      const trackPath = key.slice(separatorIdx + 2);

      const nextNotePath = notePath === oldPath ? newPath : notePath;
      const nextTrackPath = trackPath === oldPath ? newPath : trackPath;
      const nextKey = makeLoopKey(nextNotePath, nextTrackPath);

      if (nextKey !== key) {
        changed = true;
      }
      updated[nextKey] = value;
    }

    if (changed) {
      this.settings.loopedTracks = updated;
      void this.saveSettings();
    }
  }
}
