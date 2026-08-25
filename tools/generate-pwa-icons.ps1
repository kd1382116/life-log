Add-Type -AssemblyName System.Drawing

$root = Split-Path -Parent $PSScriptRoot
function New-LifeLogIcon([int]$size, [string]$output) {
  $bitmap = [System.Drawing.Bitmap]::new($size, $size)
  $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
  $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $graphics.Clear([System.Drawing.Color]::FromArgb(37, 99, 235))

  $scale = $size / 512.0
  $white = [System.Drawing.Brushes]::White
  $bluePen = [System.Drawing.Pen]::new([System.Drawing.Color]::FromArgb(37, 99, 235), 40 * $scale)
  $bluePen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
  $bluePen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
  $bluePen.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round
  $green = [System.Drawing.Brush]([System.Drawing.SolidBrush]::new([System.Drawing.Color]::FromArgb(34, 197, 94)))

  $graphics.FillEllipse($white, 106 * $scale, 106 * $scale, 300 * $scale, 300 * $scale)
  $graphics.DrawLines($bluePen, [System.Drawing.PointF[]]@(
    [System.Drawing.PointF]::new(175 * $scale, 258 * $scale),
    [System.Drawing.PointF]::new(227 * $scale, 310 * $scale),
    [System.Drawing.PointF]::new(339 * $scale, 191 * $scale)
  ))
  $graphics.FillEllipse($green, 332 * $scale, 92 * $scale, 96 * $scale, 96 * $scale)
  $bitmap.Save($output, [System.Drawing.Imaging.ImageFormat]::Png)
  $bluePen.Dispose(); $green.Dispose(); $graphics.Dispose(); $bitmap.Dispose()
}

New-LifeLogIcon 192 (Join-Path $root 'life-log-icon-192.png')
New-LifeLogIcon 512 (Join-Path $root 'life-log-icon-512.png')
