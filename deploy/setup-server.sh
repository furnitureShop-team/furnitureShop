#!/usr/bin/env bash
# Server bootstrap (Ubuntu), run once as root:
#   bash setup-server.sh "<deploy public key>"
set -Eeuo pipefail

DEPLOY_PUBKEY="${1:?Pass the public key of the GitHub Actions deploy key as the first argument}"
APP_DIR=/opt/furnitureshop

echo "==> Installing Docker"
if ! command -v docker >/dev/null; then
  apt-get update
  apt-get install -y ca-certificates curl
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" \
    > /etc/apt/sources.list.d/docker.list
  apt-get update
  apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
fi
systemctl enable --now docker

echo "==> Swap"
if ! swapon --show | grep -q .; then
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

echo "==> Deploy user"
id deploy >/dev/null 2>&1 || adduser --disabled-password --gecos "" deploy
usermod -aG docker deploy
install -d -m 700 -o deploy -g deploy /home/deploy/.ssh
grep -qxF "$DEPLOY_PUBKEY" /home/deploy/.ssh/authorized_keys 2>/dev/null \
  || echo "$DEPLOY_PUBKEY" >> /home/deploy/.ssh/authorized_keys
chown deploy:deploy /home/deploy/.ssh/authorized_keys
chmod 600 /home/deploy/.ssh/authorized_keys

echo "==> App directory"
install -d -m 750 -o deploy -g deploy "$APP_DIR" "$APP_DIR/backups"

echo "==> Firewall"
apt-get install -y ufw
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw --force enable

echo "==> Nightly backup (03:15 Asia/Bishkek = 21:15 UTC; the server clock is UTC)"
cat > /etc/cron.d/furnitureshop-backup <<CRON
15 21 * * * deploy $APP_DIR/backup.sh >> $APP_DIR/backups/backup.log 2>&1
CRON
chmod 644 /etc/cron.d/furnitureshop-backup

echo "==> Automatic security updates"
apt-get install -y unattended-upgrades
dpkg-reconfigure -f noninteractive unattended-upgrades

cat <<EOF

Done. Next steps:
  1. Create $APP_DIR/.env from .env.production.example (as root, then: chown deploy:deploy $APP_DIR/.env; chmod 600 $APP_DIR/.env)
  2. Check that 'ssh deploy@<server-ip>' works with the deploy key.
     Fill in BACKUP_S3_* in .env; after the first deploy check: sudo -u deploy $APP_DIR/backup.sh
  3. Disable password logins: set 'PasswordAuthentication no' in /etc/ssh/sshd_config
     (only after you have your own SSH key on the server!), then: systemctl restart ssh
EOF
