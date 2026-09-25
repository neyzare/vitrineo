---
name: nestjs-conventions
description: Conventions NestJS du projet (API et worker). À utiliser pour tout code dans apps/api ou apps/worker.
---

# Conventions NestJS

- Un module par domaine fonctionnel : auth, users, sites, content, leads, analytics,
  domains, billing, ai, notifications, advice, gdpr. Controller fin, logique dans le service.
- DTO avec `class-validator`/`class-transformer`, `ValidationPipe` global
  (`whitelist: true, forbidNonWhitelisted: true, transform: true`). Types partagés exposés
  via `libs/shared/types`.
- Prisma via un `PrismaService` unique. Toute table métier filtrée par `siteId`
  (skill `multi-tenant-securite`).
- Config : `@nestjs/config` avec schéma de validation au démarrage (fail fast).
- Erreurs : exceptions HTTP Nest, filtre global, jamais de stack trace renvoyée au client.
- Files BullMQ via `@nestjs/bullmq` : l'API **enfile**, le worker **traite**. Jobs
  idempotents, retries avec backoff, nom de file = domaine (`notifications`, `ai`,
  `analytics`, `reports`, `google-sync`).
- Tâches planifiées : `@nestjs/schedule` dans le worker uniquement.
- Sécurité : Helmet, CORS strict (origine du dashboard), rate limiting `@nestjs/throttler`
  (surtout sur ingestion analytics, formulaires et auth).
- Webhooks (Stripe) : corps brut + vérification de signature, traitement idempotent.
- Documentation : Swagger (`@nestjs/swagger`) sur `/docs` en dev.
- Tests : unitaires sur les services (Prisma mocké), e2e avec supertest sur une base de test.
