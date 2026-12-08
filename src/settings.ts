import { App, PluginSettingTab, Setting } from "obsidian";
import type NoteAudioPlaylistPlugin from "./main";

export class NoteAudioPlaylistSettingTab extends PluginSettingTab {
  private plugin: NoteAudioPlaylistPlugin;

  constructor(app: App, plugin: NoteAudioPlaylistPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();

    new Setting(containerEl)
      .setName("Show inline player at top of notes")
      .setDesc(
        "Display the collapsible audio playlist card at the top of notes that contain audio links. Turn off to use only the sidebar view."
      )
      .addToggle((toggle) =>
        toggle
          .setValue(this.plugin.settings.showInlinePlayer)
          .onChange(async (value) => {
            this.plugin.settings.showInlinePlayer = value;
            await this.plugin.saveSettings();
            this.plugin.refreshAllMarkdownLeaves();
          })
      );

    new Setting(containerEl)
      .setName("Stop playback when switching notes")
      .setDesc(
        "If enabled, audio stops whenever you switch to a different note. Otherwise, playback continues in the background."
      )
      .addToggle((toggle) =>
        toggle
          .setValue(this.plugin.settings.stopOnNoteSwitch)
          .onChange(async (value) => {
            this.plugin.settings.stopOnNoteSwitch = value;
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName("Expand track list by default")
      .setDesc(
        "Show the full playlist and per-track loop buttons expanded when opening a note with audio links."
      )
      .addToggle((toggle) =>
        toggle
          .setValue(this.plugin.settings.expandTrackListByDefault)
          .onChange(async (value) => {
            this.plugin.settings.expandTrackListByDefault = value;
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName("Repeat all tracks in playlist")
      .setDesc(
        "When the last non-looped track finishes, wrap back to the first track instead of stopping."
      )
      .addToggle((toggle) =>
        toggle
          .setValue(this.plugin.settings.repeatAll)
          .onChange(async (value) => {
            this.plugin.settings.repeatAll = value;
            await this.plugin.saveSettings();
            this.plugin.refreshEngineSettings();
          })
      );

    new Setting(containerEl)
      .setName("Default volume")
      .setDesc("Playback volume level (0% to 100%).")
      .addSlider((slider) =>
        slider
          .setLimits(0, 100, 5)
          .setValue(Math.round(this.plugin.settings.volume * 100))
          .setDynamicTooltip()
          .onChange(async (value) => {
            this.plugin.engine.setVolume(value / 100);
          })
      );
  }
}
