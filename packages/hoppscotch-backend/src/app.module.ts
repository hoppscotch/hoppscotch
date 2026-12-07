import { HttpException, Module } from '@nestjs/common';
import { GraphQLModule } from '@nestjs/graphql';
import { ApolloDriver, ApolloDriverConfig } from '@nestjs/apollo';
import { UserModule } from './user/user.module';
import { GQLComplexityPlugin } from './plugins/GQLComplexityPlugin';
import { AuthModule } from './auth/auth.module';
import { UserSettingsModule } from './user-settings/user-settings.module';
import { UserEnvironmentsModule } from './user-environment/user-environments.module';
import { UserRequestModule } from './user-request/user-request.module';
import { UserHistoryModule } from './user-history/user-history.module';
import {
  subscriptionContextCookieParser,
  extractAccessTokenFromAuthRecords,
} from './auth/helper';
import { TeamModule } from './team/team.module';
import { TeamEnvironmentsModule } from './team-environments/team-environments.module';
import { TeamCollectionModule } from './team-collection/team-collection.module';
import { TeamRequestModule } from './team-request/team-request.module';
import { TeamInvitationModule } from './team-invitation/team-invitation.module';
import { AdminModule } from './admin/admin.module';
import { UserCollectionModule } from './user-collection/user-collection.module';
import { ShortcodeModule } from './shortcode/shortcode.module';
import { COOKIES_NOT_FOUND } from './errors';
import { ThrottlerModule } from '@nestjs/throttler';
import { AppController } from './app.controller';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { InfraConfigModule } from './infra-config/infra-config.module';
import { loadInfraConfiguration } from './infra-config/helper';
import { MailerModule } from './mailer/mailer.module';
import { PostHogModule } from './posthog/posthog.module';
import { ScheduleModule } from '@nestjs/schedule';
import { HealthModule } from './health/health.module';
import { AccessTokenModule } from './access-token/access-token.module';
import { UserLastActiveOnInterceptor } from './interceptors/user-last-active-on.interceptor';
import { InfraTokenModule } from './infra-token/infra-token.module';
import { PrismaModule } from './prisma/prisma.module';
import { PubSubModule } from './pubsub/pubsub.module';
import { SortModule } from './orchestration/sort/sort.module';
import { MockServerModule } from './mock-server/mock-server.module';
import { PublishedDocsModule } from './published-docs/published-docs.module';
import { TeamService } from './team/team.service';
import { TeamCollectionService } from './team-collection/team-collection.service';
import { createTeamLoaders } from './team/team.loaders';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [async () => loadInfraConfiguration()],
    }),
    GraphQLModule.forRootAsync<ApolloDriverConfig>({
      driver: ApolloDriver,

      imports: [TeamModule, TeamCollectionModule],

      inject: [
        ConfigService,
        TeamService,
        TeamCollectionService,
      ],

      useFactory: async (
        configService: ConfigService,
        teamService: TeamService,
        teamCollectionService: TeamCollectionService,
      ) => {
        return {
          buildSchemaOptions: {
            numberScalarMode: 'integer',
          },
          playground: configService.get('PRODUCTION') !== 'true',
          autoSchemaFile: true,
          installSubscriptionHandlers: true,
          subscriptions: {
            'subscriptions-transport-ws': {
              path: '/graphql',
              onConnect: (connectionParams, websocket) => {
                const websocketHeaders = websocket?.upgradeReq?.headers;

                try {
                  const accessToken =
                    extractAccessTokenFromAuthRecords(connectionParams);
                  const authorization = `Bearer ${accessToken}`;

                  return { headers: { ...websocketHeaders, authorization } };
                } catch (authError) {
                  const cookiesFromHeader = websocketHeaders?.cookie;
                  const cookies = cookiesFromHeader
                    ? subscriptionContextCookieParser(cookiesFromHeader)
                    : null;

                  if (!cookies) {
                    throw new HttpException(COOKIES_NOT_FOUND, 400, {
                      cause: new Error(COOKIES_NOT_FOUND),
                    });
                  }

                  return { headers: { ...websocketHeaders, cookies } };
                }
              },
              onOperation: (message, params) => ({
                ...params,
                context: {
                  ...params.context,
                  loaders: createTeamLoaders(teamService, teamCollectionService, {
                    cache: false,
                  }),
                },
              }),
            },
          },
          context: ({ req, res, connection }) => ({
            req,
            res,
            connection,
            // New DataLoaders for this GraphQL context.
            loaders: createTeamLoaders(teamService, teamCollectionService),
          }),
        };
      },
    }),
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: async (configService: ConfigService) => [
        {
          ttl: +configService.get('INFRA.RATE_LIMIT_TTL'),
          limit: +configService.get('INFRA.RATE_LIMIT_MAX'),
        },
      ],
    }),
    PrismaModule,
    PubSubModule,
    MailerModule.register(),
    UserModule,
    AuthModule.register(),
    AdminModule,
    UserSettingsModule,
    UserEnvironmentsModule,
    UserHistoryModule,
    UserRequestModule,
    TeamModule,
    TeamEnvironmentsModule,
    TeamCollectionModule,
    TeamRequestModule,
    TeamInvitationModule,
    UserCollectionModule,
    ShortcodeModule,
    InfraConfigModule,
    PostHogModule,
    ScheduleModule.forRoot(),
    HealthModule,
    AccessTokenModule,
    InfraTokenModule,
    SortModule,
    MockServerModule,
    PublishedDocsModule,
  ],
  providers: [
    GQLComplexityPlugin,
    { provide: 'APP_INTERCEPTOR', useClass: UserLastActiveOnInterceptor },
  ],
  controllers: [AppController],
})
export class AppModule {}
