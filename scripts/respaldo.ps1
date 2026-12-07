# Respaldo automatico de la base del taller (ver README, seccion "Respaldos").
#
# Uso:
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts\respaldo.ps1
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts\respaldo.ps1 -CopiaExtra "E:\Respaldos taller"
#
# Deja un archivo backups\auto\taller_pagos_AAAA-MM-DD_HHMM.dump (formato de pg_restore,
# comprimido), comprueba que se puede leer, borra los de mas de $Dias dias y anota todo
# en backups\auto\respaldo.log. Si se da -CopiaExtra (un USB o la carpeta de Google Drive),
# deja ahi una copia del mismo archivo.
#
# Nota: el archivo esta en ASCII a proposito (PowerShell 5.1 lee los .ps1 sin BOM como ANSI).

param(
  [string]$CopiaExtra = '',
  [ValidateRange(1, 3650)][int]$Dias = 30
)

$ErrorActionPreference = 'Continue'
$contenedor = 'taller-postgres'
$raiz = Split-Path -Parent $PSScriptRoot
$carpeta = Join-Path $raiz 'backups\auto'
New-Item -ItemType Directory -Force -Path $carpeta | Out-Null
$log = Join-Path $carpeta 'respaldo.log'

function Write-Registro([string]$mensaje) {
  $linea = '{0}  {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $mensaje
  Add-Content -Path $log -Value $linea -Encoding UTF8
  Write-Output $linea
}

function Remove-Viejos([string]$donde) {
  $limite = (Get-Date).AddDays(-$Dias)
  Get-ChildItem -Path $donde -Filter 'taller_pagos_*.dump' -File |
    Where-Object { $_.LastWriteTime -lt $limite } |
    ForEach-Object { Remove-Item -LiteralPath $_.FullName -Force; Write-Registro "Borrado por viejo: $($_.Name)" }
}

try {
  # Si la PC recien prendio, Docker Desktop puede tardar: esperar hasta 5 minutos.
  $listo = $false
  for ($i = 0; $i -lt 30; $i++) {
    $estado = & docker inspect -f '{{.State.Health.Status}}' $contenedor 2>$null
    if ($LASTEXITCODE -eq 0 -and "$estado".Trim() -eq 'healthy') { $listo = $true; break }
    Start-Sleep -Seconds 10
  }
  if (-not $listo) { throw "La base ($contenedor) no esta corriendo. Abri Docker Desktop y volve a correr el respaldo." }

  $nombre = 'taller_pagos_{0}.dump' -f (Get-Date -Format 'yyyy-MM-dd_HHmm')
  $destino = Join-Path $carpeta $nombre
  $tmp = '/tmp/respaldo_auto.dump'

  & docker exec $contenedor pg_dump -U taller -Fc -f $tmp taller_pagos
  if ($LASTEXITCODE -ne 0) { throw 'pg_dump fallo.' }

  # Comprobar que el respaldo se puede leer antes de darlo por bueno.
  & docker exec $contenedor pg_restore -l $tmp | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'El respaldo salio danado (pg_restore no lo puede leer).' }

  & docker cp "${contenedor}:$tmp" $destino | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'No se pudo copiar el respaldo fuera del contenedor.' }
  & docker exec $contenedor rm -f $tmp | Out-Null

  $tam = (Get-Item -LiteralPath $destino).Length
  if ($tam -lt 10KB) { throw "El respaldo es demasiado chico ($tam bytes)." }
  Write-Registro ('OK {0} ({1:N1} MB)' -f $nombre, ($tam / 1MB))

  if ($CopiaExtra -ne '') {
    if (Test-Path -LiteralPath $CopiaExtra) {
      Copy-Item -LiteralPath $destino -Destination $CopiaExtra -Force
      Write-Registro "Copia extra en $CopiaExtra"
      Remove-Viejos $CopiaExtra
    } else {
      Write-Registro "AVISO: no se encontro $CopiaExtra (USB desconectado?). Solo quedo la copia local."
    }
  }

  Remove-Viejos $carpeta
  exit 0
} catch {
  Write-Registro "ERROR: $($_.Exception.Message)"
  exit 1
}
