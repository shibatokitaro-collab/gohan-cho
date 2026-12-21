# おみせ帖のアイコン（レシピ帖とそろえた作り：コーラルの丸の中に白い地図ピン。ピンの中はうすピンクのお皿とフォーク・ナイフ。足もとにはちみつ色の影）
$out = Join-Path $PSScriptRoot '..\icons'
$sizes = @(180, 192, 512)
Add-Type -AssemblyName System.Drawing
function C($a, $r, $g, $b) { [System.Drawing.Color]::FromArgb($a, $r, $g, $b) }
function B($c) { New-Object System.Drawing.SolidBrush $c }
$coral = B (C 255 232 70 106); $pink = B (C 255 253 222 229); $honey = B (C 255 255 176 32)
$white = [System.Drawing.Brushes]::White; $shadow = B (C 60 120 20 40)

# ピン（丸＋とがった先）
function PinPath($cx, $cy, $r, $tipY, $u) {
  $p = New-Object System.Drawing.Drawing2D.GraphicsPath
  $p.AddArc([single](($cx - $r) * $u), [single](($cy - $r) * $u), [single](2 * $r * $u), [single](2 * $r * $u), 140, 260)
  $p.AddLine([single](($cx + $r * 0.766) * $u), [single](($cy + $r * 0.643) * $u), [single]($cx * $u), [single]($tipY * $u))
  $p.CloseFigure(); $p
}
# 太めのフォークとナイフ（中心 cx,cy、高さ h）
function Cutlery($g, $brush, $cx, $cy, $h, $u) {
  $s = $h / 30.0
  $x0 = $cx - 7.5 * $s; $top = $cy - 15 * $s
  # フォーク：歯3本＋つけ根＋柄
  foreach ($dx in -3.4, 0, 3.4) { $g.FillRectangle($brush, [single](($x0 + $dx - 1.1 * $s) * $u), [single]($top * $u), [single](2.2 * $s * $u), [single](8 * $s * $u)) }
  foreach ($dx in -3.4, 0, 3.4) { $g.FillEllipse($brush, [single](($x0 + $dx - 1.1 * $s) * $u), [single](($top - 1.1 * $s) * $u), [single](2.2 * $s * $u), [single](2.2 * $s * $u)) }
  $n = New-Object System.Drawing.Drawing2D.GraphicsPath
  $n.AddArc([single](($x0 - 4.5 * $s) * $u), [single](($top + 3 * $s) * $u), [single](9 * $s * $u), [single](9 * $s * $u), 0, 180); $n.CloseFigure()
  $g.FillPath($brush, $n)
  $g.FillRectangle($brush, [single](($x0 - 1.7 * $s) * $u), [single](($top + 7 * $s) * $u), [single](3.4 * $s * $u), [single](21 * $s * $u))
  $g.FillEllipse($brush, [single](($x0 - 1.7 * $s) * $u), [single](($top + 26.3 * $s) * $u), [single](3.4 * $s * $u), [single](3.4 * $s * $u))
  # ナイフ
  $x1 = $cx + 7.5 * $s
  $k = New-Object System.Drawing.Drawing2D.GraphicsPath
  $k.AddBezier([single](($x1 - 3.2 * $s) * $u), [single](($top + 15 * $s) * $u), [single](($x1 - 3.2 * $s) * $u), [single](($top + 5 * $s) * $u), [single](($x1 - 1 * $s) * $u), [single](($top - 0.5 * $s) * $u), [single](($x1 + 2.2 * $s) * $u), [single](($top - 1 * $s) * $u))
  $k.AddLine([single](($x1 + 2.2 * $s) * $u), [single](($top - 1 * $s) * $u), [single](($x1 + 2.2 * $s) * $u), [single](($top + 15 * $s) * $u)); $k.CloseFigure()
  $g.FillPath($brush, $k)
  $g.FillRectangle($brush, [single](($x1 - 1.7 * $s) * $u), [single](($top + 14 * $s) * $u), [single](3.9 * $s * $u), [single](14 * $s * $u))
  $g.FillEllipse($brush, [single](($x1 - 1.7 * $s) * $u), [single](($top + 26.2 * $s) * $u), [single](3.9 * $s * $u), [single](3.6 * $s * $u))
}

foreach ($size in $sizes) {
  $u = $size / 100.0
  $bmp = New-Object System.Drawing.Bitmap $size, $size
  $g = [System.Drawing.Graphics]::FromImage($bmp); $g.SmoothingMode = 'AntiAlias'
  $g.Clear((C 255 255 248 236))
  $g.FillEllipse($coral, [single](12 * $u), [single](12 * $u), [single](76 * $u), [single](76 * $u))
  $g.FillEllipse($honey, [single](41 * $u), [single](71 * $u), [single](18 * $u), [single](6 * $u))
  $g.FillPath($white, (PinPath 50 41 21 74 $u))
  $g.FillEllipse($pink, [single](33 * $u), [single](24 * $u), [single](34 * $u), [single](34 * $u))
  Cutlery $g $coral 50 41 25 $u
  $bmp.Save((Join-Path $out "icon-$size.png"), [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose(); $bmp.Dispose()
}