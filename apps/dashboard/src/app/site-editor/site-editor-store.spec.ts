import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { plumberModernContent, type SiteContent, siteContentSchema } from '@weboria/site-schema';
import type { SiteEditorResponse } from '@weboria/shared-types';
import { SiteEditorApi } from './site-editor-api';
import { SiteEditorStore } from './site-editor-store';

function content(): SiteContent {
  return siteContentSchema.parse(
    plumberModernContent({
      business: {
        name: 'Plomberie Martin',
        phone: '02 38 12 34 56',
        address: { street: '1 rue', postalCode: '45000', city: 'Orléans' },
        hours: [],
        legal: { legalName: 'Test', legalForm: 'EI', siret: '12345678900012', director: 'Test' },
      },
      cities: ['Orléans'],
    }),
  );
}

const RESPONSE: SiteEditorResponse<SiteContent> = {
  draft: {
    content: content(),
    primaryColor: '#0B3B33',
    style: 'MODERN',
    revision: 0,
    updatedAt: null,
  },
  published: {
    content: content(),
    primaryColor: '#0B3B33',
    style: 'MODERN',
    version: 1,
    publishedAt: '2026-09-24T07:00:00.000Z',
  },
  status: { siteStatus: 'ACTIVE', online: true, primaryHost: 'a.fr', sslActive: true },
  uploadsEnabled: false,
  stockPhotos: [],
  trade: 'plombier',
};

async function setup() {
  const api = {
    saveDraft: vi.fn().mockResolvedValue({ revision: 1, updatedAt: '2026-09-27T10:00:00.000Z' }),
    publish: vi.fn().mockResolvedValue({ version: 2, publishedAt: '2026-09-27T10:00:00.000Z' }),
    restore: vi.fn(),
  };
  TestBed.configureTestingModule({
    providers: [
      SiteEditorStore,
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: SiteEditorApi, useValue: api },
    ],
  });
  const store = TestBed.inject(SiteEditorStore);
  const http = TestBed.inject(HttpTestingController);
  const loading = store.load('s1');
  http.expectOne('/api/sites/s1/content').flush(structuredClone(RESPONSE));
  await loading;
  return { store, api, http };
}

const rename = (title: string) => (value: SiteContent) => ({
  ...value,
  sections: value.sections.map((section) =>
    section.type === 'services' ? { ...section, title } : section,
  ),
});

describe('SiteEditorStore', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('part de la version en ligne, sans modification', async () => {
    const { store } = await setup();
    expect(store.revision()).toBe(0);
    expect(store.changes()).toEqual([]);
    expect(store.canPublish()).toBe(false);
  });

  it('regroupe les frappes en un seul enregistrement, avec la révision vue', async () => {
    const { store, api } = await setup();
    store.updateContent(rename('Nos pres'));
    store.updateContent(rename('Nos prestations'));
    expect(store.saveState()).toBe('pending');
    expect(store.changes()).toEqual(['Nos services']);

    await vi.advanceTimersByTimeAsync(1_000);

    expect(api.saveDraft).toHaveBeenCalledTimes(1);
    expect(api.saveDraft).toHaveBeenCalledWith(
      's1',
      expect.objectContaining({ revision: 0, primaryColor: '#0B3B33' }),
    );
    expect(store.revision()).toBe(1);
    expect(store.saveState()).toBe('saved');
    expect(store.savedCount()).toBe(1);
  });

  it('n’enregistre pas un brouillon invalide', async () => {
    const { store, api } = await setup();
    store.updateContent(rename(''));
    await vi.advanceTimersByTimeAsync(1_000);
    expect(store.saveState()).toBe('invalid');
    expect(store.issues()['sections.1.title']).toBe('Ce champ est obligatoire.');
    expect(api.saveDraft).not.toHaveBeenCalled();
  });

  it('se bloque sur un conflit (brouillon modifié dans un autre onglet)', async () => {
    const { store, api } = await setup();
    api.saveDraft.mockRejectedValueOnce(
      new HttpErrorResponse({
        status: 409,
        error: { message: 'Modifié ailleurs.', code: 'STALE_DRAFT' },
      }),
    );
    store.updateContent(rename('Nos prestations'));
    await vi.advanceTimersByTimeAsync(1_000);
    expect(store.saveState()).toBe('conflict');
    expect(store.saveError()).toBe('Modifié ailleurs.');
    // Plus aucune modification n'est acceptée tant que la page n'est pas rechargée.
    store.updateContent(rename('Autre'));
    expect(store.canPublish()).toBe(false);
  });

  it('enregistre ce qui attend, puis publie la révision enregistrée', async () => {
    const { store, api, http } = await setup();
    store.update((draft) => ({ ...draft, primaryColor: '#1D4ED8' }));
    const publishing = store.publish();
    await vi.advanceTimersByTimeAsync(0);
    http.expectOne('/api/sites/s1/content').flush(structuredClone(RESPONSE));
    expect(await publishing).toBeNull();
    expect(api.saveDraft).toHaveBeenCalledTimes(1);
    expect(api.publish).toHaveBeenCalledWith('s1', 1);
  });

  it('restaure sans renvoyer le brouillon modifié pendant un envoi', async () => {
    const { store, api, http } = await setup();
    let finishSave: (value: { revision: number; updatedAt: string }) => void = () => undefined;
    api.saveDraft.mockReturnValueOnce(new Promise((resolve) => (finishSave = resolve)));
    api.restore.mockResolvedValue({ version: 3, publishedAt: '2026-09-27T10:00:00.000Z' });

    store.updateContent(rename('Nos pres'));
    await vi.advanceTimersByTimeAsync(1_000);
    expect(api.saveDraft).toHaveBeenCalledTimes(1);
    store.updateContent(rename('Nos prestations'));

    const restoring = store.restore(1);
    finishSave({ revision: 1, updatedAt: '2026-09-27T10:00:00.000Z' });
    await vi.advanceTimersByTimeAsync(0);
    http.expectOne('/api/sites/s1/content').flush(structuredClone(RESPONSE));

    expect(await restoring).toBeNull();
    await vi.advanceTimersByTimeAsync(2_000);
    expect(api.saveDraft).toHaveBeenCalledTimes(1);
    expect(api.restore).toHaveBeenCalledWith('s1', 1);
    expect(store.saveState()).toBe('saved');
  });
});
