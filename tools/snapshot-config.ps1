param(
  [Parameter(Mandatory = $true)][string]$Url,
  [string]$Repo = (Split-Path $PSScriptRoot -Parent)
)

$ErrorActionPreference = 'Stop'

$json = Invoke-RestMethod -Uri $Url -TimeoutSec 60
if ($json.schema -ne 1) { throw "Unexpected schema: $($json.schema)" }
if ($null -eq $json.fields -or $json.fields -isnot [pscustomobject]) { throw 'The feed has no fields object.' }

$json | Add-Member -NotePropertyName updated -NotePropertyValue (Get-Date -Format 'yyyy-MM-dd') -Force
$json | Add-Member -NotePropertyName note -NotePropertyValue 'Localens field-position overrides. Empty = use the positions built into the extension.' -Force

$out = Join-Path $Repo 'site\localens-config.json'
$json | ConvertTo-Json -Depth 20 | Set-Content -LiteralPath $out -Encoding UTF8
Write-Output "Wrote $out"
Write-Output "Fields: $($json.fields.PSObject.Properties.Name.Count)"
Write-Output "Upload it to https://orrnobmahmudseo.com/localens-config.json"
