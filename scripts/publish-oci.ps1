[CmdletBinding()]
param(
  [Parameter(Mandatory)][ipaddress]$Address,
  [string]$Domain,
  [string]$KeyPath = (Join-Path $HOME '.ssh/travelplanner_oci')
)
$ErrorActionPreference = 'Stop'
if ($Address.AddressFamily -ne 'InterNetwork') { throw 'Provide the public IPv4 address of the Ubuntu VM.' }
if (!$Domain) { $Domain = 'travelplanner.' + $Address.IPAddressToString.Replace('.', '-') + '.sslip.io' }
if ($Domain -cnotmatch '^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}$') { throw 'Use a lowercase hostname without a scheme or port.' }
if (!(Test-Path -LiteralPath $KeyPath -PathType Leaf)) { throw 'The local SSH identity was not found.' }
if ([Net.Dns]::GetHostAddresses($Domain).IPAddressToString -notcontains $Address.IPAddressToString) { throw 'Wait for the hostname to resolve to the VM address.' }
$target = 'ubuntu@' + $Address.IPAddressToString
$flags = @('-i', $KeyPath, '-o', 'IdentitiesOnly=yes', '-o', 'ConnectTimeout=15', '-o', 'StrictHostKeyChecking=yes')
Push-Location (Join-Path $PSScriptRoot '..')
try {
  $revision = git rev-parse --verify HEAD
  if ($LASTEXITCODE -ne 0) { throw 'Missing release commit' }
  $remote = "travelplanner/releases/$revision"
  $archive = ".runtime/release-$revision.tar.gz"
  New-Item -ItemType Directory -Force -Path .runtime | Out-Null
  git archive --format=tar.gz "--output=$archive" HEAD -- .dockerignore compose.yaml compose.oci.yaml deploy services frontend
  if ($LASTEXITCODE -ne 0) { throw 'Release packaging failed' }
  $digest = (Get-FileHash -Algorithm SHA256 -LiteralPath $archive).Hash.ToLowerInvariant()
  ssh.exe @flags $target "umask 077 && mkdir -p $remote travelplanner/state"
  if ($LASTEXITCODE -ne 0) { throw 'Check the VM address and trusted SSH host key.' }
  scp.exe @flags $archive "${target}:$remote/app.tar.gz"
  if ($LASTEXITCODE -ne 0) { throw 'Upload failed' }
  ssh.exe @flags $target "set -e && cd $remote && echo '$digest  app.tar.gz' | sha256sum -c - && tar xzf app.tar.gz && ln -sfn ../../state .runtime && bash deploy/oracle.sh $Domain"
  if ($LASTEXITCODE -ne 0) { throw 'Deployment failed. Inspect the remote logs.' }
  $health = Invoke-RestMethod -TimeoutSec 15 -Uri "https://$Domain/health"
  if ($health.service -ne 'gateway') { throw 'Gateway unavailable through public HTTPS.' }
  Write-Output "Verified https://$Domain (revision $revision)"
} finally {
  Pop-Location
}
