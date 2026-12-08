import {
  App,
  PluginSettingTab,
  Setting,
  type SettingDefinitionItem,
} from "obsidian";
import type NoteAudioPlaylistPlugin from "./main";

export class NoteAudioPlaylistSettingTab extends PluginSettingTab {
  private plugin: NoteAudioPlaylistPlugin;

  constructor(app: App, plugin: NoteAudioPlaylistPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  getSettingDefinitions(): SettingDefinitionItem[] {
    return [
      {
        name: "Show inline player at top of notes",
        desc: "Display the collapsible audio playlist card at the top of notes that contain audio links. Turn off to use only the sidebar view.",
        control: {
          type: "toggle",
          key: "showInlinePlayer",
          defaultValue: true,
        },
      },
      {
        name: "Stop playback when switching notes",
        desc: "If enabled, audio stops whenever you switch to a different note. Otherwise, playback continues in the background.",
        control: {
          type: "toggle",
          key: "stopOnNoteSwitch",
          defaultValue: false,
        },
      },
      {
        name: "Expand track list by default",
        desc: "Show the full playlist and per-track loop buttons expanded when opening a note with audio links.",
        control: {
          type: "toggle",
          key: "expandTrackListByDefault",
          defaultValue: true,
        },
      },
      {
        name: "Repeat all tracks in playlist",
        desc: "When the last non-looped track finishes, wrap back to the first track instead of stopping.",
        control: {
          type: "toggle",
          key: "repeatAll",
          defaultValue: false,
        },
      },
      {
        name: "Default volume",
        desc: "Playback volume level (0% to 100%).",
        control: {
          type: "slider",
          key: "volume",
          min: 0,
          max: 100,
          step: 5,
          defaultValue: 80,
        },
      },
    ];
  }

  getControlValue(key: string): unknown {
    switch (key) {
      case "showInlinePlayer":
        return this.plugin.settings.showInlinePlayer;
      case "stopOnNoteSwitch":
        return this.plugin.settings.stopOnNoteSwitch;
      case "expandTrackListByDefault":
        return this.plugin.settings.expandTrackListByDefault;
      case "repeatAll":
        return this.plugin.settings.repeatAll;
      case "volume":
        return Math.round(this.plugin.settings.volume * 100);
      default:
        return undefined;
    }
  }

  async setControlValue(key: string, value: unknown): Promise<void> {
    switch (key) {
      case "showInlinePlayer":
        this.plugin.settings.showInlinePlayer = Boolean(value);
        await this.plugin.saveSettings();
        this.plugin.refreshAllMarkdownLeaves();
        break;
      case "stopOnNoteSwitch":
        this.plugin.settings.stopOnNoteSwitch = Boolean(value);
        await this.plugin.saveSettings();
        break;
      case "expandTrackListByDefault":
        this.plugin.settings.expandTrackListByDefault = Boolean(value);
        await this.plugin.saveSettings();
        break;
      case "repeatAll":
        this.plugin.settings.repeatAll = Boolean(value);
        await this.plugin.saveSettings();
        this.plugin.refreshEngineSettings();
        break;
      case "volume":
        if (typeof value === "number") {
          this.plugin.engine.setVolume(value / 100);
        }
        break;
    }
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
            await this.setControlValue("showInlinePlayer", value);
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
            await this.setControlValue("stopOnNoteSwitch", value);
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
            await this.setControlValue("expandTrackListByDefault", value);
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
            await this.setControlValue("repeatAll", value);
          })
      );

    new Setting(containerEl)
      .setName("Default volume")
      .setDesc("Playback volume level (0% to 100%).")
      .addSlider((slider) =>
        slider
          .setLimits(0, 100, 5)
          .setValue(Math.round(this.plugin.settings.volume * 100))
          .onChange(async (value) => {
            await this.setControlValue("volume", value);
          })
      );
  }
}
