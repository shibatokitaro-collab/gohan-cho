# レシピ帖のアイコン（クリーム地に若菜グリーンの丸。中に白いフライパンと目玉焼き＝家ごはん）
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
  $cream = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 214, 232, 204))
  $white = [System.Drawing.Brushes]::White
  # 緑の丸
  $g.FillEllipse($green, [single](12 * $u), [single](12 * $u), [single](76 * $u), [single](76 * $u))
  # フライパンを斜めに（柄が右下）
  $g.TranslateTransform([single](50 * $u), [single](50 * $u))
  $g.RotateTransform(-35)
  # 柄
  $hp = New-Object System.Drawing.Drawing2D.GraphicsPath
  $hp.AddArc([single](14 * $u), [single](-3.6 * $u), [single](7.2 * $u), [single](7.2 * $u), 90, 180)
  $hp.AddArc([single](30 * $u), [single](-3.6 * $u), [single](7.2 * $u), [single](7.2 * $u), 270, 180)
  $hp.CloseFigure()
  $g.FillPath($white, $hp)
  # 本体（白いふち＋中はクリーム）
  $g.FillEllipse($white, [single](-27 * $u), [single](-23 * $u), [single](46 * $u), [single](46 * $u))
  $g.FillEllipse($cream, [single](-23 * $u), [single](-19 * $u), [single](38 * $u), [single](38 * $u))
  # 目玉焼き（白身＋はちみつ色の黄身）
  $eg = New-Object System.Drawing.Drawing2D.GraphicsPath
  $pts = @()
  for ($i = 0; $i -lt 10; $i++) {
    $a = $i / 10.0 * 2 * [Math]::PI
    $rr = 13.5 + 2.2 * [Math]::Sin($i * 2.3)
    $pts += New-Object System.Drawing.PointF ([single]((-4 + $rr * [Math]::Cos($a)) * $u)), ([single](($rr * 0.92 * [Math]::Sin($a)) * $u))
  }
  $eg.AddClosedCurve($pts, 0.55)
  $g.FillPath($white, $eg)
  $g.FillEllipse($honey, [single](-10.5 * $u), [single](-6.5 * $u), [single](13 * $u), [single](13 * $u))
  $g.FillEllipse($white, [single](-7.5 * $u), [single](-4 * $u), [single](3.4 * $u), [single](3 * $u))
  $g.ResetTransform()
  $bmp.Save((Join-Path $out "icon-$size.png"), [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose(); $bmp.Dispose()
}