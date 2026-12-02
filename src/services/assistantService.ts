import type {
  AssistantChatSnapshotDTO,
  AssistantConversationDTO,
  AssistantMessageDTO,
  AssistantModificationContext,
  ItineraryModificationProposalDTO,
  ItineraryRouteDTO,
  ItineraryVersionDTO,
  StoredItineraryDTO,
} from "../types/aiItinerary";
import type { AuthUser } from "../types/navigation";
import { backendRequest } from "./backendClient";

export const AssistantService = {
  async getSnapshot(
    itineraryId: string,
    options?: {
      conversationId?: string;
      context?: AssistantModificationContext;
      user?: AuthUser | null;
    }
  ): Promise<AssistantChatSnapshotDTO> {
    const params = new URLSearchParams();
    if (options?.conversationId) {
      params.set("conversationId", options.conversationId);
    }
    if (options?.context?.entrySource) {
      params.set("entrySource", options.context.entrySource);
    }
    if (
      options?.context?.selectedDayNumber !== null &&
      options?.context?.selectedDayNumber !== undefined
    ) {
      params.set("selectedDayNumber", String(options.context.selectedDayNumber));
    }
    if (options?.context?.selectedActivityId) {
      params.set("selectedActivityId", options.context.selectedActivityId);
    }
    if (options?.context?.selectedActivityName) {
      params.set("selectedActivityName", options.context.selectedActivityName);
    }
    const qs = params.toString();
    return backendRequest<AssistantChatSnapshotDTO>(
      `/api/itineraries/${encodeURIComponent(itineraryId)}/assistant${
        qs ? `?${qs}` : ""
      }`,
      { method: "GET", user: options?.user }
    );
  },

  async createConversation(
    itineraryId: string,
    title?: string,
    user?: AuthUser | null
  ): Promise<{
    conversation: AssistantConversationDTO;
    snapshot: AssistantChatSnapshotDTO;
  }> {
    return backendRequest(
      `/api/itineraries/${encodeURIComponent(
        itineraryId
      )}/assistant/conversations`,
      {
        method: "POST",
        user,
        body: title ? { title } : {},
      }
    );
  },

  async clearConversation(
    itineraryId: string,
    conversationId: string,
    user?: AuthUser | null
  ): Promise<{ cleared: boolean; snapshot: AssistantChatSnapshotDTO }> {
    return backendRequest(
      `/api/itineraries/${encodeURIComponent(
        itineraryId
      )}/assistant/conversations/${encodeURIComponent(conversationId)}`,
      { method: "DELETE", user }
    );
  },

  async sendMessage(
    itineraryId: string,
    payload: {
      conversationId?: string;
      instruction: string;
      context?: AssistantModificationContext;
      idempotencyKey?: string;
    },
    user?: AuthUser | null
  ): Promise<{
    conversationId: string;
    userMessage: AssistantMessageDTO;
    assistantMessage: AssistantMessageDTO;
    proposal: ItineraryModificationProposalDTO | null;
    snapshot: AssistantChatSnapshotDTO;
  }> {
    return backendRequest(
      `/api/itineraries/${encodeURIComponent(itineraryId)}/assistant/messages`,
      {
        method: "POST",
        user,
        headers: payload.idempotencyKey
          ? { "Idempotency-Key": payload.idempotencyKey }
          : {},
        body: payload,
      }
    );
  },

  async retryMessage(
    itineraryId: string,
    messageId: string,
    conversationId: string,
    user?: AuthUser | null
  ): Promise<{
    conversationId: string;
    userMessage: AssistantMessageDTO;
    assistantMessage: AssistantMessageDTO;
    proposal: ItineraryModificationProposalDTO | null;
    snapshot: AssistantChatSnapshotDTO;
  }> {
    return backendRequest(
      `/api/itineraries/${encodeURIComponent(
        itineraryId
      )}/assistant/messages/${encodeURIComponent(messageId)}/retry`,
      {
        method: "POST",
        user,
        body: { conversationId },
      }
    );
  },

  async applyProposal(
    itineraryId: string,
    proposalId: string,
    payload: { expectedVersion?: number; confirmConflicts?: boolean } = {},
    user?: AuthUser | null
  ): Promise<{
    proposal: ItineraryModificationProposalDTO;
    itineraryRecord: StoredItineraryDTO;
    version: ItineraryVersionDTO;
    route: ItineraryRouteDTO | null;
  }> {
    return backendRequest(
      `/api/itineraries/${encodeURIComponent(
        itineraryId
      )}/assistant/proposals/${encodeURIComponent(proposalId)}/apply`,
      {
        method: "POST",
        user,
        body: payload,
      }
    );
  },

  async rejectProposal(
    itineraryId: string,
    proposalId: string,
    reason?: string,
    user?: AuthUser | null
  ): Promise<{ proposal: ItineraryModificationProposalDTO }> {
    return backendRequest(
      `/api/itineraries/${encodeURIComponent(
        itineraryId
      )}/assistant/proposals/${encodeURIComponent(proposalId)}/reject`,
      {
        method: "POST",
        user,
        body: reason ? { reason } : {},
      }
    );
  },

  async listVersions(
    itineraryId: string,
    user?: AuthUser | null
  ): Promise<ItineraryVersionDTO[]> {
    return backendRequest<ItineraryVersionDTO[]>(
      `/api/itineraries/${encodeURIComponent(itineraryId)}/versions`,
      { method: "GET", user }
    );
  },

  async restoreVersion(
    itineraryId: string,
    versionId: string,
    user?: AuthUser | null
  ): Promise<{
    itineraryRecord: StoredItineraryDTO;
    version: ItineraryVersionDTO;
    versions: ItineraryVersionDTO[];
    route: ItineraryRouteDTO | null;
  }> {
    return backendRequest(
      `/api/itineraries/${encodeURIComponent(
        itineraryId
      )}/versions/${encodeURIComponent(versionId)}/restore`,
      { method: "POST", user }
    );
  },
};
