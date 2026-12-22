#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# Ap Nutri — Regras de Firewall do Host (Isolamento de Homologação e WAN Zero)
# Restringe a porta de homologação (STAGING_PORT, padrão 8082/tcp) exclusivamente
# à LAN autorizada, Tailscale (100.64.0.0/10) e ZeroTier, sem expor 80/443 na WAN.
#
# Por segurança, executa em modo --dry-run por padrão.
# Para aplicar no host (requer root/sudo): sudo ./scripts/configure-host-firewall.sh --apply
# ==============================================================================

MODE="dry-run"
if [ "${1:-}" = "--apply" ]; then
  MODE="apply"
fi

STAGING_PORT="${STAGING_PORT:-8082}"
LAN_CIDR="${LAN_CIDR:-192.168.0.0/24}"
TAILSCALE_CIDR="${TAILSCALE_CIDR:-100.64.0.0/10}"
ZEROTIER_CIDR="${ZEROTIER_CIDR:-10.77.77.0/24}"
TAILSCALE_IF="${TAILSCALE_IF:-tailscale0}"
ZEROTIER_IF="${ZEROTIER_IF:-ztxooguc6r}"

run_cmd() {
  if [ "$MODE" = "apply" ]; then
    echo "+ $*"
    "$@"
  else
    echo "[dry-run] $*"
  fi
}

if [ "$MODE" = "apply" ] && [ "$(id -u)" -ne 0 ]; then
  echo "Erro: execute com sudo/root para aplicar regras (--apply)." >&2
  exit 1
fi

if command -v ufw >/dev/null 2>&1; then
  echo "Modo UFW (${MODE}) — porta staging=${STAGING_PORT}/tcp"
  run_cmd ufw allow from "$LAN_CIDR" to any port "$STAGING_PORT" proto tcp comment "ApNutri Staging LAN"
  run_cmd ufw allow in on "$TAILSCALE_IF" from "$TAILSCALE_CIDR" to any port "$STAGING_PORT" proto tcp comment "ApNutri Staging Tailscale"
  run_cmd ufw allow in on "$ZEROTIER_IF" from "$ZEROTIER_CIDR" to any port "$STAGING_PORT" proto tcp comment "ApNutri Staging ZeroTier"
  run_cmd ufw deny "$STAGING_PORT"/tcp comment "ApNutri Staging Deny WAN"
  run_cmd ufw deny 80/tcp comment "ApNutri Prod Zero WAN HTTP"
  run_cmd ufw deny 443/tcp comment "ApNutri Prod Zero WAN HTTPS"
  run_cmd ufw status verbose
else
  echo "UFW não detectado; gerando regras equivalentes em nftables (${MODE}):"
  cat <<EOF
table inet apnutri_filter {
  chain input {
    type filter hook input priority 0; policy accept;
    # Permitir staging apenas em Loopback, LAN, Tailscale e ZeroTier
    iifname "lo" tcp dport ${STAGING_PORT} accept
    ip saddr ${LAN_CIDR} tcp dport ${STAGING_PORT} accept
    iifname "${TAILSCALE_IF}" ip saddr ${TAILSCALE_CIDR} tcp dport ${STAGING_PORT} accept
    iifname "${ZEROTIER_IF}" ip saddr ${ZEROTIER_CIDR} tcp dport ${STAGING_PORT} accept
    tcp dport ${STAGING_PORT} drop
  }
}
EOF
  if [ "$MODE" = "apply" ]; then
    echo "Aviso: salve o bloco nftables acima em /etc/nftables.conf e aplique com 'nft -f /etc/nftables.conf'." >&2
  fi
fi
