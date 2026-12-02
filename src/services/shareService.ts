import { Share } from "react-native";
import * as Clipboard from "expo-clipboard";
import type {
  CreateTripShareResponseDTO,
  ShareExpirationDays,
  ShareSectionKey,
  TripShareSummaryDTO,
} from "../types/aiItinerary";
import type { AuthUser } from "../types/navigation";
import { backendRequest, getApiBaseUrl } from "./backendClient";

export const ShareService = {
  async createShareLink(
    itineraryId: string,
    options: {
      selectedSections?: ShareSectionKey[];
      expirationDays?: ShareExpirationDays;
    },
    user?: AuthUser | null
  ): Promise<CreateTripShareResponseDTO> {
    return backendRequest<CreateTripShareResponseDTO>(
      `/api/itineraries/${encodeURIComponent(itineraryId)}/shares`,
      {
        method: "POST",
        user,
        body: options,
      }
    );
  },

  async listShares(
    itineraryId: string,
    user?: AuthUser | null
  ): Promise<TripShareSummaryDTO[]> {
    return backendRequest<TripShareSummaryDTO[]>(
      `/api/itineraries/${encodeURIComponent(itineraryId)}/shares`,
      {
        method: "GET",
        user,
      }
    );
  },

  async revokeShare(
    itineraryId: string,
    shareId: string,
    user?: AuthUser | null
  ): Promise<TripShareSummaryDTO> {
    return backendRequest<TripShareSummaryDTO>(
      `/api/itineraries/${encodeURIComponent(
        itineraryId
      )}/shares/${encodeURIComponent(shareId)}/revoke`,
      {
        method: "POST",
        user,
      }
    );
  },

  buildPublicShareUrl(sharePath: string): string {
    const cleanPath = sharePath.startsWith("/") ? sharePath : `/${sharePath}`;
    return `${getApiBaseUrl()}${cleanPath}`;
  },

  async shareTextNatively(input: {
    title: string;
    message: string;
    url?: string;
  }): Promise<{ action: string }> {
    const res = await Share.share(
      {
        title: input.title,
        message: input.message,
        ...(input.url ? { url: input.url } : {}),
      },
      { dialogTitle: input.title }
    );
    return { action: res.action };
  },

  async copyToClipboard(text: string): Promise<void> {
    await Clipboard.setStringAsync(text);
  },
};

