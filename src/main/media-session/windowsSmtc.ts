import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { EventEmitter } from 'node:events';

export interface RawOsMediaEvent {
  title: string;
  artist: string;
  album: string;
  duration_ms: number;
  position_ms: number;
  is_playing: boolean;
  app_name: string;
  cover_url: string | null;
  updated_at_ms: number;
}

/**
 * Embedded PowerShell script using Windows 10/11 WinRT GlobalSystemMediaTransportControls (SMTC).
 * Zero native C++ compilation needed; outputs one JSON object per line to stdout.
 */
const WINDOWS_SMTC_PS_SCRIPT = `
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Add-Type -AssemblyName System.Runtime.WindowsRuntime

$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1'
})[0]

function Await-WinRT($WinRtTask, $ResultType) {
  $asTask = $asTaskGeneric.MakeGenericMethod($ResultType)
  $netTask = $asTask.Invoke($null, @($WinRtTask))
  $netTask.Wait(-1) | Out-Null
  return $netTask.Result
}

[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType=WindowsRuntime] | Out-Null
[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties, Windows.Media.Control, ContentType=WindowsRuntime] | Out-Null
[Windows.Storage.Streams.IRandomAccessStreamWithContentType, Windows.Storage.Streams, ContentType=WindowsRuntime] | Out-Null
[Windows.Storage.Streams.DataReader, Windows.Storage.Streams, ContentType=WindowsRuntime] | Out-Null

$manager = Await-WinRT ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])

$lastThumbKey = ''
$cachedCover = $null

while ($true) {
  try {
    $session = $manager.GetCurrentSession()
    if ($null -eq $session) {
      $empty = @{ hasSession = $false } | ConvertTo-Json -Compress
      [Console]::WriteLine($empty)
      Start-Sleep -Milliseconds 900
      continue
    }

    $props = Await-WinRT ($session.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
    $playback = $session.GetPlaybackInfo()
    $timeline = $session.GetTimelineProperties()

    $title = if ($props.Title) { [string]$props.Title } else { '' }
    $artist = if ($props.Artist) { [string]$props.Artist } else { '' }
    $album = if ($props.AlbumTitle) { [string]$props.AlbumTitle } else { '' }
    $appId = if ($session.SourceAppUserModelId) { [string]$session.SourceAppUserModelId } else { 'Windows Media' }

    $statusStr = [string]$playback.PlaybackStatus
    $isPlaying = ($statusStr -eq 'Playing')

    $durationMs = [int64][Math]::Max(0, ($timeline.EndTime - $timeline.StartTime).TotalMilliseconds)
    $rawPosMs = [int64][Math]::Max(0, ($timeline.Position - $timeline.StartTime).TotalMilliseconds)

    # Compensate for elapsed time since LastUpdatedTime while playing
    $posMs = $rawPosMs
    if ($isPlaying -and $timeline.LastUpdatedTime -and $timeline.LastUpdatedTime.Year -gt 2000) {
      $elapsed = ([DateTimeOffset]::UtcNow - $timeline.LastUpdatedTime).TotalMilliseconds
      if ($elapsed -gt 0 -and $elapsed -lt 600000) {
        $posMs = [int64]($rawPosMs + $elapsed)
      }
    }
    if ($durationMs -gt 0 -and $posMs -gt $durationMs) {
      $posMs = $durationMs
    }

    $thumbKey = "$appId|$artist|$title|$album"
    if ($thumbKey -ne $lastThumbKey) {
      $lastThumbKey = $thumbKey
      $cachedCover = $null
      if ($null -ne $props.Thumbnail) {
        try {
          $stream = Await-WinRT ($props.Thumbnail.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType])
          $size = [uint32]$stream.Size
          if ($size -gt 0 -and $size -lt 5242880) {
            $reader = New-Object Windows.Storage.Streams.DataReader($stream.GetInputStreamAt(0))
            $loadOp = $reader.LoadAsync($size)
            Await-WinRT $loadOp ([uint32]) | Out-Null
            $bytes = New-Object byte[] $size
            $reader.ReadBytes($bytes)
            $mime = if ($stream.ContentType) { [string]$stream.ContentType } else { 'image/jpeg' }
            $cachedCover = "data:$mime;base64," + [Convert]::ToBase64String($bytes)
            $reader.Dispose()
          }
          $stream.Dispose()
        } catch {
          $cachedCover = $null
        }
      }
    }

    $payload = @{
      hasSession = $true
      title = $title
      artist = $artist
      album = $album
      duration_ms = $durationMs
      position_ms = $posMs
      is_playing = $isPlaying
      app_name = $appId
      cover_url = $cachedCover
      updated_at_ms = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
    } | ConvertTo-Json -Compress -Depth 3

    [Console]::WriteLine($payload)
  } catch {
    # Ignore transient WinRT race conditions while players switch tracks
  }

  Start-Sleep -Milliseconds 650
}
`;

export class WindowsSmtcListener extends EventEmitter {
  private proc: ChildProcessWithoutNullStreams | null = null;
  private buffer = '';
  private stopped = false;

  start(): void {
    if (process.platform !== 'win32' || this.proc) return;
    this.stopped = false;

    const encoded = Buffer.from(WINDOWS_SMTC_PS_SCRIPT, 'utf16le').toString('base64');
    this.proc = spawn(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-EncodedCommand', encoded],
      {
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true,
      },
    );

    this.proc.stdout.setEncoding('utf8');
    this.proc.stdout.on('data', (chunk: string) => {
      this.buffer += chunk;
      let idx = this.buffer.indexOf('\n');
      while (idx !== -1) {
        const line = this.buffer.slice(0, idx).trim();
        this.buffer = this.buffer.slice(idx + 1);
        if (line.startsWith('{')) {
          this.handleJsonLine(line);
        }
        idx = this.buffer.indexOf('\n');
      }
    });

    this.proc.on('exit', () => {
      this.proc = null;
      if (!this.stopped) {
        setTimeout(() => this.start(), 3000);
      }
    });
  }

  private handleJsonLine(line: string): void {
    try {
      const parsed = JSON.parse(line) as {
        hasSession?: boolean;
        title?: string;
        artist?: string;
        album?: string;
        duration_ms?: number;
        position_ms?: number;
        is_playing?: boolean;
        app_name?: string;
        cover_url?: string | null;
        updated_at_ms?: number;
      };

      if (!parsed.hasSession || !parsed.title) {
        this.emit('empty');
        return;
      }

      const event: RawOsMediaEvent = {
        title: parsed.title ?? '',
        artist: parsed.artist ?? '',
        album: parsed.album ?? '',
        duration_ms: Number(parsed.duration_ms ?? 0),
        position_ms: Number(parsed.position_ms ?? 0),
        is_playing: Boolean(parsed.is_playing),
        app_name: parsed.app_name ?? 'Windows Media',
        cover_url: parsed.cover_url ?? null,
        updated_at_ms: Number(parsed.updated_at_ms ?? Date.now()),
      };
      this.emit('update', event);
    } catch {
      // Ignore partial stdout fragments
    }
  }

  stop(): void {
    this.stopped = true;
    if (this.proc) {
      this.proc.kill();
      this.proc = null;
    }
  }
}
