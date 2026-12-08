# Builds MY SHULE locally and deploys it to the live Lightsail server.
# The server side (backup, Prisma regenerate, symlink repair, restart, health check, rollback)
# lives in deploy-remote.sh. Database schema changes are NOT applied here: migrate the live
# database separately, with a backup, before deploying code that needs new tables.
$ErrorActionPreference = 'Stop'
$Key = 'C:\Users\USER\Downloads\LightsailDefaultKey-ap-south-1.pem'
$Server = 'ubuntu@3.109.111.32'
$App = '/home/ubuntu/myshule-app'
$SshOpts = @('-o', 'ServerAliveInterval=15', '-o', 'ServerAliveCountMax=3', '-o', 'StrictHostKeyChecking=no', '-i', $Key)

npx prisma generate
if ($LASTEXITCODE -ne 0) { throw 'Prisma generate failed' }

npm run build
if ($LASTEXITCODE -ne 0) { throw 'Build failed' }

# The cache and dev folders are large and not needed by `next start`.
tar --exclude=.next/cache --exclude=.next/dev -czf dotnext.tar.gz .next
if ($LASTEXITCODE -ne 0) { throw 'Tar failed' }

scp @SshOpts dotnext.tar.gz "${Server}:$App/dotnext.tar.gz"
if ($LASTEXITCODE -ne 0) { throw 'SCP of build failed' }
scp @SshOpts prisma/schema.prisma "${Server}:$App/schema.prisma.new"
if ($LASTEXITCODE -ne 0) { throw 'SCP of schema failed' }
scp @SshOpts deploy-remote.sh "${Server}:$App/deploy-remote.sh"
if ($LASTEXITCODE -ne 0) { throw 'SCP of deploy script failed' }

Remove-Item dotnext.tar.gz

# Strip Windows line endings before running the server-side script.
ssh @SshOpts $Server "sed -i 's/\r$//' $App/deploy-remote.sh && bash $App/deploy-remote.sh"
if ($LASTEXITCODE -ne 0) { throw 'Remote deploy failed (it rolls back on a failed health check; see output above)' }
