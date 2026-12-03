[CmdletBinding()]
param(
    [string]$CcrExe
)

$ErrorActionPreference = 'Stop'
if ($env:OS -ne 'Windows_NT') {
    throw 'This entry point requires Windows.'
}
$osArchitecture = (Get-CimInstance Win32_OperatingSystem).OSArchitecture
$cpu = Get-CimInstance Win32_Processor | Select-Object -First 1
if ($osArchitecture -notmatch '64' -or $cpu.Architecture -ne 9) {
    throw 'This package supports Windows x64.'
}

function Find-Ccr {
    $known = @(
        (Join-Path $env:LOCALAPPDATA 'Programs\Claude Code Router\Claude Code Router.exe')
        (Join-Path $env:LOCALAPPDATA 'Programs\claude-code-router\Claude Code Router.exe')
        (Join-Path $env:ProgramFiles 'Claude Code Router\Claude Code Router.exe')
    )
    $installed = Get-ItemProperty -Path @(
        'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*'
        'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*'
    ) -ErrorAction SilentlyContinue | Where-Object {
        $_.DisplayName -like 'Claude Code Router*' -and $_.InstallLocation
    }
    $known += @($installed | ForEach-Object { Join-Path $_.InstallLocation 'Claude Code Router.exe' })
    $known | Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } | Select-Object -First 1
}

function Assert-GatewayStopped {
    $occupied = Get-NetTCPConnection -LocalPort 3456 -State Listen -ErrorAction SilentlyContinue
    if ($occupied -or (Get-Process -Name 'Claude Code Router' -ErrorAction SilentlyContinue)) {
        throw 'Quit Claude Code Router and any gateway on port 3456, then rerun.'
    }
}

function Invoke-Configure([string]$Executable) {
    $script = Join-Path $PSScriptRoot 'configure.cjs'
    $start = New-Object System.Diagnostics.ProcessStartInfo
    $start.FileName = $Executable
    $start.Arguments = '"{0}" "{1}"' -f $script, $Executable
    $start.UseShellExecute = $false
    $start.CreateNoWindow = $true
    $start.RedirectStandardInput = $true
    $start.RedirectStandardOutput = $true
    $start.RedirectStandardError = $true
    $start.EnvironmentVariables['ELECTRON_RUN_AS_NODE'] = '1'

    $key = Read-Host 'Enter your Cirrascale Cosmo API key' -AsSecureString
    $process = [System.Diagnostics.Process]::Start($start)
    try {
        $outTask = $process.StandardOutput.ReadToEndAsync()
        $errTask = $process.StandardError.ReadToEndAsync()
        $buffer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($key)
        try {
            $process.StandardInput.WriteLine([Runtime.InteropServices.Marshal]::PtrToStringBSTR($buffer))
        } finally {
            [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($buffer)
            $key.Dispose()
            $process.StandardInput.Close()
        }
        $process.WaitForExit()
        if ($outTask.Result.Trim()) { Write-Host $outTask.Result.Trim() }
        if ($process.ExitCode -ne 0) {
            if ($errTask.Result.Trim()) { Write-Host $errTask.Result.Trim() }
            throw 'CCR setup did not pass verification.'
        }
    } finally {
        $process.Dispose()
    }
}

Assert-GatewayStopped
Write-Host 'Install Claude Desktop from https://claude.com/download before continuing.'
$confirmed = Read-Host 'Is Claude Desktop installed and fully quit? Type Y to continue'
if ($confirmed -notmatch '^[Yy]$') { throw 'Install and quit Claude Desktop, then rerun this installer.' }

if (-not $CcrExe) {
    $CcrExe = Find-Ccr
    if (-not $CcrExe) {
        $installer = Join-Path ([IO.Path]::GetTempPath()) ('ccr-3.1.6-' + [guid]::NewGuid().ToString('N') + '.exe')
        try {
            Write-Host 'Downloading CCR 3.1.6 from its official release...'
            Invoke-WebRequest -UseBasicParsing -Uri 'https://github.com/musistudio/claude-code-router/releases/download/v3.1.6/Claude-Code-Router_3.1.6.exe' -OutFile $installer
            $expected = 'cecccf5aed03b56d864f8a6222f1043aeb9a288dcfaa1ce4d564ee9c69a9d33a'
            if ((Get-FileHash -LiteralPath $installer -Algorithm SHA256).Hash -ne $expected) {
                throw 'CCR download did not match the official SHA-256. No installer was run.'
            }
            Write-Host 'Follow the CCR installer prompts. Leave CCR closed when it finishes.'
            $setup = Start-Process -FilePath $installer -Wait -PassThru
            if ($setup.ExitCode -ne 0) { throw "CCR installer exited with code $($setup.ExitCode)." }
        } finally {
            if (Test-Path -LiteralPath $installer -PathType Leaf) { Remove-Item -LiteralPath $installer }
        }
        $CcrExe = Find-Ccr
    }
}

if (-not $CcrExe) { throw 'CCR could not be located. Run the script again with -CcrExe and the full path to Claude Code Router.exe.' }
$CcrExe = (Resolve-Path -LiteralPath $CcrExe).Path
$package = Join-Path (Split-Path -Parent $CcrExe) 'resources\app.asar'
if (-not (Test-Path -LiteralPath $package -PathType Leaf)) { throw 'Select the installed Claude Code Router executable.' }
if ((Get-Item -LiteralPath $CcrExe).VersionInfo.ProductVersion -notmatch '^3\.1\.6(?:\.0)?$') {
    throw 'This installer requires CCR 3.1.6. Install that release and rerun.'
}

Assert-GatewayStopped
Write-Host 'The installer will send two short test prompts.'
Invoke-Configure $CcrExe
Start-Process -FilePath $CcrExe
Write-Host 'In CCR, open Agent Profiles and click Start App on Claude Cosmo. In a new Code session, /context should show 1M.'
