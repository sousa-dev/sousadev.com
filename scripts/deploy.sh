#!/usr/bin/env bash
# Build and publish sousadev.com on this machine (Caddy + systemd).
#
#   scripts/deploy.sh             pull main, build, verify, publish a new release
#   scripts/deploy.sh --no-pull   publish the working tree as it is
#   scripts/deploy.sh rollback    switch back to the previous release
#
# scripts/auto-deploy.sh calls this from the systemd timers in deploy/: on every
# push to main, once a night, and after a change in the blog hub.
#
# Each release lives in /srv/sousadev/releases/<time>-<commit> and
# /srv/sousadev/current points at the live one, so a switch is atomic and a
# failed build never touches the running site. The server config in deploy/ is
# reinstalled on every run so the machine always matches the repository.
set -euo pipefail

BASE=/srv/sousadev
RELEASES="$BASE/releases"
KEEP=5
ENV_FILE=/etc/sousadev/proposal.env
BLOG_ENV_FILE=/etc/sousadev/blog.env
REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

# Posts synced from the blog hub, read by the build (src/lib/hub.ts). Set here so
# timer builds and deploys run by hand use the same files.
export BLOG_CONTENT_DIR="${BLOG_CONTENT_DIR:-/var/lib/sousadev-blog}"

log() { printf '\n==> %s\n' "$*"; }

# One deploy at a time, whether started by hand or by a timer.
exec 9>/run/lock/sousadev-deploy.lock
flock -w 1200 9 || { echo "another deploy is still running" >&2; exit 1; }

activate() {
  sudo ln -sfn "$1" "$BASE/current.next"
  sudo mv -T "$BASE/current.next" "$BASE/current"
  sudo systemctl restart sousadev-proposal
  sudo systemctl reload caddy
  # The blog receiver never decides a deploy: if it is down the hub retries, and
  # the site itself is fine. A release from before it existed has no such file.
  if [[ -f "$1/server/blog-server.mjs" ]]; then
    sudo systemctl reset-failed sousadev-blog 2>/dev/null || true
    sudo systemctl restart sousadev-blog || echo "warning: sousadev-blog did not restart" >&2
  else
    sudo systemctl stop sousadev-blog 2>/dev/null || true
  fi
}

check_endpoint() {
  # A GET must reach the handler and be refused with 405.
  for _ in 1 2 3 4 5; do
    code=$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8787/api/proposal || true)
    [[ "$code" == 405 ]] && return 0
    sleep 1
  done
  echo "proposal endpoint is not answering (last status: $code)" >&2
  return 1
}

check_blog() {
  # A GET must reach the receiver and be refused with 405. Only a warning.
  for _ in 1 2 3 4 5; do
    code=$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8790/api/blog-hub/sync || true)
    [[ "$code" == 405 ]] && return 0
    sleep 1
  done
  echo "warning: blog receiver is not answering (last status: $code)" >&2
}

if [[ "${1:-}" == rollback ]]; then
  current=$(readlink -f "$BASE/current")
  previous=$(ls -1d "$RELEASES"/*/ | sed 's:/$::' | grep -vxF "$current" | sort | tail -n 1)
  [[ -n "$previous" ]] || { echo "no previous release to roll back to" >&2; exit 1; }
  log "Rolling back to $(basename "$previous")"
  activate "$previous"
  check_endpoint
  sudo rm -rf "$current"
  log "Live: $(basename "$previous")"
  exit 0
fi

cd "$REPO"

if [[ "${1:-}" != --no-pull ]]; then
  log "Pulling main"
  git pull --ff-only
  # Bash is still running the script from before the pull. Start the new one, so
  # a commit that changes this file is deployed by its own version.
  exec "$REPO/scripts/deploy.sh" --no-pull
fi

[[ -f "$ENV_FILE" ]] || echo "warning: $ENV_FILE is missing; the form will answer 503" >&2
[[ -f "$BLOG_ENV_FILE" ]] || echo "warning: $BLOG_ENV_FILE is missing; blog hub pings will get 503" >&2

log "Installing dependencies"
npm ci --no-audit --no-fund

log "Building"
npm run build
npm run check:output

release="$RELEASES/$(date -u +%Y%m%d%H%M%S)-$(git rev-parse --short HEAD)"
log "Staging $(basename "$release")"
sudo mkdir -p "$release/server"
sudo rsync -a --delete dist/ "$release/public/"
sudo install -m 644 server/proposal-handler.mjs server/node-server.mjs \
  server/blog-server.mjs server/blog-sync.mjs "$release/server/"
node scripts/own-slugs.mjs | sudo tee "$release/server/own-slugs.json" >/dev/null
sudo chmod -R a+rX "$release"

log "Installing server config"
out=$(sudo caddy validate --config deploy/Caddyfile --adapter caddyfile 2>&1) || { echo "$out" >&2; exit 1; }
sudo install -m 644 deploy/Caddyfile /etc/caddy/Caddyfile
for unit in deploy/*.service deploy/*.timer deploy/*.path; do
  sudo install -m 644 "$unit" "/etc/systemd/system/$(basename "$unit")"
done
sudo systemctl daemon-reload
sudo systemctl enable --quiet sousadev-proposal sousadev-blog
sudo systemctl enable --quiet --now sousadev-autodeploy.timer sousadev-nightly-deploy.timer

log "Switching to the new release"
previous=$(readlink -f "$BASE/current" 2>/dev/null || true)
activate "$release"
if ! check_endpoint; then
  if [[ -n "$previous" && -d "$previous" ]]; then
    echo "restoring $(basename "$previous")" >&2
    activate "$previous"
  fi
  exit 1
fi

check_blog
# After the switch: the receiver creates the directory this unit watches.
sudo systemctl enable --quiet --now sousadev-blog-rebuild.path

log "Pruning old releases (keeping $KEEP)"
ls -1d "$RELEASES"/*/ | sed 's:/$::' | sort | head -n -"$KEEP" | xargs -r sudo rm -rf

log "Live: $(basename "$release")"
