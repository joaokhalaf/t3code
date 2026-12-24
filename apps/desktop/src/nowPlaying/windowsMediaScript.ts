// For Windows PowerShell 5.1, the only stock runtime that loads WinRT types. Prints one JSON line per
// change and reads one command per line; a closed stdin ends it. Spotify publishes the artwork after
// the title, so each track reads it a few times, through reflection because the stream is untyped COM.
export const windowsMediaScript = `
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.IRandomAccessStreamWithContentType, Windows.Storage.Streams, ContentType = WindowsRuntime]
$asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -like 'IAsyncOperation*'
} | Select-Object -First 1
function Wait-Operation($operation, [type]$type) {
  $task = $asTask.MakeGenericMethod($type).Invoke($null, @($operation))
  if (-not $task.Wait(3000)) { throw 'timeout' }
  $task.Result
}
$asStream = [System.IO.WindowsRuntimeStreamExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsStreamForRead' -and $_.GetParameters().Count -eq 1
} | Select-Object -First 1
function Read-Artwork($reference) {
  if ($null -eq $reference) { return $null }
  $source = Wait-Operation ($reference.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType])
  $stream = $asStream.Invoke($null, @($source))
  try {
    if ($stream.Length -eq 0 -or $stream.Length -gt 2MB) { return $null }
    $buffer = New-Object System.IO.MemoryStream
    $stream.CopyTo($buffer)
    [Convert]::ToBase64String($buffer.ToArray())
  } finally { $stream.Dispose() }
}
$manager = Wait-Operation ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
$track = ''; $artwork = $null; $artworkReads = 0; $last = ''
# [Console]::In blocks even in ReadLineAsync, so read the stream directly.
$commands = New-Object System.IO.StreamReader ([Console]::OpenStandardInput())
$pending = $commands.ReadLineAsync()
while ($true) {
  $line = 'null'
  try {
    $session = $manager.GetCurrentSession()
    if ($null -ne $session) {
      $media = Wait-Operation ($session.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
      $playback = $session.GetPlaybackInfo()
      $timeline = $session.GetTimelineProperties()
      $current = $session.SourceAppUserModelId + [char]0 + $media.Title + [char]0 + $media.Artist
      if ($current -ne $track) { $track = $current; $artwork = $null; $artworkReads = 6 }
      if ($artworkReads -gt 0) {
        $artworkReads--
        try { $artwork = Read-Artwork $media.Thumbnail } catch { $artwork = $null }
      }
      if ($media.Title) {
        $line = ConvertTo-Json -Compress ([ordered]@{
          title = [string]$media.Title
          artist = [string]$media.Artist
          playing = [string]$playback.PlaybackStatus -eq 'Playing'
          positionMs = [math]::Round(($timeline.Position - $timeline.StartTime).TotalMilliseconds)
          durationMs = [math]::Round(($timeline.EndTime - $timeline.StartTime).TotalMilliseconds)
          sampledAt = $timeline.LastUpdatedTime.ToUnixTimeMilliseconds()
          canPrevious = [bool]$playback.Controls.IsPreviousEnabled
          canToggle = [bool]($playback.Controls.IsPlayPauseToggleEnabled -or $playback.Controls.IsPauseEnabled -or $playback.Controls.IsPlayEnabled)
          canNext = [bool]$playback.Controls.IsNextEnabled
          artwork = $artwork
        })
      }
    }
  } catch { $line = $last }
  if ($line -ne $last) { $last = $line; [Console]::Out.WriteLine($line); [Console]::Out.Flush() }
  if ($pending.Wait(500)) {
    $command = $pending.Result
    if ($null -eq $command) { exit 0 }
    $session = $manager.GetCurrentSession()
    if ($null -ne $session) {
      try {
        switch ($command) {
          'previous' { $null = Wait-Operation ($session.TrySkipPreviousAsync()) ([bool]) }
          'toggle' { $null = Wait-Operation ($session.TryTogglePlayPauseAsync()) ([bool]) }
          'next' { $null = Wait-Operation ($session.TrySkipNextAsync()) ([bool]) }
        }
      } catch {}
    }
    $pending = $commands.ReadLineAsync()
  }
}
`;
