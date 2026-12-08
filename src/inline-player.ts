import { MarkdownView, setIcon, TFile, WorkspaceLeaf } from "obsidian";
import { AudioEngine } from "./audio-engine";
import { formatTime } from "./format";
import { extractNotePlaylist } from "./playlist-extractor";
import type { AudioEngineState, PlaylistTrack } from "./types";

export class InlinePlayerView {
  private view: MarkdownView;
  private engine: AudioEngine;
  private rootEl: HTMLDivElement | null = null;
  private notePath: string | null = null;
  private tracks: PlaylistTrack[] = [];
  private isExpanded: boolean;
  private isSeeking = false;

  // Cached DOM references for smooth timeupdate patching
  private playBtnEl: HTMLButtonElement | null = null;
  private repeatAllBtnEl: HTMLButtonElement | null = null;
  private muteBtnEl: HTMLButtonElement | null = null;
  private volumeSliderEl: HTMLInputElement | null = null;
  private seekSliderEl: HTMLInputElement | null = null;
  private timeLabelEl: HTMLSpanElement | null = null;
  private titleEl: HTMLSpanElement | null = null;
  private loopBadgeEl: HTMLSpanElement | null = null;
  private toggleBtnEl: HTMLButtonElement | null = null;
  private trackListEl: HTMLDivElement | null = null;
  private trackRowEls: Array<{
    rowEl: HTMLDivElement;
    indexEl: HTMLSpanElement;
    loopBtnEl: HTMLButtonElement;
    track: PlaylistTrack;
  }> = [];

  constructor(
    view: MarkdownView,
    engine: AudioEngine,
    expandByDefault: boolean
  ) {
    this.view = view;
    this.engine = engine;
    this.isExpanded = expandByDefault;
  }

  refresh(file: TFile | null, tracks: PlaylistTrack[]): void {
    const nextPath = file?.path ?? null;
    const tracksChanged =
      nextPath !== this.notePath || !this.areTracksEqual(this.tracks, tracks);

    this.notePath = nextPath;
    this.tracks = tracks;

    if (!this.notePath || this.tracks.length === 0) {
      this.unmount();
      return;
    }

    if (!this.rootEl || !this.rootEl.isConnected || tracksChanged) {
      this.mountAndBuild();
    }

    this.syncState(this.engine.getState());
  }

  syncState(state: AudioEngineState): void {
    if (!this.rootEl || !this.notePath || this.tracks.length === 0) {
      return;
    }

    const isActiveNote = state.sourceNotePath === this.notePath;
    const activeTrack =
      isActiveNote && state.currentIndex >= 0
        ? state.tracks[state.currentIndex] ?? null
        : null;

    if (this.playBtnEl) {
      const playingThisNote = isActiveNote && state.isPlaying;
      setIcon(this.playBtnEl, playingThisNote ? "pause" : "play");
      this.playBtnEl.setAttribute(
        "aria-label",
        playingThisNote ? "Pause" : "Play"
      );
      this.playBtnEl.classList.toggle("is-playing", playingThisNote);
    }

    if (this.repeatAllBtnEl) {
      this.repeatAllBtnEl.classList.toggle("is-active", state.repeatAll);
      this.repeatAllBtnEl.setAttribute("aria-pressed", String(state.repeatAll));
    }

    if (this.muteBtnEl) {
      setIcon(
        this.muteBtnEl,
        state.isMuted || state.volume === 0 ? "volume-x" : "volume-2"
      );
    }

    if (this.volumeSliderEl) {
      const volValue = state.isMuted ? 0 : Math.round(state.volume * 100);
      this.volumeSliderEl.value = String(volValue);
    }

    if (this.titleEl) {
      if (activeTrack) {
        this.titleEl.textContent = activeTrack.displayName;
      } else {
        this.titleEl.textContent = this.tracks[0]?.displayName ?? "Audio Playlist";
      }
    }

    if (this.loopBadgeEl) {
      const showLoopBadge = Boolean(activeTrack && state.currentTrackLooped);
      this.loopBadgeEl.style.display = showLoopBadge ? "inline-flex" : "none";
    }

    if (this.seekSliderEl && !this.isSeeking) {
      const duration = isActiveNote ? state.duration : 0;
      const currentTime = isActiveNote ? state.currentTime : 0;
      this.seekSliderEl.max = String(duration > 0 ? duration : 100);
      this.seekSliderEl.value = String(duration > 0 ? currentTime : 0);
      this.seekSliderEl.disabled = !isActiveNote || duration <= 0;
    }

    if (this.timeLabelEl) {
      const currentTime = isActiveNote ? state.currentTime : 0;
      const duration = isActiveNote ? state.duration : 0;
      this.timeLabelEl.textContent = `${formatTime(currentTime)} / ${formatTime(duration)}`;
    }

    this.trackRowEls.forEach((entry, idx) => {
      const isRowActive = isActiveNote && state.currentIndex === idx;
      const isRowPlaying = isRowActive && state.isPlaying;
      const isLooped = this.engine.isTrackLooped(
        this.notePath as string,
        entry.track.filePath
      );

      entry.rowEl.classList.toggle("is-active", isRowActive);
      entry.rowEl.classList.toggle("is-playing", isRowPlaying);

      if (isRowPlaying) {
        entry.indexEl.empty();
        setIcon(entry.indexEl, "volume-2");
      } else {
        entry.indexEl.textContent = String(idx + 1);
      }

      entry.loopBtnEl.classList.toggle("is-looped", isLooped);
      entry.loopBtnEl.setAttribute("aria-pressed", String(isLooped));
      entry.loopBtnEl.setAttribute(
        "aria-label",
        isLooped
          ? "Looping continuously (click to disable)"
          : "Loop this track until Next"
      );
    });
  }

  unmount(): void {
    if (this.rootEl) {
      this.rootEl.remove();
      this.rootEl = null;
    }
    this.trackRowEls = [];
  }

  private mountAndBuild(): void {
    this.unmount();

    const contentEl = this.view.contentEl;
    const container = document.createElement("div");
    container.className = "nap-inline-player";

    if (contentEl.firstChild) {
      contentEl.insertBefore(container, contentEl.firstChild);
    } else {
      contentEl.appendChild(container);
    }
    this.rootEl = container;

    // Top transport bar
    const transportEl = container.createDiv({ cls: "nap-transport" });

    const controlsEl = transportEl.createDiv({ cls: "nap-controls" });

    const prevBtnEl = controlsEl.createEl("button", {
      cls: "nap-icon-btn",
      attr: { type: "button", "aria-label": "Previous track" },
    });
    setIcon(prevBtnEl, "skip-back");
    prevBtnEl.addEventListener("click", () => {
      if (this.engine.getState().sourceNotePath !== this.notePath && this.notePath) {
        void this.engine.playNoteTrack(this.notePath, this.tracks, 0);
      } else {
        void this.engine.previous();
      }
    });

    this.playBtnEl = controlsEl.createEl("button", {
      cls: "nap-icon-btn nap-play-btn",
      attr: { type: "button", "aria-label": "Play" },
    });
    setIcon(this.playBtnEl, "play");
    this.playBtnEl.addEventListener("click", () => {
      if (this.notePath) {
        void this.engine.togglePlayPause(this.notePath, this.tracks);
      }
    });

    const nextBtnEl = controlsEl.createEl("button", {
      cls: "nap-icon-btn",
      attr: { type: "button", "aria-label": "Next track" },
    });
    setIcon(nextBtnEl, "skip-forward");
    nextBtnEl.addEventListener("click", () => {
      if (this.engine.getState().sourceNotePath !== this.notePath && this.notePath) {
        const nextIdx = this.tracks.length > 1 ? 1 : 0;
        void this.engine.playNoteTrack(this.notePath, this.tracks, nextIdx);
      } else {
        void this.engine.next();
      }
    });

    // Track info + progress section
    const centerEl = transportEl.createDiv({ cls: "nap-center" });
    const titleRowEl = centerEl.createDiv({ cls: "nap-title-row" });

    const musicIconEl = titleRowEl.createSpan({ cls: "nap-music-icon" });
    setIcon(musicIconEl, "music");

    this.titleEl = titleRowEl.createSpan({ cls: "nap-track-title" });

    this.loopBadgeEl = titleRowEl.createSpan({
      cls: "nap-loop-badge",
      text: "Looping",
    });
    this.loopBadgeEl.style.display = "none";

    const progressRowEl = centerEl.createDiv({ cls: "nap-progress-row" });

    this.seekSliderEl = progressRowEl.createEl("input", {
      cls: "nap-seek-slider",
      attr: {
        type: "range",
        min: "0",
        max: "100",
        step: "0.1",
        value: "0",
        "aria-label": "Seek audio position",
      },
    });
    this.seekSliderEl.addEventListener("pointerdown", () => {
      this.isSeeking = true;
    });
    this.seekSliderEl.addEventListener("pointerup", () => {
      this.isSeeking = false;
    });
    this.seekSliderEl.addEventListener("input", () => {
      if (this.timeLabelEl && this.seekSliderEl) {
        const val = Number(this.seekSliderEl.value);
        const dur = Number(this.seekSliderEl.max);
        this.timeLabelEl.textContent = `${formatTime(val)} / ${formatTime(dur)}`;
      }
    });
    this.seekSliderEl.addEventListener("change", () => {
      this.isSeeking = false;
      if (this.seekSliderEl) {
        this.engine.seek(Number(this.seekSliderEl.value));
      }
    });

    this.timeLabelEl = progressRowEl.createSpan({
      cls: "nap-time-label",
      text: "0:00 / 0:00",
    });

    // Right actions: Repeat All, Volume, Collapse toggle
    const rightEl = transportEl.createDiv({ cls: "nap-right-controls" });

    this.repeatAllBtnEl = rightEl.createEl("button", {
      cls: "nap-icon-btn",
      attr: {
        type: "button",
        "aria-label": "Repeat all tracks in playlist",
        "aria-pressed": "false",
      },
    });
    setIcon(this.repeatAllBtnEl, "repeat");
    this.repeatAllBtnEl.addEventListener("click", () => {
      this.engine.toggleRepeatAll();
    });

    const volumeWrapEl = rightEl.createDiv({ cls: "nap-volume-wrap" });

    this.muteBtnEl = volumeWrapEl.createEl("button", {
      cls: "nap-icon-btn",
      attr: { type: "button", "aria-label": "Mute or unmute" },
    });
    setIcon(this.muteBtnEl, "volume-2");
    this.muteBtnEl.addEventListener("click", () => {
      this.engine.toggleMute();
    });

    this.volumeSliderEl = volumeWrapEl.createEl("input", {
      cls: "nap-volume-slider",
      attr: {
        type: "range",
        min: "0",
        max: "100",
        step: "1",
        value: "80",
        "aria-label": "Volume",
      },
    });
    this.volumeSliderEl.addEventListener("input", () => {
      if (this.volumeSliderEl) {
        this.engine.setVolume(Number(this.volumeSliderEl.value) / 100);
      }
    });

    this.toggleBtnEl = rightEl.createEl("button", {
      cls: "nap-collapse-btn",
      attr: { type: "button", "aria-label": "Toggle track list" },
    });
    this.updateCollapseButton();
    this.toggleBtnEl.addEventListener("click", () => {
      this.isExpanded = !this.isExpanded;
      this.updateCollapseButton();
      if (this.trackListEl) {
        this.trackListEl.style.display = this.isExpanded ? "flex" : "none";
      }
    });

    // Collapsible track list
    this.trackListEl = container.createDiv({ cls: "nap-track-list" });
    this.trackListEl.style.display = this.isExpanded ? "flex" : "none";
    this.trackRowEls = [];

    this.tracks.forEach((track, idx) => {
      const rowEl = this.trackListEl!.createDiv({ cls: "nap-track-row" });

      const mainBtnEl = rowEl.createDiv({ cls: "nap-track-main" });
      mainBtnEl.setAttribute("role", "button");
      mainBtnEl.setAttribute("tabindex", "0");

      const indexEl = mainBtnEl.createSpan({
        cls: "nap-track-index",
        text: String(idx + 1),
      });

      mainBtnEl.createSpan({
        cls: "nap-track-name",
        text: track.displayName,
      });

      mainBtnEl.createSpan({
        cls: "nap-track-ext",
        text: track.extension.toUpperCase(),
      });

      const playThisRow = () => {
        if (this.notePath) {
          void this.engine.playNoteTrack(this.notePath, this.tracks, idx);
        }
      };

      mainBtnEl.addEventListener("click", playThisRow);
      mainBtnEl.addEventListener("keydown", (evt) => {
        if (evt.key === "Enter" || evt.key === " ") {
          evt.preventDefault();
          playThisRow();
        }
      });

      const loopBtnEl = rowEl.createEl("button", {
        cls: "nap-icon-btn nap-loop-btn",
        attr: {
          type: "button",
          "aria-label": "Loop this track until Next",
          "aria-pressed": "false",
          title: "Loop track continuously until Next",
        },
      });
      setIcon(loopBtnEl, "repeat-1");
      loopBtnEl.addEventListener("click", (evt) => {
        evt.stopPropagation();
        if (this.notePath) {
          this.engine.toggleTrackLoop(this.notePath, track.filePath);
        }
      });

      this.trackRowEls.push({
        rowEl,
        indexEl,
        loopBtnEl,
        track,
      });
    });
  }

  private updateCollapseButton(): void {
    if (!this.toggleBtnEl) {
      return;
    }
    this.toggleBtnEl.empty();
    const countLabel = `${this.tracks.length} ${this.tracks.length === 1 ? "track" : "tracks"}`;
    this.toggleBtnEl.createSpan({ cls: "nap-track-count", text: countLabel });
    const iconSpan = this.toggleBtnEl.createSpan({ cls: "nap-chevron-icon" });
    setIcon(iconSpan, this.isExpanded ? "chevron-up" : "chevron-down");
  }

  private areTracksEqual(a: PlaylistTrack[], b: PlaylistTrack[]): boolean {
    if (a.length !== b.length) {
      return false;
    }
    for (let i = 0; i < a.length; i++) {
      if (
        a[i].filePath !== b[i].filePath ||
        a[i].displayName !== b[i].displayName
      ) {
        return false;
      }
    }
    return true;
  }
}

export class InlinePlayerManager {
  private players = new Map<WorkspaceLeaf, InlinePlayerView>();
  private engine: AudioEngine;
  private getExpandByDefault: () => boolean;
  private unsubscribe: () => void;

  constructor(engine: AudioEngine, getExpandByDefault: () => boolean) {
    this.engine = engine;
    this.getExpandByDefault = getExpandByDefault;
    this.unsubscribe = this.engine.onChange((state) => {
      for (const player of this.players.values()) {
        player.syncState(state);
      }
    });
  }

  refreshAllLeaves(leaves: WorkspaceLeaf[]): void {
    const activeSet = new Set<WorkspaceLeaf>(leaves);

    // Clean up players for closed or non-markdown leaves
    for (const [leaf, player] of this.players.entries()) {
      if (!activeSet.has(leaf) || !(leaf.view instanceof MarkdownView)) {
        player.unmount();
        this.players.delete(leaf);
      }
    }

    for (const leaf of leaves) {
      this.refreshLeaf(leaf);
    }
  }

  refreshLeaf(leaf: WorkspaceLeaf): void {
    if (!(leaf.view instanceof MarkdownView)) {
      const existing = this.players.get(leaf);
      if (existing) {
        existing.unmount();
        this.players.delete(leaf);
      }
      return;
    }

    const view = leaf.view;
    const file = view.file;
    const tracks = file ? extractNotePlaylist(view.app, file) : [];

    if (file) {
      this.engine.syncNoteTracks(file.path, tracks);
    }

    let player = this.players.get(leaf);
    if (!player) {
      player = new InlinePlayerView(view, this.engine, this.getExpandByDefault());
      this.players.set(leaf, player);
    }

    player.refresh(file, tracks);
  }

  dispose(): void {
    this.unsubscribe();
    for (const player of this.players.values()) {
      player.unmount();
    }
    this.players.clear();
  }
}
