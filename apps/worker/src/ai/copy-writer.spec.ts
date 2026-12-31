import Anthropic from '@anthropic-ai/sdk';
import { ClaudeCopyWriter, type ClaudeSettings, type CopyRequest, isOutage } from './copy-writer';
import { costMicroUsd } from './pricing';

const SETTINGS: ClaudeSettings = {
  model: 'claude-sonnet-5-5',
  taskModels: { reviewReply: 'claude-haiku-5-5' },
  fallbackModel: 'claude-sonnet-5',
  effort: 'medium',
  fallbackPrice: { input: 2, output: 10 },
};

const MESSAGE = {
  content: [{ type: 'text', text: '{}' }],
  stop_reason: 'end_turn',
  usage: {
    input_tokens: 200,
    cache_creation_input_tokens: 0,
    cache_read_input_tokens: 4_000,
    output_tokens: 1_000,
  },
};

const overloaded = () =>
  new Anthropic.InternalServerError(529, undefined, 'Overloaded', new Headers());

function setup(settings = SETTINGS) {
  const writer = new ClaudeCopyWriter('test-key', settings);
  const create = vi.fn();
  // Client du SDK remplacé : aucun appel réseau.
  (writer as unknown as { client: { messages: { create: typeof create } } }).client = {
    messages: { create },
  };
  return { writer, create };
}

const request: CopyRequest = {
  task: 'site',
  cachedSystem: 'règles',
  system: 'métier',
  messages: [],
};

describe('ClaudeCopyWriter', () => {
  it('choisit le modèle de la tâche, sinon celui par défaut', () => {
    const { writer } = setup();
    expect(writer.modelFor('reviewReply')).toBe('claude-haiku-5-5');
    expect(writer.modelFor('site')).toBe('claude-sonnet-5-5');
    // Relecture : désactivée sans modèle choisi, jamais celui par défaut.
    expect(writer.modelFor('siteReview')).toBeNull();
  });

  it('marque la partie stable du prompt pour le cache, avant celle du site', async () => {
    const { writer, create } = setup();
    create.mockResolvedValue(MESSAGE);
    const reply = await writer.write(request);
    expect(create.mock.calls[0]?.[0]).toMatchObject({
      model: 'claude-sonnet-5-5',
      system: [{ text: 'règles', cache_control: { type: 'ephemeral' } }, { text: 'métier' }],
      output_config: { effort: 'medium' },
    });
    // Entrée totale, cache compris ; la lecture de cache est facturée à son tarif réduit :
    // 200 × 2 + 4 000 × 0,1 + 1 000 × 10 micro-dollars.
    expect(reply).toMatchObject({ inputTokens: 4_200, outputTokens: 1_000, costMicroUsd: 10_800 });
  });

  it('bascule une fois sur le modèle de secours quand le premier est en panne', async () => {
    const { writer, create } = setup();
    create.mockRejectedValueOnce(overloaded()).mockResolvedValueOnce(MESSAGE);
    const reply = await writer.write(request);
    expect(create).toHaveBeenCalledTimes(2);
    expect(create.mock.calls[1]?.[0].model).toBe('claude-sonnet-5');
    expect(reply.model).toBe('claude-sonnet-5');
  });

  it('ne bascule pas sur une requête refusée, ni sans modèle de secours', async () => {
    const badRequest = new Anthropic.BadRequestError(400, undefined, 'Invalide', new Headers());
    const { writer, create } = setup();
    create.mockRejectedValue(badRequest);
    await expect(writer.write(request)).rejects.toBe(badRequest);
    expect(create).toHaveBeenCalledTimes(1);

    const alone = setup({ ...SETTINGS, fallbackModel: undefined });
    alone.create.mockRejectedValue(overloaded());
    await expect(alone.writer.write(request)).rejects.toBeInstanceOf(Anthropic.APIError);
    expect(alone.create).toHaveBeenCalledTimes(1);
  });
});

describe('isOutage', () => {
  it('reconnaît surcharge, erreur serveur, délai dépassé et coupure réseau', () => {
    expect(isOutage(overloaded())).toBe(true);
    expect(isOutage(new Anthropic.APIConnectionTimeoutError())).toBe(true);
    expect(isOutage(new Anthropic.APIConnectionError({ message: 'réseau' }))).toBe(true);
    expect(isOutage(new Anthropic.RateLimitError(429, undefined, 'Limite', new Headers()))).toBe(
      false,
    );
    expect(isOutage(new Error('autre'))).toBe(false);
  });
});

describe('costMicroUsd', () => {
  const fallback = { input: 3, output: 15 };
  const usage = { input: 1_000, cacheWrite: 1_000, cacheRead: 1_000, output: 1_000 };

  it('applique la grille du modèle, écriture de cache à 1,25 fois l’entrée', () => {
    // 1 000 × 2 + 1 000 × 2,5 + 1 000 × 0,1 + 1 000 × 10
    expect(costMicroUsd('claude-sonnet-5-5', usage, fallback)).toBe(14_600);
  });

  it('prend le tarif de repli pour un modèle absent de la grille', () => {
    // 1 000 × 3 + 1 000 × 3,75 + 1 000 × 0,3 + 1 000 × 15
    expect(costMicroUsd('modele-inconnu', usage, fallback)).toBe(22_050);
  });
});
