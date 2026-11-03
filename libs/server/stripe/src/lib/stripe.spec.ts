import {
  invoiceData,
  invoiceSubscriptionId,
  planFromLookupKey,
  PRICE_LOOKUP_KEYS,
  type Stripe,
  subscriptionData,
  subscriptionStatus,
} from './stripe';

const subscription = {
  id: 'sub_1',
  status: 'active',
  cancel_at_period_end: true,
  canceled_at: null,
  items: {
    data: [
      {
        current_period_start: 1_790_000_000,
        current_period_end: 1_792_592_000,
        price: { id: 'price_pro_m', lookup_key: 'weboria_pro_monthly' },
      },
    ],
  },
  default_payment_method: {
    id: 'pm_1',
    card: { brand: 'visa', last4: '4242', exp_month: 8, exp_year: 2028 },
  },
} as unknown as Stripe.Subscription;

describe('stripe', () => {
  it('connaît les 6 prix Weboria et en déduit formule et période', () => {
    expect(PRICE_LOOKUP_KEYS).toHaveLength(6);
    expect(planFromLookupKey('weboria_premium_yearly')).toEqual({
      plan: 'premium',
      interval: 'YEAR',
    });
    expect(planFromLookupKey('un_autre_prix')).toBeNull();
  });

  it('convertit tous les statuts d’abonnement Stripe', () => {
    expect(subscriptionStatus('past_due')).toBe('PAST_DUE');
    expect(subscriptionStatus('incomplete_expired')).toBe('INCOMPLETE_EXPIRED');
    expect(subscriptionStatus('unpaid')).toBe('UNPAID');
  });

  it('reprend formule, période, résiliation et carte de l’abonnement', () => {
    expect(subscriptionData(subscription)).toMatchObject({
      plan: 'pro',
      interval: 'MONTH',
      status: 'ACTIVE',
      stripePriceId: 'price_pro_m',
      cancelAtPeriodEnd: true,
      currentPeriodEnd: new Date(1_792_592_000_000),
      cardLast4: '4242',
      cardExpYear: 2028,
    });
  });

  it('voit une résiliation programmée à une date (portail) comme en fin de période', () => {
    const scheduled = {
      ...subscription,
      cancel_at_period_end: false,
      cancel_at: 1_792_592_000,
    } as unknown as Stripe.Subscription;
    expect(subscriptionData(scheduled)?.cancelAtPeriodEnd).toBe(true);
  });

  it('reconnaît un ancien prix sans lookup_key grâce à son produit', () => {
    const legacy = {
      ...subscription,
      items: {
        data: [
          {
            ...subscription.items.data[0],
            price: {
              id: 'price_old',
              lookup_key: null,
              recurring: { interval: 'year' },
              product: { id: 'prod_premium', metadata: { weboria_plan: 'premium' } },
            },
          },
        ],
      },
    } as unknown as Stripe.Subscription;
    expect(subscriptionData(legacy)).toMatchObject({ plan: 'premium', interval: 'YEAR' });
  });

  it('ignore un abonnement dont le prix n’est pas une formule Weboria', () => {
    const foreign = {
      ...subscription,
      items: { data: [{ ...subscription.items.data[0], price: { id: 'p', lookup_key: null } }] },
    } as unknown as Stripe.Subscription;
    expect(subscriptionData(foreign)).toBeNull();
  });

  it('calcule HT, TVA et TTC d’une facture et retrouve son abonnement', () => {
    const invoice = {
      id: 'in_1',
      number: 'VIT-0001',
      status: 'paid',
      currency: 'eur',
      total: 7080,
      total_excluding_tax: 5900,
      created: 1_790_000_000,
      status_transitions: { finalized_at: 1_790_000_100, paid_at: 1_790_000_200 },
      invoice_pdf: 'https://pay.stripe.com/invoice/in_1/pdf',
      parent: { subscription_details: { subscription: 'sub_1' } },
    } as unknown as Stripe.Invoice;
    expect(invoiceData(invoice)).toMatchObject({
      status: 'PAID',
      amountExclTaxCents: 5900,
      taxCents: 1180,
      amountInclTaxCents: 7080,
      issuedAt: new Date(1_790_000_100_000),
      paidAt: new Date(1_790_000_200_000),
    });
    expect(invoiceSubscriptionId(invoice)).toBe('sub_1');
  });
});
