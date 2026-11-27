# Exports the Alumin-Packer database (sto.mxs, an encrypted Access file) to JSON.
# Then run: node scripts/alumin-packer/build-catalog.mjs <json>
# Needs the Microsoft Access Database Engine (ACE OLEDB 12 or 16).
#
# Usage:
#   powershell -File scripts/alumin-packer/export-sto.ps1 -Source "C:\...\Alumin-Packer\sto.mxs" -Out packer.json
param(
  [Parameter(Mandatory = $true)][string]$Source,
  [Parameter(Mandatory = $true)][string]$Out,
  [string]$Password = "test"
)

$ErrorActionPreference = "Stop"
# Work on a copy so the running Alumin-Packer keeps its lock file and data untouched.
$tmp = Join-Path ([IO.Path]::GetTempPath()) ("sto-" + [Guid]::NewGuid().ToString("N") + ".accdb")
Copy-Item -LiteralPath $Source -Destination $tmp

$provider = "Microsoft.ACE.OLEDB.16.0"
$names = (New-Object System.Data.OleDb.OleDbEnumerator).GetElements() | ForEach-Object { $_.SOURCES_NAME }
if ($names -notcontains $provider) { $provider = "Microsoft.ACE.OLEDB.12.0" }

$cn = New-Object System.Data.OleDb.OleDbConnection("Provider=$provider;Data Source=$tmp;Jet OLEDB:Database Password=$Password;Mode=Read")
$cn.Open()
function Get-Rows([string]$sql) {
  $cmd = $cn.CreateCommand(); $cmd.CommandText = $sql
  $da = New-Object System.Data.OleDb.OleDbDataAdapter($cmd)
  $dt = New-Object System.Data.DataTable; [void]$da.Fill($dt)
  $list = @()
  foreach ($r in $dt.Rows) {
    $o = [ordered]@{}
    foreach ($c in $dt.Columns) { $v = $r[$c.ColumnName]; if ($v -is [DBNull]) { $v = $null }; $o[$c.ColumnName] = $v }
    $list += [pscustomobject]$o
  }
  , $list
}

$tables = [ordered]@{
  sedra        = Get-Rows "SELECT OID,Name,Price,GCRecord FROM Sedra"
  manufacturer = Get-Rows "SELECT OID,Name,PricePerKg,GCRecord FROM Manufacturer"
  makat        = Get-Rows "SELECT OID,sedra,Name,Profile,WeightPerMeter,Manufacturer,GCRecord FROM Makat"
  window       = Get-Rows "SELECT OID,sedra,Name,Notes,Cost,GCRecord FROM [Window]"
  part         = Get-Rows "SELECT OID,[window],makat,Name,Equation,Quantity,GCRecord FROM WindowPart"
  glass        = Get-Rows "SELECT OID,[window],Name,Bar,Color,EquationWidth,EquationHeight,Quantity,GCRecord FROM Glass"
  extra        = Get-Rows "SELECT OID,sedra,Name,Profile,Manufacturer,Price,GCRecord FROM Extra"
}
$cn.Close()
Remove-Item -LiteralPath $tmp -Force
$tables | ConvertTo-Json -Depth 4 | Out-File -Encoding utf8 $Out
Write-Host "Wrote $Out"
