import { createHash } from 'node:crypto';
import type { Ingress } from './env';

/** Disponibilité et prix d'un nom (création, 1 an). */
export interface DomainOffer {
  hostname: string;
  available: boolean;
  /** Prix HT de la première année, en centimes ; `null` si le nom n'est pas proposé. */
  priceCents: number | null;
}

/** Titulaire du domaine : l'entreprise de l'artisan (le domaine lui appartient). */
export interface RegistrantContact {
  legalName: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  street: string;
  postalCode: string;
  city: string;
  /** SIREN (9 chiffres), exigé par l'AFNIC pour une entreprise en `.fr`. */
  siren: string | null;
}

/** `blocked` : action humaine nécessaire (paiement du compte refusé, documents demandés). */
export type OrderState = 'pending' | 'delivered' | 'failed' | 'blocked';

/**
 * Registrar des domaines inclus dans la formule. La commande se fait en étapes enregistrées
 * par l'appelant (panier, commande, livraison) : une relance reprend là où elle s'est
 * arrêtée, sans jamais payer deux fois.
 */
export interface DomainRegistrar {
  readonly sandbox: boolean;
  check(hostname: string, timeoutMs?: number): Promise<DomainOffer>;
  /** Panier prêt à payer (domaine 1 an, titulaire configuré), avec son prix HT final. */
  createCart(
    hostname: string,
    owner: RegistrantContact,
  ): Promise<{ cartId: string; priceCents: number }>;
  /**
   * Prix HT du panier, relu juste avant de payer (domaines premium, hausse de prix). `null` :
   * panier expiré chez le registrar, à recréer.
   */
  cartPrice(cartId: string): Promise<number | null>;
  /** Le domaine est déjà sur notre compte (commande déjà passée, relance). */
  owns(hostname: string): Promise<boolean>;
  checkout(cartId: string): Promise<{ orderId: string }>;
  orderState(orderId: string): Promise<OrderState>;
  /** Zone DNS : apex vers le proxy des sites, `www` en CNAME. */
  configureDns(hostname: string, ingress: Ingress): Promise<void>;
  setAutoRenew(hostname: string, enabled: boolean): Promise<void>;
  expiration(hostname: string): Promise<Date | null>;
  /** Déverrouille le domaine et renvoie son code de transfert (AuthInfo). */
  transferCode(hostname: string): Promise<string>;
}

/** Prix HT d'une année en bac à sable, en centimes, par extension. */
const SANDBOX_PRICES: Record<string, number> = {
  fr: 699,
  com: 1099,
  net: 1299,
  eu: 599,
  org: 1299,
  bzh: 3900,
  paris: 3000,
  io: 4500,
};

/** Noms déjà pris en bac à sable (libellé sans extension). */
const SANDBOX_TAKEN = new Set([
  'plombier',
  'plombier-orleans',
  'boulangerie',
  'coiffure',
  'electricien',
  'google',
  'weboria',
]);

/**
 * Registrar simulé (développement, CI) : prix fixes par extension, quelques noms « pris »,
 * commande livrée immédiatement, DNS sans effet. Aucun appel externe, aucun achat.
 */
export class SandboxRegistrar implements DomainRegistrar {
  readonly sandbox = true;

  async check(hostname: string): Promise<DomainOffer> {
    const [label = '', ...rest] = hostname.split('.');
    const price = SANDBOX_PRICES[rest.join('.')];
    const available = price !== undefined && !SANDBOX_TAKEN.has(label) && label.length > 3;
    return { hostname, available, priceCents: available ? price : null };
  }

  async createCart(hostname: string): Promise<{ cartId: string; priceCents: number }> {
    const offer = await this.check(hostname);
    if (!offer.available || offer.priceCents === null) {
      throw new Error(`Bac à sable : ${hostname} n'est pas disponible.`);
    }
    return { cartId: `sandbox-cart-${hostname}`, priceCents: offer.priceCents };
  }

  async cartPrice(cartId: string): Promise<number> {
    const offer = await this.check(cartId.replace(/^sandbox-cart-/, ''));
    return offer.priceCents ?? Number.MAX_SAFE_INTEGER;
  }

  async owns(): Promise<boolean> {
    return false;
  }

  async checkout(cartId: string): Promise<{ orderId: string }> {
    return { orderId: cartId.replace(/^sandbox-cart-/, 'sandbox-order-') };
  }

  async orderState(): Promise<OrderState> {
    return 'delivered';
  }

  async configureDns(): Promise<void> {
    // Aucune zone en bac à sable.
  }

  async setAutoRenew(): Promise<void> {
    // Aucun renouvellement en bac à sable.
  }

  async expiration(): Promise<Date | null> {
    // Inconnue : l'appelant compte un an depuis l'enregistrement.
    return null;
  }

  async transferCode(hostname: string): Promise<string> {
    const digest = createHash('sha256').update(`sandbox:${hostname}`).digest('hex');
    return `SANDBOX-${digest.slice(0, 12).toUpperCase()}`;
  }
}
