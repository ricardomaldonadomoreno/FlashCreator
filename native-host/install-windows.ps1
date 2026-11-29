param(
  [string]$ExtensionId,
  [string]$HostExecutable = (Join-Path $PSScriptRoot 'dist\flashcreator-agent.exe'),
  [switch]$Uninstall
)

$hostName = 'com.flashcreator.agent'
$installDirectory = Join-Path $env:LOCALAPPDATA 'FlashCreator\NativeHost'
$manifestDirectory = Join-Path $env:LOCALAPPDATA 'FlashCreator\NativeMessagingHosts'
$manifestPath = Join-Path $manifestDirectory ($hostName + '.json')
$registryPath = 'HKCU:\Software\Google\Chrome\NativeMessagingHosts\' + $hostName

if ($Uninstall) {
  Remove-Item -Path $registryPath -Recurse -Force -ErrorAction SilentlyContinue
  Remove-Item -LiteralPath $manifestPath -Force -ErrorAction SilentlyContinue
  Remove-Item -Path $installDirectory -Recurse -Force -ErrorAction SilentlyContinue
  $agentDataDirectory = Join-Path $env:LOCALAPPDATA 'FlashCreator\agent'
  Remove-Item -LiteralPath $agentDataDirectory -Recurse -Force -ErrorAction SilentlyContinue
  Write-Output 'Se desinstaló el host local de Flash Creator y se eliminó su clave guardada.'
  exit 0
}

if ($ExtensionId -notmatch '^[a-p]{32}$') {
  throw 'Indica el ID de 32 caracteres de la extensión cargada en Chrome con -ExtensionId.'
}
if (-not (Test-Path -LiteralPath $HostExecutable -PathType Leaf)) {
  throw "No se encontró el ejecutable $HostExecutable. Compílalo primero con pnpm --dir native-host build:win."
}

New-Item -ItemType Directory -Path $installDirectory -Force | Out-Null
New-Item -ItemType Directory -Path $manifestDirectory -Force | Out-Null
$installedExecutable = Join-Path $installDirectory 'flashcreator-agent.exe'
Copy-Item -LiteralPath $HostExecutable -Destination $installedExecutable -Force

$manifest = @{
  name = $hostName
  description = 'Host local de Flash Creator para configuración privada del agente de IA.'
  path = $installedExecutable
  type = 'stdio'
  allowed_origins = @("chrome-extension://$ExtensionId/")
} | ConvertTo-Json -Depth 4 -Compress
$utf8WithoutBom = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText($manifestPath, $manifest, $utf8WithoutBom)

New-Item -Path $registryPath -Force | Out-Null
Set-Item -Path $registryPath -Value $manifestPath
Write-Output "Host local instalado para la extensión $ExtensionId."
Write-Output 'Cierra y vuelve a abrir Chrome para que detecte el nuevo host.'
