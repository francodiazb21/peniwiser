# Manejador del enlace peniwiser: (lo registra instalar.cmd). Lo lanzan otras apps, p. ej. Cerebro:
#   peniwiser:abrir?nota=<id>&titulo=<nombre>&de=cerebro&ref=<tarjeta>&reft=<titulo>&ruta=<planificador.html>&proy=<proyecto>
# Arranca el servidor de Peniwiser si no esta en marcha y entrega la peticion a la ventana abierta (/__peniwiser/abrir);
# si no hay ninguna ventana, abre una nueva con la peticion en la direccion (#abrir?...). La nota se abre, o se crea si no
# existe. Cualquier pagina web podria invocar el enlace: solo se acepta "abrir?" con texto de URL sin espacios ni comillas,
# y la app valida cada campo. Nunca ejecuta nada de la peticion.
$m = [regex]::Match([string]$args[0], '^peniwiser:/*(abrir\?[^\s"<>]{1,4000})/?\z', 'IgnoreCase')
if (-not $m.Success) { exit 1 }
$req = $m.Groups[1].Value
$dir = Split-Path $PSScriptRoot
$base = 'http://127.0.0.1:5317'

function Test-Servidor {
  try { return (Invoke-WebRequest "$base/__peniwiser" -UseBasicParsing -TimeoutSec 2).StatusCode -eq 200 } catch { return $false }
}
# como Peniwiser.vbs: node serve.js sale solo si ya corre esta misma version, y sustituye a una anterior
# en la version publicada (ZIP), el node.exe que trae Peniwiser.exe en runtime\; si no, el instalado
$node = Join-Path (Split-Path $dir) 'runtime\node.exe'
if (-not (Test-Path $node)) { $node = 'node' }
Start-Process -FilePath $node -ArgumentList "`"$dir\serve.js`"" -WorkingDirectory $dir -WindowStyle Hidden
Start-Sleep -Milliseconds 300
for ($i = 0; $i -lt 20 -and -not (Test-Servidor); $i++) { Start-Sleep -Milliseconds 250 }

$n = 0
try {
  $r = Invoke-WebRequest "$base/__peniwiser/abrir" -Method Post -Body $req -Headers @{ 'X-Peniwiser' = '1' } -UseBasicParsing -TimeoutSec 3
  $n = [int]$r.Content
} catch { $n = 0 }
if ($n -gt 0) {
  # la ventana ya abrio la nota: traerla al frente (su titulo termina en "Peniwiser")
  [void](New-Object -ComObject WScript.Shell).AppActivate('Peniwiser')
  exit 0
}
Start-Process -FilePath 'msedge.exe' -ArgumentList "--app=$base/#$req"
