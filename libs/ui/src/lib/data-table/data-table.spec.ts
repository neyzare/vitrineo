import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { DataTable, DataTableCell, type DataTableColumn } from './data-table';

interface Row {
  name: string;
}

@Component({
  imports: [DataTable, DataTableCell],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <vt-data-table
      caption="Prospects"
      [columns]="columns"
      [rows]="rows"
      clickable
      (rowClick)="opened.push($event.name)"
    >
      <ng-template vtCell="action" [vtCellRows]="rows" let-row>
        <button type="button" (click)="called.push(row.name)">Appeler</button>
      </ng-template>
    </vt-data-table>
  `,
})
class Host {
  readonly columns: DataTableColumn<Row>[] = [
    { key: 'name', header: 'Nom', value: (row) => row.name },
    { key: 'action', header: 'Action' },
  ];
  readonly rows: Row[] = [{ name: 'Sophie Lambert' }, { name: 'Karim Benali' }];
  readonly opened: string[] = [];
  readonly called: string[] = [];
}

describe('DataTable', () => {
  function setup() {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const rows = Array.from(element.querySelectorAll('tbody tr')) as HTMLTableRowElement[];
    return { host: fixture.componentInstance, element, rows };
  }

  it('rend un vrai tableau avec légende, en-têtes et valeurs', () => {
    const { element, rows } = setup();

    expect(element.querySelector('caption')?.textContent?.trim()).toBe('Prospects');
    expect(element.querySelectorAll('th[scope="col"]')).toHaveLength(2);
    expect(rows[0]?.textContent).toContain('Sophie Lambert');
  });

  it('active une ligne au clic, à Entrée et à Espace', () => {
    const { host, rows } = setup();
    const row = rows[1];

    row?.click();
    row?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    row?.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));

    expect(host.opened).toEqual(['Karim Benali', 'Karim Benali', 'Karim Benali']);
  });

  it('laisse un bouton de cellule agir seul, sans activer la ligne', () => {
    const { host, rows } = setup();
    const button = rows[0]?.querySelector('button');

    button?.click();
    button?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

    expect(host.called).toEqual(['Sophie Lambert']);
    expect(host.opened).toEqual([]);
  });
});
