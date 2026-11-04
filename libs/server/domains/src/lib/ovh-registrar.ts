import type { Ingress } from './env';
import { OvhClient, OvhError } from './ovh-client';
import type { DomainOffer, DomainRegistrar, OrderState, RegistrantContact } from './registrar';

/** Offre d'un nom dans un panier OVH (`GET /order/cart/{id}/domain?domain=`). */
interface OvhDomainProduct {
  action: string;
  orderable: boolean;
  pricingMode?: string;
  prices: { label: string; price: { value: number } }[];
}

interface OvhRecord {
  id: number;
}

/** Panier de recherche réutilisé (un panier OVH expire, on en recrée un avant). */
const SEARCH_CART_TTL_MS = 30 * 60_000;

/** Téléphone au format OVH (`+33.612345678`) depuis un numéro français. */
export function ovhPhone(phone: string): string {
  const digits = phone.replace(/[^\d+]/g, '');
  if (digits.startsWith('+33')) return `+33.${digits.slice(3)}`;
  if (digits.startsWith('0')) return `+33.${digits.slice(1)}`;
  return digits;
}

function centsOf(value: number): number {
  return Math.round(value * 100);
}

/**
 * Registrar OVHcloud : panier (`/order/cart`), titulaire (`/me/contact`), paiement par le
 * moyen de paiement par défaut du compte Weboria, zone DNS (`/domain/zone`) et informations de
 * service (`/domain/{name}/serviceInfos`).
 */
export class OvhRegistrar implements DomainRegistrar {
  readonly sandbox = false;
  private searchCart: { id: Promise<string>; expiresAt: number } | null = null;

  constructor(private readonly client: OvhClient) {}

  async check(hostname: string, timeoutMs?: number): Promise<DomainOffer> {
    const cartId = await this.searchCartId();
    const products = await this.client.get<OvhDomainProduct[]>(
      `/order/cart/${cartId}/domain?domain=${encodeURIComponent(hostname)}`,
      timeoutMs,
    );
    const offer =
      products.find((item) => item.action === 'create' && item.pricingMode === 'create-default') ??
      products.find((item) => item.action === 'create');
    if (!offer?.orderable) return { hostname, available: false, priceCents: null };
    const price =
      offer.prices.find((item) => item.label === 'PRICE') ??
      offer.prices.find((item) => item.label === 'TOTAL');
    return {
      hostname,
      available: price !== undefined,
      priceCents: price ? centsOf(price.price.value) : null,
    };
  }

  async createCart(
    hostname: string,
    owner: RegistrantContact,
  ): Promise<{ cartId: string; priceCents: number }> {
    const cartId = await this.newCart('weboria-commande');
    await this.client.post(`/order/cart/${cartId}/assign`);
    const item = await this.client.post<{ itemId: number }>(`/order/cart/${cartId}/domain`, {
      domain: hostname,
      duration: 'P1Y',
    });
    const contact = await this.client.post<{ id: number }>('/me/contact', {
      legalForm: 'corporation',
      organisationName: owner.legalName,
      firstName: owner.firstName,
      lastName: owner.lastName,
      email: owner.email,
      phone: ovhPhone(owner.phone),
      language: 'fr_FR',
      nationality: 'FR',
      companyNationalIdentificationNumber: owner.siren ?? undefined,
      address: { line1: owner.street, zip: owner.postalCode, city: owner.city, country: 'FR' },
    });
    await this.client.post(`/order/cart/${cartId}/item/${item.itemId}/configuration`, {
      label: 'OWNER_CONTACT',
      value: `/me/contact/${contact.id}`,
    });
    const priceCents = await this.cartPrice(cartId);
    if (priceCents === null)
      throw new Error(`Panier OVH ${cartId} introuvable juste après sa création.`);
    return { cartId, priceCents };
  }

  async cartPrice(cartId: string): Promise<number | null> {
    try {
      const summary = await this.client.get<{ prices: { withoutTax: { value: number } } }>(
        `/order/cart/${cartId}/checkout`,
      );
      return centsOf(summary.prices.withoutTax.value);
    } catch (error) {
      if (error instanceof OvhError && error.status === 404) return null;
      throw error;
    }
  }

  async owns(hostname: string): Promise<boolean> {
    try {
      await this.client.get(`/domain/${encodeURIComponent(hostname)}`);
      return true;
    } catch (error) {
      if (error instanceof OvhError && error.status === 404) return false;
      throw error;
    }
  }

  async checkout(cartId: string): Promise<{ orderId: string }> {
    const order = await this.client.post<{ orderId: number }>(`/order/cart/${cartId}/checkout`, {
      autoPayWithPreferredPaymentMethod: true,
      waiveRetractationPeriod: true,
    });
    return { orderId: String(order.orderId) };
  }

  async orderState(orderId: string): Promise<OrderState> {
    const status = await this.client.get<string>(`/me/order/${orderId}/status`);
    if (status === 'delivered') return 'delivered';
    if (status === 'cancelled' || status === 'cancelling') return 'failed';
    if (status === 'notPaid' || status === 'documentsRequested') return 'blocked';
    return 'pending';
  }

  async configureDns(hostname: string, ingress: Ingress): Promise<void> {
    const zone = `/domain/zone/${encodeURIComponent(hostname)}`;
    // Enregistrements par défaut d'OVH (page de parking) remplacés par les nôtres.
    for (const [fieldType, subDomain] of [
      ['A', ''],
      ['AAAA', ''],
      ['CNAME', 'www'],
      ['A', 'www'],
      ['AAAA', 'www'],
    ] as const) {
      const ids = await this.client.get<number[]>(
        `${zone}/record?fieldType=${fieldType}&subDomain=${subDomain}`,
      );
      for (const id of ids) await this.client.delete(`${zone}/record/${id}`);
    }
    const records = [
      { fieldType: 'A', subDomain: '', target: ingress.ipv4 },
      ...(ingress.ipv6 ? [{ fieldType: 'AAAA', subDomain: '', target: ingress.ipv6 }] : []),
      { fieldType: 'CNAME', subDomain: 'www', target: `${ingress.cnameTarget}.` },
    ];
    for (const record of records) {
      await this.client.post<OvhRecord>(`${zone}/record`, { ...record, ttl: 3600 });
    }
    await this.client.post(`${zone}/refresh`);
  }

  async setAutoRenew(hostname: string, enabled: boolean): Promise<void> {
    await this.client.put(`/domain/${encodeURIComponent(hostname)}/serviceInfos`, {
      renew: { automatic: enabled, deleteAtExpiration: false, forced: false },
    });
  }

  async expiration(hostname: string): Promise<Date | null> {
    const info = await this.client.get<{ expiration?: string }>(
      `/domain/${encodeURIComponent(hostname)}/serviceInfos`,
    );
    return info.expiration ? new Date(`${info.expiration}T00:00:00Z`) : null;
  }

  async transferCode(hostname: string): Promise<string> {
    const path = `/domain/${encodeURIComponent(hostname)}`;
    await this.client.put(path, { transferLockStatus: 'unlocked' });
    return this.client.get<string>(`${path}/authInfo`);
  }

  private async newCart(description: string): Promise<string> {
    const cart = await this.client.post<{ cartId: string }>('/order/cart', {
      ovhSubsidiary: 'FR',
      description,
    });
    return cart.cartId;
  }

  private searchCartId(): Promise<string> {
    if (!this.searchCart || this.searchCart.expiresAt < Date.now()) {
      const id = this.newCart('weboria-recherche');
      this.searchCart = { id, expiresAt: Date.now() + SEARCH_CART_TTL_MS };
      id.catch(() => (this.searchCart = null));
    }
    return this.searchCart.id;
  }
}
