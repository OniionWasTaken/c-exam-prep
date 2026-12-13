<#
    Verifies the course content against a real compiler.

        powershell -ExecutionPolicy Bypass -File tools\verify.ps1

    For every challenge it compiles the suggested solution with
    gcc -Wall -Wextra -std=c11 and runs it against every test case, so a wrong
    "expected_stdout" cannot sit in the data unnoticed.

    For every MCQ marked "verify": true it compiles the snippet and checks that
    the option named by "answer" is exactly what the program prints.

    Options:
        -Section c-programming     which section to check
        -Only challenges|mcqs      check just one of the two
        -Verbose2                  print the output of every passing case too
#>

[CmdletBinding()]
param(
    [string]$Section = "c-programming",
    [ValidateSet("all", "challenges", "mcqs", "tracing")]
    [string]$Only = "all",
    [switch]$Verbose2
)

$ErrorActionPreference = "Stop"

# A child process's stdin pipe is created with Console.InputEncoding, and that
# is often UTF-8 WITH a byte-order mark.  Merely touching Process.StandardInput
# then pushes EF BB BF down the pipe before any of our data, and the C program's
# first scanf fails on it.  Switching to a BOM-less UTF-8 removes the preamble.
try { [Console]::InputEncoding = New-Object System.Text.UTF8Encoding $false } catch { }

$ToolsDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$BaseDir  = Split-Path -Parent $ToolsDir
$DataDir  = Join-Path (Join-Path $BaseDir "sections") $Section

function Find-VerifyGcc {
    $onPath = Get-Command gcc -ErrorAction SilentlyContinue
    if ($onPath) { return $onPath.Source }
    $candidates = @(
        "C:\Program Files\CodeBlocks\MinGW\bin\gcc.exe",
        "C:\Program Files (x86)\CodeBlocks\MinGW\bin\gcc.exe",
        "C:\MinGW\bin\gcc.exe",
        "C:\mingw64\bin\gcc.exe",
        "C:\msys64\mingw64\bin\gcc.exe",
        "C:\TDM-GCC-64\bin\gcc.exe"
    )
    foreach ($c in $candidates) { if (Test-Path -LiteralPath $c) { return $c } }
    return $null
}

$gcc = Find-VerifyGcc
if (-not $gcc) {
    Write-Host "gcc not found." -ForegroundColor Red
    exit 1
}
Write-Host "gcc: $gcc" -ForegroundColor Cyan

function Invoke-VerifyProcess {
    param([string]$FilePath, [string[]]$ProcArgs = @(), [string]$StdIn = "",
          [int]$TimeoutMs = 10000, [string]$WorkDir = $null)

    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = $FilePath
    $psi.Arguments = (($ProcArgs | ForEach-Object { '"' + $_ + '"' }) -join ' ')
    $psi.UseShellExecute = $false
    $psi.CreateNoWindow = $true
    $psi.RedirectStandardInput = $true
    $psi.RedirectStandardOutput = $true
    $psi.RedirectStandardError = $true
    if ($WorkDir) { $psi.WorkingDirectory = $WorkDir }

    $p = [System.Diagnostics.Process]::Start($psi)
    $o = $p.StandardOutput.ReadToEndAsync()
    $e = $p.StandardError.ReadToEndAsync()
    try {
        # Go through the raw stream and never touch the StreamWriter itself.
        # Its encoding on .NET Framework is the console's, and both its Write
        # and its Close emit a UTF-8 BOM, which the C program would read as
        # three junk bytes in front of its input.
        $inStream = $p.StandardInput.BaseStream
        if ($StdIn) {
            $bytes = (New-Object System.Text.UTF8Encoding $false).GetBytes($StdIn)
            $inStream.Write($bytes, 0, $bytes.Length)
            $inStream.Flush()
        }
        $inStream.Close()
    } catch { }
    $done = $p.WaitForExit($TimeoutMs)
    $timedOut = $false
    if (-not $done) { $timedOut = $true; try { $p.Kill() } catch { }; [void]$p.WaitForExit(3000) }
    [void]$o.Wait(3000); [void]$e.Wait(3000)
    $so = ""; $se = ""
    try { $so = $o.Result } catch { }
    try { $se = $e.Result } catch { }
    $rc = $null; if (-not $timedOut) { $rc = $p.ExitCode }
    $p.Dispose()
    return [pscustomobject]@{ StdOut = $so; StdErr = $se; ExitCode = $rc; TimedOut = $timedOut }
}

function ConvertTo-VerifyNormalised {
    param([string]$Text)
    if ($null -eq $Text) { return "" }
    $t = $Text -replace "`r`n", "`n" -replace "`r", "`n"
    $lines = [System.Collections.Generic.List[string]]::new()
    foreach ($l in ($t -split "`n")) { $lines.Add($l.TrimEnd()) }
    while ($lines.Count -gt 0 -and $lines[$lines.Count - 1] -eq "") { $lines.RemoveAt($lines.Count - 1) }
    return ($lines -join "`n")
}

$script:fail = 0
$script:pass = 0
$script:warnCount = 0

function Test-VerifyProgram {
    param([string]$Label, [string]$Code, [object[]]$Cases, [switch]$ReportWarnings)

    $work = Join-Path $env:TEMP ("verify_" + [guid]::NewGuid().ToString("N"))
    New-Item -ItemType Directory -Path $work -Force | Out-Null
    $src = Join-Path $work "main.c"
    $exe = Join-Path $work "prog.exe"
    try {
        [System.IO.File]::WriteAllText($src, $Code, (New-Object System.Text.UTF8Encoding $false))
        $b = Invoke-VerifyProcess -FilePath $gcc -ProcArgs @("-Wall", "-Wextra", "-std=c11", $src, "-o", $exe, "-lm") -TimeoutMs 30000 -WorkDir $work

        if ($b.ExitCode -ne 0) {
            Write-Host "  BUILD FAIL  $Label" -ForegroundColor Red
            Write-Host ($b.StdErr -replace [regex]::Escape($src), "main.c")
            $script:fail++
            return
        }
        $warn = ($b.StdErr -replace [regex]::Escape($src), "main.c").Trim()
        if ($warn -and $ReportWarnings) {
            Write-Host "  warnings    $Label" -ForegroundColor DarkYellow
            Write-Host ("    " + ($warn -split "`n" -join "`n    "))
            $script:warnCount++
        }

        $i = 0
        foreach ($case in @($Cases)) {
            $i++
            $stdinData = ""
            if ($case.PSObject.Properties.Name -contains "stdin" -and $case.stdin) { $stdinData = [string]$case.stdin }
            $expected = [string]$case.expected_stdout
            $r = Invoke-VerifyProcess -FilePath $exe -StdIn $stdinData -TimeoutMs 8000 -WorkDir $work

            $a = ConvertTo-VerifyNormalised $r.StdOut
            $x = ConvertTo-VerifyNormalised $expected
            if ($r.TimedOut) {
                Write-Host "  TIMEOUT     $Label case $i" -ForegroundColor Red
                $script:fail++
            } elseif ($a -cne $x) {
                Write-Host "  MISMATCH    $Label case $i" -ForegroundColor Red
                Write-Host "    stdin   : $($stdinData -replace "`n", '\n')"
                Write-Host "    expected: $($x -replace "`n", '\n')"
                Write-Host "    actual  : $($a -replace "`n", '\n')"
                $script:fail++
            } else {
                $script:pass++
                if ($Verbose2) { Write-Host "  ok          $Label case $i" -ForegroundColor DarkGray }
            }
        }
    }
    finally {
        Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue
    }
}

# ---------------------------------------------------------------------------

if ($Only -eq "all" -or $Only -eq "challenges") {
    $path = Join-Path $DataDir "challenges.json"
    if (Test-Path -LiteralPath $path) {
        Write-Host ""
        Write-Host "== Challenges ==" -ForegroundColor Cyan
        $data = (Get-Content -LiteralPath $path -Raw -Encoding UTF8) | ConvertFrom-Json
        foreach ($c in @($data.challenges)) {
            Test-VerifyProgram -Label "$($c.id) $($c.title)" -Code $c.solution -Cases @($c.tests) -ReportWarnings

            # The starter must at least be valid C, or the page opens broken.
            $work = Join-Path $env:TEMP ("vstart_" + [guid]::NewGuid().ToString("N"))
            New-Item -ItemType Directory -Path $work -Force | Out-Null
            $s = Join-Path $work "main.c"
            [System.IO.File]::WriteAllText($s, $c.starter, (New-Object System.Text.UTF8Encoding $false))
            $sb = Invoke-VerifyProcess -FilePath $gcc -ProcArgs @("-fsyntax-only", "-std=c11", $s) -TimeoutMs 20000 -WorkDir $work
            if ($sb.ExitCode -ne 0) {
                Write-Host "  STARTER does not even parse: $($c.id)" -ForegroundColor Yellow
                Write-Host ($sb.StdErr -replace [regex]::Escape($s), "starter.c")
            }
            Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue
        }
    }
}

if ($Only -eq "all" -or $Only -eq "mcqs") {
    $path = Join-Path $DataDir "mcqs.json"
    if (Test-Path -LiteralPath $path) {
        Write-Host ""
        Write-Host "== MCQs ==" -ForegroundColor Cyan
        $data = (Get-Content -LiteralPath $path -Raw -Encoding UTF8) | ConvertFrom-Json
        $ids = @{}
        foreach ($q in @($data.mcqs)) {
            if ($ids.ContainsKey($q.id)) {
                Write-Host "  DUPLICATE id $($q.id)" -ForegroundColor Red; $script:fail++
            }
            $ids[$q.id] = $true

            if (@($q.options).Count -ne 4) {
                Write-Host "  $($q.id): has $(@($q.options).Count) options, expected 4" -ForegroundColor Red; $script:fail++
            }
            if ($q.answer -lt 0 -or $q.answer -ge @($q.options).Count) {
                Write-Host "  $($q.id): answer index out of range" -ForegroundColor Red; $script:fail++
            }
            if (@($q.option_notes).Count -ne @($q.options).Count) {
                Write-Host "  $($q.id): option_notes count does not match options" -ForegroundColor Red; $script:fail++
            }
            $distinct = @($q.options | Select-Object -Unique).Count
            if ($distinct -ne @($q.options).Count) {
                Write-Host "  $($q.id): two options are identical" -ForegroundColor Red; $script:fail++
            }

            if ($q.verify -eq $true) {
                $expected = [string]$q.options[$q.answer]
                $case = [pscustomobject]@{ stdin = ""; expected_stdout = $expected }
                Test-VerifyProgram -Label "$($q.id)" -Code $q.code -Cases @($case)
            }
        }
        Write-Host "  $(@($data.mcqs).Count) questions, $(@($data.mcqs | Where-Object { $_.verify -eq $true }).Count) compiled and run" -ForegroundColor DarkGray

        $byDiff = @($data.mcqs) | Group-Object difficulty | Sort-Object Name
        foreach ($g in $byDiff) { Write-Host "    $($g.Name): $($g.Count)" -ForegroundColor DarkGray }
        $byType = @($data.mcqs) | Group-Object type | Sort-Object Name
        foreach ($g in $byType) { Write-Host "    $($g.Name): $($g.Count)" -ForegroundColor DarkGray }
    }
}

if ($Only -eq "all" -or $Only -eq "tracing") {
    $path = Join-Path $DataDir "tracing.json"
    if (Test-Path -LiteralPath $path) {
        Write-Host ""
        Write-Host "== Tracing drills ==" -ForegroundColor Cyan
        $data = (Get-Content -LiteralPath $path -Raw -Encoding UTF8) | ConvertFrom-Json
        $ids = @{}
        foreach ($t in @($data.tracing)) {
            if ($ids.ContainsKey($t.id)) {
                Write-Host "  DUPLICATE id $($t.id)" -ForegroundColor Red; $script:fail++
            }
            $ids[$t.id] = $true

            # The last row of the trace must end on the complete expected output,
            # or the walkthrough contradicts the answer the student is marked against.
            $rows = @($t.trace)
            if ($rows.Count -lt 2) {
                Write-Host "  $($t.id): trace has fewer than 2 steps" -ForegroundColor Red; $script:fail++
            } else {
                $lastOut = [string]$rows[$rows.Count - 1].out
                if ($lastOut.TrimEnd() -cne ([string]$t.expected).TrimEnd()) {
                    Write-Host "  $($t.id): last trace row ends on '$lastOut' but expected is '$($t.expected)'" -ForegroundColor Red
                    $script:fail++
                }
            }

            $case = [pscustomobject]@{ stdin = ""; expected_stdout = $t.expected }
            Test-VerifyProgram -Label "$($t.id)" -Code $t.code -Cases @($case) -ReportWarnings
        }
        Write-Host "  $(@($data.tracing).Count) drills, all compiled and run" -ForegroundColor DarkGray
        $byDiff = @($data.tracing) | Group-Object difficulty | Sort-Object Name
        foreach ($g in $byDiff) { Write-Host "    $($g.Name): $($g.Count)" -ForegroundColor DarkGray }
    }
}

Write-Host ""
if ($script:fail -eq 0) {
    Write-Host "ALL CHECKS PASSED  ($($script:pass) runs compared)" -ForegroundColor Green
    exit 0
} else {
    Write-Host "$($script:fail) PROBLEM(S), $($script:pass) ok" -ForegroundColor Red
    exit 1
}
