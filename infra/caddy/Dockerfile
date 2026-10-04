# Caddy d'entrée : module DNS Cloudflare (certificat générique des sous-domaines, défi DNS-01)
# et plages d'adresses de Cloudflare tenues à jour (trusted_proxies, IP réelle des visiteurs).
FROM caddy:2.10-builder AS builder
# Modules épinglés : le binaire qui porte les certificats doit être reproductible.
RUN xcaddy build \
      --with github.com/caddy-dns/cloudflare@v0.2.4 \
      --with github.com/WeidiDeng/caddy-cloudflare-ip@v0.0.0-20231130002422-f53b62aa13cb

FROM caddy:2.10
COPY --from=builder /usr/bin/caddy /usr/bin/caddy
COPY Caddyfile /etc/caddy/Caddyfile
