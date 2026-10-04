# Caddy d'entrée : module DNS Cloudflare (certificat générique des sous-domaines, défi DNS-01)
# et plages d'adresses de Cloudflare tenues à jour (trusted_proxies, IP réelle des visiteurs).
FROM caddy:2.10-builder AS builder
RUN xcaddy build \
      --with github.com/caddy-dns/cloudflare \
      --with github.com/WeidiDeng/caddy-cloudflare-ip

FROM caddy:2.10
COPY --from=builder /usr/bin/caddy /usr/bin/caddy
COPY Caddyfile /etc/caddy/Caddyfile
