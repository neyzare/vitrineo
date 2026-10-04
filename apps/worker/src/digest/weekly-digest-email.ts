import { button } from '../billing/billing-emails';
import { escapeHtml, layout } from '../leads/lead-emails';
import type { OutgoingMail } from '../notifications/mailer.service';
import { metricCell, trend } from '../reports/report-emails';

export interface WeekTotals {
  leads: number;
  callClicks: number;
  visits: number;
}

export interface WeeklyDigestContext {
  to: string;
  appUrl: string;
  firstName: string;
  siteName: string;
  /** « du 28 septembre au 4 octobre ». */
  periodLabel: string;
  week: WeekTotals;
  previous: WeekTotals;
  /** Demandes encore « Nouveau » à ce jour. */
  pendingLeads: number;
}

const numberFormat = new Intl.NumberFormat('fr-FR');

/** Récap du lundi (onglet Notifications, « Récap hebdomadaire ») : la semaine en 4 chiffres. */
export function weeklyDigestMail(context: WeeklyDigestContext): OutgoingMail {
  const { week, previous } = context;
  const metrics = [
    { label: 'Demandes reçues', value: week.leads, detail: trend(week.leads, previous.leads) },
    {
      label: 'Appels depuis le site',
      value: week.callClicks,
      detail: trend(week.callClicks, previous.callClicks),
    },
    { label: 'Visites', value: week.visits, detail: trend(week.visits, previous.visits) },
    { label: 'Demandes à traiter', value: context.pendingLeads, detail: null },
  ];
  const cell = (index: number, side: 'left' | 'right') => {
    const metric = metrics[index];
    return metric
      ? metricCell(metric.label, numberFormat.format(metric.value), metric.detail, side)
      : '';
  };
  const link = context.pendingLeads ? `${context.appUrl}/prospects` : context.appUrl;
  const action = context.pendingLeads ? 'Traiter mes demandes' : 'Ouvrir mon espace';
  const greeting = context.firstName ? `Bonjour ${context.firstName},` : 'Bonjour,';
  const intro = `Voici la semaine de ${context.siteName}, ${context.periodLabel}.`;
  return {
    to: context.to,
    subject: `Votre semaine : ${numberFormat.format(week.leads)} demande${week.leads > 1 ? 's' : ''}, ${numberFormat.format(week.visits)} visite${week.visits > 1 ? 's' : ''}`,
    text: [
      greeting,
      '',
      intro,
      ...metrics.map(
        (metric) =>
          `- ${metric.label} : ${numberFormat.format(metric.value)}${metric.detail ? ` (${metric.detail})` : ''}`,
      ),
      '',
      `${action} : ${link}`,
      '',
      'Vous recevez ce récap chaque lundi.',
      `Gérer mes notifications : ${context.appUrl}/parametres`,
    ].join('\n'),
    html: layout({
      badge: 'Récap de la semaine',
      title: greeting,
      body: `<p style="margin:0 0 18px;font-size:15px;line-height:1.55;color:#334155">${escapeHtml(intro)}</p>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 10px"><tr>${cell(0, 'left')}${cell(1, 'right')}</tr><tr>${cell(2, 'left')}${cell(3, 'right')}</tr></table>
        ${button(link, action)}`,
      appUrl: context.appUrl,
    }),
  };
}
