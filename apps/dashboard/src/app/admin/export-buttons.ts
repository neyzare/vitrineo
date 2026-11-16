import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { toCsv } from '@vitrio/shared-types';
import { Button } from '@vitrio/ui';

/** Tableau à exporter : colonnes lisibles (CSV) et objets bruts (JSON). */
export interface ExportData {
  headers: readonly string[];
  rows: readonly (readonly string[])[];
  json: unknown;
}

/**
 * Export de ce qui est affiché (filtres compris) : CSV pour le tableur (Excel en français),
 * JSON pour un outil, PDF par l'impression du navigateur (« Enregistrer au format PDF »),
 * sans bibliothèque. Les éléments marqués `print:hidden` ne sont pas imprimés.
 */
@Component({
  selector: 'vt-export-buttons',
  imports: [Button],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex items-center gap-2 print:hidden', role: 'group', 'aria-label': 'Exporter' },
  template: `
    <span class="text-[13px] text-muted" aria-hidden="true">Exporter</span>
    <button vtButton variant="secondary" size="sm" (click)="csv()">CSV</button>
    <button vtButton variant="secondary" size="sm" (click)="json()">JSON</button>
    <button vtButton variant="secondary" size="sm" (click)="pdf()">PDF</button>
  `,
})
export class ExportButtons {
  /** Nom du fichier, sans extension (« vitrio-abonnes »). */
  readonly name = input.required<string>();
  readonly data = input.required<ExportData>();

  private readonly document = inject(DOCUMENT);

  protected csv(): void {
    const { headers, rows } = this.data();
    this.download('csv', 'text/csv;charset=utf-8', toCsv(headers, rows));
  }

  protected json(): void {
    this.download('json', 'application/json', JSON.stringify(this.data().json, null, 2));
  }

  protected pdf(): void {
    this.document.defaultView?.print();
  }

  private download(extension: string, type: string, content: string): void {
    const url = URL.createObjectURL(new Blob([content], { type }));
    const link = this.document.createElement('a');
    link.href = url;
    link.download = `${this.name()}-${new Date().toISOString().slice(0, 10)}.${extension}`;
    link.click();
    URL.revokeObjectURL(url);
  }
}
