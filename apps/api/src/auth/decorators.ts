import { createParamDecorator, type ExecutionContext, SetMetadata } from '@nestjs/common';
import type { AppRequest, RequestUser } from '../common/http/request';

export const IS_PUBLIC = 'isPublic';

/** Route accessible sans session (connexion, santé, callback OAuth…). */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** Utilisateur de la session courante (route protégée uniquement). */
export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): RequestUser => {
    const user = context.switchToHttp().getRequest<AppRequest>().user;
    if (!user) {
      throw new Error('@CurrentUser() utilisé sur une route publique.');
    }
    return user;
  },
);
