import crypto from "node:crypto";
import type { PlannerRepository } from "../repositories/plannerRepository.js";
import type { DataExportRequestDTO } from "../types/shared.js";
import { hashShareToken } from "./shareSnapshotService.js";

const EXPORT_TTL_MS = 15 * 60 * 1000; // 15-minute signed download window

export const AccountExportService = {
  async generatePersonalDataExport(
    repository: PlannerRepository,
    userId: string
  ): Promise<{
    exportRequest: DataExportRequestDTO;
    rawToken: string;
    payloadObject: Record<string, unknown>;
  }> {
    const [
      profile,
      travelPreferences,
      applicationPreferences,
      notificationPreferences,
      privacyPreferences,
      itineraries,
      drafts,
      shares,
      alerts,
      supportTickets,
    ] = await Promise.all([
      repository.getUserProfile(userId),
      repository.getUserTravelPreferences(userId),
      repository.getApplicationPreferences(userId),
      repository.getNotificationPreferences(userId),
      repository.getPrivacyPreferences(userId),
      repository.listItinerariesByUser(userId),
      repository.listSyncedDrafts(userId),
      repository.listAllUserShares(userId),
      repository.listWeatherAlertsByUser(userId, { limit: 200 }),
      repository.listSupportTickets(userId),
    ]);

    const itineraryIds = itineraries.map((it) => it.id);
    const [stateMap, financeMap] = await Promise.all([
      repository.getUserStatesByItineraryIds(userId, itineraryIds),
      repository.getTripFinanceStatesByItineraryIds(userId, itineraries),
    ]);

    const exportedTrips = await Promise.all(
      itineraries.map(async (it) => {
        const userState = stateMap.get(it.id);
        const finance = financeMap.get(it.id);
        const conversations = await repository.listAssistantConversations(
          userId,
          it.id
        );
        const convDetails = await Promise.all(
          conversations.map(async (c) => ({
            ...c,
            messages: await repository.listAssistantMessages(
              userId,
              it.id,
              c.conversationId
            ),
          }))
        );
        const route = await repository.getItineraryRoute(userId, it.id);

        return {
          id: it.id,
          itineraryVersion: it.itineraryVersion,
          createdAt: it.createdAt.toISOString(),
          updatedAt: it.updatedAt.toISOString(),
          tripRequest: it.tripRequest,
          itinerary: it.itinerary,
          userState: userState ?? null,
          routeSummary: route
            ? {
                verificationStatus: route.verificationStatus,
                totalDistanceMeters: route.totalDistanceMeters,
                daySummaries: route.daySummaries,
                feasibility: route.feasibility,
              }
            : null,
          finances: finance
            ? {
                budget: finance.budget,
                categories: finance.categories,
                participants: finance.participants,
                expenses: finance.expenses,
                settlements: finance.settlements,
              }
            : null,
          assistantConversations: convDetails,
        };
      })
    );

    // Strictly exclude password hashes, bearer JWTs, verification hashes, and internal locks
    const sanitizedProfile = {
      userId: profile.userId,
      displayName: profile.displayName,
      email: profile.email,
      emailVerified: profile.emailVerified,
      phoneNumber: profile.phoneNumber,
      defaultDepartureCity: profile.defaultDepartureCity,
      authMethod: profile.authMethod,
      hasAvatar: Boolean(profile.avatarMediaId),
      createdAt: profile.createdAt,
      updatedAt: profile.updatedAt,
    };

    const payloadObject = {
      exportFormatVersion: 1,
      application: "RoamAI",
      exportedAt: new Date().toISOString(),
      account: sanitizedProfile,
      preferences: {
        travel: travelPreferences,
        application: applicationPreferences,
        notifications: notificationPreferences,
        privacy: privacyPreferences,
      },
      trips: exportedTrips,
      drafts,
      sharedLinks: shares,
      weatherAlerts: alerts,
      supportTickets,
    };

    const payloadJson = JSON.stringify(payloadObject, null, 2);
    const payloadSizeBytes = Buffer.byteLength(payloadJson, "utf8");
    const exportId = `exp-${crypto.randomUUID().slice(0, 12)}`;
    const rawToken = crypto.randomBytes(24).toString("base64url");
    const tokenHash = hashShareToken(rawToken);
    const expiresAt = new Date(Date.now() + EXPORT_TTL_MS);

    const exportRequest = await repository.createDataExportRequest({
      userId,
      exportId,
      tokenHash,
      payloadJson,
      payloadSizeBytes,
      expiresAt,
    });

    return {
      exportRequest: {
        ...exportRequest,
        downloadToken: rawToken,
      },
      rawToken,
      payloadObject,
    };
  },
};
