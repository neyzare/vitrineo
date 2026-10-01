import type { ReportMetrics } from '@vitrio/shared-types';
import { escapeHtml, layout } from '../leads/lead-emails';
import type { OutgoingMail } from '../notifications/mailer.service';

export interface ReportMailContext {
  to: string;
  appUrl: string;
  firstName: string;
  /** « septembre 2026 ». */
  monthLabel: string;
  /** « août » (mois précédent) et « octobre » (mois des actions). */
  previousMonthName: string;
  nextMonthName: string;
  report: {
    headline: string;
    highlights: string[];
    metrics: Partial<ReportMetrics>;
    advices: { title: string; body: string }[];
  };
}

const numberFormat = new Intl.NumberFormat('fr-FR');

function trend(value: number | undefined, previous: number | null | undefined): string | null {
  if (value === undefined || previous === null || previous === undefined) return null;
  if (!previous) return value ? 'nouveau ce mois-ci' : null;
  const percent = Math.round(((value - previous) / previous) * 100);
  return `${percent > 0 ? '+' : ''}${percent} %`;
}

function leadsTrend(metrics: Partial<ReportMetrics>, previousMonth: string): string | null {
  const { leads, leadsPrevious } = metrics;
  if (leads === undefined || leadsPrevious === null || leadsPrevious === undefined) return null;
  const delta = leads - leadsPrevious;
  if (!delta) return `autant qu’en ${previousMonth}`;
  return `${delta > 0 ? '+' : ''}${delta} par rapport à ${previousMonth}`;
}

function positionTrend(metrics: Partial<ReportMetrics>): string | null {
  const { averagePosition, averagePositionPrevious } = metrics;
  if (averagePosition == null || averagePositionPrevious == null) return null;
  const gained = Math.round((averagePositionPrevious - averagePosition) * 10) / 10;
  if (!gained) return 'stable';
  const places = String(Math.abs(gained)).replace('.', ',');
  return gained > 0
    ? `gagne ${places} place${Math.abs(gained) >= 2 ? 's' : ''}`
    : `perd ${places} place${Math.abs(gained) >= 2 ? 's' : ''}`;
}

/** Première phrase d'un conseil (la raison), pour l'e-mail. */
function firstSentence(text: string): string {
  const match = /^(.+?[.!?])(\s|$)/.exec(text);
  return match?.[1] ?? text;
}

function metricCell(label: string, value: string, detail: string | null): string {
  return `<td width="50%" style="padding:6px;vertical-align:top">
    <div style="background:#f5f6f2;border-radius:12px;padding:16px">
      <div style="font-size:13px;color:#5b6472">${escapeHtml(label)}</div>
      <div style="font-family:'Bricolage Grotesque',Figtree,system-ui,-apple-system,'Segoe UI',Arial,sans-serif;font-size:28px;font-weight:800;letter-spacing:-0.02em;margin-top:4px">${escapeHtml(value)}</div>
      ${detail ? `<div style="font-size:13px;color:#0a5c4c;font-weight:600;margin-top:2px">${escapeHtml(detail)}</div>` : ''}
    </div>
  </td>`;
}

/**
 * Rapport mensuel (maquette EmailRapport) : chiffres clés et évolution, ce qui a marché, les
 * trois actions du mois suivant, bouton vers l'écran Conseils. Textes de l'IA échappés.
 */
export function monthlyReportMail(context: ReportMailContext): OutgoingMail {
  const { report, appUrl } = context;
  const { metrics } = report;
  const link = `${appUrl}/conseils`;
  const title = `Rapport de ${context.monthLabel}`;
  const greeting = `${report.headline.replace(/[.!]$/, '')}, ${context.firstName}.`;
  const cells = [
    metricCell(
      'Demandes reçues',
      numberFormat.format(metrics.leads ?? 0),
      leadsTrend(metrics, context.previousMonthName),
    ),
    metricCell(
      'Appels depuis le site',
      numberFormat.format(metrics.callClicks ?? 0),
      trend(metrics.callClicks, metrics.callClicksPrevious),
    ),
    metricCell(
      'Visites',
      numberFormat.format(metrics.visits ?? 0),
      trend(metrics.visits, metrics.visitsPrevious),
    ),
    metricCell(
      'Position moyenne Google',
      metrics.averagePosition != null ? String(metrics.averagePosition).replace('.', ',') : '-',
      positionTrend(metrics),
    ),
  ];
  const advices = report.advices
    .map(
      (advice, index) => `<tr>
        <td style="width:32px;padding:0 0 16px;vertical-align:top"><span style="display:inline-block;width:26px;height:26px;line-height:26px;border-radius:13px;background:#e2f3ee;color:#0a5c4c;text-align:center;font-size:13px;font-weight:700">${index + 1}</span></td>
        <td style="padding:0 0 16px 10px;vertical-align:top">
          <div style="font-size:15px;font-weight:600">${escapeHtml(advice.title)}</div>
          <div style="font-size:14px;line-height:1.5;color:#5b6472;margin-top:2px">${escapeHtml(firstSentence(advice.body))}</div>
        </td>
      </tr>`,
    )
    .join('');

  return {
    to: context.to,
    // Texte de l'IA : jamais de retour à la ligne dans un en-tête d'e-mail.
    subject: `${title} : ${report.headline.replace(/\s+/g, ' ').trim()}`,
    text: [
      title,
      greeting,
      '',
      `Demandes reçues : ${metrics.leads ?? 0}`,
      `Appels depuis le site : ${metrics.callClicks ?? 0}`,
      `Visites : ${metrics.visits ?? 0}`,
      ...(metrics.averagePosition != null
        ? [`Position moyenne Google : ${String(metrics.averagePosition).replace('.', ',')}`]
        : []),
      '',
      'Ce qui a marché',
      ...report.highlights,
      '',
      `Trois actions pour ${context.nextMonthName}`,
      ...report.advices.map((advice, index) => `${index + 1}. ${advice.title}`),
      '',
      `Voir mes conseils : ${link}`,
    ].join('\n'),
    html: layout({
      badge: null,
      title,
      body: `<p style="margin:-12px 0 22px;font-size:16px;line-height:1.5;color:#5b6472">${escapeHtml(greeting)}</p>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 -6px 16px"><tr>${cells[0]}${cells[1]}</tr><tr>${cells[2]}${cells[3]}</tr></table>
        <h2 style="margin:0 0 8px;font-size:16px;font-weight:600">Ce qui a marché</h2>
        <p style="margin:0 0 22px;font-size:15px;line-height:1.55;color:#334155">${report.highlights.map(escapeHtml).join(' ')}</p>
        <h2 style="margin:0 0 14px;font-size:16px;font-weight:600">Trois actions pour ${escapeHtml(context.nextMonthName)}</h2>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 8px">${advices}</table>
        <a href="${escapeHtml(link)}" style="display:block;text-align:center;padding:14px 12px;border-radius:10px;background:#0e7c66;color:#ffffff;font-size:15px;font-weight:600;text-decoration:none">Voir mes conseils</a>`,
      appUrl,
    }),
  };
}
