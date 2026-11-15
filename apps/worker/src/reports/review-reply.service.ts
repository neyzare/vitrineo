import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '@vitrio/server-prisma';
import type { DraftReviewReplyJob } from '@vitrio/server-queues';
import { tradeDefinition } from '@vitrio/site-schema';
import { AiUnavailableError, CopyWriter } from '../ai/copy-writer';
import { REVIEW_SYSTEM_PROMPT, reviewUserPrompt } from './report-prompts';
import { containsContact, reviewReplySchema } from './report-schema';

/** Réponse type quand l'IA est indisponible : à personnaliser par l'artisan. */
export function templateReply(rating: number, businessName: string): string {
  const text =
    rating === 5
      ? 'Merci beaucoup pour votre avis et pour votre confiance. Nous sommes ravis que notre intervention vous ait plu, et restons à votre disposition pour vos prochains besoins.'
      : rating === 4
        ? 'Merci pour votre avis et pour votre confiance. Nous prenons note de vos remarques pour faire encore mieux la prochaine fois.'
        : 'Merci d’avoir pris le temps de nous faire part de votre retour. Nous sommes désolés que tout n’ait pas été à la hauteur de vos attentes et aimerions en reparler avec vous pour trouver une solution.';
  return `${text}\n\n${businessName}`;
}

/**
 * Brouillon de réponse à un avis Google (bouton « Rédiger avec l'IA »). L'IA ne reçoit que la
 * note, le commentaire et le nom de l'entreprise, jamais le nom de l'auteur. Le brouillon est
 * relu et publié par l'artisan.
 */
@Injectable()
export class ReviewReplyService {
  private readonly logger = new Logger(ReviewReplyService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly writer: CopyWriter,
  ) {}

  async draft({ siteId, reviewId }: DraftReviewReplyJob): Promise<void> {
    const review = await this.prisma.review.findFirst({
      where: { id: reviewId, siteId },
      select: {
        rating: true,
        comment: true,
        reply: true,
        site: { select: { name: true, trade: true } },
      },
    });
    if (!review || review.reply) return;
    const businessName = review.site.name;
    let draft: string | null = null;
    try {
      const reply = await this.writer.write({
        task: 'reviewReply',
        system: REVIEW_SYSTEM_PROMPT,
        messages: [
          {
            role: 'user',
            content: reviewUserPrompt({
              rating: review.rating,
              comment: review.comment,
              businessName,
              trade: tradeDefinition(review.site.trade).label,
            }),
          },
        ],
        schema: reviewReplySchema,
        // Réponse courte (600 tokens), plus la réflexion du modèle.
        maxTokens: 2_500,
      });
      this.logger.log(
        `Brouillon de l'avis ${reviewId} : ${reply.inputTokens} tokens en entrée, ${reply.outputTokens} en sortie.`,
      );
      const parsed = reviewReplySchema.safeParse(JSON.parse(reply.text));
      if (!reply.refused && parsed.success && !containsContact(parsed.data.reply)) {
        draft = parsed.data.reply;
      }
    } catch (error) {
      if (!(error instanceof AiUnavailableError)) {
        this.logger.warn(`Brouillon de l'avis ${reviewId} par l'IA impossible : ${String(error)}`);
      }
    }
    await this.prisma.review.updateMany({
      where: { id: reviewId, siteId, reply: null },
      data: {
        replyDraft: draft ?? templateReply(review.rating, businessName),
        replyDraftedAt: new Date(),
      },
    });
  }
}
