import type { App, CachedMetadata, TAbstractFile, TFile } from "obsidian";
import type { AudioNoteSummary, PlaylistTrack } from "./types";

export const AUDIO_EXTENSIONS = new Set<string>([
  "mp3",
  "wav",
  "ogg",
  "flac",
  "m4a",
  "webm",
  "aac",
  "opus",
]);

export interface ResolvedTargetFile {
  path: string;
  basename: string;
  extension: string;
}

export interface MetadataLinkEntry {
  link: string;
  displayText?: string;
  offset?: number;
  sourceType: "frontmatter" | "embed" | "link";
}

export function isAudioExtension(extension: string): boolean {
  return AUDIO_EXTENSIONS.has(extension.toLowerCase().replace(/^\./, ""));
}

export function stripSubpath(link: string): string {
  const hashIndex = link.indexOf("#");
  return hashIndex >= 0 ? link.slice(0, hashIndex) : link;
}

export function resolveDisplayName(
  rawLink: string,
  displayText: string | undefined,
  fallbackBasename: string
): string {
  const trimmed = displayText?.trim();
  if (!trimmed) {
    return fallbackBasename;
  }

  const normalizedLink = stripSubpath(rawLink).trim();
  if (
    trimmed === rawLink ||
    trimmed === normalizedLink ||
    trimmed.toLowerCase() === `${fallbackBasename}`.toLowerCase()
  ) {
    return fallbackBasename;
  }

  // If Obsidian auto-populated displayText with the filename including extension,
  // prefer the cleaner basename unless the user supplied a custom alias.
  const lastSegment = normalizedLink.split("/").pop() ?? normalizedLink;
  if (trimmed === lastSegment) {
    return fallbackBasename;
  }

  return trimmed;
}

export function extractTracksFromEntries(
  entries: MetadataLinkEntry[],
  resolveTarget: (linkPath: string) => ResolvedTargetFile | null
): PlaylistTrack[] {
  const frontmatterTracks: PlaylistTrack[] = [];
  const bodyItems: Array<{ offset: number; order: number; track: PlaylistTrack }> = [];

  entries.forEach((entry, order) => {
    const cleanLink = stripSubpath(entry.link).trim();
    if (!cleanLink) {
      return;
    }

    const target = resolveTarget(cleanLink);
    if (!target || !isAudioExtension(target.extension)) {
      return;
    }

    const track: PlaylistTrack = {
      filePath: target.path,
      displayName: resolveDisplayName(entry.link, entry.displayText, target.basename),
      extension: target.extension.toLowerCase(),
      sourceType: entry.sourceType,
    };

    if (entry.sourceType === "frontmatter") {
      frontmatterTracks.push(track);
    } else {
      bodyItems.push({
        offset: entry.offset ?? Number.MAX_SAFE_INTEGER,
        order,
        track,
      });
    }
  });

  bodyItems.sort((a, b) => a.offset - b.offset || a.order - b.order);

  return [...frontmatterTracks, ...bodyItems.map((item) => item.track)];
}

export function collectMetadataEntries(cache: CachedMetadata | null | undefined): MetadataLinkEntry[] {
  if (!cache) {
    return [];
  }

  const entries: MetadataLinkEntry[] = [];

  if (cache.frontmatterLinks) {
    for (const fmLink of cache.frontmatterLinks) {
      entries.push({
        link: fmLink.link,
        displayText: fmLink.displayText,
        sourceType: "frontmatter",
      });
    }
  }

  if (cache.embeds) {
    for (const embed of cache.embeds) {
      entries.push({
        link: embed.link,
        displayText: embed.displayText,
        offset: embed.position?.start?.offset,
        sourceType: "embed",
      });
    }
  }

  if (cache.links) {
    for (const link of cache.links) {
      entries.push({
        link: link.link,
        displayText: link.displayText,
        offset: link.position?.start?.offset,
        sourceType: "link",
      });
    }
  }

  return entries;
}

export function extractNotePlaylist(app: App, file: TFile): PlaylistTrack[] {
  const cache = app.metadataCache.getFileCache(file);
  const entries = collectMetadataEntries(cache);

  return extractTracksFromEntries(entries, (linkPath) => {
    const target = app.metadataCache.getFirstLinkpathDest(linkPath, file.path);
    if (!target) {
      return null;
    }
    return {
      path: target.path,
      basename: target.basename,
      extension: target.extension,
    };
  });
}

function isTFile(file: TAbstractFile | null): file is TFile {
  return file !== null && "extension" in file && "basename" in file;
}

export function findVaultAudioNotes(app: App): AudioNoteSummary[] {
  const results: AudioNoteSummary[] = [];
  const resolvedLinks = app.metadataCache.resolvedLinks;

  for (const [sourcePath, targets] of Object.entries(resolvedLinks)) {
    const hasAudioLink = Object.keys(targets).some((targetPath) => {
      const dotIdx = targetPath.lastIndexOf(".");
      if (dotIdx < 0) {
        return false;
      }
      return isAudioExtension(targetPath.slice(dotIdx + 1));
    });

    if (!hasAudioLink) {
      continue;
    }

    const file = app.vault.getAbstractFileByPath(sourcePath);
    if (!isTFile(file)) {
      continue;
    }

    const tracks = extractNotePlaylist(app, file);
    if (tracks.length > 0) {
      results.push({
        filePath: file.path,
        basename: file.basename,
        tracks,
      });
    }
  }

  results.sort((a, b) => a.filePath.localeCompare(b.filePath));
  return results;
}
