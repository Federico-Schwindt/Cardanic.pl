# Progress of the hero render in its own console window: bar, frames, pace, finish time, device in use.
#   powershell -ExecutionPolicy Bypass -File tools\render-progress.ps1 [-Dir <frames folder>] [-Total 180]
# It only reads the frames folder (blender/renders/...): closing the window never touches the render.
param(
    [string]$Dir = "D:\Websites\cardanic.pl\blender\renders\full2",
    [int]$Total = 180
)

$Host.UI.RawUI.WindowTitle = "Render del hero - Cardanic"
try {
    $Host.UI.RawUI.BufferSize = New-Object Management.Automation.Host.Size(80, 300)
    $Host.UI.RawUI.WindowSize = New-Object Management.Automation.Host.Size(80, 16)
} catch {}
try { [Console]::CursorVisible = $false } catch {}

$full = [string][char]0x2588
$empty = [string][char]0x2591
$width = 56
$start = Get-Date
$startDone = -1

function Line([string]$text, [string]$color = 'Gray') {
    Write-Host ($text.PadRight(78).Substring(0, 78)) -ForegroundColor $color
}

Clear-Host
while ($true) {
    $files = @(Get-ChildItem -Path $Dir -Filter 'f_*.png' -ErrorAction SilentlyContinue | Where-Object { $_.Length -gt 50000 })
    $done = $files.Count
    if ($startDone -lt 0) { $startDone = $done }
    $now = Get-Date

    # pace over the newest frames, so it follows a switch between the graphics card and the CPU
    $recent = @($files | Sort-Object LastWriteTime -Descending | Select-Object -First 9)
    $pace = $null
    if ($recent.Count -ge 3) {
        $pace = ($recent[0].LastWriteTime - $recent[$recent.Count - 1].LastWriteTime).TotalSeconds / ($recent.Count - 1)
    }
    $idle = if ($recent.Count) { ($now - $recent[0].LastWriteTime).TotalSeconds } else { 0 }
    $left = $Total - $done

    $render = @(Get-Process blender -ErrorAction SilentlyContinue | Where-Object { -not $_.MainWindowTitle })
    if ($done -ge $Total) { $device = 'terminado' }
    elseif (-not $render.Count) { $device = 'entre tandas (cargando la escena)' }
    elseif (Test-Path (Join-Path (Split-Path $Dir -Parent) 'cpu-only')) { $device = 'CPU en baja prioridad (a pedido: la placa queda libre)' }
    elseif ($render | Where-Object { $_.PriorityClass -eq 'BelowNormal' }) { $device = 'CPU en baja prioridad (la placa esta ocupada)' }
    else { $device = 'placa de video' }

    $pct = [math]::Floor(100 * $done / $Total)
    $n = [math]::Floor($width * $done / $Total)

    try { [Console]::SetCursorPosition(0, 0) } catch { Clear-Host }
    Line ''
    Line '  CARDANIC  -  render del hero' 'White'
    Line ''
    Write-Host '  ' -NoNewline
    Write-Host ($full * $n) -ForegroundColor DarkYellow -NoNewline
    Write-Host ($empty * ($width - $n)) -ForegroundColor DarkGray -NoNewline
    Write-Host ("  {0,3}%" -f $pct).PadRight(78 - 2 - $width) -ForegroundColor White
    Line ''
    Line ("  Fotogramas     {0} de {1}   (faltan {2})" -f $done, $Total, $left)
    if ($pace) { Line ("  Ritmo          {0:N0} s por fotograma" -f $pace) } else { Line '  Ritmo          midiendo...' }
    if ($done -ge $Total) {
        Line ("  Estado         listo a las {0:HH:mm}" -f $recent[0].LastWriteTime) 'Green'
    } elseif ($pace) {
        $eta = $now.AddSeconds($pace * $left)
        Line ("  Termina        aprox. {0:HH:mm}   (en {1:N0} min)" -f $eta, (($eta - $now).TotalMinutes))
    } else {
        Line '  Termina        calculando...'
    }
    Line ("  Renderiza en   {0}" -f $device)
    if ($done -lt $Total -and $idle -gt 600) {
        Line ("  Sin fotogramas nuevos hace {0:N0} min" -f ($idle / 60)) 'Yellow'
    } else {
        Line ''
    }
    Line ''
    Line '  Esta ventana solo muestra el avance: cerrarla no detiene el render.' 'DarkGray'

    if ($done -ge $Total) { break }
    Start-Sleep -Seconds 2
}
try { [Console]::CursorVisible = $true } catch {}
