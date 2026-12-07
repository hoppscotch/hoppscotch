import DataLoader from 'dataloader';
import * as E from 'fp-ts/Either';

import { TeamAccessRole } from './team.model';
import type { TeamService } from './team.service';
import type { TeamCollectionService } from '../team-collection/team-collection.service';

import type { Team as DBTeam } from 'src/generated/prisma/client';

export interface TeamRoleCountKey {
  teamID: string;
  role: TeamAccessRole;
}

export interface UserTeamRoleKey {
  teamID: string;
  userUid: string;
}

export interface TeamLoaders {
  teamRoleCount: DataLoader<TeamRoleCountKey, number>;
  userRole: DataLoader<UserTeamRoleKey, TeamAccessRole | null>;
  collectionTeam: DataLoader<string, E.Either<string, DBTeam>>;
}

export interface TeamGraphQLContext {
  loaders: TeamLoaders;
}

export function createTeamLoaders(
  teamService: TeamService,
  teamCollectionService: TeamCollectionService,
  options: { cache?: boolean } = {},
): TeamLoaders {
  const { cache = true } = options;
  return {
    // Batch owner/editor/viewer counts across all requested teams.
    teamRoleCount: new DataLoader<TeamRoleCountKey, number, string>(
      async (keys) => {
        const teamIDs = [...new Set(keys.map((key) => key.teamID))];

        const groupedCounts = await teamService.getTeamRoleCounts(teamIDs);

        const countMap = new Map<string, number>();

        for (const row of groupedCounts) {
          countMap.set(
            JSON.stringify([row.teamID, row.role]),
            row._count._all,
          );
        }

        // DataLoader requires results in exactly the same order as keys.
        // Teams without a particular role receive a count of zero.
        return keys.map(
          (key) =>
            countMap.get(JSON.stringify([key.teamID, key.role])) ?? 0,
        );
      },
      {
        cache,
        cacheKeyFn: (key) => JSON.stringify([key.teamID, key.role]),
      },
    ),

    // Batch current-user role lookups across teams.
    userRole: new DataLoader<UserTeamRoleKey, TeamAccessRole | null, string>(
      async (keys) => {
        const memberships = await teamService.getTeamRolesForUsers([
          ...keys,
        ]);

        const roleMap = new Map<string, TeamAccessRole>(
          memberships.map((membership) => [
            JSON.stringify([membership.teamID, membership.userUid]),
            TeamAccessRole[membership.role],
          ]),
        );

        return keys.map(
          (key) =>
            roleMap.get(JSON.stringify([key.teamID, key.userUid])) ?? null,
        );
      },
      {
        cache,
        cacheKeyFn: (key) => JSON.stringify([key.teamID, key.userUid]),
        maxBatchSize: 100,
      },
    ),

    // Batch collection-to-team lookups.
    collectionTeam: new DataLoader<string, E.Either<string, DBTeam>>(
      async (collectionIDs) => {
        return teamCollectionService.getTeamsOfCollections([
          ...collectionIDs,
        ]);
      },
      { cache },
    ),
  };
}
