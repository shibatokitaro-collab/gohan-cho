# アイコン画像を作る（クリーム地にコーラルの丸、白い「帖」）
Add-Type -AssemblyName System.Drawing
$out = Join-Path $PSScriptRoot '..\icons'
New-Item -ItemType Directory -Force $out | Out-Null
foreach ($size in 180, 192, 512) {
  $bmp = New-Object System.Drawing.Bitmap $size, $size
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = 'AntiAlias'; $g.TextRenderingHint = 'AntiAliasGridFit'
  $g.Clear([System.Drawing.Color]::FromArgb(255, 255, 248, 236))
  $coral = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 232, 70, 106))
  $honey = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 255, 176, 32))
  $d = $size * 0.62; $x = ($size - $d) / 2
  $g.FillEllipse($coral, $x, $x, $d, $d)
  $s = $size * 0.16
  $g.FillEllipse($honey, $size * 0.66, $size * 0.16, $s, $s)
  $font = New-Object System.Drawing.Font 'Yu Gothic UI', ($size * 0.30), ([System.Drawing.FontStyle]::Bold), ([System.Drawing.GraphicsUnit]::Pixel)
  $fmt = New-Object System.Drawing.StringFormat
  $fmt.Alignment = 'Center'; $fmt.LineAlignment = 'Center'
  $rect = New-Object System.Drawing.RectangleF 0, ($size * 0.02), $size, $size
  $g.DrawString([string][char]0x5E16, $font, [System.Drawing.Brushes]::White, $rect, $fmt)
  $bmp.Save((Join-Path $out "icon-$size.png"), [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose(); $bmp.Dispose()
}
