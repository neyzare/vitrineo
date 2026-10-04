import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';

/**
 * Passe à `true` une fois le texte validé par un juriste : l'avertissement disparaît.
 * Registre des traitements correspondant : docs/legal/registre-des-traitements.md.
 */
export const PRIVACY_POLICY_REVIEWED = false;

interface Section {
  title: string;
  paragraphs: string[];
  items?: string[];
}

const SECTIONS: readonly Section[] = [
  {
    title: 'Qui sommes-nous ?',
    paragraphs: [
      'Vitrio crée, héberge et suit les sites des professionnels indépendants. Le responsable de traitement est [raison sociale], [adresse], [SIREN]. Pour toute question sur vos données : [adresse e-mail dédiée].',
    ],
  },
  {
    title: 'Deux rôles selon les données',
    paragraphs: [
      'Pour les données de nos clients (votre compte, votre abonnement, votre site), Vitrio est responsable de traitement.',
      'Pour les demandes que les visiteurs envoient sur le site d’un client, le client est responsable de traitement et Vitrio agit pour son compte, comme sous-traitant. Pour exercer vos droits sur une demande envoyée à un professionnel, adressez-vous d’abord à lui ; nous l’aidons à y répondre.',
    ],
  },
  {
    title: 'Les données que nous traitons',
    paragraphs: ['Selon votre utilisation de Vitrio :'],
    items: [
      'Compte : nom, prénom, adresse e-mail, téléphone, mot de passe (jamais stocké en clair).',
      'Abonnement : formule, factures, résumé de la carte bancaire (le paiement est traité par Stripe).',
      'Site : textes, coordonnées professionnelles, photos (les métadonnées de position sont retirées).',
      'Demandes reçues par les sites : nom, coordonnées et message du visiteur, historique des échanges.',
      'Statistiques de visite : anonymes, sans cookie, sans adresse IP conservée, sans identifiant de visiteur.',
    ],
  },
  {
    title: 'Pourquoi et sur quelle base',
    paragraphs: [
      'Nous traitons ces données pour fournir le service souscrit (exécution du contrat), tenir notre comptabilité (obligation légale) et mesurer l’audience des sites de façon anonyme (intérêt légitime). Les notifications et récapitulatifs se règlent dans les paramètres.',
      'L’intelligence artificielle rédige les textes, rapports et conseils à partir de statistiques agrégées : les coordonnées des visiteurs et le nom des auteurs d’avis ne lui sont jamais transmis.',
    ],
  },
  {
    title: 'Combien de temps',
    paragraphs: [],
    items: [
      'Compte et site : pendant le contrat ; à la suppression du compte, le site est mis hors ligne aussitôt et les données sont effacées dans la foulée.',
      'Demandes reçues : supprimées automatiquement après la durée choisie par le professionnel (6 mois à 3 ans sans activité, 3 ans par défaut).',
      'Statistiques brutes : 13 mois au plus, ensuite seuls des totaux quotidiens anonymes restent.',
      'Factures : conservées pendant la durée imposée par la loi comptable [à préciser].',
    ],
  },
  {
    title: 'Qui y a accès',
    paragraphs: [
      'L’équipe Vitrio habilitée et nos prestataires, chacun pour sa mission : hébergement [nom, pays], envoi d’e-mails [nom, pays], SMS (Brevo), paiement (Stripe), noms de domaine (OVHcloud), rédaction par l’IA (Anthropic). Les transferts hors de l’Union européenne sont encadrés par [garanties à préciser]. Nous ne vendons aucune donnée.',
    ],
  },
  {
    title: 'Vos droits',
    paragraphs: [
      'Vous pouvez accéder à vos données, les rectifier, les effacer, en limiter le traitement, vous y opposer et les récupérer. Depuis votre espace, l’export complet et la suppression du compte se font en quelques clics (Paramètres, Données et RGPD). Vous pouvez aussi nous écrire à [adresse e-mail dédiée].',
      'Si vous estimez que vos droits ne sont pas respectés, vous pouvez saisir la CNIL (cnil.fr).',
    ],
  },
];

/** Politique de confidentialité de Vitrio (page publique, modèle à valider). */
@Component({
  selector: 'vt-privacy-page',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block min-h-dvh bg-background px-4 py-10 sm:px-8' },
  template: `
    <main class="mx-auto flex max-w-[720px] flex-col gap-6">
      <a routerLink="/" class="flex w-fit items-center gap-2.5" aria-label="Vitrio, accueil">
        <span
          class="flex size-8 items-center justify-center rounded-nav bg-primary font-display text-lg font-extrabold tracking-[-0.02em] text-surface"
          aria-hidden="true"
          >V</span
        >
        <span class="font-display text-xl font-bold tracking-[-0.02em] text-ink" aria-hidden="true"
          >Vitrio</span
        >
      </a>

      @if (!reviewed) {
        <p
          class="rounded-card border border-accent-border bg-accent-soft px-4 py-3 text-sm font-medium text-ink"
          role="note"
        >
          Document provisoire, en cours de relecture juridique.
        </p>
      }

      <div class="flex flex-col gap-2">
        <h1 class="font-display text-[30px] font-bold tracking-[-0.02em] text-ink">
          Politique de confidentialité
        </h1>
        <p class="text-sm text-muted">Dernière mise à jour : 4 octobre 2026</p>
      </div>

      <div class="flex flex-col gap-6 rounded-card border border-line bg-surface p-5 sm:p-8">
        @for (section of sections; track section.title) {
          <section class="flex flex-col gap-2.5">
            <h2 class="text-base font-semibold text-ink">{{ section.title }}</h2>
            @for (paragraph of section.paragraphs; track $index) {
              <p class="text-[15px] leading-[1.6] text-ink-2">{{ paragraph }}</p>
            }
            @if (section.items) {
              <ul class="flex list-disc flex-col gap-1.5 pl-5 text-[15px] leading-[1.6] text-ink-2">
                @for (item of section.items; track $index) {
                  <li>{{ item }}</li>
                }
              </ul>
            }
          </section>
        }
      </div>
    </main>
  `,
})
export class PrivacyPage {
  protected readonly reviewed = PRIVACY_POLICY_REVIEWED;
  protected readonly sections = SECTIONS;
}
