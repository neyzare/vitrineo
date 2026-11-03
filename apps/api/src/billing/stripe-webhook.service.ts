import { InjectQueue } from '@nestjs/bullmq';
import { BadRequestException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '@weboria/server-prisma';
import {
  BILLING_JOBS,
  type ProcessStripeEventJob,
  QUEUES,
  stripeEventJobId,
} from '@weboria/server-queues';
import type { Stripe } from '@weboria/server-stripe';
import type { Queue } from 'bullmq';
import { STRIPE, type StripeContext } from './stripe.module';

/** Événements utiles : les autres sont acquittés sans être enregistrés. */
export const HANDLED_STRIPE_EVENTS: ReadonlySet<string> = new Set([
  'checkout.session.completed',
  'customer.subscription.created',
  'customer.subscription.updated',
  'customer.subscription.deleted',
  'invoice.finalized',
  'invoice.paid',
  'invoice.payment_failed',
  'invoice.voided',
  'invoice.marked_uncollectible',
]);

/**
 * Réception des webhooks Stripe : signature vérifiée sur le corps brut, événement enregistré
 * (`StripeEvent`, clé = identifiant Stripe : un rejeu n'est traité qu'une fois), traitement
 * confié au worker. Aucun appel à Stripe ni écriture métier ici : la réponse reste rapide.
 */
@Injectable()
export class StripeWebhookService {
  private readonly logger = new Logger(StripeWebhookService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(STRIPE) private readonly stripe: StripeContext | null,
    @InjectQueue(QUEUES.billing) private readonly queue: Queue<ProcessStripeEventJob>,
  ) {}

  async receive(rawBody: Buffer | undefined, signature: string | undefined): Promise<void> {
    if (!this.stripe) throw new NotFoundException();
    let event: Stripe.Event;
    try {
      event = this.stripe.client.webhooks.constructEvent(
        rawBody ?? '',
        signature ?? '',
        this.stripe.webhookSecret,
      );
    } catch {
      throw new BadRequestException('Signature invalide.');
    }
    if (!HANDLED_STRIPE_EVENTS.has(event.type)) return;

    const objectId = (event.data.object as { id?: string }).id ?? '';
    await this.prisma.stripeEvent.createMany({
      data: [{ id: event.id, type: event.type, objectId }],
      skipDuplicates: true,
    });
    try {
      await this.queue.add(
        BILLING_JOBS.processEvent,
        { eventId: event.id },
        { jobId: stripeEventJobId(event.id) },
      );
    } catch (error) {
      // Redis indisponible : l'événement est en base, le balayage du worker le reprendra.
      this.logger.error(`Événement Stripe ${event.id} non planifié : ${String(error)}`);
    }
  }
}
