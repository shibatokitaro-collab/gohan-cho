# アイコン画像を作る（クリーム地にコーラルの地図ピン。中にナイフとフォーク＝外食のお店）
Add-Type -AssemblyName System.Drawing
$out = Join-Path $PSScriptRoot '..\icons'
New-Item -ItemType Directory -Force $out | Out-Null
foreach ($size in 180, 192, 512) {
  $u = $size / 100.0   # 100 マスの方眼で描く
  $bmp = New-Object System.Drawing.Bitmap $size, $size
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = 'AntiAlias'
  $g.Clear([System.Drawing.Color]::FromArgb(255, 255, 248, 236))
  $coral = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 232, 70, 106))
  $honey = [System.Drawing.Color]::FromArgb(255, 255, 176, 32)

  # 地図のピン（丸＋下にとがった先）
  $cx = 50 * $u; $cy = 42 * $u; $r = 30 * $u
  $pin = New-Object System.Drawing.Drawing2D.GraphicsPath
  $pin.AddArc([single]($cx - $r), [single]($cy - $r), [single](2 * $r), [single](2 * $r), 140, 260)
  $pin.AddLine([single]($cx + $r * 0.766), [single]($cy + $r * 0.643), [single]$cx, [single](90 * $u))
  $pin.CloseFigure()
  $g.FillPath($coral, $pin)

  # 中の白い丸
  $wr = 23.5 * $u
  $g.FillEllipse([System.Drawing.Brushes]::White, [single]($cx - $wr), [single]($cy - $wr), [single](2 * $wr), [single](2 * $wr))

  # フォーク（左）：3本の歯＋つけ根＋柄（少し右へ寄せる）
  $g.TranslateTransform([single](2.5 * $u), 0)
  $pen = New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(255, 232, 70, 106)), ([single](2.6 * $u))
  $pen.StartCap = 'Round'; $pen.EndCap = 'Round'
  foreach ($x in 37.5, 41.5, 45.5) { $g.DrawLine($pen, [single]($x * $u), [single](27 * $u), [single]($x * $u), [single](35 * $u)) }
  $neck = New-Object System.Drawing.Drawing2D.GraphicsPath
  $neck.AddArc([single](36.2 * $u), [single](30 * $u), [single](10.6 * $u), [single](10 * $u), 0, 180)
  $neck.CloseFigure()
  $g.FillPath($coral, $neck)
  $g.FillRectangle($coral, [single](39.8 * $u), [single](38 * $u), [single](3.4 * $u), [single](19.5 * $u))
  $g.FillEllipse($coral, [single](39.8 * $u), [single](55.8 * $u), [single](3.4 * $u), [single](3.4 * $u))

  $g.ResetTransform()

  # ナイフ（右）：丸い刃＋柄（少し左へ寄せる）
  $g.TranslateTransform([single](-2.5 * $u), 0)
  $knife = New-Object System.Drawing.Drawing2D.GraphicsPath
  $knife.AddBezier([single](55.5 * $u), [single](42 * $u), [single](55.5 * $u), [single](33 * $u), [single](57.5 * $u), [single](27 * $u), [single](62.5 * $u), [single](25 * $u))
  $knife.AddLine([single](62.5 * $u), [single](25 * $u), [single](62.5 * $u), [single](42 * $u))
  $knife.CloseFigure()
  $g.FillPath($coral, $knife)
  $g.FillRectangle($coral, [single](58.6 * $u), [single](41 * $u), [single](3.9 * $u), [single](16.5 * $u))
  $g.FillEllipse($coral, [single](58.6 * $u), [single](55.6 * $u), [single](3.9 * $u), [single](3.6 * $u))

  $g.ResetTransform()
  $bmp.Save((Join-Path $out "icon-$size.png"), [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose(); $bmp.Dispose()
}
