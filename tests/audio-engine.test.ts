import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  AudioEngine,
  makeLoopKey,
  type AudioElementLike,
  type AudioEngineHost,
} from "../src/audio-engine.ts";
import type { PlaylistTrack } from "../src/types.ts";

class MockAudioElement implements AudioElementLike {
  src = "";
  currentTime = 0;
  duration = 120;
  volume = 1;
  muted = false;
  loop = false;
  paused = true;
  playCount = 0;
  pauseCount = 0;

  private listeners = new Map<string, Set<() => void>>();

  play(): Promise<void> {
    this.paused = false;
    this.playCount += 1;
    this.dispatch("play");
    return Promise.resolve();
  }

  pause(): void {
    this.paused = true;
    this.pauseCount += 1;
    this.dispatch("pause");
  }

  load(): void {
    this.dispatch("loadedmetadata");
  }

  addEventListener(type: string, listener: () => void): void {
    if (!this.listeners.has(type)) {
      this.listeners.set(type, new Set());
    }
    this.listeners.get(type)!.add(listener);
  }

  removeEventListener(type: string, listener: () => void): void {
    this.listeners.get(type)?.delete(listener);
  }

  dispatch(type: string): void {
    const handlers = this.listeners.get(type);
    if (!handlers) {
      return;
    }
    for (const handler of handlers) {
      handler();
    }
  }
}

function createHarness() {
  const loopedTracks: Record<string, boolean> = {};
  let volume = 0.8;
  let repeatAll = false;

  const host: AudioEngineHost = {
    resolveResourceUrl: (filePath) => `app://local/${filePath}`,
    isTrackLooped: (notePath, trackPath) =>
      Boolean(loopedTracks[makeLoopKey(notePath, trackPath)]),
    setTrackLooped: (notePath, trackPath, looped) => {
      const key = makeLoopKey(notePath, trackPath);
      if (looped) {
        loopedTracks[key] = true;
      } else {
        delete loopedTracks[key];
      }
    },
    getVolume: () => volume,
    setVolume: (v) => {
      volume = v;
    },
    getRepeatAll: () => repeatAll,
    setRepeatAll: (r) => {
      repeatAll = r;
    },
  };

  const audio = new MockAudioElement();
  const engine = new AudioEngine(host, audio);

  const tracks: PlaylistTrack[] = [
    { filePath: "Audio/track1.wav", displayName: "Track 1", extension: "wav", sourceType: "embed" },
    { filePath: "Audio/track2.wav", displayName: "Track 2", extension: "wav", sourceType: "embed" },
    { filePath: "Audio/track3.wav", displayName: "Track 3", extension: "wav", sourceType: "link" },
  ];

  return { engine, audio, tracks, loopedTracks };
}

describe("AudioEngine", () => {
  it("auto-advances sequentially across non-looped tracks and stops at the end", async () => {
    const { engine, audio, tracks } = createHarness();

    await engine.playNoteTrack("Note.md", tracks, 0);
    assert.equal(engine.getState().currentIndex, 0);
    assert.equal(engine.getState().isPlaying, true);

    audio.dispatch("ended");
    await Promise.resolve();
    assert.equal(engine.getState().currentIndex, 1);

    audio.dispatch("ended");
    await Promise.resolve();
    assert.equal(engine.getState().currentIndex, 2);

    audio.dispatch("ended");
    await Promise.resolve();
    assert.equal(engine.getState().isPlaying, false);
    assert.equal(engine.getState().currentIndex, 2);
  });

  it("loops a selected track continuously on ended until the user clicks Next", async () => {
    const { engine, audio, tracks } = createHarness();

    engine.toggleTrackLoop("Note.md", "Audio/track1.wav");
    await engine.playNoteTrack("Note.md", tracks, 0);

    assert.equal(audio.loop, true);
    assert.equal(engine.getState().currentTrackLooped, true);

    // Simulate track reaching end multiple times — must stay on index 0
    audio.currentTime = 120;
    audio.dispatch("ended");
    await Promise.resolve();
    assert.equal(engine.getState().currentIndex, 0);
    assert.equal(audio.currentTime, 0);
    assert.equal(engine.getState().isPlaying, true);

    audio.currentTime = 120;
    audio.dispatch("ended");
    await Promise.resolve();
    assert.equal(engine.getState().currentIndex, 0);

    // User clicks Next — must break out of loop and move to Track 2
    await engine.next();
    assert.equal(engine.getState().currentIndex, 1);
    assert.equal(audio.loop, false);
    assert.equal(engine.getState().currentTrackLooped, false);
  });

  it("syncs audio.loop live when toggling loop on the currently playing track", async () => {
    const { engine, audio, tracks } = createHarness();

    await engine.playNoteTrack("Note.md", tracks, 1);
    assert.equal(audio.loop, false);

    engine.toggleTrackLoop("Note.md", "Audio/track2.wav");
    assert.equal(audio.loop, true);
    assert.equal(engine.getState().currentTrackLooped, true);

    engine.toggleTrackLoop("Note.md", "Audio/track2.wav");
    assert.equal(audio.loop, false);
    assert.equal(engine.getState().currentTrackLooped, false);
  });

  it("wraps back to track 0 after the last track when Repeat All is enabled", async () => {
    const { engine, audio, tracks } = createHarness();

    engine.toggleRepeatAll();
    await engine.playNoteTrack("Note.md", tracks, 2);
    assert.equal(engine.getState().repeatAll, true);

    audio.dispatch("ended");
    await Promise.resolve();
    assert.equal(engine.getState().currentIndex, 0);
    assert.equal(engine.getState().isPlaying, true);
  });

  it("restarts current track on previous() if past 3s, otherwise moves to previous track", async () => {
    const { engine, audio, tracks } = createHarness();

    await engine.playNoteTrack("Note.md", tracks, 1);
    audio.currentTime = 12;

    await engine.previous();
    assert.equal(engine.getState().currentIndex, 1);
    assert.equal(audio.currentTime, 0);

    await engine.previous();
    assert.equal(engine.getState().currentIndex, 0);
  });

  it("immediately stops the previously playing note when starting playback on a new note", async () => {
    const { engine, audio, tracks } = createHarness();
    const noteBTracks: PlaylistTrack[] = [
      { filePath: "Audio/tavern.wav", displayName: "Tavern", extension: "wav", sourceType: "embed" },
    ];

    engine.toggleTrackLoop("NoteA.md", "Audio/track1.wav");
    await engine.playNoteTrack("NoteA.md", tracks, 0);
    assert.equal(engine.getState().sourceNotePath, "NoteA.md");
    assert.equal(audio.loop, true);
    audio.currentTime = 45;

    const pausesBefore = audio.pauseCount;
    await engine.playNoteTrack("NoteB.md", noteBTracks, 0);

    assert.ok(audio.pauseCount > pausesBefore, "previous note audio must be paused before switching");
    assert.equal(engine.getState().sourceNotePath, "NoteB.md");
    assert.equal(engine.getState().currentIndex, 0);
    assert.equal(engine.getState().isPlaying, true);
    assert.equal(audio.loop, false);
    assert.equal(audio.src, "app://local/Audio/tavern.wav");
  });

  it("stops the previous note even if the new note track fails to resolve", async () => {
    const loopedTracks: Record<string, boolean> = {};
    const host: AudioEngineHost = {
      resolveResourceUrl: (filePath) =>
        filePath === "Audio/track1.wav" ? `app://local/${filePath}` : null,
      isTrackLooped: (n, t) => Boolean(loopedTracks[makeLoopKey(n, t)]),
      setTrackLooped: () => {},
      getVolume: () => 0.8,
      setVolume: () => {},
      getRepeatAll: () => false,
      setRepeatAll: () => {},
    };
    const audio = new MockAudioElement();
    const engine = new AudioEngine(host, audio);

    await engine.playNoteTrack(
      "NoteA.md",
      [{ filePath: "Audio/track1.wav", displayName: "Track 1", extension: "wav", sourceType: "embed" }],
      0
    );
    assert.equal(engine.getState().isPlaying, true);

    await engine.playNoteTrack(
      "NoteB.md",
      [{ filePath: "Audio/missing.wav", displayName: "Missing", extension: "wav", sourceType: "embed" }],
      0
    );

    assert.equal(engine.getState().isPlaying, false);
    assert.equal(audio.paused, true);
    assert.equal(audio.currentTime, 0);
  });
});
