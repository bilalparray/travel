$ErrorActionPreference = 'Stop'
$email = Read-Host 'TukTuk test admin email'
$password = Read-Host 'TukTuk test admin password' -AsSecureString
try {
    $credential = [pscredential]::new($email, $password)
    $login = @($email, $credential.GetNetworkCredential().Password)
    ConvertTo-Json -InputObject $login -Compress | node "$PSScriptRoot/import-kashmir.mjs" @args
    if ($LASTEXITCODE -ne 0) { throw 'Import stopped. Check the message above.' }
} finally {
    $password.Dispose()
    Remove-Variable login, credential -ErrorAction SilentlyContinue
}

