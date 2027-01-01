import { execFile } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { promisify } from 'node:util';
import type { RawOsMediaEvent } from './windowsSmtc';

const execFileAsync = promisify(execFile);

const APPLE_SCRIPT_POLL = `
on run
  if application "Spotify" is running then
    tell application "Spotify"
      if player state is playing or player state is paused then
        set tName to name of current track
        set tArtist to artist of current track
        set tAlbum to album of current track
        set tDur to duration of current track
        set tPos to (player position) * 1000
        set tArt to artwork url of current track
        set isPlaying to (player state is playing)
        return "Spotify||" & tName & "||" & tArtist & "||" & tAlbum & "||" & tDur & "||" & tPos & "||" & isPlaying & "||" & tArt
      end if
    end tell
  end if
  if application "Music" is running then
    tell application "Music"
      if player state is playing or player state is paused then
        set tName to name of current track
        set tArtist to artist of current track
        set tAlbum to album of current track
        set tDur to (duration of current track) * 1000
        set tPos to (player position) * 1000
        set isPlaying to (player state is playing)
        return "Apple Music||" & tName & "||" & tArtist & "||" & tAlbum & "||" & tDur & "||" & tPos & "||" & isPlaying & "||"
      end if
    end tell
  end if
  return ""
end run
`;

/**
 * macOS MediaRemote / AppleScript listener.
 * Prefers `media-control` CLI (full MediaRemote covering browsers/YouTube/Spotify/Music)
 * and gracefully falls back to built-in `osascript` for Spotify & Apple Music.
 */
export class MacMediaRemoteListener extends EventEmitter {
  private timer: NodeJS.Timeout | null = null;
  private polling = false;

  start(): void {
    if (process.platform !== 'darwin' || this.timer) return;
    this.timer = setInterval(() => {
      void this.poll();
    }, 800);
    void this.poll();
  }

  private async poll(): Promise<void> {
    if (this.polling) return;
    this.polling = true;
    try {
      const mediaControlResult = await this.tryMediaControlCli();
      if (mediaControlResult) {
        this.emit('update', mediaControlResult);
        return;
      }

      const appleScriptResult = await this.tryAppleScript();
      if (appleScriptResult) {
        this.emit('update', appleScriptResult);
        return;
      }

      this.emit('empty');
    } finally {
      this.polling = false;
    }
  }

  private async tryMediaControlCli(): Promise<RawOsMediaEvent | null> {
    try {
      const { stdout } = await execFileAsync('media-control', ['get'], { timeout: 1000 });
      const data = JSON.parse(stdout) as {
        title?: string;
        artist?: string;
        album?: string;
        duration?: number;
        elapsedTime?: number;
        playing?: boolean;
        bundleIdentifier?: string;
        artworkData?: string;
        artworkMimeType?: string;
      };
      if (!data.title) return null;

      const coverUrl = data.artworkData
        ? `data:${data.artworkMimeType || 'image/jpeg'};base64,${data.artworkData}`
        : null;

      return {
        title: data.title,
        artist: data.artist ?? '',
        album: data.album ?? '',
        duration_ms: Math.round((data.duration ?? 0) * 1000),
        position_ms: Math.round((data.elapsedTime ?? 0) * 1000),
        is_playing: Boolean(data.playing),
        app_name: data.bundleIdentifier ?? 'MediaRemote',
        cover_url: coverUrl,
        updated_at_ms: Date.now(),
      };
    } catch {
      return null;
    }
  }

  private async tryAppleScript(): Promise<RawOsMediaEvent | null> {
    try {
      const { stdout } = await execFileAsync('osascript', ['-e', APPLE_SCRIPT_POLL], {
        timeout: 1200,
      });
      const trimmed = stdout.trim();
      if (!trimmed) return null;

      const [appName, title, artist, album, durStr, posStr, playingStr, artUrl] =
        trimmed.split('||');
      if (!title) return null;

      return {
        title,
        artist: artist ?? '',
        album: album ?? '',
        duration_ms: Math.round(Number(durStr) || 0),
        position_ms: Math.round(Number(posStr) || 0),
        is_playing: playingStr === 'true',
        app_name: appName || 'macOS Media',
        cover_url: artUrl ? artUrl : null,
        updated_at_ms: Date.now(),
      };
    } catch {
      return null;
    }
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}
