import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { formatMonths } from '../core/format';
import { Seo } from '../core/seo';
import { SITE } from '../core/site';
import { LegalPage } from './legal-page';

/**
 * Politique de confidentialité (RGPD) : données des demandes de contact, durée de
 * conservation du site, droits des personnes, cookies et traceurs (aucun bandeau : seuls des
 * traceurs exemptés de consentement).
 */
@Component({
  selector: 'vs-privacy-page',
  imports: [LegalPage],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <vs-legal-page>
      <h1 class="font-display text-3xl font-bold tracking-[-0.02em] text-ink sm:text-4xl">
        Politique de confidentialité
      </h1>
      <section>
        <h2>Responsable du traitement</h2>
        <p>
          {{ legal.legalName }}, {{ business.address.street }}, {{ business.address.postalCode }}
          {{ business.address.city }}.
        </p>
      </section>
      <section>
        <h2>Données collectées</h2>
        <p>
          Lorsque vous nous contactez (formulaire ou appel), nous recevons les informations que vous
          nous transmettez : nom, téléphone, e-mail, commune et description de votre demande. Elles
          servent uniquement à vous répondre et à établir un devis.
        </p>
        <p>
          Sont joints à votre demande, pour savoir comment vous avez trouvé le site : la page depuis
          laquelle vous l’envoyez et sa provenance (moteur de recherche, carte, lien direct), telle
          que votre navigateur l’indique. Rien n’est joint si votre navigateur demande à ne pas être
          suivi. Si vous avez accepté la mesure avancée (voir « Cookies et traceurs »), s’y ajoutent
          les pages consultées pendant votre visite, la campagne qui vous a amené, le nombre de vos
          visites et la date de la première.
        </p>
        <p>
          Base légale : les mesures précontractuelles prises à votre demande (article 6.1.b du
          RGPD).
        </p>
      </section>
      <section>
        <h2>Destinataires</h2>
        <p>
          Vos informations sont réservées à {{ legal.legalName }}. Elles sont hébergées par Weboria,
          qui fournit ce site et agit comme sous-traitant, ainsi que par ses prestataires d’envoi
          d’e-mails et de SMS pour vous répondre. Le formulaire est protégé contre les envois
          automatiques par Cloudflare Turnstile, qui reçoit votre adresse IP et des informations
          techniques sur votre navigateur, et peut les traiter hors de l’Union européenne dans le
          cadre de clauses contractuelles types. Elles ne sont jamais vendues ni cédées.
        </p>
      </section>
      <section>
        <h2>Durée de conservation</h2>
        <p>
          Vos demandes sont conservées {{ retention }} après notre dernier échange, puis supprimées.
        </p>
      </section>
      <section>
        <h2>Cookies et traceurs</h2>
        <p>
          Ce site ne dépose aucun cookie et n’utilise aucun traceur publicitaire ou de réseau
          social. Les informations ci-dessous sont gardées dans le stockage de votre navigateur,
          jamais transmises à un tiers ni croisées avec d’autres sites.
        </p>
        <p>
          <strong>Mesure d’audience anonyme (sans consentement).</strong> Elle est réservée à ce
          site, ce qui la dispense de consentement (lignes directrices de la CNIL) : aucune adresse
          IP n’est conservée et aucun identifiant ne permet de vous suivre d’une visite à l’autre.
          Pour distinguer la première page d’une visite, sa provenance et la campagne qui vous amène
          (paramètres « utm » du lien), elle garde une information dans la mémoire de l’onglet
          (stockage de session), effacée à sa fermeture.
        </p>
        <p>
          <strong>Mesure avancée (avec votre accord).</strong> Si vous cliquez sur « Accepter » dans
          le bandeau, un identifiant aléatoire propre à ce site est gardé dans votre navigateur 13
          mois au plus, sans prolongation, avec le nombre de vos visites et la date de la première.
          Il permet de savoir si vous revenez, quelles pages vous consultez au cours d’une visite,
          et de rattacher ces informations à votre demande de contact. Finalité : comprendre ce qui
          amène les visiteurs à prendre contact et améliorer le site. Base légale : votre
          consentement (article 82 de la loi Informatique et Libertés, article 6.1.a du RGPD). Votre
          choix est gardé 6 mois ; vous pouvez le changer à tout moment avec le lien « Gérer les
          cookies » en bas de page : un refus efface l’identifiant. Refuser n’a aucune conséquence
          sur l’utilisation du site.
        </p>
        <p>
          Les statistiques brutes sont conservées 13 mois au plus. Pour n’être mesuré d’aucune
          façon, activez l’option « Ne pas me suivre » ou Global Privacy Control de votre navigateur
          : ce site la respecte, et le bandeau ne s’affiche pas.
        </p>
        <p>
          Le formulaire est protégé contre les envois automatiques par Cloudflare Turnstile, un
          dispositif de sécurité (voir « Destinataires »).
        </p>
      </section>
      <section>
        <h2>Vos droits</h2>
        <p>
          Vous pouvez accéder à vos données, les faire rectifier ou supprimer, en demander la
          limitation ou la portabilité, et vous opposer à leur traitement en nous écrivant
          {{ contactTarget }}. Vous pouvez aussi adresser une réclamation à la CNIL (cnil.fr).
        </p>
      </section>
    </vs-legal-page>
  `,
})
export class PrivacyPage {
  private readonly site = inject(SITE);
  protected readonly business = this.site.content.business;
  protected readonly legal = this.business.legal;
  protected readonly retention = formatMonths(this.site.retentionMonths);
  protected readonly contactTarget = this.business.email
    ? `à ${this.business.email}`
    : 'à l’adresse ci-dessus';

  constructor() {
    inject(Seo).apply({
      title: `Confidentialité - ${this.business.name}`,
      description: `Politique de confidentialité du site de ${this.business.name}.`,
      path: '/confidentialite',
    });
  }
}
