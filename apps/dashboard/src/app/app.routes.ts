import { isDevMode } from '@angular/core';
import { Route } from '@angular/router';
import { featureGuard } from './billing/feature-guard';
import { authGuard, guestGuard, hasSiteGuard } from './core/auth/auth-guards';
import {
  launchedGuard,
  onboardingStepGuard,
  resumeOnboardingGuard,
} from './onboarding/onboarding-guards';

export const appRoutes: Route[] = [
  {
    path: 'connexion',
    canActivate: [guestGuard],
    title: 'Connexion - Weboria',
    loadComponent: () => import('./auth/login').then((m) => m.Login),
  },
  {
    path: 'creer-mon-site',
    canActivate: [guestGuard],
    title: 'Créer mon compte - Weboria',
    loadComponent: () => import('./auth/signup').then((m) => m.Signup),
  },
  {
    path: 'mot-de-passe-oublie',
    canActivate: [guestGuard],
    title: 'Mot de passe oublié - Weboria',
    loadComponent: () => import('./auth/forgot-password').then((m) => m.ForgotPassword),
  },
  {
    // Sans guard : le lien de l'e-mail doit fonctionner même avec une session ouverte.
    path: 'verifier-email',
    title: 'Confirmation de l’adresse - Weboria',
    loadComponent: () => import('./auth/verify-email').then((m) => m.VerifyEmail),
  },
  {
    path: 'reinitialiser-mot-de-passe',
    title: 'Nouveau mot de passe - Weboria',
    loadComponent: () => import('./auth/reset-password').then((m) => m.ResetPassword),
  },
  {
    // Inscription en 6 étapes (maquettes Onb1 à Onb6), hors du cadre du tableau de bord.
    path: 'inscription',
    canActivate: [authGuard],
    children: [
      {
        // Retour de Stripe Checkout : attend la mise en ligne faite par le serveur.
        path: 'paiement',
        title: 'Paiement confirmé - Weboria',
        loadComponent: () =>
          import('./onboarding/payment-return-page').then((m) => m.PaymentReturnPage),
      },
      {
        path: 'succes',
        canActivate: [launchedGuard],
        title: 'Votre site est en ligne - Weboria',
        loadComponent: () => import('./onboarding/success-page').then((m) => m.SuccessPage),
      },
      {
        path: '',
        loadComponent: () =>
          import('./onboarding/onboarding-layout').then((m) => m.OnboardingLayout),
        children: [
          {
            path: '',
            pathMatch: 'full',
            canActivate: [resumeOnboardingGuard],
            children: [],
          },
          {
            path: 'metier',
            canActivate: [onboardingStepGuard(1)],
            title: 'Votre métier - Weboria',
            loadComponent: () => import('./onboarding/trade-step').then((m) => m.TradeStep),
          },
          {
            path: 'activite',
            canActivate: [onboardingStepGuard(2)],
            title: 'Votre activité - Weboria',
            loadComponent: () => import('./onboarding/activity-step').then((m) => m.ActivityStep),
          },
          {
            path: 'style',
            canActivate: [onboardingStepGuard(3)],
            title: 'Votre style - Weboria',
            loadComponent: () => import('./onboarding/style-step').then((m) => m.StyleStep),
          },
          {
            path: 'domaine',
            canActivate: [onboardingStepGuard(4)],
            title: 'Votre adresse - Weboria',
            loadComponent: () => import('./onboarding/domain-step').then((m) => m.DomainStep),
          },
          {
            path: 'formule',
            canActivate: [onboardingStepGuard(5)],
            title: 'Votre formule - Weboria',
            loadComponent: () => import('./onboarding/plan-step').then((m) => m.PlanStep),
          },
        ],
      },
    ],
  },
  {
    // Lien de l'e-mail d'invitation : page publique, l'acceptation exige une session.
    path: 'invitation',
    title: 'Invitation - Weboria',
    loadComponent: () => import('./settings/invitation-page').then((m) => m.InvitationPage),
  },
  {
    path: 'confidentialite',
    title: 'Politique de confidentialité - Weboria',
    data: { document: 'privacy' },
    loadComponent: () => import('./legal/legal-document-page').then((m) => m.LegalDocumentPage),
  },
  {
    path: 'cgv',
    title: 'Conditions générales de vente - Weboria',
    data: { document: 'terms' },
    loadComponent: () => import('./legal/legal-document-page').then((m) => m.LegalDocumentPage),
  },
  {
    path: 'compte-supprime',
    title: 'Compte supprimé - Weboria',
    loadComponent: () => import('./settings/account-deleted').then((m) => m.AccountDeleted),
  },
  {
    // Planche du design system : disponible en développement uniquement.
    path: 'styleguide',
    canMatch: [() => isDevMode()],
    loadComponent: () => import('./styleguide/styleguide').then((m) => m.Styleguide),
  },
  {
    path: '',
    canActivate: [authGuard],
    loadComponent: () => import('./shell/shell').then((m) => m.Shell),
    children: [
      {
        path: '',
        pathMatch: 'full',
        canActivate: [hasSiteGuard],
        title: 'Accueil - Weboria',
        loadComponent: () => import('./home/home').then((m) => m.Home),
      },
      {
        path: 'prospects',
        canActivate: [hasSiteGuard, featureGuard('leads')],
        title: 'Prospects - Weboria',
        loadComponent: () => import('./prospects/prospects').then((m) => m.Prospects),
        children: [
          {
            path: ':leadId',
            title: 'Fiche prospect - Weboria',
            loadComponent: () => import('./prospects/lead-page').then((m) => m.LeadPage),
          },
        ],
      },
      {
        path: 'visibilite',
        canActivate: [hasSiteGuard],
        title: 'Visibilité - Weboria',
        loadComponent: () => import('./visibility/visibility').then((m) => m.Visibility),
      },
      {
        path: 'mon-site',
        canActivate: [hasSiteGuard],
        // Avant de quitter l'écran : le brouillon en attente est enregistré.
        canDeactivate: [(editor: { canLeave: () => Promise<boolean> }) => editor.canLeave()],
        title: 'Mon site - Weboria',
        loadComponent: () => import('./site-editor/site-editor').then((m) => m.SiteEditor),
      },
      {
        path: 'conseils',
        canActivate: [hasSiteGuard, featureGuard('advice')],
        title: 'Conseils IA - Weboria',
        loadComponent: () => import('./advice/advice-page').then((m) => m.AdvicePage),
      },
      {
        path: 'conseils/rapports/:reportId',
        canActivate: [hasSiteGuard, featureGuard('advice')],
        title: 'Rapport mensuel - Weboria',
        loadComponent: () => import('./advice/report-page').then((m) => m.ReportPage),
      },
      {
        path: 'conseils/avis',
        canActivate: [hasSiteGuard, featureGuard('advice')],
        title: 'Avis Google - Weboria',
        loadComponent: () => import('./advice/reviews-page').then((m) => m.ReviewsPage),
      },
      {
        path: 'rendez-vous',
        canActivate: [hasSiteGuard, featureGuard('appointments')],
        title: 'Rendez-vous - Weboria',
        loadComponent: () =>
          import('./appointments/appointments-page').then((m) => m.AppointmentsPage),
      },
      {
        path: 'abonnement',
        canActivate: [hasSiteGuard],
        title: 'Abonnement - Weboria',
        loadComponent: () => import('./billing/billing-page').then((m) => m.BillingPage),
      },
      {
        path: 'abonnement/domaines',
        canActivate: [hasSiteGuard],
        title: 'Nom de domaine - Weboria',
        loadComponent: () => import('./domains/domains-page').then((m) => m.DomainsPage),
      },
      {
        path: 'parametres',
        canActivate: [hasSiteGuard],
        title: 'Paramètres - Weboria',
        loadComponent: () => import('./settings/settings-page').then((m) => m.SettingsPage),
      },
      {
        path: 'parametres/:tab',
        canActivate: [hasSiteGuard],
        title: 'Paramètres - Weboria',
        loadComponent: () => import('./settings/settings-page').then((m) => m.SettingsPage),
      },
      // Ancienne page d'attente (avant l'onboarding) : l'inscription la remplace.
      { path: 'bienvenue', redirectTo: '/inscription' },
    ],
  },
  { path: '**', redirectTo: '' },
];
