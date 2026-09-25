# Étape 03 — Authentification et accès aux sites (structurante)

API :
- Module auth : inscription e-mail + mot de passe (argon2), connexion, déconnexion,
  mot de passe oublié (e-mail via le worker), Google OAuth.
- Session en cookie httpOnly/Secure/SameSite=Lax (ou JWT court + refresh en cookie),
  justifie le choix.
- `SiteAccessGuard` + décorateur `@CurrentSite()` : résout le site actif de l'utilisateur
  (en-tête ou route) et vérifie l'appartenance. Rate limiting sur les routes d'auth.
Dashboard :
- Écran Connexion selon `design/maquettes/Connexion.html`, guard de routes, intercepteur
  HTTP (cookies, gestion 401), sélecteur de site dans la sidebar.
Tests e2e : un utilisateur ne peut pas accéder aux données d'un site dont il n'est pas membre.

Terminé quand : on se connecte avec le compte du seed, les routes protégées fonctionnent,
les tests d'isolation passent.
