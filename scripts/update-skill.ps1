[CmdletBinding(DefaultParameterSetName = 'Client', SupportsShouldProcess)]
param(
    [Parameter(Mandatory)]
    [ValidatePattern('^v[0-9]+\.[0-9]+\.[0-9]+$')]
    [string] $Version,

    [Parameter(Mandatory, ParameterSetName = 'Client')]
    [ValidateSet('codex', 'agy', 'gemini', 'opencode', 'kimi', 'claude', 'codebuddy')]
    [string] $Client,

    [Parameter(ParameterSetName = 'Client')]
    [string] $ProjectRoot,

    [Parameter(Mandatory, ParameterSetName = 'Directory')]
    [string] $SkillsDir,

    [ValidatePattern('^[0-9a-fA-F]{40}$')]
    [string] $ExpectedCommit,

    [string] $RepositoryUrl
)

$ErrorActionPreference = 'Stop'

$repo = Split-Path -Parent $PSScriptRoot
$skillName = 'research-database-catalog'
$skillPath = ".agents/skills/$skillName"

if ($PSCmdlet.ParameterSetName -eq 'Client') {
    if ($ProjectRoot) {
        $project = Get-Item -LiteralPath $ProjectRoot
        if (-not $project.PSIsContainer -or $project.PSProvider.Name -ne 'FileSystem') {
            throw 'ProjectRoot must be an existing filesystem directory.'
        }
        $relative = switch ($Client) {
            'claude'    { '.claude/skills' }
            'codebuddy' { '.codebuddy/skills' }
            default     { '.agents/skills' }
        }
        $SkillsDir = Join-Path $project.FullName $relative
    } else {
        $SkillsDir = switch ($Client) {
            'codex'     { Join-Path $HOME '.agents/skills' }
            'agy'       { Join-Path $HOME '.gemini/config/skills' }
            'gemini'    { Join-Path $HOME '.gemini/skills' }
            'opencode'  {
                $configHome = $env:XDG_CONFIG_HOME
                if (-not $configHome) { $configHome = Join-Path $HOME '.config' }
                Join-Path $configHome 'opencode/skills'
            }
            'kimi'      { Join-Path $HOME '.kimi/skills' }
            'claude'    { Join-Path $HOME '.claude/skills' }
            'codebuddy' { Join-Path $HOME '.codebuddy/skills' }
        }
    }
}

# Resolve relative paths and PowerShell's home-directory notation without creating directories.
$provider = $null
$drive = $null
$skills = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath(
    $SkillsDir, [ref]$provider, [ref]$drive
)
if ($provider.Name -ne 'FileSystem') { throw 'SkillsDir must be a filesystem directory.' }
$skills = $skills.TrimEnd([char[]]@('/', '\'))
$config = Split-Path -Parent $skills
if (-not $config -or $skills -eq [IO.Path]::GetPathRoot($skills).TrimEnd([char[]]@('/', '\'))) {
    throw 'Choose a skills directory below a filesystem root.'
}
$target = Join-Path $skills $skillName
$tag = "refs/tags/$Version"
if (-not $PSCmdlet.ShouldProcess($target, "Install catalog skill $Version")) { return }

function Invoke-Git {
    & git @args
    if ($LASTEXITCODE -ne 0) { throw "Git failed (exit $LASTEXITCODE)." }
}

if (-not (Get-Command git -ErrorAction SilentlyContinue)) { throw 'Git is required.' }
$random = [Guid]::NewGuid().ToString('N')
$stage = Join-Path $config "research-database-catalog-update-$random"
$backupRoot = Join-Path $config 'skill-backups/research-database-catalog'
$backup = $null
foreach ($path in @($config, $skills, $target, (Join-Path $config 'skill-backups'), $backupRoot)) {
    if (Test-Path -LiteralPath $path) {
        $item = Get-Item -LiteralPath $path -Force
        if (-not $item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
            throw "Expected a regular directory: $path"
        }
    }
}

New-Item -ItemType Directory -Path $skills -Force | Out-Null
New-Item -ItemType Directory -Path $stage | Out-Null
try {
    # Reuse a local tag if present. Otherwise fetch just the requested release.
    & git -C $repo show-ref --verify --quiet $tag 2>$null
    if ($LASTEXITCODE -ne 0) {
        if (-not $RepositoryUrl) {
            $RepositoryUrl = (& git -C $repo remote get-url origin 2>$null)
        }
        if (-not $RepositoryUrl -or $RepositoryUrl -notmatch '^https://[a-zA-Z0-9.-]+/[\w.-]+/[\w.-]+$') {
            throw 'Specify -RepositoryUrl with the trusted HTTPS git repository URL.'
        }
        $repo = Join-Path $stage 'source'
        Invoke-Git clone --quiet --depth 1 --branch $Version --single-branch $repositoryUrl $repo
    }
    $commit = (Invoke-Git -C $repo rev-parse --verify "$tag^{commit}").Trim()
    if ($ExpectedCommit -and $commit -ne $ExpectedCommit) {
        throw "Tag $Version does not match the expected commit."
    }

    $entries = @(Invoke-Git -C $repo ls-tree -r $commit -- $skillPath)
    if (-not $entries.Count -or @($entries | Where-Object { $_ -notmatch '^100(644|755) blob ' }).Count) {
        throw "The release contains no skill files or has non-regular entries."
    }
    $zip = Join-Path $stage 'skill.zip'
    $extract = Join-Path $stage 'unpacked'
    Invoke-Git -C $repo archive --format=zip "--output=$zip" $commit -- $skillPath
    Expand-Archive -LiteralPath $zip -DestinationPath $extract
    $newSkill = Join-Path $extract $skillPath
    foreach ($relative in @('SKILL.md', 'scripts/catalog.py', 'assets/catalog.jsonl')) {
        if (-not (Test-Path -LiteralPath (Join-Path $newSkill $relative) -PathType Leaf)) {
            throw "Release is missing $relative."
        }
    }
    $marker = '.catalog-version.json'
    $incoming = @{ version = $Version; commit = $commit }
    if (Test-Path -LiteralPath (Join-Path $target $marker)) {
        try {
            $installed = Get-Content -LiteralPath (Join-Path $target $marker) -Raw | ConvertFrom-Json
        } catch {
            $installed = $null
        }
        if ($installed.commit -eq $commit) {
            $changes = @(Get-ChildItem -LiteralPath $newSkill -Recurse -File -Force | Where-Object {
                $relative = $_.FullName.Substring($newSkill.Length + 1)
                $current = Join-Path $target $relative
                -not (Test-Path -LiteralPath $current -PathType Leaf) -or
                    (Get-FileHash -LiteralPath $current).Hash -ne (Get-FileHash -LiteralPath $_.FullName).Hash
            })
            if (-not $changes.Count) {
                [pscustomobject]@{ version = $Version; commit = $commit; installed = $target; backup = $null; changed = $false }
                return
            }
        }
    }
    $incoming | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $newSkill $marker) -Encoding UTF8

    if (Test-Path -LiteralPath $target) {
        New-Item -ItemType Directory -Path $backupRoot -Force | Out-Null
        $backup = Join-Path $backupRoot ("backup-" + (Get-Date -Format 'yyyyMMdd-HHmmss') + '-' + $random.Substring(0,8))
        Move-Item -LiteralPath $target -Destination $backup
    }
    try {
        Move-Item -LiteralPath $newSkill -Destination $target
    } catch {
        if ($backup -and -not (Test-Path -LiteralPath $target)) {
            Move-Item -LiteralPath $backup -Destination $target
        }
        throw
    }
    [pscustomobject]@{ version = $Version; commit = $commit; installed = $target; backup = $backup; changed = $true }
} finally {
    if (Test-Path -LiteralPath $stage) {
        $resolved = (Resolve-Path -LiteralPath $stage).ProviderPath
        if ((Split-Path -Parent $resolved) -eq $config -and
            (Split-Path -Leaf $resolved) -eq "research-database-catalog-update-$random") {
            Remove-Item -LiteralPath $resolved -Recurse -Force
        }
    }
}
