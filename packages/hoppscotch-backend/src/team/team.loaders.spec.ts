
import * as E from 'fp-ts/Either';

import { TeamAccessRole } from './team.model';
import { createTeamLoaders } from './team.loaders';
import type { TeamService } from './team.service';
import type { TeamCollectionService } from '../team-collection/team-collection.service';

const mockTeamService = {
  getTeamRoleCounts: jest.fn(),
  getTeamRolesForUsers: jest.fn(),
};

const mockTeamCollectionService = {
  getTeamsOfCollections: jest.fn(),
};

const createLoaders = () =>
  createTeamLoaders(
    mockTeamService as unknown as TeamService,
    mockTeamCollectionService as unknown as TeamCollectionService,
  );

beforeEach(() => {
  jest.clearAllMocks();
});

describe('teamRoleCount loader', () => {
  test('batches role counts and returns results in key order', async () => {
    const loaders = createLoaders();
    mockTeamService.getTeamRoleCounts.mockResolvedValue([
      {
        teamID: 'team-1',
        role: TeamAccessRole.OWNER,
        _count: { _all: 2 },
      },
      {
        teamID: 'team-2',
        role: TeamAccessRole.EDITOR,
        _count: { _all: 3 },
      },
    ]);

    const results = await Promise.all([
      loaders.teamRoleCount.load({
        teamID: 'team-1',
        role: TeamAccessRole.OWNER,
      }),
      loaders.teamRoleCount.load({
        teamID: 'team-2',
        role: TeamAccessRole.EDITOR,
      }),
      loaders.teamRoleCount.load({
        teamID: 'team-1',
        role: TeamAccessRole.VIEWER,
      }),
    ]);

    expect(results).toEqual([2, 3, 0]);
    expect(mockTeamService.getTeamRoleCounts).toHaveBeenCalledTimes(1);
    expect(mockTeamService.getTeamRoleCounts).toHaveBeenCalledWith([
      'team-1',
      'team-2',
    ]);
  });

  test('caches duplicate keys within the same loader instance', async () => {
    const loaders = createLoaders();
    mockTeamService.getTeamRoleCounts.mockResolvedValue([
      {
        teamID: 'team-1',
        role: TeamAccessRole.OWNER,
        _count: { _all: 2 },
      },
    ]);

    const key = {
      teamID: 'team-1',
      role: TeamAccessRole.OWNER,
    };

    const results = await Promise.all([
      loaders.teamRoleCount.load(key),
      loaders.teamRoleCount.load({ ...key }),
    ]);

    expect(results).toEqual([2, 2]);
    expect(mockTeamService.getTeamRoleCounts).toHaveBeenCalledTimes(1);
  });
});

describe('userRole loader', () => {
  test('batches membership lookups and preserves key order', async () => {
    const loaders = createLoaders();
    mockTeamService.getTeamRolesForUsers.mockResolvedValue([
      {
        teamID: 'team-2',
        userUid: 'user-2',
        role: TeamAccessRole.EDITOR,
      },
      {
        teamID: 'team-1',
        userUid: 'user-1',
        role: TeamAccessRole.OWNER,
      },
    ]);

    const results = await Promise.all([
      loaders.userRole.load({
        teamID: 'team-1',
        userUid: 'user-1',
      }),
      loaders.userRole.load({
        teamID: 'team-2',
        userUid: 'user-2',
      }),
      loaders.userRole.load({
        teamID: 'team-3',
        userUid: 'user-3',
      }),
    ]);

    expect(results).toEqual([
      TeamAccessRole.OWNER,
      TeamAccessRole.EDITOR,
      null,
    ]);
    expect(mockTeamService.getTeamRolesForUsers).toHaveBeenCalledTimes(1);
  });
});

describe('collectionTeam loader', () => {
  test('batches collection lookups and preserves result order', async () => {
    const loaders = createLoaders();
    const firstTeam = { id: 'team-1', name: 'Team 1' };
    const secondTeam = { id: 'team-2', name: 'Team 2' };

    mockTeamCollectionService.getTeamsOfCollections.mockResolvedValue([
      E.right(firstTeam),
      E.right(secondTeam),
    ]);

    const results = await Promise.all([
      loaders.collectionTeam.load('collection-1'),
      loaders.collectionTeam.load('collection-2'),
    ]);

    expect(results).toEqual([
      E.right(firstTeam),
      E.right(secondTeam),
    ]);
    expect(
      mockTeamCollectionService.getTeamsOfCollections,
    ).toHaveBeenCalledTimes(1);
    expect(
      mockTeamCollectionService.getTeamsOfCollections,
    ).toHaveBeenCalledWith(['collection-1', 'collection-2']);
  });

  test('preserves errors returned by the service', async () => {
    const loaders = createLoaders();
    mockTeamCollectionService.getTeamsOfCollections.mockResolvedValue([
      E.left('TEAM_INVALID_COLL_ID'),
    ]);

    const result = await loaders.collectionTeam.load('invalid-collection');

    expect(result).toEqual(E.left('TEAM_INVALID_COLL_ID'));
  });
});
