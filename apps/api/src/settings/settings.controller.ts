import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import type {
  AcceptInvitationResponse,
  AuthUser,
  InvitationPreviewResponse,
  SiteInvitationItem,
  SiteMembersResponse,
  SiteSettingsResponse,
} from '@weboria/shared-types';
import { CurrentUser, Public } from '../auth/decorators';
import type { RequestSite, RequestUser } from '../common/http/request';
import { CurrentSite, SiteAccessGuard, SiteRoles } from '../sites/site-access.guard';
import { MembersService } from './members.service';
import {
  AcceptInvitationDto,
  InviteMemberDto,
  UpdateProfileDto,
  UpdateSiteSettingsDto,
} from './settings.dto';
import { SettingsService } from './settings.service';

const uuid = (name: string) =>
  Param(name, new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND }));

/**
 * Écran Paramètres : notifications, conservation des données et accès. Réservé aux
 * propriétaires (les collaborateurs n'y ont que leur profil).
 */
@Controller('sites/:siteId')
@UseGuards(SiteAccessGuard)
@SiteRoles('OWNER')
export class SettingsController {
  constructor(
    private readonly settings: SettingsService,
    private readonly members: MembersService,
  ) {}

  @Get('settings')
  get(@CurrentSite() site: RequestSite): Promise<SiteSettingsResponse> {
    return this.settings.get(site.id);
  }

  @Patch('settings')
  update(
    @CurrentSite() site: RequestSite,
    @Body() body: UpdateSiteSettingsDto,
  ): Promise<SiteSettingsResponse> {
    return this.settings.update(site.id, body);
  }

  @Get('members')
  listMembers(
    @CurrentSite() site: RequestSite,
    @CurrentUser() user: RequestUser,
  ): Promise<SiteMembersResponse> {
    return this.members.list(site.id, user.id);
  }

  @Delete('members/:userId')
  @HttpCode(HttpStatus.NO_CONTENT)
  removeMember(
    @CurrentSite() site: RequestSite,
    @CurrentUser() user: RequestUser,
    @uuid('userId') userId: string,
  ): Promise<void> {
    return this.members.remove(site.id, user.id, userId);
  }

  @Post('invitations')
  invite(
    @CurrentSite() site: RequestSite,
    @CurrentUser() user: RequestUser,
    @Body() body: InviteMemberDto,
  ): Promise<SiteInvitationItem> {
    return this.members.invite(site.id, user.id, body);
  }

  @Delete('invitations/:invitationId')
  @HttpCode(HttpStatus.NO_CONTENT)
  revokeInvitation(
    @CurrentSite() site: RequestSite,
    @uuid('invitationId') invitationId: string,
  ): Promise<void> {
    return this.members.revoke(site.id, invitationId);
  }
}

/** Profil du compte connecté (onglet Entreprise), quel que soit son rôle. */
@Controller('account')
export class AccountController {
  constructor(private readonly settings: SettingsService) {}

  @Patch('profile')
  updateProfile(
    @CurrentUser() user: RequestUser,
    @Body() body: UpdateProfileDto,
  ): Promise<AuthUser> {
    return this.settings.updateProfile(user.id, body);
  }
}

/**
 * Lien d'invitation : lecture publique (la page s'affiche avant la connexion), acceptation
 * par le compte connecté. Limité par IP comme l'authentification (jetons devinés).
 */
@Controller('invitations')
@UseGuards(ThrottlerGuard)
export class InvitationsController {
  constructor(private readonly members: MembersService) {}

  /** POST : le jeton reste hors des URL (journaux d'accès, en-tête Referer). */
  @Public()
  @Post('preview')
  @HttpCode(HttpStatus.OK)
  preview(@Body() body: AcceptInvitationDto): Promise<InvitationPreviewResponse> {
    return this.members.preview(body.token);
  }

  @Post('accept')
  accept(
    @CurrentUser() user: RequestUser,
    @Body() body: AcceptInvitationDto,
  ): Promise<AcceptInvitationResponse> {
    return this.members.accept(user, body.token);
  }
}
