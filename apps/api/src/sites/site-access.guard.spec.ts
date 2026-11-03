import { ForbiddenException, NotFoundException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { PrismaService } from '@weboria/server-prisma';
import type { AppRequest } from '../common/http/request';
import { SiteAccessGuard } from './site-access.guard';

const SITE_ID = '0198f7a2-1111-7000-8000-000000000001';

function setup(
  membership: {
    role: 'OWNER' | 'EDITOR';
    site: { status: string; onboarding?: unknown; subscription?: unknown };
  } | null,
  roles?: string[],
) {
  const findUnique = vi.fn().mockResolvedValue(membership);
  const prisma = { siteMember: { findUnique } } as unknown as PrismaService;
  const reflector = { getAllAndOverride: vi.fn().mockReturnValue(roles) } as unknown as Reflector;
  const guard = new SiteAccessGuard(prisma, reflector);

  const request = {
    params: { siteId: SITE_ID },
    user: { id: 'user-1', email: 'a@example.test', sessionId: 's' },
  } as unknown as AppRequest;
  const context = {
    switchToHttp: () => ({ getRequest: () => request }),
    getHandler: () => undefined,
    getClass: () => undefined,
  } as unknown as ExecutionContext;

  return { guard, request, context, findUnique };
}

describe('SiteAccessGuard', () => {
  it('autorise un membre et pose le site vérifié sur la requête', async () => {
    const { guard, request, context, findUnique } = setup({
      role: 'EDITOR',
      site: {
        status: 'ACTIVE',
        onboarding: null,
        subscription: { plan: 'pro', status: 'ACTIVE' },
      },
    });

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(request.site).toEqual({ id: SITE_ID, role: 'EDITOR', plan: 'pro' });
    expect(findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { siteId_userId: { siteId: SITE_ID, userId: 'user-1' } } }),
    );
  });

  it('répond 404 sans interroger la base pour un identifiant mal formé', async () => {
    const { guard, request, context, findUnique } = setup(null);
    request.params['siteId'] = 'pas-un-uuid';

    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(NotFoundException);
    expect(findUnique).not.toHaveBeenCalled();
  });

  it('répond 404 à un non-membre et pour un site fermé', async () => {
    await expect(setup(null).guard.canActivate(setup(null).context)).rejects.toBeInstanceOf(
      NotFoundException,
    );

    const closed = setup({ role: 'OWNER', site: { status: 'CLOSED' } });
    await expect(closed.guard.canActivate(closed.context)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('répond 403 quand le rôle ne suffit pas', async () => {
    const { guard, context } = setup({ role: 'EDITOR', site: { status: 'ACTIVE' } }, ['OWNER']);

    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(ForbiddenException);
  });
});
