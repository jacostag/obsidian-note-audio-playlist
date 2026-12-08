import { setIcon } from "obsidian";
import { AudioEngine } from "./audio-engine";
import type { AudioEngineState } from "./types";

export class StatusBarPlayer {
  private containerEl: HTMLElement;
  private playBtnEl: HTMLButtonElement;
  private labelEl: HTMLSpanElement;
  private loopIconEl: HTMLSpanElement;
  private nextBtnEl: HTMLButtonElement;
  private unsubscribe: () => void;

  constructor(statusBarEl: HTMLElement, engine: AudioEngine) {
    this.containerEl = statusBarEl;
    this.containerEl.addClass("nap-status-bar");
    this.containerEl.style.display = "none";

    this.playBtnEl = this.containerEl.createEl("button", {
      cls: "nap-status-btn",
      attr: { type: "button", "aria-label": "Play or pause" },
    });
    setIcon(this.playBtnEl, "play");
    this.playBtnEl.addEventListener("click", () => {
      const state = engine.getState();
      if (state.isPlaying) {
        engine.pause();
      } else {
        void engine.resume();
      }
    });

    this.labelEl = this.containerEl.createSpan({ cls: "nap-status-label" });

    this.loopIconEl = this.containerEl.createSpan({
      cls: "nap-status-loop",
      attr: { title: "Track looping continuously" },
    });
    setIcon(this.loopIconEl, "repeat-1");

    this.nextBtnEl = this.containerEl.createEl("button", {
      cls: "nap-status-btn",
      attr: { type: "button", "aria-label": "Next track" },
    });
    setIcon(this.nextBtnEl, "skip-forward");
    this.nextBtnEl.addEventListener("click", () => {
      void engine.next();
    });

    this.unsubscribe = engine.onChange((state) => this.render(state));
    this.render(engine.getState());
  }

  private render(state: AudioEngineState): void {
    const activeTrack =
      state.currentIndex >= 0 ? state.tracks[state.currentIndex] ?? null : null;

    if (!activeTrack) {
      this.containerEl.style.display = "none";
      return;
    }

    this.containerEl.style.display = "inline-flex";
    setIcon(this.playBtnEl, state.isPlaying ? "pause" : "play");
    this.labelEl.textContent = activeTrack.displayName;
    this.loopIconEl.style.display = state.currentTrackLooped
      ? "inline-flex"
      : "none";
  }

  dispose(): void {
    this.unsubscribe();
    this.containerEl.empty();
  }
}
