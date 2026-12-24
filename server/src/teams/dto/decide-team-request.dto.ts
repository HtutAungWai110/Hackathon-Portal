import { IsIn } from 'class-validator';

/** The two decisions a team leader can make on a join request. */
export const TEAM_REQUEST_DECISIONS = ['accept', 'reject'] as const;
export type TeamRequestDecision = (typeof TEAM_REQUEST_DECISIONS)[number];

export class DecideTeamRequestDto {
  @IsIn(TEAM_REQUEST_DECISIONS)
  readonly action: TeamRequestDecision;
}
