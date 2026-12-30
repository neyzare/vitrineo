import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  Logger,
  type NestInterceptor,
} from '@nestjs/common';
import { type Observable, tap } from 'rxjs';
import type { AppRequest } from '../common/http/request';

/** Journal des actions d'administration : qui a modifié quoi, et si cela a abouti. */
@Injectable()
export class AdminAuditInterceptor implements NestInterceptor {
  private readonly logger = new Logger('Administration');

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const { method, path, user } = context.switchToHttp().getRequest<AppRequest>();
    if (method === 'GET') return next.handle();
    const action = `${method} ${path} (utilisateur ${user?.id})`;
    return next.handle().pipe(
      tap({
        next: () => this.logger.log(`${action} : fait`),
        error: (error: unknown) =>
          this.logger.warn(`${action} : échec, ${(error as Error | null)?.message}`),
      }),
    );
  }
}
