import { Controller, Get } from '@nestjs/common';
import { CurrentUser } from '../auth/session/current-user.decorator.js';
import type { PublicUser } from '../auth/session/public-user.js';
import { TeamsService } from './teams.service.js';

/**
 * The signed in caller's approved teams across events. These slim summaries
 * back the nav team switcher; per-event team state stays on the event routes.
 */
@Controller('teams')
export class MyTeamsController {
  constructor(private readonly teams: TeamsService) {}

  @Get('mine')
  mine(@CurrentUser() user: PublicUser) {
    return this.teams.listMine(user.id);
  }
}
