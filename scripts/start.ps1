$ErrorActionPreference='Stop'
Set-Location (Split-Path $PSScriptRoot)
if(Get-NetTCPConnection -State Listen -LocalPort 58200,58201 -ErrorAction SilentlyContinue){throw 'Порты Bank Service уже заняты'}
./scripts/db.ps1
if($LASTEXITCODE){throw 'Ошибка базы'}
uv run --project backend python scripts/seed.py
if($LASTEXITCODE){throw 'Ошибка наполнения'}
$api=Start-Process -WindowStyle Hidden -FilePath 'backend\.venv\Scripts\python.exe' -ArgumentList '-m uvicorn app.main:app --app-dir backend --port 58200 --no-access-log' -PassThru -RedirectStandardError .local/api.log
$web=Start-Process -WindowStyle Hidden -FilePath 'node' -WorkingDirectory frontend -ArgumentList 'node_modules/vite/bin/vite.js --host 127.0.0.1 --port 58201 --strictPort' -PassThru -RedirectStandardError "$PWD\.local\web.log"
$api.Id,$web.Id | Set-Content .local/pids
for($i=0;$i -lt 25;$i++){
 try{
  $catalog=Invoke-RestMethod http://127.0.0.1:58201/api/v1/catalog -TimeoutSec 3
  if($catalog.directions.Count -eq 5){Write-Output 'http://127.0.0.1:58201';return}
 }catch{}
 Start-Sleep -Milliseconds 500
}
throw 'Проверьте .local/api.log и .local/web.log'
