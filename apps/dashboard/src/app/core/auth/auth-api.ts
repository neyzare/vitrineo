import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  AuthConfigResponse,
  ForgotPasswordRequest,
  LoginRequest,
  MeResponse,
  ResetPasswordRequest,
  SignupRequest,
  VerifyEmailRequest,
} from '@weboria/shared-types';
import type { Observable } from 'rxjs';

/** Appels HTTP de l'authentification (la session vit dans un cookie httpOnly). */
@Injectable({ providedIn: 'root' })
export class AuthApi {
  private readonly http = inject(HttpClient);

  config(): Observable<AuthConfigResponse> {
    return this.http.get<AuthConfigResponse>('/api/auth/config');
  }

  me(): Observable<MeResponse> {
    return this.http.get<MeResponse>('/api/auth/me');
  }

  login(body: LoginRequest): Observable<void> {
    return this.http.post<void>('/api/auth/login', body);
  }

  signup(body: SignupRequest): Observable<void> {
    return this.http.post<void>('/api/auth/signup', body);
  }

  logout(): Observable<void> {
    return this.http.post<void>('/api/auth/logout', {});
  }

  forgotPassword(body: ForgotPasswordRequest): Observable<void> {
    return this.http.post<void>('/api/auth/password/forgot', body);
  }

  resetPassword(body: ResetPasswordRequest): Observable<void> {
    return this.http.post<void>('/api/auth/password/reset', body);
  }

  verifyEmail(body: VerifyEmailRequest): Observable<void> {
    return this.http.post<void>('/api/auth/email/verify', body);
  }

  resendEmailVerification(): Observable<void> {
    return this.http.post<void>('/api/auth/email/resend', {});
  }
}
