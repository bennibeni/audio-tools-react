$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
try {
    $shell = New-Object -ComObject Shell.Application
    $phone = @($shell.Namespace(17).Items()) | Where-Object Name -eq 'REDMI Note 15 Pro 5G' | Select-Object -First 1
    if (-not $phone) { @{error = 'PHONE_NOT_FOUND'} | ConvertTo-Json -Compress; exit }
    $storage = @($phone.GetFolder.Items()) | Where-Object Name -eq 'Memoria condivisa interna' | Select-Object -First 1
    if (-not $storage) { @{error = 'STORAGE_NOT_FOUND'} | ConvertTo-Json -Compress; exit }
    $music = @($storage.GetFolder.Items()) | Where-Object Name -eq 'Music' | Select-Object -First 1
    if (-not $music) { @{error = 'MUSIC_NOT_FOUND'} | ConvertTo-Json -Compress; exit }
    $folders = @($music.GetFolder.Items() | Where-Object IsFolder | ForEach-Object { $_.Name })
    @{folders = $folders} | ConvertTo-Json -Compress
} catch {
    @{error = 'READ_FAILED'} | ConvertTo-Json -Compress
}
