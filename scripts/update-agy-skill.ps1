[CmdletBinding(SupportsShouldProcess)]
param(
    [Parameter(Mandatory)]
    [ValidatePattern('^v[0-9]+\.[0-9]+\.[0-9]+$')]
    [string] $Version,

    [ValidatePattern('^[0-9a-fA-F]{40}$')]
    [string] $ExpectedCommit
)

# Keep the original AGY command working for existing installations.
& (Join-Path $PSScriptRoot 'update-skill.ps1') -Client agy @PSBoundParameters
