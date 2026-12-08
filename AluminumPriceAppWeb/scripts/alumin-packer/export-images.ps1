# Exports the profile drawings stored in Alumin-Packer (sto.mxs: Makat.Image per makat, Extra.Image per
# accessory) to image files named by catalog number, plus an index.json { makat: "file.png" }.
# The images are saved in whatever format the database holds (PNG / JPEG / GIF / BMP — BMP is converted to PNG).
#
# Usage:
#   powershell -File scripts/alumin-packer/export-images.ps1 -Source "C:\...\Alumin-Packer\sto.mxs" -Out public/profiles
param(
  [Parameter(Mandatory = $true)][string]$Source,
  [Parameter(Mandatory = $true)][string]$Out,
  [string]$Password = "test"
)

$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing
$tmp = Join-Path ([IO.Path]::GetTempPath()) ("sto-" + [Guid]::NewGuid().ToString("N") + ".accdb")
Copy-Item -LiteralPath $Source -Destination $tmp
$provider = "Microsoft.ACE.OLEDB.16.0"
$names = (New-Object System.Data.OleDb.OleDbEnumerator).GetElements() | ForEach-Object { $_.SOURCES_NAME }
if ($names -notcontains $provider) { $provider = "Microsoft.ACE.OLEDB.12.0" }
$cn = New-Object System.Data.OleDb.OleDbConnection("Provider=$provider;Data Source=$tmp;Jet OLEDB:Database Password=$Password;Mode=Read")
$cn.Open()
New-Item -ItemType Directory -Force -Path $Out | Out-Null

function Get-Kind([byte[]]$b) {
  if ($b.Length -gt 8 -and $b[0] -eq 0x89 -and $b[1] -eq 0x50) { return "png" }
  if ($b.Length -gt 3 -and $b[0] -eq 0xFF -and $b[1] -eq 0xD8) { return "jpg" }
  if ($b.Length -gt 3 -and $b[0] -eq 0x47 -and $b[1] -eq 0x49) { return "gif" }
  if ($b.Length -gt 2 -and $b[0] -eq 0x42 -and $b[1] -eq 0x4D) { return "bmp" }
  return $null
}

# Image bytes, also when wrapped in an OLE header: find the first known image signature.
function Get-ImageBytes([byte[]]$b) {
  if (Get-Kind $b) { return $b }
  for ($i = 0; $i -lt [Math]::Min($b.Length - 4, 4096); $i++) {
    $slice = $b[$i..($b.Length - 1)]
    if ((Get-Kind $slice) -in "png", "jpg", "gif", "bmp") { return [byte[]]$slice }
  }
  return $null
}

$index = [ordered]@{}
$stats = @{ saved = 0; empty = 0; unknown = 0 }
foreach ($table in "Makat", "Extra") {
  $cmd = $cn.CreateCommand(); $cmd.CommandText = "SELECT Name, Image FROM [$table] WHERE GCRecord IS NULL"
  $r = $cmd.ExecuteReader()
  while ($r.Read()) {
    $makat = [string]$r["Name"]
    if (-not $makat.Trim() -or $r["Image"] -is [DBNull]) { $stats.empty++; continue }
    $bytes = Get-ImageBytes ([byte[]]$r["Image"])
    if (-not $bytes) { $stats.unknown++; continue }
    $kind = Get-Kind $bytes
    $safe = ($makat.Trim() -replace '[\\/:*?"<>|\s]', '_')
    if ($index.Contains($makat.Trim())) { continue }
    if ($kind -eq "bmp") {
      $ms = New-Object IO.MemoryStream(, $bytes)
      $img = [Drawing.Image]::FromStream($ms)
      $file = "$safe.png"
      $img.Save((Join-Path $Out $file), [Drawing.Imaging.ImageFormat]::Png)
      $img.Dispose()
    } else {
      $file = "$safe.$kind"
      [IO.File]::WriteAllBytes((Join-Path $Out $file), $bytes)
    }
    $index[$makat.Trim()] = $file
    $stats.saved++
  }
  $r.Close()
}
$cn.Close()
Remove-Item $tmp
$index | ConvertTo-Json | Set-Content -Encoding UTF8 (Join-Path $Out "index.json")
"saved=$($stats.saved) empty=$($stats.empty) unknown=$($stats.unknown)"
