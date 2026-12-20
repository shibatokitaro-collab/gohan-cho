# レシピ帖のアイコン（クリーム地に若菜グリーンの丸。中に白いどんぶりと湯気）
Add-Type -AssemblyName System.Drawing
$out = Join-Path $PSScriptRoot '..\recipe\icons'
New-Item -ItemType Directory -Force $out | Out-Null
foreach ($size in 180, 192, 512) {
  $u = $size / 100.0
  $bmp = New-Object System.Drawing.Bitmap $size, $size
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = 'AntiAlias'
  $g.Clear([System.Drawing.Color]::FromArgb(255, 251, 247, 236))
  $green = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 47, 125, 71))
  $honey = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 255, 176, 32))
  $white = [System.Drawing.Brushes]::White
  # 緑の丸
  $g.FillEllipse($green, [single](14 * $u), [single](14 * $u), [single](72 * $u), [single](72 * $u))
  # どんぶり（下半分の半円）＋高台
  $bowl = New-Object System.Drawing.Drawing2D.GraphicsPath
  $bowl.AddArc([single](28 * $u), [single](32 * $u), [single](44 * $u), [single](40 * $u), 0, 180)
  $bowl.CloseFigure()
  $g.FillPath($white, $bowl)
  $g.FillRectangle($white, [single](42 * $u), [single](66 * $u), [single](16 * $u), [single](5 * $u))
  # ふちのはちみつ色の線
  $g.FillRectangle($honey, [single](27 * $u), [single](50 * $u), [single](46 * $u), [single](3.2 * $u))
  # 湯気（3本）
  $pen = New-Object System.Drawing.Pen ([System.Drawing.Color]::White), ([single](3.2 * $u))
  $pen.StartCap = 'Round'; $pen.EndCap = 'Round'
  foreach ($x in 40, 50, 60) {
    $g.DrawBezier($pen, [single]($x * $u), [single](45 * $u), [single](($x - 4) * $u), [single](40 * $u), [single](($x + 4) * $u), [single](35 * $u), [single]($x * $u), [single](29 * $u))
  }
  $bmp.Save((Join-Path $out "icon-$size.png"), [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose(); $bmp.Dispose()
}