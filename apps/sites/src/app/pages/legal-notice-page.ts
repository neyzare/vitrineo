import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Seo } from '../core/seo';
import { HOSTING, SITE } from '../core/site';
import { LegalPage } from './legal-page';

/**
 * Mentions légales (LCEN, art. 6), générées depuis les informations de l'entreprise : éditeur,
 * immatriculation, directeur de la publication, assurance professionnelle, médiateur de la
 * consommation (C. conso. L616-1) et hébergeur (configuration du serveur).
 */
@Component({
  selector: 'vs-legal-notice-page',
  imports: [LegalPage],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <vs-legal-page>
      <h1 class="font-display text-3xl font-bold tracking-[-0.02em] text-ink sm:text-4xl">
        Mentions légales
      </h1>
      <section>
        <h2>Éditeur du site</h2>
        <p>
          {{ legal.legalName }}, {{ legal.legalForm }}
          @if (legal.shareCapital) {
            au capital de {{ legal.shareCapital }}
          }
        </p>
        <p>
          {{ business.address.street }}, {{ business.address.postalCode }}
          {{ business.address.city }}
        </p>
        <p>SIRET : {{ legal.siret }}</p>
        @if (legal.registration) {
          <p>Immatriculation : {{ legal.registration }}</p>
        }
        @if (legal.vatNumber) {
          <p>TVA intracommunautaire : {{ legal.vatNumber }}</p>
        }
        <p>
          Téléphone : {{ business.phone }}
          @if (business.email) {
            <br />E-mail : {{ business.email }}
          }
        </p>
        <p>Directeur de la publication : {{ legal.director }}</p>
      </section>
      @if (legal.insurance; as insurance) {
        <section>
          <h2>Assurance professionnelle</h2>
          <p>
            {{ insurance.insurer }}, contrat n° {{ insurance.policyNumber }}
            @if (insurance.coverage) {
              <br />Couverture géographique : {{ insurance.coverage }}
            }
          </p>
        </section>
      }
      @if (legal.mediator; as mediator) {
        <section>
          <h2>Médiation de la consommation</h2>
          <p>
            En cas de litige, vous pouvez recourir gratuitement au médiateur de la consommation :
            {{ mediator.name }}, {{ mediator.url }}.
          </p>
        </section>
      }
      <section>
        <h2>Hébergement</h2>
        <p>{{ hosting.name }}<br />{{ hosting.address }}<br />Téléphone : {{ hosting.phone }}</p>
        <p>Site conçu et maintenu avec Weboria.</p>
      </section>
      <section>
        <h2>Propriété intellectuelle</h2>
        <p>
          Les textes, photos et éléments graphiques de ce site appartiennent à
          {{ legal.legalName }} ou sont utilisés avec autorisation. Toute reproduction sans accord
          préalable est interdite.
        </p>
      </section>
    </vs-legal-page>
  `,
})
export class LegalNoticePage {
  private readonly site = inject(SITE);
  protected readonly business = this.site.content.business;
  protected readonly legal = this.business.legal;
  protected readonly hosting = inject(HOSTING);

  constructor() {
    inject(Seo).apply({
      title: `Mentions légales - ${this.business.name}`,
      description: `Mentions légales du site de ${this.business.name}.`,
      path: '/mentions-legales',
    });
  }
}
