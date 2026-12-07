param(
  [Parameter(Mandatory = $true)]
  [string]$CloudAccount
)

$ErrorActionPreference = 'Stop'
$ProjectId = 't3-gather-daddc576'
$Repository = 'PeterNg2333/t3-gather'
$EnvironmentName = 'production'
$PoolId = 'github-t3-gather-prod'
$ProviderId = 'github-production'
$ServiceAccountId = 'github-t3-gather-deploy'
$CustomRoleId = 'firebaseCliDeployment'
$WorkspacePath = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../../..'))

function Invoke-Gcloud {
  param([string[]]$CommandArguments)
  $ErrorActionPreference = 'Continue'
  $result = & gcloud.cmd @CommandArguments --account=$CloudAccount --quiet 2>&1
  if ($LASTEXITCODE -ne 0) {
    throw ($result -join [Environment]::NewLine)
  }
  return ($result -join [Environment]::NewLine)
}

function Invoke-GitHub {
  param([string[]]$CommandArguments, [string]$InputBody)
  if ($CommandArguments | Where-Object { $_ -match '[\s"]' }) {
    throw 'GitHub command arguments must be simple flags and identifiers; send values through stdin.'
  }
  $startInfo = New-Object System.Diagnostics.ProcessStartInfo
  $startInfo.FileName = (Get-Command gh).Source
  $startInfo.Arguments = $CommandArguments -join ' '
  $startInfo.UseShellExecute = $false
  $startInfo.CreateNoWindow = $true
  $startInfo.RedirectStandardInput = $true
  $startInfo.RedirectStandardOutput = $true
  $startInfo.RedirectStandardError = $true
  $previousInputEncoding = [Console]::InputEncoding
  try {
    [Console]::InputEncoding = New-Object System.Text.UTF8Encoding($false)
    $process = [System.Diagnostics.Process]::Start($startInfo)
    $inputWriter = $process.StandardInput
  } finally {
    [Console]::InputEncoding = $previousInputEncoding
  }
  $stdout = $process.StandardOutput.ReadToEndAsync()
  $stderr = $process.StandardError.ReadToEndAsync()
  if ($PSBoundParameters.ContainsKey('InputBody')) {
    $inputWriter.Write($InputBody)
  }
  $inputWriter.Close()
  $process.WaitForExit()
  $result = $stdout.GetAwaiter().GetResult()
  $errors = $stderr.GetAwaiter().GetResult()
  if ($process.ExitCode -ne 0) { throw $errors }
  return $result
}

function Set-EnvironmentVariable {
  param([string]$Name, [string]$Value)
  $null = Invoke-GitHub -CommandArguments @('variable', 'set', $Name, '--repo', $Repository, '--env', $EnvironmentName) -InputBody $Value
}

function Set-EnvironmentSecret {
  param([string]$Name, [string]$Value)
  $null = Invoke-GitHub -CommandArguments @('secret', 'set', $Name, '--repo', $Repository, '--env', $EnvironmentName) -InputBody $Value
}

$metadata = (Invoke-GitHub -CommandArguments @('api', "repos/$Repository")) | ConvertFrom-Json
if ($metadata.id -ne 1475707024 -or $metadata.owner.id -ne 95013548) {
  throw 'The GitHub repository or owner identity does not match this deployment configuration.'
}
$oidc = (Invoke-GitHub -CommandArguments @('api', "repos/$Repository/actions/oidc/customization/sub")) | ConvertFrom-Json
$ExpectedSubjectPrefix = "repo:$($metadata.owner.login)@$($metadata.owner.id)/$($metadata.name)@$($metadata.id)"
if (-not $oidc.use_default -or -not $oidc.use_immutable_subject -or $oidc.sub_claim_prefix -ne $ExpectedSubjectPrefix) {
  throw 'The repository must use its default immutable OIDC subject; inspect its OIDC configuration.'
}
$project = (Invoke-Gcloud -CommandArguments @('projects', 'describe', $ProjectId, '--format=json')) | ConvertFrom-Json
$ProjectNumber = [string]$project.projectNumber
$ServiceAccount = "$ServiceAccountId@$ProjectId.iam.gserviceaccount.com"
$PoolName = "projects/$ProjectNumber/locations/global/workloadIdentityPools/$PoolId"
$ProviderName = "$PoolName/providers/$ProviderId"
$Subject = "$($oidc.sub_claim_prefix):environment:$EnvironmentName"
$Condition = "assertion.repository_id == '1475707024' && assertion.repository_owner_id == '95013548' && assertion.ref == 'refs/heads/main' && assertion.environment == 'production' && assertion.sub == '$Subject' && assertion.workflow_ref == '$Repository/.github/workflows/deploy.yml@refs/heads/main' && assertion.event_name in ['push', 'workflow_dispatch']"
$AttributeMapping = 'google.subject=assertion.sub,attribute.repository_id=assertion.repository_id,attribute.repository_owner_id=assertion.repository_owner_id,attribute.ref=assertion.ref,attribute.environment=assertion.environment,attribute.workflow_ref=assertion.workflow_ref'

$webConfig = @{}
foreach ($line in [System.IO.File]::ReadAllLines((Join-Path $WorkspacePath 'apps/client/.env.local'))) {
  if ($line -match '^\s*(VITE_FIREBASE_[A-Z_]+)\s*=\s*(.*?)\s*$') {
    $webConfig[$Matches[1]] = $Matches[2].Trim('"', "'")
  }
}
foreach ($name in @('VITE_FIREBASE_PROJECT_ID', 'VITE_FIREBASE_API_KEY', 'VITE_FIREBASE_AUTH_DOMAIN', 'VITE_FIREBASE_DATABASE_URL')) {
  if (-not $webConfig[$name]) { throw "$name is missing from the local web configuration." }
}
if ($webConfig.VITE_FIREBASE_PROJECT_ID -ne $ProjectId) { throw 'The local Firebase project does not match.' }
$allowlist = [System.IO.File]::ReadAllText((Join-Path $WorkspacePath 'apps/firestore/allowlist.local.json')) | ConvertFrom-Json
if ((@($allowlist.emails).Count + @($allowlist.domains).Count) -eq 0) { throw 'The local allowlist is empty.' }

Write-Output 'Enabling the APIs required by keyless deployment.'
$null = Invoke-Gcloud -CommandArguments @('services', 'enable', 'iam.googleapis.com', 'iamcredentials.googleapis.com', 'sts.googleapis.com', 'firebasedatabase.googleapis.com', 'serviceusage.googleapis.com', 'cloudresourcemanager.googleapis.com', 'firebase.googleapis.com', 'firebasehosting.googleapis.com', 'firebaserules.googleapis.com', 'firestore.googleapis.com', '--project', $ProjectId)

$accounts = @((Invoke-Gcloud -CommandArguments @('iam', 'service-accounts', 'list', '--project', $ProjectId, '--format=json')) | ConvertFrom-Json)
if (-not ($accounts | Where-Object { $_.email -eq $ServiceAccount })) {
  $null = Invoke-Gcloud -CommandArguments @('iam', 'service-accounts', 'create', $ServiceAccountId, '--project', $ProjectId, '--display-name', 'T3 Gather GitHub production deployment')
}
$roles = @((Invoke-Gcloud -CommandArguments @('iam', 'roles', 'list', '--project', $ProjectId, '--format=json')) | ConvertFrom-Json)
$roleAction = if ($roles | Where-Object { $_.name -eq "projects/$ProjectId/roles/$CustomRoleId" }) { 'update' } else { 'create' }
$null = Invoke-Gcloud -CommandArguments @('iam', 'roles', $roleAction, $CustomRoleId, '--project', $ProjectId, '--file', (Join-Path $PSScriptRoot 'ci-deployment.role.json'))
foreach ($role in @('roles/firebasehosting.admin', 'roles/firebaserules.admin', 'roles/datastore.indexAdmin', 'roles/serviceusage.apiKeysViewer', "projects/$ProjectId/roles/$CustomRoleId")) {
  $null = Invoke-Gcloud -CommandArguments @('projects', 'add-iam-policy-binding', $ProjectId, '--member', "serviceAccount:$ServiceAccount", '--role', $role, '--condition=None')
}

$pools = @((Invoke-Gcloud -CommandArguments @('iam', 'workload-identity-pools', 'list', '--location=global', '--project', $ProjectId, '--format=json')) | ConvertFrom-Json)
if (-not ($pools | Where-Object { $_.name -eq $PoolName })) {
  $null = Invoke-Gcloud -CommandArguments @('iam', 'workload-identity-pools', 'create', $PoolId, '--location=global', '--project', $ProjectId, '--display-name', 'T3 Gather production GitHub')
}
$providers = @((Invoke-Gcloud -CommandArguments @('iam', 'workload-identity-pools', 'providers', 'list', '--workload-identity-pool', $PoolId, '--location=global', '--project', $ProjectId, '--format=json')) | ConvertFrom-Json)
$providerAction = if ($providers | Where-Object { $_.name -eq $ProviderName }) { 'update-oidc' } else { 'create-oidc' }
$null = Invoke-Gcloud -CommandArguments @('iam', 'workload-identity-pools', 'providers', $providerAction, $ProviderId, '--workload-identity-pool', $PoolId, '--location=global', '--project', $ProjectId, '--issuer-uri=https://token.actions.githubusercontent.com', "--attribute-mapping=$AttributeMapping", "--attribute-condition=$Condition")
$null = Invoke-Gcloud -CommandArguments @('iam', 'service-accounts', 'add-iam-policy-binding', $ServiceAccount, '--project', $ProjectId, '--role=roles/iam.workloadIdentityUser', '--member', "principalSet://iam.googleapis.com/$PoolName/attribute.repository_id/1475707024", '--condition=None')

$environmentBody = @{ deployment_branch_policy = @{ protected_branches = $false; custom_branch_policies = $true } } | ConvertTo-Json -Compress
$null = Invoke-GitHub -CommandArguments @('api', '--method', 'PUT', "repos/$Repository/environments/$EnvironmentName", '--input', '-') -InputBody $environmentBody
$policies = (Invoke-GitHub -CommandArguments @('api', "repos/$Repository/environments/$EnvironmentName/deployment-branch-policies")) | ConvertFrom-Json
if ($policies.branch_policies | Where-Object { $_.name -ne 'main' -or $_.type -ne 'branch' }) {
  throw 'The production environment contains an unexpected branch policy; inspect it before proceeding.'
}
if (-not ($policies.branch_policies | Where-Object { $_.name -eq 'main' -and $_.type -eq 'branch' })) {
  $null = Invoke-GitHub -CommandArguments @('api', '--method', 'POST', "repos/$Repository/environments/$EnvironmentName/deployment-branch-policies", '--input', '-') -InputBody '{"name":"main","type":"branch"}'
}

Set-EnvironmentVariable -Name 'FIREBASE_PROJECT_ID' -Value $ProjectId
Set-EnvironmentVariable -Name 'GCP_WORKLOAD_IDENTITY_PROVIDER' -Value $ProviderName
Set-EnvironmentVariable -Name 'FIREBASE_SERVICE_ACCOUNT' -Value $ServiceAccount
foreach ($name in @('VITE_FIREBASE_AUTH_DOMAIN', 'VITE_FIREBASE_DATABASE_URL', 'VITE_FIREBASE_STORAGE_BUCKET', 'VITE_FIREBASE_MESSAGING_SENDER_ID', 'VITE_FIREBASE_APP_ID')) {
  if ($webConfig[$name]) { Set-EnvironmentVariable -Name $name -Value $webConfig[$name] }
}
Set-EnvironmentSecret -Name 'VITE_FIREBASE_API_KEY' -Value $webConfig.VITE_FIREBASE_API_KEY
Set-EnvironmentSecret -Name 'ALLOWLIST_EMAILS' -Value (@($allowlist.emails) -join ',')
Set-EnvironmentSecret -Name 'ALLOWLIST_DOMAINS' -Value (@($allowlist.domains) -join ',')
Write-Output 'Configured production deployment for main using repository and owner IDs, an environment-scoped identity, and no service account key.'
