import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  extractTracksFromEntries,
  isAudioExtension,
  resolveDisplayName,
  type MetadataLinkEntry,
  type ResolvedTargetFile,
} from "../src/playlist-extractor.ts";

describe("playlist-extractor", () => {
  it("recognizes supported HTML5 audio extensions case-insensitively", () => {
    assert.equal(isAudioExtension("mp3"), true);
    assert.equal(isAudioExtension("WAV"), true);
    assert.equal(isAudioExtension(".flac"), true);
    assert.equal(isAudioExtension("ogg"), true);
    assert.equal(isAudioExtension("m4a"), true);
    assert.equal(isAudioExtension("opus"), true);
    assert.equal(isAudioExtension("md"), false);
    assert.equal(isAudioExtension("png"), false);
  });

  it("uses custom aliases when provided and falls back to clean basename otherwise", () => {
    assert.equal(
      resolveDisplayName("Audio/01-ambient.wav", "Dungeon Ambience", "01-ambient"),
      "Dungeon Ambience"
    );
    assert.equal(
      resolveDisplayName("Audio/01-ambient.wav", "01-ambient.wav", "01-ambient"),
      "01-ambient"
    );
    assert.equal(
      resolveDisplayName("Audio/01-ambient.wav", undefined, "01-ambient"),
      "01-ambient"
    );
  });

  it("extracts frontmatter links first and body embeds/links ordered by offset", () => {
    const files: Record<string, ResolvedTargetFile> = {
      "Audio/intro.mp3": { path: "Audio/intro.mp3", basename: "intro", extension: "mp3" },
      "Audio/tavern.wav": { path: "Audio/tavern.wav", basename: "tavern", extension: "wav" },
      "Audio/battle.ogg": { path: "Audio/battle.ogg", basename: "battle", extension: "ogg" },
      "Notes/other.md": { path: "Notes/other.md", basename: "other", extension: "md" },
      "Art/map.png": { path: "Art/map.png", basename: "map", extension: "png" },
    };

    const entries: MetadataLinkEntry[] = [
      { link: "Audio/battle.ogg", displayText: "Boss Fight", offset: 200, sourceType: "link" },
      { link: "Notes/other.md", offset: 150, sourceType: "link" },
      { link: "Art/map.png", offset: 80, sourceType: "embed" },
      { link: "Audio/tavern.wav", offset: 50, sourceType: "embed" },
      { link: "Audio/intro.mp3", displayText: "Scene Intro", sourceType: "frontmatter" },
      { link: "Audio/missing.mp3", offset: 10, sourceType: "embed" },
    ];

    const tracks = extractTracksFromEntries(entries, (linkPath) => files[linkPath] ?? null);

    assert.equal(tracks.length, 3);
    assert.deepEqual(
      tracks.map((t) => ({ path: t.filePath, name: t.displayName, type: t.sourceType })),
      [
        { path: "Audio/intro.mp3", name: "Scene Intro", type: "frontmatter" },
        { path: "Audio/tavern.wav", name: "tavern", type: "embed" },
        { path: "Audio/battle.ogg", name: "Boss Fight", type: "link" },
      ]
    );
  });
});
