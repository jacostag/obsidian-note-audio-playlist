import { ItemView, MarkdownView, setIcon, TFile, WorkspaceLeaf } from "obsidian";
import { formatTime } from "./format";
import { findVaultAudioNotes } from "./playlist-extractor";
import type NoteAudioPlaylistPlugin from "./main";
import type { AudioEngineState, AudioNoteSummary, PlaylistTrack } from "./types";

export const AUDIO_PLAYLIST_VIEW_TYPE = "note-audio-playlist-sidebar";

export class AudioPlaylistSidebarView extends ItemView {
  private plugin: NoteAudioPlaylistPlugin;
  private audioNotes: AudioNoteSummary[] = [];
  private selectedNotePath: string | null = null;
  private unsubscribeEngine: (() => void) | null = null;
  private isSeeking = false;

  // Now Playing DOM refs
  private npTitleEl: HTMLSpanElement | null = null;
  private npNoteLinkEl: HTMLButtonElement | null = null;
  private npLoopBadgeEl: HTMLSpanElement | null = null;
  private npPlayBtnEl: HTMLButtonElement | null = null;
  private npStopBtnEl: HTMLButtonElement | null = null;
  private npPrevBtnEl: HTMLButtonElement | null = null;
  private npNextBtnEl: HTMLButtonElement | null = null;
  private npRepeatAllBtnEl: HTMLButtonElement | null = null;
  private npMuteBtnEl: HTMLButtonElement | null = null;
  private npVolumeSliderEl: HTMLInputElement | null = null;
  private npSeekSliderEl: HTMLInputElement | null = null;
  private npTimeLabelEl: HTMLSpanElement | null = null;

  // Note Switcher & Track List DOM refs
  private noteSelectEl: HTMLSelectElement | null = null;
  private followBtnEl: HTMLButtonElement | null = null;
  private openNoteBtnEl: HTMLButtonElement | null = null;
  private playNoteBtnEl: HTMLButtonElement | null = null;
  private trackListEl: HTMLDivElement | null = null;
  private emptyStateEl: HTMLDivElement | null = null;
  private trackRowEls: Array<{
    rowEl: HTMLDivElement;
    indexEl: HTMLSpanElement;
    loopBtnEl: HTMLButtonElement;
    track: PlaylistTrack;
  }> = [];

  constructor(leaf: WorkspaceLeaf, plugin: NoteAudioPlaylistPlugin) {
    super(leaf);
    this.plugin = plugin;
  }

  getViewType(): string {
    return AUDIO_PLAYLIST_VIEW_TYPE;
  }

  getDisplayText(): string {
    return "Audio Playlist";
  }

  getIcon(): string {
    return "music";
  }

  async onOpen(): Promise<void> {
    this.buildLayout();
    this.unsubscribeEngine = this.plugin.engine.onChange((state) => {
      this.syncEngineState(state);
    });
    this.refreshNotes(true);
  }

  async onClose(): Promise<void> {
    if (this.unsubscribeEngine) {
      this.unsubscribeEngine();
      this.unsubscribeEngine = null;
    }
    this.contentEl.empty();
  }

  refreshNotes(followActiveIfEnabled = false): void {
    this.audioNotes = findVaultAudioNotes(this.app);

    if (followActiveIfEnabled && this.plugin.settings.sidebarFollowActiveNote) {
      const activeFile = this.getActiveMarkdownFile();
      if (activeFile && this.audioNotes.some((n) => n.filePath === activeFile.path)) {
        this.selectedNotePath = activeFile.path;
      }
    }

    // Ensure selectedNotePath points to a valid audio note if one exists
    if (
      !this.selectedNotePath ||
      !this.audioNotes.some((n) => n.filePath === this.selectedNotePath)
    ) {
      const playingPath = this.plugin.engine.getState().sourceNotePath;
      if (playingPath && this.audioNotes.some((n) => n.filePath === playingPath)) {
        this.selectedNotePath = playingPath;
      } else {
        this.selectedNotePath = this.audioNotes[0]?.filePath ?? null;
      }
    }

    this.renderNoteDropdown();
    this.renderSelectedNoteTracks();
    this.syncEngineState(this.plugin.engine.getState());
  }

  onActiveNoteChanged(file: TFile | null): void {
    if (!this.plugin.settings.sidebarFollowActiveNote || !file) {
      return;
    }
    if (this.audioNotes.some((n) => n.filePath === file.path)) {
      if (this.selectedNotePath !== file.path) {
        this.selectedNotePath = file.path;
        this.renderNoteDropdown();
        this.renderSelectedNoteTracks();
        this.syncEngineState(this.plugin.engine.getState());
      }
    }
  }

  private getActiveMarkdownFile(): TFile | null {
    const view = this.app.workspace.getActiveViewOfType(MarkdownView);
    return view?.file ?? null;
  }

  private getSelectedNote(): AudioNoteSummary | null {
    if (!this.selectedNotePath) {
      return null;
    }
    return this.audioNotes.find((n) => n.filePath === this.selectedNotePath) ?? null;
  }

  private buildLayout(): void {
    const container = this.contentEl;
    container.empty();
    container.addClass("nap-sidebar");

    // 1. Sticky Now Playing Card
    const npCard = container.createDiv({ cls: "nap-sidebar-now-playing" });
    const npHeader = npCard.createDiv({ cls: "nap-sidebar-section-header" });
    npHeader.createSpan({ cls: "nap-sidebar-section-label", text: "Now Playing" });

    this.npLoopBadgeEl = npHeader.createSpan({
      cls: "nap-loop-badge",
      text: "Looping",
    });
    this.npLoopBadgeEl.style.display = "none";

    const npInfo = npCard.createDiv({ cls: "nap-sidebar-np-info" });
    this.npTitleEl = npInfo.createSpan({
      cls: "nap-sidebar-np-title",
      text: "Nothing playing",
    });

    this.npNoteLinkEl = npInfo.createEl("button", {
      cls: "nap-sidebar-np-note",
      attr: { type: "button", title: "Open playing note" },
    });
    this.npNoteLinkEl.style.display = "none";
    this.npNoteLinkEl.addEventListener("click", () => {
      const sourcePath = this.plugin.engine.getState().sourceNotePath;
      if (sourcePath) {
        void this.plugin.openNoteInWorkspace(sourcePath);
      }
    });

    const progressRow = npCard.createDiv({ cls: "nap-progress-row" });
    this.npSeekSliderEl = progressRow.createEl("input", {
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
    this.npSeekSliderEl.addEventListener("pointerdown", () => {
      this.isSeeking = true;
    });
    this.npSeekSliderEl.addEventListener("pointerup", () => {
      this.isSeeking = false;
    });
    this.npSeekSliderEl.addEventListener("input", () => {
      if (this.npTimeLabelEl && this.npSeekSliderEl) {
        const val = Number(this.npSeekSliderEl.value);
        const dur = Number(this.npSeekSliderEl.max);
        this.npTimeLabelEl.textContent = `${formatTime(val)} / ${formatTime(dur)}`;
      }
    });
    this.npSeekSliderEl.addEventListener("change", () => {
      this.isSeeking = false;
      if (this.npSeekSliderEl) {
        this.plugin.engine.seek(Number(this.npSeekSliderEl.value));
      }
    });

    this.npTimeLabelEl = progressRow.createSpan({
      cls: "nap-time-label",
      text: "0:00 / 0:00",
    });

    const controlsRow = npCard.createDiv({ cls: "nap-sidebar-controls-row" });
    const transportGroup = controlsRow.createDiv({ cls: "nap-controls" });

    this.npPrevBtnEl = transportGroup.createEl("button", {
      cls: "nap-icon-btn",
      attr: { type: "button", "aria-label": "Previous track" },
    });
    setIcon(this.npPrevBtnEl, "skip-back");
    this.npPrevBtnEl.addEventListener("click", () => {
      void this.plugin.engine.previous();
    });

    this.npPlayBtnEl = transportGroup.createEl("button", {
      cls: "nap-icon-btn nap-play-btn",
      attr: { type: "button", "aria-label": "Play" },
    });
    setIcon(this.npPlayBtnEl, "play");
    this.npPlayBtnEl.addEventListener("click", () => {
      const state = this.plugin.engine.getState();
      if (state.currentIndex >= 0) {
        if (state.isPlaying) {
          this.plugin.engine.pause();
        } else {
          void this.plugin.engine.resume();
        }
      } else {
        const selected = this.getSelectedNote();
        if (selected && selected.tracks.length > 0) {
          void this.plugin.engine.playNoteTrack(selected.filePath, selected.tracks, 0);
        }
      }
    });

    this.npStopBtnEl = transportGroup.createEl("button", {
      cls: "nap-icon-btn",
      attr: { type: "button", "aria-label": "Stop playback", title: "Stop" },
    });
    setIcon(this.npStopBtnEl, "square");
    this.npStopBtnEl.addEventListener("click", () => {
      this.plugin.engine.stop();
    });

    this.npNextBtnEl = transportGroup.createEl("button", {
      cls: "nap-icon-btn",
      attr: { type: "button", "aria-label": "Next track" },
    });
    setIcon(this.npNextBtnEl, "skip-forward");
    this.npNextBtnEl.addEventListener("click", () => {
      void this.plugin.engine.next();
    });

    this.npRepeatAllBtnEl = transportGroup.createEl("button", {
      cls: "nap-icon-btn",
      attr: {
        type: "button",
        "aria-label": "Repeat all tracks in playlist",
        "aria-pressed": "false",
      },
    });
    setIcon(this.npRepeatAllBtnEl, "repeat");
    this.npRepeatAllBtnEl.addEventListener("click", () => {
      this.plugin.engine.toggleRepeatAll();
    });

    const volumeWrap = controlsRow.createDiv({ cls: "nap-volume-wrap" });
    this.npMuteBtnEl = volumeWrap.createEl("button", {
      cls: "nap-icon-btn",
      attr: { type: "button", "aria-label": "Mute or unmute" },
    });
    setIcon(this.npMuteBtnEl, "volume-2");
    this.npMuteBtnEl.addEventListener("click", () => {
      this.plugin.engine.toggleMute();
    });

    this.npVolumeSliderEl = volumeWrap.createEl("input", {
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
    this.npVolumeSliderEl.addEventListener("input", () => {
      if (this.npVolumeSliderEl) {
        this.plugin.engine.setVolume(Number(this.npVolumeSliderEl.value) / 100);
      }
    });

    // 2. Note Switcher & Track List Section
    const playlistSection = container.createDiv({ cls: "nap-sidebar-playlist" });
    const switcherHeader = playlistSection.createDiv({
      cls: "nap-sidebar-section-header",
    });
    switcherHeader.createSpan({
      cls: "nap-sidebar-section-label",
      text: "Note Playlist",
    });

    const switcherRow = playlistSection.createDiv({ cls: "nap-sidebar-switcher" });

    this.noteSelectEl = switcherRow.createEl("select", {
      cls: "nap-note-select dropdown",
      attr: { "aria-label": "Select a note with audio tracks" },
    });
    this.noteSelectEl.addEventListener("change", () => {
      if (!this.noteSelectEl) {
        return;
      }
      this.selectedNotePath = this.noteSelectEl.value || null;
      // Manual selection pauses auto-follow so the chosen note stays visible
      if (this.plugin.settings.sidebarFollowActiveNote) {
        this.plugin.settings.sidebarFollowActiveNote = false;
        void this.plugin.saveSettings();
        this.updateFollowButton();
      }
      this.renderSelectedNoteTracks();
      this.syncEngineState(this.plugin.engine.getState());
    });

    this.followBtnEl = switcherRow.createEl("button", {
      cls: "nap-icon-btn",
      attr: { type: "button" },
    });
    setIcon(this.followBtnEl, "compass");
    this.followBtnEl.addEventListener("click", () => {
      const nextFollow = !this.plugin.settings.sidebarFollowActiveNote;
      this.plugin.settings.sidebarFollowActiveNote = nextFollow;
      void this.plugin.saveSettings();
      this.updateFollowButton();
      if (nextFollow) {
        this.onActiveNoteChanged(this.getActiveMarkdownFile());
      }
    });
    this.updateFollowButton();

    this.openNoteBtnEl = switcherRow.createEl("button", {
      cls: "nap-icon-btn",
      attr: {
        type: "button",
        "aria-label": "Open selected note in editor",
        title: "Open selected note in editor",
      },
    });
    setIcon(this.openNoteBtnEl, "external-link");
    this.openNoteBtnEl.addEventListener("click", () => {
      if (this.selectedNotePath) {
        void this.plugin.openNoteInWorkspace(this.selectedNotePath);
      }
    });

    this.playNoteBtnEl = playlistSection.createEl("button", {
      cls: "nap-play-note-btn",
      attr: { type: "button" },
    });
    this.playNoteBtnEl.style.display = "none";
    this.playNoteBtnEl.addEventListener("click", () => {
      const selected = this.getSelectedNote();
      if (selected && selected.tracks.length > 0) {
        void this.plugin.engine.playNoteTrack(selected.filePath, selected.tracks, 0);
      }
    });

    this.emptyStateEl = playlistSection.createDiv({
      cls: "nap-sidebar-empty",
      text: "No notes with linked audio files found in this vault.",
    });
    this.emptyStateEl.style.display = "none";

    this.trackListEl = playlistSection.createDiv({
      cls: "nap-track-list nap-sidebar-track-list",
    });
  }

  private updateFollowButton(): void {
    if (!this.followBtnEl) {
      return;
    }
    const enabled = this.plugin.settings.sidebarFollowActiveNote;
    this.followBtnEl.classList.toggle("is-active", enabled);
    this.followBtnEl.setAttribute("aria-pressed", String(enabled));
    this.followBtnEl.setAttribute(
      "title",
      enabled
        ? "Auto-following active note (click to disable)"
        : "Auto-follow active note (currently paused)"
    );
    this.followBtnEl.setAttribute(
      "aria-label",
      enabled ? "Auto-following active note" : "Enable auto-follow active note"
    );
  }

  private renderNoteDropdown(): void {
    if (!this.noteSelectEl) {
      return;
    }
    this.noteSelectEl.empty();

    if (this.audioNotes.length === 0) {
      this.noteSelectEl.createEl("option", {
        value: "",
        text: "No audio notes found",
      });
      this.noteSelectEl.disabled = true;
      if (this.openNoteBtnEl) {
        this.openNoteBtnEl.disabled = true;
      }
      return;
    }

    this.noteSelectEl.disabled = false;
    if (this.openNoteBtnEl) {
      this.openNoteBtnEl.disabled = false;
    }

    for (const note of this.audioNotes) {
      const opt = this.noteSelectEl.createEl("option", {
        value: note.filePath,
        text: `${note.basename} (${note.tracks.length})`,
      });
      if (note.filePath === this.selectedNotePath) {
        opt.selected = true;
      }
    }
  }

  private renderSelectedNoteTracks(): void {
    if (!this.trackListEl || !this.emptyStateEl) {
      return;
    }

    this.trackListEl.empty();
    this.trackRowEls = [];

    const selected = this.getSelectedNote();
    if (!selected || selected.tracks.length === 0) {
      this.emptyStateEl.style.display = "block";
      this.trackListEl.style.display = "none";
      return;
    }

    this.emptyStateEl.style.display = "none";
    this.trackListEl.style.display = "flex";

    selected.tracks.forEach((track, idx) => {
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
        void this.plugin.engine.playNoteTrack(selected.filePath, selected.tracks, idx);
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
        this.plugin.engine.toggleTrackLoop(selected.filePath, track.filePath);
      });

      this.trackRowEls.push({
        rowEl,
        indexEl,
        loopBtnEl,
        track,
      });
    });
  }

  private syncEngineState(state: AudioEngineState): void {
    const activeTrack =
      state.currentIndex >= 0 ? state.tracks[state.currentIndex] ?? null : null;

    // 1. Update Now Playing card
    if (this.npTitleEl) {
      this.npTitleEl.textContent = activeTrack ? activeTrack.displayName : "Nothing playing";
    }

    if (this.npNoteLinkEl) {
      if (state.sourceNotePath) {
        const noteName = state.sourceNotePath.replace(/\.md$/i, "").split("/").pop() ?? state.sourceNotePath;
        this.npNoteLinkEl.textContent = `From: ${noteName}`;
        this.npNoteLinkEl.style.display = "inline-block";
      } else {
        this.npNoteLinkEl.style.display = "none";
      }
    }

    if (this.npLoopBadgeEl) {
      this.npLoopBadgeEl.style.display =
        activeTrack && state.currentTrackLooped ? "inline-flex" : "none";
    }

    if (this.npPlayBtnEl) {
      setIcon(this.npPlayBtnEl, state.isPlaying ? "pause" : "play");
      this.npPlayBtnEl.setAttribute("aria-label", state.isPlaying ? "Pause" : "Play");
    }

    if (this.npStopBtnEl) {
      this.npStopBtnEl.disabled = !activeTrack;
    }

    if (this.npPrevBtnEl) {
      this.npPrevBtnEl.disabled = !activeTrack;
    }

    if (this.npNextBtnEl) {
      this.npNextBtnEl.disabled = !activeTrack;
    }

    if (this.npRepeatAllBtnEl) {
      this.npRepeatAllBtnEl.classList.toggle("is-active", state.repeatAll);
      this.npRepeatAllBtnEl.setAttribute("aria-pressed", String(state.repeatAll));
    }

    if (this.npMuteBtnEl) {
      setIcon(
        this.npMuteBtnEl,
        state.isMuted || state.volume === 0 ? "volume-x" : "volume-2"
      );
    }

    if (this.npVolumeSliderEl) {
      const volValue = state.isMuted ? 0 : Math.round(state.volume * 100);
      this.npVolumeSliderEl.value = String(volValue);
    }

    if (this.npSeekSliderEl && !this.isSeeking) {
      const hasDuration = Boolean(activeTrack && state.duration > 0);
      this.npSeekSliderEl.max = String(hasDuration ? state.duration : 100);
      this.npSeekSliderEl.value = String(hasDuration ? state.currentTime : 0);
      this.npSeekSliderEl.disabled = !hasDuration;
    }

    if (this.npTimeLabelEl) {
      this.npTimeLabelEl.textContent = `${formatTime(state.currentTime)} / ${formatTime(state.duration)}`;
    }

    // 2. Update "Play this note" button when viewing a different note than what's playing
    const selected = this.getSelectedNote();
    if (this.playNoteBtnEl) {
      if (selected && selected.tracks.length > 0 && state.sourceNotePath !== selected.filePath) {
        this.playNoteBtnEl.empty();
        const iconSpan = this.playNoteBtnEl.createSpan({ cls: "nap-btn-icon" });
        setIcon(iconSpan, "play");
        const label = state.sourceNotePath
          ? `Switch & play "${selected.basename}"`
          : `Play "${selected.basename}"`;
        this.playNoteBtnEl.createSpan({ text: label });
        this.playNoteBtnEl.style.display = "inline-flex";
      } else {
        this.playNoteBtnEl.style.display = "none";
      }
    }

    // 3. Update selected note's track rows
    const isSelectedNotePlaying = Boolean(
      selected && state.sourceNotePath === selected.filePath
    );

    this.trackRowEls.forEach((entry, idx) => {
      const isRowActive = isSelectedNotePlaying && state.currentIndex === idx;
      const isRowPlaying = isRowActive && state.isPlaying;
      const isLooped = selected
        ? this.plugin.engine.isTrackLooped(selected.filePath, entry.track.filePath)
        : false;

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
}
