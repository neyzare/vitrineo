import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { NgIcon } from '@ng-icons/core';
import type { LeadStatus } from '@weboria/shared-types';
import {
  Avatar,
  Badge,
  Button,
  Card,
  Chip,
  DataTable,
  DataTableCell,
  type DataTableColumn,
  Drawer,
  DrawerContent,
  EmptyState,
  Field,
  IconTile,
  KpiCard,
  LeadRow,
  NavList,
  PageHeader,
  ProgressBar,
  ProspectCard,
  SegmentedControl,
  Select,
  Sidebar,
  type SidebarNavItem,
  type SiteOption,
  SiteSwitcher,
  StackedBar,
  StatusBadge,
  Textarea,
  TextInput,
  Timeline,
  type TimelineItem,
  Toggle,
  TopBar,
} from '@weboria/ui';

interface Swatch {
  name: string;
  hex: string;
  className: string;
}

interface DemoLead {
  name: string;
  subject: string;
  source: string;
  status: LeadStatus;
  amount: string;
}

/**
 * Planche du design system (maquette DesignSystem), puis les composants qui n'y figurent
 * pas. Route `/styleguide`, disponible en développement uniquement.
 */
@Component({
  selector: 'vt-styleguide',
  imports: [
    NgIcon,
    Avatar,
    Badge,
    Button,
    Card,
    Chip,
    DataTable,
    DataTableCell,
    Drawer,
    DrawerContent,
    EmptyState,
    Field,
    IconTile,
    KpiCard,
    LeadRow,
    NavList,
    PageHeader,
    ProgressBar,
    ProspectCard,
    SegmentedControl,
    Select,
    Sidebar,
    SiteSwitcher,
    StackedBar,
    StatusBadge,
    Textarea,
    TextInput,
    Timeline,
    Toggle,
    TopBar,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block min-h-screen bg-surface text-ink' },
  templateUrl: './styleguide.html',
})
export class Styleguide {
  protected readonly brandColors: readonly Swatch[] = [
    { name: 'Principale', hex: '#0E7C66', className: 'bg-primary' },
    { name: 'Principale foncée', hex: '#0A5C4C', className: 'bg-primary-dark' },
    { name: 'Principale douce', hex: '#E2F3EE', className: 'bg-primary-soft' },
    { name: 'Accent', hex: '#F59E0B', className: 'bg-accent' },
    { name: 'Encre', hex: '#0F172A', className: 'bg-ink' },
    { name: 'Texte secondaire', hex: '#5B6472', className: 'bg-muted' },
    { name: 'Bordure', hex: '#E4E6E1', className: 'bg-line' },
    { name: 'Fond', hex: '#F5F6F2', className: 'bg-background' },
  ];

  protected readonly stateColors: readonly Swatch[] = [
    { name: 'Nouveau', hex: '#2563EB', className: 'bg-status-new' },
    { name: 'À rappeler', hex: '#D97706', className: 'bg-status-callback' },
    { name: 'Devis envoyé', hex: '#7C3AED', className: 'bg-status-quote' },
    { name: 'Gagné', hex: '#0E7C66', className: 'bg-status-won' },
    { name: 'Erreur', hex: '#DC2626', className: 'bg-error' },
    { name: 'Succès', hex: '#16A34A', className: 'bg-success' },
    { name: 'Site client', hex: '#0B3B33', className: 'bg-site-hero' },
    { name: 'Neutre', hex: '#94A3B8', className: 'bg-neutral' },
  ];

  protected readonly typeScale = [
    {
      label: 'Titre XL, Bricolage 64',
      text: 'Votre site pro',
      className: 'font-display text-[64px] font-extrabold tracking-[-0.02em]',
    },
    {
      label: 'Titre page, Bricolage 30',
      text: 'Bonjour Julien',
      className: 'font-display text-[30px] font-bold tracking-[-0.02em]',
    },
    {
      label: 'Chiffre clé, Bricolage 34',
      text: '1 284',
      className: 'font-display text-[34px] font-bold tracking-[-0.02em]',
    },
    {
      label: 'Titre carte, Figtree 16',
      text: 'Visites et demandes',
      className: 'text-base font-semibold',
    },
    {
      label: 'Texte, Figtree 14',
      text: 'Voici ce que votre site vous a apporté.',
      className: 'text-sm',
    },
    {
      label: 'Légende, Figtree 12',
      text: 'contre 11 le mois dernier',
      className: 'text-xs font-medium',
    },
  ];

  protected readonly statuses: readonly LeadStatus[] = [
    'NEW',
    'TO_CALL',
    'QUOTE_SENT',
    'WON',
    'LOST',
  ];

  protected readonly icons = [
    'lucideHouse',
    'lucideUsers',
    'lucideChartLine',
    'lucideGlobe',
    'lucideSparkles',
    'lucideCreditCard',
    'lucideSettings',
    'lucidePhone',
    'lucideMail',
    'lucideSearch',
    'lucideBell',
    'lucideCheck',
    'lucideMessageSquare',
    'lucideMapPin',
    'lucideClock',
    'lucideLock',
    'lucideShieldCheck',
    'lucideZap',
    'lucideFile',
    'lucideImage',
    'lucideStar',
    'lucideTrendingUp',
    'lucideEye',
    'lucideCalendar',
  ];

  protected readonly toggleOn = signal(true);
  protected readonly toggleOff = signal(false);
  protected readonly period = signal<'day' | 'week' | 'month'>('day');
  protected readonly periodOptions = [
    { value: 'day' as const, label: 'Jour' },
    { value: 'week' as const, label: 'Semaine' },
    { value: 'month' as const, label: 'Mois' },
  ];
  protected readonly range = signal('30d');
  protected readonly rangeOptions = [
    { value: '7d', label: '7 j' },
    { value: '30d', label: '30 j' },
    { value: '3m', label: '3 mois' },
    { value: '12m', label: '12 mois' },
  ];

  protected readonly plateNav: readonly SidebarNavItem[] = [
    { label: 'Accueil', icon: 'lucideHouse', link: '/styleguide', exact: true },
    { label: 'Prospects', icon: 'lucideUsers', link: '/prospects' },
    { label: 'Visibilité', icon: 'lucideChartLine', link: '/visibilite' },
  ];

  protected readonly sidebarNav: readonly SidebarNavItem[] = [
    { label: 'Accueil', icon: 'lucideHouse', link: '/styleguide', exact: true },
    { label: 'Prospects', icon: 'lucideUsers', link: '/prospects', badge: 3 },
    { label: 'Visibilité', icon: 'lucideChartLine', link: '/visibilite' },
    { label: 'Mon site', icon: 'lucideGlobe', link: '/mon-site' },
    { label: 'Conseils IA', icon: 'lucideSparkles', link: '/conseils', badge: 1 },
    { label: 'Abonnement', icon: 'lucideCreditCard', link: '/abonnement' },
    { label: 'Paramètres', icon: 'lucideSettings', link: '/parametres' },
  ];

  protected readonly leadColumns: readonly DataTableColumn<DemoLead>[] = [
    { key: 'lead', header: 'Prospect' },
    { key: 'source', header: 'Source', width: '120px', value: (lead) => lead.source },
    { key: 'status', header: 'Statut', width: '110px' },
    { key: 'amount', header: 'Montant', width: '76px', align: 'right' },
  ];

  protected readonly leads: readonly DemoLead[] = [
    {
      name: 'Sophie Lambert',
      subject: 'Fuite sous l’évier',
      source: 'Formulaire devis',
      status: 'NEW',
      amount: '-',
    },
    {
      name: 'Camille Moreau',
      subject: 'Ballon thermodynamique',
      source: 'Formulaire devis',
      status: 'QUOTE_SENT',
      amount: '1 450 €',
    },
    {
      name: 'Hugo Bernard',
      subject: 'Débouchage',
      source: 'Google',
      status: 'WON',
      amount: '180 €',
    },
  ];

  protected readonly history: readonly TimelineItem[] = [
    { label: 'Devis consulté par la cliente', dateLabel: '24 sept., 21:10', tone: 'green' },
    { label: 'Devis envoyé par e-mail', dateLabel: '23 sept., 10:12', tone: 'violet' },
    { label: 'Appel sortant de 6 minutes', dateLabel: '22 sept., 19:05', tone: 'blue' },
    { label: 'Demande reçue via le formulaire', dateLabel: '22 sept., 18:42', tone: 'neutral' },
  ];

  protected readonly devices = [
    { label: 'Téléphone', value: 71, tone: 'green' as const },
    { label: 'Ordinateur', value: 24, tone: 'blue' as const },
    { label: 'Tablette', value: 5, tone: 'amber' as const },
  ];

  protected readonly demoSites: readonly SiteOption[] = [
    { id: 'martin', name: 'Plomberie Martin', domain: 'plomberie-martin.fr', online: true },
    {
      id: 'martin-chauffage',
      name: 'Martin Chauffage',
      domain: 'martin-chauffage.weboria.fr',
      online: false,
    },
  ];
  protected readonly demoSite = signal<string | null>('martin');

  protected readonly drawerOpen = signal(false);
  protected readonly search = signal('');
  protected readonly lastAction = signal('Aucune');
}
