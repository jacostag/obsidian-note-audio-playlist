export interface PlaylistTrack {
  filePath: string;
  displayName: string;
  extension: string;
  sourceType: "frontmatter" | "embed" | "link";
}

export interface AudioNoteSummary {
  filePath: string;
  basename: string;
  tracks: PlaylistTrack[];
}

export interface PluginSettings {
  showInlinePlayer: boolean;
  sidebarFollowActiveNote: boolean;
  stopOnNoteSwitch: boolean;
  expandTrackListByDefault: boolean;
  repeatAll: boolean;
  volume: number;
  loopedTracks: Record<string, boolean>;
}

export const DEFAULT_SETTINGS: PluginSettings = {
  showInlinePlayer: true,
  sidebarFollowActiveNote: true,
  stopOnNoteSwitch: false,
  expandTrackListByDefault: true,
  repeatAll: false,
  volume: 0.8,
  loopedTracks: {},
};

export interface AudioEngineState {
  sourceNotePath: string | null;
  tracks: PlaylistTrack[];
  currentIndex: number;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  isMuted: boolean;
  repeatAll: boolean;
  currentTrackLooped: boolean;
}
