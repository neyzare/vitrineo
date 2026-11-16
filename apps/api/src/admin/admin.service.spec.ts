import type { PrismaService } from '@vitrio/server-prisma';
import { Stripe } from '@vitrio/server-stripe';
import type { CreatePromoCodeRequest } from '@vitrio/shared-types';
import type { StripeContext } from '../billing/stripe.module';
import { AdminService } from './admin.service';

const REQUEST: CreatePromoCodeRequest = {
  code: 'BIENVENUE',
  plan: 'pro',
  interval: 'MONTH',
  priceCents: 100,
  months: 3,
  newCustomersOnly: true,
};

function setup() {
  const client = {
    coupons: {
      create: vi.fn().mockResolvedValue({ id: 'coupon_1' }),
      del: vi.fn().mockResolvedValue({}),
    },
    promotionCodes: {
      create: vi.fn().mockImplementation((params: { code: string; metadata: object }) =>
        Promise.resolve({
          id: 'promo_1',
          code: params.code,
          active: true,
          metadata: params.metadata,
          times_redeemed: 0,
          max_redemptions: null,
          expires_at: null,
          restrictions: { first_time_transaction: true },
          created: 1_800_000_000,
        }),
      ),
    },
  };
  const stripe = {
    client,
    catalog: { productId: vi.fn().mockResolvedValue('prod_pro') },
  } as unknown as StripeContext;
  return { client, service: new AdminService({} as PrismaService, stripe) };
}

describe('AdminService.createPromoCode', () => {
  it('« 3 mois à 1 € » en mensuel : 58 € retirés pendant 3 mois, sur la formule seulement', async () => {
    const { client, service } = setup();
    const created = await service.createPromoCode(REQUEST);
    expect(client.coupons.create).toHaveBeenCalledWith(
      expect.objectContaining({
        amount_off: 5800,
        currency: 'eur',
        duration: 'repeating',
        duration_in_months: 3,
        applies_to: { products: ['prod_pro'] },
      }),
    );
    expect(client.promotionCodes.create).toHaveBeenCalledWith(
      expect.objectContaining({
        promotion: { type: 'coupon', coupon: 'coupon_1' },
        code: 'BIENVENUE',
        restrictions: { first_time_transaction: true },
      }),
    );
    // L'offre relue de la metadata Stripe est celle demandée.
    expect(created.offer).toEqual({ plan: 'pro', interval: 'MONTH', priceCents: 100, months: 3 });
  });

  it('en annuel : une seule remise sur la première facture', async () => {
    const { client, service } = setup();
    await service.createPromoCode({ ...REQUEST, plan: 'essentiel', interval: 'YEAR' });
    expect(client.coupons.create).toHaveBeenCalledWith(
      expect.objectContaining({ amount_off: 6950, duration: 'once' }),
    );
  });

  it('refuse une offre sans remise ou déjà expirée, sans rien créer chez Stripe', async () => {
    const { client, service } = setup();
    await expect(service.createPromoCode({ ...REQUEST, priceCents: 5900 })).rejects.toThrow(
      'inférieur',
    );
    await expect(service.createPromoCode({ ...REQUEST, expiresOn: '2020-01-01' })).rejects.toThrow(
      'futur',
    );
    expect(client.coupons.create).not.toHaveBeenCalled();
  });

  it('code refusé par Stripe (déjà pris) : 409 et coupon supprimé', async () => {
    const { client, service } = setup();
    client.promotionCodes.create.mockRejectedValue(
      new Stripe.errors.StripeInvalidRequestError({
        message: 'exists',
        type: 'invalid_request_error',
      }),
    );
    await expect(service.createPromoCode(REQUEST)).rejects.toThrow('existe déjà');
    expect(client.coupons.del).toHaveBeenCalledWith('coupon_1');
  });
});

describe('AdminService.createInvoice', () => {
  it('émet une facture d’une ligne, TVA comprise, sur le client Stripe du site', async () => {
    const stripeInvoice = {
      id: 'in_1',
      number: 'VIT-0042',
      status: 'open',
      currency: 'eur',
      total: 18000,
      total_excluding_tax: 15000,
      created: 1_800_000_000,
      invoice_pdf: 'https://stripe/in_1.pdf',
    };
    const invoices = {
      create: vi.fn().mockResolvedValue({ id: 'in_1' }),
      addLines: vi.fn().mockResolvedValue({}),
      finalizeInvoice: vi.fn().mockResolvedValue(stripeInvoice),
      sendInvoice: vi.fn().mockResolvedValue(stripeInvoice),
    };
    const prisma = {
      site: {
        findUnique: vi
          .fn()
          .mockResolvedValue({ name: 'Plomberie Martin', stripeCustomerId: 'cus_1' }),
      },
    } as unknown as PrismaService;
    const stripe = {
      client: { invoices },
      catalog: { taxRateId: vi.fn().mockResolvedValue('txr_20') },
    } as unknown as StripeContext;

    const created = await new AdminService(prisma, stripe).createInvoice('site-1', {
      description: 'Page supplémentaire',
      amountExclTaxCents: 15000,
      send: false,
    });

    expect(invoices.create).toHaveBeenCalledWith(
      expect.objectContaining({
        customer: 'cus_1',
        collection_method: 'send_invoice',
        default_tax_rates: ['txr_20'],
        pending_invoice_items_behavior: 'exclude',
      }),
    );
    expect(invoices.addLines).toHaveBeenCalledWith('in_1', {
      lines: [{ amount: 15000, description: 'Page supplémentaire' }],
    });
    expect(invoices.sendInvoice).not.toHaveBeenCalled();
    expect(created).toMatchObject({
      id: 'in_1',
      siteName: 'Plomberie Martin',
      amountExclTaxCents: 15000,
      taxCents: 3000,
      amountInclTaxCents: 18000,
      status: 'OPEN',
    });
  });
});
