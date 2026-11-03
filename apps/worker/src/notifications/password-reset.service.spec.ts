import type { ConfigService } from '@nestjs/config';
import type { PrismaService } from '@weboria/server-prisma';
import { sha256 } from '@weboria/server-queues';
import type { MailerService, OutgoingMail } from './mailer.service';
import { passwordResetMail, PasswordResetService } from './password-reset.service';

function setup(user: { id: string; firstName: string } | null) {
  const deleteMany = vi.fn().mockReturnValue('delete');
  const create = vi.fn().mockReturnValue('create');
  const prisma = {
    user: { findUnique: vi.fn().mockResolvedValue(user) },
    verificationToken: { deleteMany, create },
    $transaction: vi.fn().mockResolvedValue([]),
  };
  const sent: OutgoingMail[] = [];
  const mailer = { send: vi.fn(async (mail: OutgoingMail) => void sent.push(mail)) };
  const config = { get: () => 'http://localhost:4200' } as unknown as ConfigService<never, true>;
  const service = new PasswordResetService(
    prisma as unknown as PrismaService,
    mailer as unknown as MailerService,
    config,
  );
  return { service, prisma, sent, create };
}

describe('PasswordResetService', () => {
  it('ne fait rien pour une adresse sans compte', async () => {
    const { service, prisma, sent } = setup(null);

    await service.handle('personne@example.test');

    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(sent).toHaveLength(0);
  });

  it('stocke l’empreinte du jeton et envoie le jeton en clair uniquement dans le lien', async () => {
    const { service, sent, create } = setup({ id: 'user-1', firstName: 'Julien' });

    await service.handle('  Julien@Plomberie-Martin.fr ');

    const mail = sent[0];
    const token =
      new URL(mail?.text.match(/https?:\/\/\S+/)?.[0] ?? '').searchParams.get('token') ?? '';
    const stored = create.mock.calls[0]?.[0].data;
    expect(mail?.to).toBe('julien@plomberie-martin.fr');
    expect(stored.tokenHash).toBe(sha256(token));
    expect(stored.purpose).toBe('PASSWORD_RESET');
    expect(JSON.stringify(stored)).not.toContain(token);
  });

  it('échappe le prénom dans la version HTML', () => {
    const mail = passwordResetMail(
      'a@example.test',
      '<script>alert(1)</script>',
      'http://localhost/x',
    );

    expect(mail.html).not.toContain('<script>');
    expect(mail.html).toContain('&lt;script&gt;');
  });
});
