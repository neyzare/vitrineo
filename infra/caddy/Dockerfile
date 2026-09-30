# Caddy avec le module DNS d'OVH (certificat générique des sous-domaines, défi DNS-01).
FROM caddy:2.10-builder AS builder
RUN xcaddy build --with github.com/caddy-dns/ovh

FROM caddy:2.10
COPY --from=builder /usr/bin/caddy /usr/bin/caddy
COPY Caddyfile /etc/caddy/Caddyfile
