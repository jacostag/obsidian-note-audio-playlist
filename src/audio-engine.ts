import type { AudioEngineState, PlaylistTrack } from "./types";

export interface AudioElementLike {
  src: string;
  currentTime: number;
  readonly duration: number;
  volume: number;
  muted: boolean;
  loop: boolean;
  readonly paused: boolean;
  play(): Promise<void> | void;
  pause(): void;
  load?(): void;
  addEventListener(type: string, listener: () => void): void;
  removeEventListener(type: string, listener: () => void): void;
}

export interface AudioEngineHost {
  resolveResourceUrl(filePath: string): string | null;
  isTrackLooped(notePath: string, trackPath: string): boolean;
  setTrackLooped(notePath: string, trackPath: string, looped: boolean): void;
  getVolume(): number;
  setVolume(volume: number): void;
  getRepeatAll(): boolean;
  setRepeatAll(repeatAll: boolean): void;
}

export function makeLoopKey(notePath: string, trackPath: string): string {
  return `${notePath}::${trackPath}`;
}

export function computeNextIndex(
  currentIndex: number,
  trackCount: number,
  repeatAll: boolean
): number {
  if (trackCount <= 0) {
    return -1;
  }
  if (currentIndex < 0) {
    return 0;
  }
  if (currentIndex + 1 < trackCount) {
    return currentIndex + 1;
  }
  return repeatAll ? 0 : -1;
}

export function computePreviousIndex(
  currentIndex: number,
  trackCount: number,
  repeatAll: boolean
): number {
  if (trackCount <= 0) {
    return -1;
  }
  if (currentIndex <= 0) {
    return repeatAll ? trackCount - 1 : 0;
  }
  return currentIndex - 1;
}

export class AudioEngine {
  private audio: AudioElementLike;
  private host: AudioEngineHost;
  private sourceNotePath: string | null = null;
  private tracks: PlaylistTrack[] = [];
  private currentIndex = -1;
  private isPlaying = false;
  private listeners = new Set<(state: AudioEngineState) => void>();

  private readonly onTimeUpdate = () => this.emit();
  private readonly onLoadedMetadata = () => this.emit();
  private readonly onPlay = () => {
    this.isPlaying = true;
    this.emit();
  };
  private readonly onPause = () => {
    this.isPlaying = false;
    this.emit();
  };
  private readonly onEnded = () => this.handleTrackEnded();

  constructor(host: AudioEngineHost, audioElement?: AudioElementLike) {
    this.host = host;
    this.audio = audioElement ?? (new Audio() as unknown as AudioElementLike);
    this.audio.volume = this.clampVolume(host.getVolume());

    this.audio.addEventListener("timeupdate", this.onTimeUpdate);
    this.audio.addEventListener("loadedmetadata", this.onLoadedMetadata);
    this.audio.addEventListener("play", this.onPlay);
    this.audio.addEventListener("pause", this.onPause);
    this.audio.addEventListener("ended", this.onEnded);
  }

  onChange(listener: (state: AudioEngineState) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  getState(): AudioEngineState {
    const currentTrack = this.getCurrentTrack();
    const currentTrackLooped =
      this.sourceNotePath !== null && currentTrack !== null
        ? this.host.isTrackLooped(this.sourceNotePath, currentTrack.filePath)
        : false;

    const rawDuration = this.audio.duration;
    const duration = Number.isFinite(rawDuration) && rawDuration > 0 ? rawDuration : 0;
    const currentTime = Number.isFinite(this.audio.currentTime) ? this.audio.currentTime : 0;

    return {
      sourceNotePath: this.sourceNotePath,
      tracks: this.tracks,
      currentIndex: this.currentIndex,
      isPlaying: this.isPlaying,
      currentTime,
      duration,
      volume: this.audio.volume,
      isMuted: this.audio.muted,
      repeatAll: this.host.getRepeatAll(),
      currentTrackLooped,
    };
  }

  getCurrentTrack(): PlaylistTrack | null {
    if (this.currentIndex < 0 || this.currentIndex >= this.tracks.length) {
      return null;
    }
    return this.tracks[this.currentIndex] ?? null;
  }

  syncNoteTracks(notePath: string, tracks: PlaylistTrack[]): void {
    if (this.sourceNotePath !== notePath) {
      return;
    }

    const activeTrackPath = this.getCurrentTrack()?.filePath ?? null;
    this.tracks = tracks;

    if (tracks.length === 0) {
      this.stop();
      return;
    }

    if (activeTrackPath) {
      const updatedIndex = tracks.findIndex((track) => track.filePath === activeTrackPath);
      if (updatedIndex >= 0) {
        this.currentIndex = updatedIndex;
        this.syncAudioLoopFlag();
      } else {
        this.stop();
        return;
      }
    }

    this.emit();
  }

  async playNoteTrack(
    notePath: string,
    tracks: PlaylistTrack[],
    index: number
  ): Promise<void> {
    if (index < 0 || index >= tracks.length) {
      return;
    }

    // Explicitly stop any previously playing note/track before switching.
    if (this.sourceNotePath !== null && this.sourceNotePath !== notePath) {
      this.audio.pause();
      this.audio.currentTime = 0;
      this.audio.loop = false;
      this.isPlaying = false;
      this.currentIndex = -1;
    }

    this.sourceNotePath = notePath;
    this.tracks = tracks;
    await this.loadAndPlayIndex(index);
  }

  async togglePlayPause(notePath: string, tracks: PlaylistTrack[]): Promise<void> {
    if (tracks.length === 0) {
      return;
    }

    if (this.sourceNotePath === notePath && this.currentIndex >= 0) {
      if (this.isPlaying) {
        this.pause();
      } else {
        await this.resume();
      }
      return;
    }

    await this.playNoteTrack(notePath, tracks, 0);
  }

  pause(): void {
    this.audio.pause();
    this.isPlaying = false;
    this.emit();
  }

  async resume(): Promise<void> {
    if (this.currentIndex < 0 && this.tracks.length > 0) {
      await this.loadAndPlayIndex(0);
      return;
    }
    if (!this.audio.src) {
      return;
    }
    try {
      await this.audio.play();
      this.isPlaying = true;
    } catch {
      this.isPlaying = false;
    }
    this.emit();
  }

  stop(): void {
    this.audio.pause();
    this.audio.currentTime = 0;
    this.audio.loop = false;
    this.isPlaying = false;
    this.currentIndex = -1;
    this.sourceNotePath = null;
    this.tracks = [];
    this.emit();
  }

  async next(): Promise<void> {
    if (this.tracks.length === 0) {
      return;
    }

    // Manual Next ALWAYS leaves a looped track and moves forward.
    const nextIdx = computeNextIndex(
      this.currentIndex,
      this.tracks.length,
      this.host.getRepeatAll()
    );

    if (nextIdx < 0) {
      this.audio.pause();
      this.audio.currentTime = 0;
      this.isPlaying = false;
      this.emit();
      return;
    }

    await this.loadAndPlayIndex(nextIdx);
  }

  async previous(): Promise<void> {
    if (this.tracks.length === 0) {
      return;
    }

    if (this.audio.currentTime > 3) {
      this.audio.currentTime = 0;
      this.emit();
      return;
    }

    const prevIdx = computePreviousIndex(
      this.currentIndex,
      this.tracks.length,
      this.host.getRepeatAll()
    );

    if (prevIdx >= 0) {
      await this.loadAndPlayIndex(prevIdx);
    }
  }

  seek(seconds: number): void {
    const duration = this.audio.duration;
    if (!Number.isFinite(duration) || duration <= 0) {
      return;
    }
    const clamped = Math.max(0, Math.min(seconds, duration));
    this.audio.currentTime = clamped;
    this.emit();
  }

  setVolume(volume: number): void {
    const clamped = this.clampVolume(volume);
    this.audio.volume = clamped;
    if (clamped > 0 && this.audio.muted) {
      this.audio.muted = false;
    }
    this.host.setVolume(clamped);
    this.emit();
  }

  toggleMute(): void {
    this.audio.muted = !this.audio.muted;
    this.emit();
  }

  toggleRepeatAll(): void {
    this.host.setRepeatAll(!this.host.getRepeatAll());
    this.emit();
  }

  toggleTrackLoop(notePath: string, trackPath: string): boolean {
    const nextLoop = !this.host.isTrackLooped(notePath, trackPath);
    this.host.setTrackLooped(notePath, trackPath, nextLoop);
    this.syncAudioLoopFlag();
    this.emit();
    return nextLoop;
  }

  isTrackLooped(notePath: string, trackPath: string): boolean {
    return this.host.isTrackLooped(notePath, trackPath);
  }

  dispose(): void {
    this.audio.pause();
    this.audio.removeEventListener("timeupdate", this.onTimeUpdate);
    this.audio.removeEventListener("loadedmetadata", this.onLoadedMetadata);
    this.audio.removeEventListener("play", this.onPlay);
    this.audio.removeEventListener("pause", this.onPause);
    this.audio.removeEventListener("ended", this.onEnded);
    this.audio.src = "";
    this.listeners.clear();
  }

  private async loadAndPlayIndex(index: number): Promise<void> {
    const track = this.tracks[index];
    if (!track || this.sourceNotePath === null) {
      return;
    }

    const url = this.host.resolveResourceUrl(track.filePath);
    if (!url) {
      this.audio.pause();
      this.audio.currentTime = 0;
      this.audio.loop = false;
      this.isPlaying = false;
      this.currentIndex = -1;
      this.emit();
      return;
    }

    this.currentIndex = index;
    this.audio.src = url;
    this.audio.currentTime = 0;
    this.syncAudioLoopFlag();

    if (typeof this.audio.load === "function") {
      this.audio.load();
    }

    try {
      await this.audio.play();
      this.isPlaying = true;
    } catch {
      this.isPlaying = false;
    }

    this.emit();
  }

  private handleTrackEnded(): void {
    const currentTrack = this.getCurrentTrack();
    if (!currentTrack || this.sourceNotePath === null) {
      this.isPlaying = false;
      this.emit();
      return;
    }

    if (this.host.isTrackLooped(this.sourceNotePath, currentTrack.filePath)) {
      this.audio.currentTime = 0;
      const playPromise = this.audio.play();
      if (playPromise && typeof (playPromise as Promise<void>).catch === "function") {
        (playPromise as Promise<void>).catch(() => {
          this.isPlaying = false;
          this.emit();
        });
      }
      this.isPlaying = true;
      this.emit();
      return;
    }

    const nextIdx = computeNextIndex(
      this.currentIndex,
      this.tracks.length,
      this.host.getRepeatAll()
    );

    if (nextIdx >= 0) {
      void this.loadAndPlayIndex(nextIdx);
    } else {
      this.isPlaying = false;
      this.audio.currentTime = 0;
      this.emit();
    }
  }

  private syncAudioLoopFlag(): void {
    const currentTrack = this.getCurrentTrack();
    if (this.sourceNotePath !== null && currentTrack !== null) {
      this.audio.loop = this.host.isTrackLooped(
        this.sourceNotePath,
        currentTrack.filePath
      );
    } else {
      this.audio.loop = false;
    }
  }

  private clampVolume(value: number): number {
    if (!Number.isFinite(value)) {
      return 0.8;
    }
    return Math.max(0, Math.min(1, value));
  }

  private emit(): void {
    const state = this.getState();
    for (const listener of this.listeners) {
      listener(state);
    }
  }
}
