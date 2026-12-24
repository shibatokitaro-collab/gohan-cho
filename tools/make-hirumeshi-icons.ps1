# 丸の内昼めし帖のアイコン（シリーズの作り：ネイビーの丸、白いお皿を時計に見立てて、針は昼の12時すぎ）
$out = Join-Path $PSScriptRoot '..\hirumeshi\icons'
Add-Type -AssemblyName System.Drawing
foreach ($size in 180, 192, 512) {
  $u = $size / 100.0
  $bmp = New-Object System.Drawing.Bitmap $size, $size
  $g = [System.Drawing.Graphics]::FromImage($bmp); $g.SmoothingMode = 'AntiAlias'
  $g.Clear([System.Drawing.Color]::FromArgb(255, 251, 247, 236))
  $navyC = [System.Drawing.Color]::FromArgb(255, 31, 58, 110); $honeyC = [System.Drawing.Color]::FromArgb(255, 255, 176, 32)
  $navy = New-Object System.Drawing.SolidBrush $navyC; $soft = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 227, 234, 246))
  $g.FillEllipse($navy, [single](12 * $u), [single](12 * $u), [single](76 * $u), [single](76 * $u))
  $g.FillEllipse([System.Drawing.Brushes]::White, [single](23 * $u), [single](23 * $u), [single](54 * $u), [single](54 * $u))
  $g.FillEllipse($soft, [single](30 * $u), [single](30 * $u), [single](40 * $u), [single](40 * $u))
  $p = New-Object System.Drawing.Pen $navyC, ([single](5 * $u)); $p.StartCap = 'Round'; $p.EndCap = 'Round'
  $q = New-Object System.Drawing.Pen $honeyC, ([single](5 * $u)); $q.StartCap = 'Round'; $q.EndCap = 'Round'
  $g.DrawLine($q, [single](50 * $u), [single](50 * $u), [single](63 * $u), [single](50 * $u))
  $g.DrawLine($p, [single](50 * $u), [single](50 * $u), [single](50 * $u), [single](32 * $u))
  $g.FillEllipse($navy, [single](46 * $u), [single](46 * $u), [single](8 * $u), [single](8 * $u))
  $bmp.Save((Join-Path $out "icon-$size.png"), [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose(); $bmp.Dispose()
}