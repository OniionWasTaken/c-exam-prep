<#
    Exam Prep - zero-install local backend.

    This is the same API as app.py (the Flask version), written in PowerShell so
    that it runs on a stock Windows machine with nothing installed except gcc.

        powershell -ExecutionPolicy Bypass -File server.ps1

    Then open http://127.0.0.1:5000

    It listens on the loopback address only, so nothing outside this computer
    can reach it.  It does compile and run C code that the page sends it, which
    is the whole point - do not expose this port to a network.
#>

[CmdletBinding()]
param(
    [int]$Port = 5000,
    [string]$Gcc = "",
    [switch]$NoBrowser
)

$ErrorActionPreference = "Stop"

# A child process's stdin pipe is created with Console.InputEncoding, and that
# is often UTF-8 WITH a byte-order mark.  Merely touching Process.StandardInput
# then pushes EF BB BF down the pipe before any of our data, and the student's
# first scanf fails on it.  Switching to a BOM-less UTF-8 removes the preamble.
try { [Console]::InputEncoding = New-Object System.Text.UTF8Encoding $false } catch { }

$BaseDir     = Split-Path -Parent $MyInvocation.MyCommand.Path
$SectionsDir = Join-Path $BaseDir "sections"
$PagesDir    = Join-Path $BaseDir "pages"
$StaticDir   = Join-Path $BaseDir "static"

$CompileTimeoutMs = 20000
$RunTimeoutMs     = 5000
$MaxOutputChars   = 20000
$MaxCodeChars     = 100000
$CFlags           = @("-Wall", "-Wextra", "-std=c11")


# ---------------------------------------------------------------------------
# Finding gcc
# ---------------------------------------------------------------------------

function Find-ExamGcc {
    param([string]$Preferred)

    if ($Preferred -and (Test-Path -LiteralPath $Preferred)) { return $Preferred }
    if ($env:EXAMPREP_GCC -and (Test-Path -LiteralPath $env:EXAMPREP_GCC)) { return $env:EXAMPREP_GCC }

    $onPath = Get-Command gcc -ErrorAction SilentlyContinue
    if ($onPath) { return $onPath.Source }

    # Windows machines very often have gcc bundled inside an IDE but not on PATH.
    $candidates = @(
        "C:\Program Files\CodeBlocks\MinGW\bin\gcc.exe",
        "C:\Program Files (x86)\CodeBlocks\MinGW\bin\gcc.exe",
        "C:\MinGW\bin\gcc.exe",
        "C:\mingw64\bin\gcc.exe",
        "C:\msys64\mingw64\bin\gcc.exe",
        "C:\TDM-GCC-64\bin\gcc.exe",
        "C:\Program Files (x86)\Dev-Cpp\MinGW64\bin\gcc.exe",
        "C:\Program Files\Dev-Cpp\MinGW64\bin\gcc.exe"
    )
    foreach ($c in $candidates) {
        if (Test-Path -LiteralPath $c) { return $c }
    }
    return $null
}

$script:GccPath = Find-ExamGcc -Preferred $Gcc


# ---------------------------------------------------------------------------
# Running a child process with a timeout
# ---------------------------------------------------------------------------

function Invoke-ExamProcess {
    param(
        [string]   $FilePath,
        [string[]] $ProcArgs = @(),
        [string]   $StdIn = "",
        [int]      $TimeoutMs = 5000,
        [string]   $WorkDir = $null
    )

    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName               = $FilePath
    $psi.Arguments              = (($ProcArgs | ForEach-Object { '"' + $_ + '"' }) -join ' ')
    $psi.UseShellExecute        = $false
    $psi.CreateNoWindow         = $true
    $psi.RedirectStandardInput  = $true
    $psi.RedirectStandardOutput = $true
    $psi.RedirectStandardError  = $true
    if ($WorkDir) { $psi.WorkingDirectory = $WorkDir }

    $proc = [System.Diagnostics.Process]::Start($psi)

    # Read both pipes asynchronously.  Reading one to the end before the other
    # deadlocks as soon as a program fills the pipe buffer it is not being
    # drained from - a classic trap with redirected stdout/stderr.
    $outTask = $proc.StandardOutput.ReadToEndAsync()
    $errTask = $proc.StandardError.ReadToEndAsync()

    try {
        # Go through the raw stream and never touch the StreamWriter itself.
        # On .NET Framework its encoding is the console's, and both its Write
        # and its Close emit a UTF-8 BOM; the C program would then read three
        # junk bytes first and every scanf("%d") would fail on the first value.
        $inStream = $proc.StandardInput.BaseStream
        if ($StdIn) {
            $bytes = (New-Object System.Text.UTF8Encoding $false).GetBytes($StdIn)
            $inStream.Write($bytes, 0, $bytes.Length)
            $inStream.Flush()
        }
        $inStream.Close()
    } catch {
        # The program may have exited before reading its input.  Not an error.
    }

    $finished = $proc.WaitForExit($TimeoutMs)
    $timedOut = $false
    if (-not $finished) {
        $timedOut = $true
        try { $proc.Kill() } catch { }
        [void]$proc.WaitForExit(3000)
    }

    [void]$outTask.Wait(3000)
    [void]$errTask.Wait(3000)

    $stdout = ""
    $stderr = ""
    try { if ($outTask.IsCompleted) { $stdout = $outTask.Result } } catch { }
    try { if ($errTask.IsCompleted) { $stderr = $errTask.Result } } catch { }

    $code = $null
    if (-not $timedOut) { $code = $proc.ExitCode }
    $proc.Dispose()

    return [pscustomobject]@{
        StdOut   = $stdout
        StdErr   = $stderr
        ExitCode = $code
        TimedOut = $timedOut
    }
}


function Get-ExamGccVersion {
    if (-not $script:GccPath) { return $null }
    try {
        $r = Invoke-ExamProcess -FilePath $script:GccPath -ProcArgs @("--version") -TimeoutMs 10000
        $lines = $r.StdOut -split "`r?`n"
        if ($lines.Length -gt 0) { return $lines[0] }
        return "unknown"
    } catch {
        return "unknown"
    }
}


# ---------------------------------------------------------------------------
# Output comparison
# ---------------------------------------------------------------------------

function ConvertTo-ExamNormalised {
    param([string]$Text)

    if ($null -eq $Text) { return "" }
    $t = $Text -replace "`r`n", "`n" -replace "`r", "`n"
    $lines = [System.Collections.Generic.List[string]]::new()
    foreach ($line in ($t -split "`n")) { $lines.Add($line.TrimEnd()) }
    while ($lines.Count -gt 0 -and $lines[$lines.Count - 1] -eq "") {
        $lines.RemoveAt($lines.Count - 1)
    }
    return ($lines -join "`n")
}

function Get-ExamClipped {
    param([string]$Text)
    if ($null -eq $Text) { return "" }
    if ($Text.Length -gt $MaxOutputChars) {
        return $Text.Substring(0, $MaxOutputChars) + "`n... [output truncated]"
    }
    return $Text
}


# ---------------------------------------------------------------------------
# Compile and run
# ---------------------------------------------------------------------------

function Invoke-ExamBuildAndRun {
    param([string]$Code, [object[]]$Tests)

    if (-not $script:GccPath) {
        return @{
            ok = $false; stage = "setup"
            message = "gcc was not found. See the README section 'Installing gcc'."
            compiler_output = ""; all_passed = $false; results = @()
        }
    }
    if ([string]::IsNullOrWhiteSpace($Code)) {
        return @{
            ok = $false; stage = "setup"
            message = "There is no code to compile."
            compiler_output = ""; all_passed = $false; results = @()
        }
    }
    if ($Code.Length -gt $MaxCodeChars) {
        return @{
            ok = $false; stage = "setup"
            message = "That program is too long."
            compiler_output = ""; all_passed = $false; results = @()
        }
    }

    $workDir = Join-Path $env:TEMP ("examprep_" + [guid]::NewGuid().ToString("N"))
    New-Item -ItemType Directory -Path $workDir -Force | Out-Null
    $src = Join-Path $workDir "main.c"
    $exe = Join-Path $workDir "prog.exe"

    try {
        # No BOM, Unix line endings: gcc is happier and line numbers line up.
        [System.IO.File]::WriteAllText($src, $Code, (New-Object System.Text.UTF8Encoding $false))

        $build = Invoke-ExamProcess -FilePath $script:GccPath `
                                    -ProcArgs (@($CFlags) + @($src, "-o", $exe, "-lm")) `
                                    -TimeoutMs $CompileTimeoutMs -WorkDir $workDir

        if ($build.TimedOut) {
            return @{
                ok = $false; stage = "compile"
                message = "The compiler took too long and was stopped."
                compiler_output = ""; all_passed = $false; results = @()
            }
        }

        # Hide the temp path so the student sees "main.c:7:5: error ..." only.
        $compilerOutput = $build.StdErr
        if ($null -eq $compilerOutput) { $compilerOutput = "" }
        $compilerOutput = $compilerOutput.Replace($src, "main.c").Replace($src.Replace("\", "/"), "main.c")

        if ($build.ExitCode -ne 0) {
            return @{
                ok = $false; stage = "compile"
                message = "The program did not compile."
                compiler_output = (Get-ExamClipped $compilerOutput)
                all_passed = $false; results = @()
            }
        }

        $results = [System.Collections.Generic.List[object]]::new()
        $index = 0
        foreach ($test in @($Tests)) {
            $index++
            $stdinData = ""
            if ($test.PSObject.Properties.Name -contains "stdin" -and $test.stdin) { $stdinData = [string]$test.stdin }
            $expected = ""
            if ($test.PSObject.Properties.Name -contains "expected_stdout" -and $null -ne $test.expected_stdout) {
                $expected = [string]$test.expected_stdout
            }
            $name = "Test case $index"
            if ($test.PSObject.Properties.Name -contains "name" -and $test.name) { $name = [string]$test.name }

            $run = Invoke-ExamProcess -FilePath $exe -StdIn $stdinData `
                                      -TimeoutMs $RunTimeoutMs -WorkDir $workDir

            $stderrText = $run.StdErr
            if ($run.TimedOut) {
                $stderrText = "The program ran for more than $([int]($RunTimeoutMs / 1000)) seconds and was stopped. An endless loop is the usual cause."
            }

            $passed = (-not $run.TimedOut) -and
                      ((ConvertTo-ExamNormalised $run.StdOut) -ceq (ConvertTo-ExamNormalised $expected))

            $results.Add(@{
                name      = $name
                stdin     = $stdinData
                expected  = $expected
                actual    = (Get-ExamClipped $run.StdOut)
                stderr    = (Get-ExamClipped $stderrText)
                exit_code = $run.ExitCode
                timed_out = [bool]$run.TimedOut
                passed    = [bool]$passed
            })
        }

        $allPassed = ($results.Count -gt 0)
        foreach ($r in $results) { if (-not $r.passed) { $allPassed = $false } }

        $msg = "Some test cases failed."
        if ($allPassed) { $msg = "All test cases passed." }

        return @{
            ok = $true; stage = "run"; message = $msg
            compiler_output = (Get-ExamClipped $compilerOutput)
            all_passed = $allPassed
            results = @($results)
        }
    }
    finally {
        Remove-Item -LiteralPath $workDir -Recurse -Force -ErrorAction SilentlyContinue
    }
}


# ---------------------------------------------------------------------------
# Content files
# ---------------------------------------------------------------------------

function Get-ExamSectionFile {
    param([string]$SectionId, [string]$FileName)

    # Only ever a plain name - stops ../.. from reaching outside sections\.
    $safeSection = Split-Path -Leaf $SectionId
    $safeName    = Split-Path -Leaf $FileName
    $path = Join-Path (Join-Path $SectionsDir $safeSection) $safeName
    if (Test-Path -LiteralPath $path -PathType Leaf) { return $path }
    return $null
}


# ---------------------------------------------------------------------------
# Minimal HTTP
# ---------------------------------------------------------------------------

$MimeTypes = @{
    ".html" = "text/html; charset=utf-8"
    ".css"  = "text/css; charset=utf-8"
    ".js"   = "application/javascript; charset=utf-8"
    ".json" = "application/json; charset=utf-8"
    ".svg"  = "image/svg+xml"
    ".ico"  = "image/x-icon"
    ".png"  = "image/png"
}

function Get-ExamHeaderEnd {
    param([byte[]]$Bytes, [int]$Count)
    for ($i = 0; $i -le $Count - 4; $i++) {
        if ($Bytes[$i] -eq 13 -and $Bytes[$i+1] -eq 10 -and $Bytes[$i+2] -eq 13 -and $Bytes[$i+3] -eq 10) {
            return $i
        }
    }
    return -1
}

function Write-ExamResponse {
    param(
        [System.IO.Stream]$Stream,
        [int]$Status = 200,
        [string]$StatusText = "OK",
        [string]$ContentType = "text/plain; charset=utf-8",
        [byte[]]$Body = $null
    )

    if ($null -eq $Body) { $Body = [byte[]]@() }
    $head = "HTTP/1.1 $Status $StatusText`r`n" +
            "Content-Type: $ContentType`r`n" +
            "Content-Length: $($Body.Length)`r`n" +
            "Cache-Control: no-store`r`n" +
            "Connection: close`r`n`r`n"
    $headBytes = [System.Text.Encoding]::ASCII.GetBytes($head)
    $Stream.Write($headBytes, 0, $headBytes.Length)
    if ($Body.Length -gt 0) { $Stream.Write($Body, 0, $Body.Length) }
    $Stream.Flush()
}

function Write-ExamJson {
    param([System.IO.Stream]$Stream, [object]$Object, [int]$Status = 200, [string]$StatusText = "OK")
    $json = ConvertTo-Json -InputObject $Object -Depth 20 -Compress
    $bytes = [System.Text.Encoding]::UTF8.GetBytes($json)
    Write-ExamResponse -Stream $Stream -Status $Status -StatusText $StatusText `
                       -ContentType "application/json; charset=utf-8" -Body $bytes
}

function Write-ExamRawJsonFile {
    param([System.IO.Stream]$Stream, [string]$Path)
    $bytes = [System.IO.File]::ReadAllBytes($Path)
    Write-ExamResponse -Stream $Stream -ContentType "application/json; charset=utf-8" -Body $bytes
}

function Write-ExamFile {
    param([System.IO.Stream]$Stream, [string]$Path)

    if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) {
        Write-ExamResponse -Stream $Stream -Status 404 -StatusText "Not Found" `
                           -Body ([System.Text.Encoding]::UTF8.GetBytes("Not found"))
        return
    }
    $ext = [System.IO.Path]::GetExtension($Path).ToLowerInvariant()
    $type = "application/octet-stream"
    if ($MimeTypes.ContainsKey($ext)) { $type = $MimeTypes[$ext] }
    Write-ExamResponse -Stream $Stream -ContentType $type -Body ([System.IO.File]::ReadAllBytes($Path))
}


# ---------------------------------------------------------------------------
# Routing
# ---------------------------------------------------------------------------

function Invoke-ExamRoute {
    param(
        [System.IO.Stream]$Stream,
        [string]$Method,
        [string]$Path,
        [string]$Body
    )

    # --- pages -------------------------------------------------------------
    if ($Method -eq "GET" -and ($Path -eq "/" -or $Path -eq "/index.html")) {
        Write-ExamFile -Stream $Stream -Path (Join-Path $PagesDir "index.html"); return
    }
    if ($Method -eq "GET" -and $Path -eq "/challenges") {
        Write-ExamFile -Stream $Stream -Path (Join-Path $PagesDir "challenges.html"); return
    }
    if ($Method -eq "GET" -and $Path -eq "/tracing") {
        Write-ExamFile -Stream $Stream -Path (Join-Path $PagesDir "tracing.html"); return
    }
    if ($Method -eq "GET" -and $Path -eq "/exam") {
        Write-ExamFile -Stream $Stream -Path (Join-Path $PagesDir "exam.html"); return
    }
    if ($Method -eq "GET" -and $Path -eq "/favicon.ico") {
        Write-ExamResponse -Stream $Stream -Status 204 -StatusText "No Content"; return
    }

    # --- the hosted build, served locally so it can be checked before publishing
    if ($Method -eq "GET" -and ($Path -eq "/web" -or $Path.StartsWith("/web/"))) {
        $rel = if ($Path.Length -le 5) { "index.html" } else { $Path.Substring(5) }
        if ($rel -eq "" -or $rel.Contains("..")) { $rel = "index.html" }
        Write-ExamFile -Stream $Stream -Path (Join-Path (Join-Path $BaseDir "web") ($rel -replace "/", "\")); return
    }

    # --- static ------------------------------------------------------------
    if ($Method -eq "GET" -and $Path.StartsWith("/static/")) {
        $rel = $Path.Substring("/static/".Length)
        if ($rel.Contains("..")) {
            Write-ExamResponse -Stream $Stream -Status 400 -StatusText "Bad Request"; return
        }
        Write-ExamFile -Stream $Stream -Path (Join-Path $StaticDir ($rel -replace "/", "\")); return
    }

    # --- content API -------------------------------------------------------
    if ($Method -eq "GET" -and $Path -eq "/api/sections") {
        Write-ExamRawJsonFile -Stream $Stream -Path (Join-Path $SectionsDir "sections.json"); return
    }

    $m = [regex]::Match($Path, '^/api/sections/([^/]+)/(challenges|mcqs|tracing)$')
    if ($Method -eq "GET" -and $m.Success) {
        $file = Get-ExamSectionFile -SectionId $m.Groups[1].Value -FileName ($m.Groups[2].Value + ".json")
        if ($null -eq $file) {
            Write-ExamJson -Stream $Stream -Object @{ error = "Not set up for that section yet." } -Status 404 -StatusText "Not Found"
            return
        }
        Write-ExamRawJsonFile -Stream $Stream -Path $file; return
    }

    # --- compiler ----------------------------------------------------------
    if ($Method -eq "GET" -and $Path -eq "/api/health") {
        Write-ExamJson -Stream $Stream -Object @{
            gcc_found   = ($null -ne $script:GccPath)
            gcc_path    = $script:GccPath
            gcc_version = (Get-ExamGccVersion)
            flags       = ($CFlags -join " ")
            run_timeout = [int]($RunTimeoutMs / 1000)
            backend     = "powershell"
        }
        return
    }

    if ($Method -eq "POST" -and $Path -eq "/api/run") {
        $data = $null
        try { $data = $Body | ConvertFrom-Json } catch { }
        if ($null -eq $data) {
            Write-ExamJson -Stream $Stream -Object @{ error = "Bad request body." } -Status 400 -StatusText "Bad Request"
            return
        }

        $code = ""
        if ($data.PSObject.Properties.Name -contains "code" -and $data.code) { $code = [string]$data.code }

        $tests = $null
        if ($data.PSObject.Properties.Name -contains "tests" -and $data.tests) { $tests = @($data.tests) }

        if ($null -eq $tests) {
            # Look the tests up on this side rather than trusting the browser.
            $sectionId   = ""
            $challengeId = ""
            if ($data.PSObject.Properties.Name -contains "section") { $sectionId = [string]$data.section }
            if ($data.PSObject.Properties.Name -contains "challenge_id") { $challengeId = [string]$data.challenge_id }

            $file = Get-ExamSectionFile -SectionId $sectionId -FileName "challenges.json"
            if ($null -eq $file) {
                Write-ExamJson -Stream $Stream -Object @{ error = "Unknown section." } -Status 404 -StatusText "Not Found"
                return
            }
            $all = (Get-Content -LiteralPath $file -Raw -Encoding UTF8) | ConvertFrom-Json
            $match = @($all.challenges) | Where-Object { $_.id -eq $challengeId } | Select-Object -First 1
            if ($null -eq $match) {
                Write-ExamJson -Stream $Stream -Object @{ error = "Unknown challenge." } -Status 404 -StatusText "Not Found"
                return
            }
            $tests = @($match.tests)
        }

        Write-ExamJson -Stream $Stream -Object (Invoke-ExamBuildAndRun -Code $code -Tests $tests)
        return
    }

    if ($Method -eq "POST" -and $Path -eq "/api/scratch") {
        $data = $null
        try { $data = $Body | ConvertFrom-Json } catch { }
        if ($null -eq $data) {
            Write-ExamJson -Stream $Stream -Object @{ error = "Bad request body." } -Status 400 -StatusText "Bad Request"
            return
        }
        $code = ""
        if ($data.PSObject.Properties.Name -contains "code" -and $data.code) { $code = [string]$data.code }
        $stdinData = ""
        if ($data.PSObject.Properties.Name -contains "stdin" -and $data.stdin) { $stdinData = [string]$data.stdin }

        $fakeTest = [pscustomobject]@{
            name = "Run"; stdin = $stdinData; expected_stdout = "`0__never_matches__"
        }
        Write-ExamJson -Stream $Stream -Object (Invoke-ExamBuildAndRun -Code $code -Tests @($fakeTest))
        return
    }

    Write-ExamResponse -Stream $Stream -Status 404 -StatusText "Not Found" `
                       -Body ([System.Text.Encoding]::UTF8.GetBytes("Not found"))
}


function Invoke-ExamClient {
    param([System.Net.Sockets.TcpClient]$Client)

    $Client.ReceiveTimeout = 20000
    $Client.SendTimeout    = 20000
    $stream = $Client.GetStream()

    $ms  = New-Object System.IO.MemoryStream
    $buf = New-Object byte[] 16384
    $headerEnd = -1

    while ($headerEnd -lt 0) {
        $n = $stream.Read($buf, 0, $buf.Length)
        if ($n -le 0) { return }
        $ms.Write($buf, 0, $n)
        $arr = $ms.ToArray()
        $headerEnd = Get-ExamHeaderEnd -Bytes $arr -Count $arr.Length
        if ($ms.Length -gt 2MB -and $headerEnd -lt 0) { return }
    }

    $all = $ms.ToArray()
    $headerText = [System.Text.Encoding]::ASCII.GetString($all, 0, $headerEnd)
    $headerLines = $headerText -split "`r`n"
    $requestLine = $headerLines[0]
    $parts = $requestLine -split " "
    if ($parts.Length -lt 2) { return }
    $method = $parts[0]
    $target = $parts[1]
    $path = ($target -split "\?")[0]
    try { $path = [System.Uri]::UnescapeDataString($path) } catch { }

    $contentLength = 0
    foreach ($line in $headerLines) {
        if ($line -match '^(?i)Content-Length:\s*(\d+)\s*$') { $contentLength = [int]$Matches[1] }
    }

    $bodyStart = $headerEnd + 4
    $have = $all.Length - $bodyStart
    $bodyStream = New-Object System.IO.MemoryStream
    if ($have -gt 0) { $bodyStream.Write($all, $bodyStart, [Math]::Min($have, $contentLength)) }

    while ($bodyStream.Length -lt $contentLength) {
        $n = $stream.Read($buf, 0, [Math]::Min($buf.Length, $contentLength - $bodyStream.Length))
        if ($n -le 0) { break }
        $bodyStream.Write($buf, 0, $n)
    }
    $body = [System.Text.Encoding]::UTF8.GetString($bodyStream.ToArray())

    Invoke-ExamRoute -Stream $stream -Method $method -Path $path -Body $body
}


# ---------------------------------------------------------------------------
# Start
# ---------------------------------------------------------------------------

$listener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, $Port)
try {
    $listener.Start()
} catch {
    Write-Host ""
    Write-Host "  Could not listen on port $Port." -ForegroundColor Red
    Write-Host "  Something else is probably using it. Try:  .\server.ps1 -Port 5050"
    Write-Host ""
    exit 1
}

Write-Host ""
Write-Host "  Exam Prep" -ForegroundColor Cyan
Write-Host "  ---------"
if ($script:GccPath) {
    Write-Host "  gcc:  $($script:GccPath)"
    Write-Host "        $(Get-ExamGccVersion)"
} else {
    Write-Host "  gcc:  NOT FOUND - the code checker will not work." -ForegroundColor Yellow
    Write-Host "        See 'Installing gcc' in README.md."
}
Write-Host "  open: http://127.0.0.1:$Port"
Write-Host "  stop: press Ctrl+C in this window"
Write-Host ""

if (-not $NoBrowser) {
    try { Start-Process "http://127.0.0.1:$Port" | Out-Null } catch { }
}

try {
    while ($true) {
        $client = $listener.AcceptTcpClient()
        try {
            Invoke-ExamClient -Client $client
        } catch {
            # One bad request must not take the server down.
            Write-Host "  request error: $($_.Exception.Message)" -ForegroundColor DarkYellow
        } finally {
            try { $client.Close() } catch { }
        }
    }
}
finally {
    $listener.Stop()
}
