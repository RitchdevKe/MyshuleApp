#!/usr/bin/env bash
# Runs ON THE SERVER, called by deploy.ps1 after it uploads dotnext.tar.gz and schema.prisma.new.
# Backs up the live build, regenerates Prisma if the schema changed, swaps in the new build,
# restarts pm2 and rolls back automatically if the login page does not come up.
set -euo pipefail

APP=/home/ubuntu/myshule-app
BACKUPS=/home/ubuntu/backups
PORT=3000
cd "$APP"

stamp=$(date +%Y%m%d_%H%M%S)
mkdir -p "$BACKUPS"

echo "==> Backing up current build"
tar -czf "$BACKUPS/myshule_app_next_$stamp.tar.gz" .next prisma/schema.prisma
# Keep the 5 newest build backups.
ls -1t "$BACKUPS"/myshule_app_next_*.tar.gz | tail -n +6 | xargs -r rm -f

echo "==> Unpacking new build"
[ -d .deploy-stage ] && chmod -R u+w .deploy-stage
rm -rf .deploy-stage && mkdir .deploy-stage
# Skip the contents of Turbopack's external package folders (.next/node_modules/<pkg>-<hash>):
# a Windows build can pack them read-only, which makes extraction fail, and they are
# replaced by symlinks to the server's own node_modules below anyway.
tar -xzf dotnext.tar.gz -C .deploy-stage \
  --exclude='.next/node_modules/@*/*/*' --exclude='.next/node_modules/[!@]*/*'
chmod -R u+w .deploy-stage

# Turbopack loads server externals (e.g. Prisma) through symlinks named <package>-<16 hex>
# in .next/node_modules. A build packed on Windows loses them, so rebuild them here.
echo "==> Relinking Turbopack externals"
nm=.deploy-stage/.next/node_modules
if [ -d "$nm" ]; then
  for entry in "$nm"/* "$nm"/@*/*; do
    [ -e "$entry" ] || [ -L "$entry" ] || continue
    name=$(basename "$entry")
    [[ "$name" =~ ^(.+)-[0-9a-f]{16}$ ]] || continue
    pkg=${BASH_REMATCH[1]}
    parent=$(basename "$(dirname "$entry")")
    if [[ "$parent" == @* ]]; then
      target="../../../node_modules/$parent/$pkg"; real="$APP/node_modules/$parent/$pkg"
    else
      target="../../node_modules/$pkg"; real="$APP/node_modules/$pkg"
    fi
    [ -d "$real" ] || { echo "Missing $real on the server (run npm ci?)"; exit 1; }
    rm -rf "$entry"
    ln -s "$target" "$entry"
    echo "    $name -> $target"
  done
fi

if [ -f schema.prisma.new ] && ! cmp -s schema.prisma.new prisma/schema.prisma; then
  echo "==> Prisma schema changed: regenerating client"
  cp schema.prisma.new prisma/schema.prisma
  npx prisma generate
fi
rm -f schema.prisma.new

echo "==> Swapping build and restarting"
rm -rf .next.old
mv .next .next.old
mv .deploy-stage/.next .next
rm -rf .deploy-stage dotnext.tar.gz
pm2 restart myshule >/dev/null

code=000
for _ in $(seq 1 15); do
  sleep 2
  code=$(curl -s -o /dev/null -w '%{http_code}' "http://localhost:$PORT/login" || true)
  [ "$code" = "200" ] && break
done

if [ "$code" != "200" ]; then
  echo "!! /login returned $code after deploy; rolling back to the previous build"
  rm -rf .next && mv .next.old .next
  tar -xzf "$BACKUPS/myshule_app_next_$stamp.tar.gz" prisma/schema.prisma
  npx prisma generate >/dev/null 2>&1 || true
  pm2 restart myshule >/dev/null
  pm2 logs myshule --err --lines 20 --nostream || true
  exit 1
fi

rm -rf .next.old
echo "==> Deploy OK: /login returned 200 (backup: $BACKUPS/myshule_app_next_$stamp.tar.gz)"
