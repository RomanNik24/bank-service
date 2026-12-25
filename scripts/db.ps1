$ErrorActionPreference='Stop'
$root=(Get-Location).Path
$dir="$root\.local"
$bin=Split-Path (Get-Command psql).Source
if(!(Test-Path "$dir\db\PG_VERSION")){
 New-Item -ItemType Directory -Force $dir | Out-Null
 $pw=[guid]::NewGuid().ToString('N')
 $pw | Set-Content "$dir\pw" -Encoding ascii
 & "$bin\initdb.exe" -D "$dir\db" -U bank --auth=scram-sha-256 "--pwfile=$dir\pw" --locale=C -E UTF8
 if($LASTEXITCODE){throw 'initdb'}
 "DATABASE_URL=postgresql://bank:$pw@127.0.0.1:55439/postgres" | Set-Content "$dir\local.env"
 "LOCAL_OWNER=$([guid]::NewGuid().ToString('N'))" | Add-Content "$dir\local.env"
}
if(!(Test-Path "$dir\db\postmaster.pid")){
 & "$bin\pg_ctl.exe" -D "$dir\db" -o "-h 127.0.0.1 -p 55439" -l "$dir\db.log" start
}
$env:PGPASSWORD=Get-Content "$dir\pw"
foreach($migration in (Get-ChildItem supabase/migrations/*.sql | Sort-Object Name)){
 psql -h 127.0.0.1 -p 55439 -U bank -d postgres -v ON_ERROR_STOP=1 -f $migration.FullName
 if($LASTEXITCODE){throw "Ошибка миграции $migration"}
}
Remove-Item Env:PGPASSWORD
