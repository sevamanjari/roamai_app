import { Platform } from "react-native";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { Directory, File, Paths } from "expo-file-system";
import type {
  ItineraryRouteDTO,
  PdfExportFormat,
  ShareSectionKey,
  StoredItineraryDTO,
  TripFinanceSnapshotDTO,
} from "../types/aiItinerary";
import { buildPdfHtmlDocument } from "../utils/tripShareBuilders";
import { getEffectiveTripTitle } from "../utils/itineraryHelpers";

const A4_WIDTH_PT = 595;
const A4_HEIGHT_PT = 842;

function sanitizeFilename(raw: string): string {
  const slug = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return slug || "roamai-itinerary";
}

async function readLocalImageAsDataUri(
  localUri: string | null | undefined
): Promise<string | null> {
  if (!localUri || Platform.OS === "web") return null;
  if (localUri.startsWith("data:image/")) return localUri;
  // Offline PDF generation must NEVER make network requests for remote images.
  if (!localUri.startsWith("file://")) return null;
  try {
    const file = new File(localUri);
    if (!file.exists) return null;
    const base64 = await file.base64();
    if (!base64) return null;
    const lower = localUri.toLowerCase();
    const mime = lower.endsWith(".png") ? "image/png" : "image/jpeg";
    return `data:${mime};base64,${base64}`;
  } catch {
    return null;
  }
}

export interface GeneratedPdfArtifact {
  uri: string;
  fileName: string;
  sizeBytes: number;
  usedOfflineImage: boolean;
}

export const PdfExportService = {
  async generatePdfFile(input: {
    record: StoredItineraryDTO;
    format: PdfExportFormat;
    selectedSections: ShareSectionKey[];
    route?: ItineraryRouteDTO | null;
    finance?: TripFinanceSnapshotDTO | null;
    localCoverUri?: string | null;
    isOfflineSnapshot?: boolean;
    isOutdated?: boolean;
  }): Promise<GeneratedPdfArtifact> {
    const localCoverDataUri = await readLocalImageAsDataUri(input.localCoverUri);
    const html = buildPdfHtmlDocument({
      record: input.record,
      format: input.format,
      selectedSections: input.selectedSections,
      route: input.route,
      finance: input.finance,
      localCoverDataUri,
      coverAttributionNote: localCoverDataUri
        ? "Destination preview cached locally for personal trip export"
        : null,
      isOfflineSnapshot: input.isOfflineSnapshot,
      isOutdated: input.isOutdated,
    });

    const title = getEffectiveTripTitle(input.record);
    const fileName = `${sanitizeFilename(title)}-${input.format}-v${
      input.record.itineraryVersion ?? 1
    }.pdf`;

    if (Platform.OS === "web") {
      await Print.printAsync({ html });
      return {
        uri: "web-print-dialog",
        fileName,
        sizeBytes: html.length,
        usedOfflineImage: Boolean(localCoverDataUri),
      };
    }

    const { uri } = await Print.printToFileAsync({
      html,
      width: A4_WIDTH_PT,
      height: A4_HEIGHT_PT,
    });

    // Save durable copy inside app documents directory for reliable preview & share handoff.
    const exportDir = new Directory(Paths.document, "roamai_exports");
    if (!exportDir.exists) {
      exportDir.create();
    }
    const targetFile = new File(exportDir, fileName);
    try {
      if (targetFile.exists) {
        targetFile.delete();
      }
      const tempFile = new File(uri);
      tempFile.move(targetFile);
      return {
        uri: targetFile.uri,
        fileName,
        sizeBytes: targetFile.size || 0,
        usedOfflineImage: Boolean(localCoverDataUri),
      };
    } catch {
      const tempFile = new File(uri);
      return {
        uri,
        fileName,
        sizeBytes: tempFile.exists ? tempFile.size || 0 : 0,
        usedOfflineImage: Boolean(localCoverDataUri),
      };
    }
  },

  async previewPdf(artifact: GeneratedPdfArtifact): Promise<void> {
    if (Platform.OS === "web") return;
    try {
      const file = new File(artifact.uri);
      if (await File.canPreview(file)) {
        await File.preview(file, {
          title: artifact.fileName,
          mimeType: "application/pdf",
        });
        return;
      }
    } catch {
      // Fall back to system print preview if native quick-look preview is unavailable
    }
    await Print.printAsync({ uri: artifact.uri });
  },

  async sharePdf(artifact: GeneratedPdfArtifact): Promise<void> {
    if (Platform.OS === "web") return;
    const available = await Sharing.isAvailableAsync();
    if (!available) {
      throw new Error(
        "File sharing is not supported on this device platform."
      );
    }
    await Sharing.shareAsync(artifact.uri, {
      mimeType: "application/pdf",
      UTI: ".pdf",
      dialogTitle: `Share ${artifact.fileName}`,
    });
  },
};

