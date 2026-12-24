import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { AllowAnonymous } from '@thallesp/nestjs-better-auth';
import { CurrentUser } from '../auth/session/current-user.decorator.js';
import type { PublicUser } from '../auth/session/public-user.js';
import { CreateTeamDto } from './dto/create-team.dto.js';
import { DecideTeamRequestDto } from './dto/decide-team-request.dto.js';
import { UpdateTeamDto } from './dto/update-team.dto.js';
import { TeamsService } from './teams.service.js';

/**
 * Teams on one event. Reading the list is anonymous like the event page; the
 * caller's own state and every write require a token. The service enforces
 * that only accepted participants create or request a team and only the team
 * leader edits or decides requests.
 */
@Controller('events/:eventId/teams')
export class TeamsController {
  constructor(private readonly teams: TeamsService) {}

  @Get()
  @AllowAnonymous()
  list(@Param('eventId') eventId: string) {
    return this.teams.list(eventId);
  }

  /** The signed in caller's team, pending request, or neither. */
  @Get('mine')
  mine(
    @Param('eventId') eventId: string,
    @CurrentUser() user: PublicUser,
  ) {
    return this.teams.mine(eventId, user.id);
  }

  @Post()
  create(
    @Param('eventId') eventId: string,
    @CurrentUser() user: PublicUser,
    @Body() body: CreateTeamDto,
  ) {
    return this.teams.create(eventId, user.id, body);
  }

  @Patch(':teamId')
  update(
    @Param('eventId') eventId: string,
    @Param('teamId') teamId: string,
    @CurrentUser() user: PublicUser,
    @Body() body: UpdateTeamDto,
  ) {
    return this.teams.update(eventId, teamId, user.id, body);
  }

  @Post(':teamId/join')
  join(
    @Param('eventId') eventId: string,
    @Param('teamId') teamId: string,
    @CurrentUser() user: PublicUser,
  ) {
    return this.teams.join(eventId, teamId, user);
  }

  @Patch(':teamId/requests/:requestId')
  decideRequest(
    @Param('eventId') eventId: string,
    @Param('teamId') teamId: string,
    @Param('requestId') requestId: string,
    @CurrentUser() user: PublicUser,
    @Body() body: DecideTeamRequestDto,
  ) {
    return this.teams.decideRequest(
      eventId,
      teamId,
      requestId,
      user,
      body.action,
    );
  }
}
