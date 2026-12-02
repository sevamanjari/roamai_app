import React, { useEffect, useRef, useState } from "react";
import {
  Modal,
  View,
  Text,
  ScrollView,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  StyleSheet,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  X,
  Sparkles,
  Send,
  Plus,
  Trash2,
  History,
  RefreshCw,
  AlertCircle,
  ShieldCheck,
  Info,
} from "lucide-react-native";
import ConfirmDialog from "../plan/ConfirmDialog";
import ProposalReviewCard from "./ProposalReviewCard";
import ProposalReviewModal from "./ProposalReviewModal";
import VersionHistoryModal from "./VersionHistoryModal";
import { AssistantService } from "../../services/assistantService";
import { BackendApiError } from "../../services/backendClient";
import type {
  AssistantChatSnapshotDTO,
  AssistantMessageDTO,
  AssistantModificationContext,
  ItineraryModificationProposalDTO,
  ItineraryVersionDTO,
  StoredItineraryDTO,
} from "../../types/aiItinerary";
import type { AuthUser } from "../../types/navigation";
import { getEffectiveTripTitle } from "../../utils/itineraryHelpers";
import { useTheme } from "../../theme";

interface AssistantModalProps {
  visible: boolean;
  record: StoredItineraryDTO;
  initialContext: AssistantModificationContext;
  prefillPrompt?: string;
  user?: AuthUser | null;
  onClose: () => void;
  onItineraryUpdated: (updated: StoredItineraryDTO) => void;
}

const MAX_INSTRUCTION_CHARS = 1000;

function formatContextBadge(ctx: AssistantModificationContext): string {
  switch (ctx.entrySource) {
    case "activity":
      return `Focus: ${ctx.selectedActivityName || "Selected Activity"}${
        ctx.selectedDayNumber ? ` (Day ${ctx.selectedDayNumber})` : ""
      }`;
    case "day":
      return `Focus: Day ${ctx.selectedDayNumber ?? 1}`;
    case "budget":
      return "Focus: Budget & Costs";
    case "route":
      return "Focus: Route & Destinations";
    default:
      return "Focus: Full Itinerary";
  }
}

export default function AssistantModal({
  visible,
  record,
  initialContext,
  prefillPrompt,
  user = null,
  onClose,
  onItineraryUpdated,
}: AssistantModalProps) {
  const { colors, typography, spacing, radius, sizes } = useTheme();
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);

  const [activeContext, setActiveContext] =
    useState<AssistantModificationContext>(initialContext);
  const [snapshot, setSnapshot] = useState<AssistantChatSnapshotDTO | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [inputText, setInputText] = useState(prefillPrompt ?? "");
  const [isSending, setIsSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [lastFailedInstruction, setLastFailedInstruction] = useState<string | null>(null);

  const [reviewingProposal, setReviewingProposal] =
    useState<ItineraryModificationProposalDTO | null>(null);
  const [isProposalBusy, setIsProposalBusy] = useState(false);

  const [showVersionsModal, setShowVersionsModal] = useState(false);
  const [showClearConfirm, setShowClearConfirm] = useState(false);

  const tripTitle = getEffectiveTripTitle(record);

  useEffect(() => {
    if (!visible) return;
    let active = true;
    AssistantService.getSnapshot(record.id, {
      context: initialContext,
      user,
    })
      .then((res) => {
        if (active) {
          setSnapshot(res);
          setLoadError(null);
        }
      })
      .catch((err) => {
        if (active) {
          setLoadError(
            err instanceof Error
              ? err.message
              : "Unable to connect to RoamAI Assistant."
          );
        }
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [initialContext, record.id, user, visible]);

  const reloadSnapshot = async (conversationId?: string) => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const res = await AssistantService.getSnapshot(record.id, {
        conversationId,
        context: activeContext,
        user,
      });
      setSnapshot(res);
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? err.message
          : "Unable to refresh assistant session."
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleSend = async (overrideText?: string) => {
    const raw = (overrideText ?? inputText).trim();
    if (!raw || isSending) return;
    if (raw.length > MAX_INSTRUCTION_CHARS) {
      setSendError(`Message must be under ${MAX_INSTRUCTION_CHARS} characters.`);
      return;
    }

    setIsSending(true);
    setSendError(null);
    setLastFailedInstruction(null);
    if (!overrideText) setInputText("");

    try {
      const idemKey = `msg-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const res = await AssistantService.sendMessage(
        record.id,
        {
          conversationId: snapshot?.activeConversation?.conversationId,
          instruction: raw,
          context: activeContext,
          idempotencyKey: idemKey,
        },
        user
      );
      setSnapshot(res.snapshot);
    } catch (err) {
      const msg =
        err instanceof BackendApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : "Failed to reach assistant. Please retry.";
      setSendError(msg);
      setLastFailedInstruction(raw);
      if (!overrideText) setInputText(raw);
    } finally {
      setIsSending(false);
    }
  };

  const handleRetryMessage = async (msg: AssistantMessageDTO) => {
    if (!snapshot?.activeConversation || isSending) return;
    setIsSending(true);
    setSendError(null);
    try {
      const res = await AssistantService.retryMessage(
        record.id,
        msg.messageId,
        snapshot.activeConversation.conversationId,
        user
      );
      setSnapshot(res.snapshot);
    } catch (err) {
      setSendError(
        err instanceof Error ? err.message : "Retry failed. Check your connection."
      );
    } finally {
      setIsSending(false);
    }
  };

  const handleNewConversation = async () => {
    if (isSending) return;
    setIsSending(true);
    setSendError(null);
    try {
      const res = await AssistantService.createConversation(
        record.id,
        undefined,
        user
      );
      setSnapshot(res.snapshot);
    } catch (err) {
      setSendError(
        err instanceof Error ? err.message : "Could not start new chat."
      );
    } finally {
      setIsSending(false);
    }
  };

  const handleConfirmClear = async () => {
    if (!snapshot?.activeConversation) return;
    setShowClearConfirm(false);
    setIsSending(true);
    try {
      const res = await AssistantService.clearConversation(
        record.id,
        snapshot.activeConversation.conversationId,
        user
      );
      setSnapshot(res.snapshot);
    } catch (err) {
      setSendError(
        err instanceof Error ? err.message : "Could not clear conversation."
      );
    } finally {
      setIsSending(false);
    }
  };

  const handleApplyProposal = async (
    proposal: ItineraryModificationProposalDTO,
    confirmConflicts = false
  ) => {
    setIsProposalBusy(true);
    setSendError(null);
    try {
      const res = await AssistantService.applyProposal(
        record.id,
        proposal.proposalId,
        {
          expectedVersion: record.itineraryVersion ?? 1,
          confirmConflicts,
        },
        user
      );
      onItineraryUpdated(res.itineraryRecord);
      setReviewingProposal(null);
      await reloadSnapshot(snapshot?.activeConversation?.conversationId);
    } catch (err) {
      setSendError(
        err instanceof BackendApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : "Could not apply proposed changes."
      );
    } finally {
      setIsProposalBusy(false);
    }
  };

  const handleRejectProposal = async (
    proposal: ItineraryModificationProposalDTO
  ) => {
    setIsProposalBusy(true);
    setSendError(null);
    try {
      await AssistantService.rejectProposal(
        record.id,
        proposal.proposalId,
        undefined,
        user
      );
      setReviewingProposal(null);
      await reloadSnapshot(snapshot?.activeConversation?.conversationId);
    } catch (err) {
      setSendError(
        err instanceof Error ? err.message : "Could not reject proposal."
      );
    } finally {
      setIsProposalBusy(false);
    }
  };

  const messages = snapshot?.messages ?? [];
  const suggestions = snapshot?.suggestedInstructions ?? [];

  return (
    <Modal
      visible={visible}
      animationType="slide"
      onRequestClose={onClose}
      presentationStyle="fullScreen"
    >
      <SafeAreaView
        style={[styles.safeArea, { backgroundColor: colors.background }]}
        edges={["top", "left", "right", "bottom"]}
      >
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          keyboardVerticalOffset={Platform.OS === "ios" ? 8 : 0}
        >
          {/* Compact Violet-Accented Assistant Header */}
          <View
            style={[
              styles.header,
              {
                backgroundColor: colors.surface,
                borderBottomColor: colors.border,
                paddingHorizontal: spacing.sm,
                minHeight: sizes.headerMinHeight,
              },
            ]}
          >
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: spacing.xs,
                flex: 1,
              }}
            >
              <View
                style={[
                  styles.aiAvatar,
                  { backgroundColor: colors.aiSoft, borderRadius: radius.pill },
                ]}
              >
                <Sparkles size={sizes.icon.sm} color={colors.ai} />
              </View>
              <View style={{ flex: 1 }}>
                <Text
                  style={[typography.label, { color: colors.textPrimary }]}
                  numberOfLines={1}
                >
                  RoamAI Assistant
                </Text>
                <Text
                  style={[typography.caption, { color: colors.textSecondary }]}
                  numberOfLines={1}
                >
                  {tripTitle} • v{record.itineraryVersion ?? 1}
                </Text>
              </View>
            </View>

            <View style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
              <TouchableOpacity
                onPress={() => setShowVersionsModal(true)}
                accessibilityRole="button"
                accessibilityLabel="Open version history"
                style={[
                  styles.iconBtn,
                  { width: sizes.touchTargetMin, height: sizes.touchTargetMin },
                ]}
              >
                <History size={sizes.icon.sm} color={colors.primary} />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleNewConversation}
                disabled={isSending}
                accessibilityRole="button"
                accessibilityLabel="New conversation"
                style={[
                  styles.iconBtn,
                  { width: sizes.touchTargetMin, height: sizes.touchTargetMin },
                ]}
              >
                <Plus size={sizes.icon.sm} color={colors.ai} />
              </TouchableOpacity>
              {snapshot?.activeConversation && messages.length > 0 && (
                <TouchableOpacity
                  onPress={() => setShowClearConfirm(true)}
                  disabled={isSending}
                  accessibilityRole="button"
                  accessibilityLabel="Clear conversation history"
                  style={[
                    styles.iconBtn,
                    { width: sizes.touchTargetMin, height: sizes.touchTargetMin },
                  ]}
                >
                  <Trash2 size={sizes.icon.sm} color={colors.textMuted} />
                </TouchableOpacity>
              )}
              <TouchableOpacity
                onPress={onClose}
                accessibilityRole="button"
                accessibilityLabel="Close assistant"
                style={[
                  styles.iconBtn,
                  { width: sizes.touchTargetMin, height: sizes.touchTargetMin },
                ]}
              >
                <X size={sizes.icon.md} color={colors.textPrimary} />
              </TouchableOpacity>
            </View>
          </View>

          {/* Compact Current Trip Context Strip */}
          <View
            style={[
              styles.contextStrip,
              {
                backgroundColor: colors.aiSoft,
                borderBottomColor: colors.border,
                paddingHorizontal: spacing.md,
                paddingVertical: spacing.xs,
              },
            ]}
          >
            <View style={{ flex: 1 }}>
              <Text style={[typography.label, { color: colors.ai }]}>
                {formatContextBadge(activeContext)}
              </Text>
              <Text style={[typography.caption, { color: colors.textSecondary }]} numberOfLines={1}>
                {record.itinerary.destinationSequence.join(" → ")} •{" "}
                {record.itinerary.totalDurationDays}d
              </Text>
            </View>
            {activeContext.entrySource !== "itinerary" && (
              <TouchableOpacity
                onPress={() => setActiveContext({ entrySource: "itinerary" })}
                style={{
                  backgroundColor: colors.surface,
                  borderRadius: radius.pill,
                  paddingHorizontal: 10,
                  paddingVertical: 4,
                }}
              >
                <Text style={[typography.caption, { color: colors.primary, fontWeight: "600" }]}>
                  Full Trip
                </Text>
              </TouchableOpacity>
            )}
          </View>

          {/* Messages Area */}
          {isLoading ? (
            <View style={styles.centerBox}>
              <ActivityIndicator size="large" color={colors.ai} />
              <Text style={[typography.bodySm, { color: colors.textSecondary, marginTop: spacing.xs }]}>
                Loading trip context...
              </Text>
            </View>
          ) : loadError ? (
            <View style={[styles.centerBox, { padding: spacing.lg }]}>
              <AlertCircle size={sizes.icon.lg} color={colors.error} />
              <Text style={[typography.body, { color: colors.textPrimary, textAlign: "center", marginTop: spacing.xs }]}>
                {loadError}
              </Text>
              <TouchableOpacity
                onPress={() => reloadSnapshot(snapshot?.activeConversation?.conversationId)}
                style={{
                  marginTop: spacing.sm,
                  backgroundColor: colors.primary,
                  borderRadius: radius.button,
                  paddingHorizontal: spacing.md,
                  paddingVertical: spacing.sm,
                }}
              >
                <Text style={[typography.bodySm, { color: colors.onPrimary, fontWeight: "600" }]}>
                  Retry
                </Text>
              </TouchableOpacity>
            </View>
          ) : (
            <ScrollView
              ref={scrollRef}
              style={{ flex: 1 }}
              contentContainerStyle={{ padding: spacing.md, gap: spacing.sm }}
              onContentSizeChange={() =>
                scrollRef.current?.scrollToEnd({ animated: true })
              }
              keyboardShouldPersistTaps="handled"
            >
              {messages.length === 0 && (
                <View
                  style={{
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                    borderWidth: 1,
                    borderRadius: radius.md,
                    padding: spacing.md,
                    gap: spacing.xs,
                  }}
                >
                  <Text style={[typography.label, { color: colors.textPrimary }]}>
                    Ask about your trip or request changes
                  </Text>
                  <Text style={[typography.caption, { color: colors.textSecondary }]}>
                    Questions never change your itinerary. Any requested edits generate a validated proposal for your approval before updating the plan.
                  </Text>
                </View>
              )}

              {messages.map((msg) => {
                const isUser = msg.role === "user";
                const isFailed = msg.status === "failed";
                return (
                  <View
                    key={msg.messageId}
                    style={[
                      styles.msgWrap,
                      isUser ? styles.msgRight : styles.msgLeft,
                    ]}
                  >
                    <View
                      style={[
                        styles.bubble,
                        {
                          backgroundColor: isUser
                            ? colors.primary
                            : isFailed
                              ? colors.errorSoft
                              : colors.surface,
                          borderColor: isUser
                            ? colors.primary
                            : isFailed
                              ? colors.error
                              : colors.border,
                          borderRadius: radius.md,
                          padding: spacing.sm,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          typography.bodySm,
                          {
                            color: isUser
                              ? colors.onPrimary
                              : isFailed
                                ? colors.error
                                : colors.textPrimary,
                          },
                        ]}
                      >
                        {msg.content}
                      </Text>

                      {!isUser && msg.verificationNote ? (
                        <View
                          style={{
                            flexDirection: "row",
                            alignItems: "flex-start",
                            gap: 5,
                            marginTop: 6,
                            paddingTop: 6,
                            borderTopWidth: 1,
                            borderTopColor: colors.divider,
                          }}
                        >
                          {msg.isVerifiedFactual ? (
                            <ShieldCheck size={13} color={colors.success} />
                          ) : (
                            <Info size={13} color={colors.textMuted} />
                          )}
                          <Text style={[typography.caption, { color: colors.textMuted, flex: 1 }]}>
                            {msg.verificationNote}
                          </Text>
                        </View>
                      ) : null}

                      {isFailed && msg.retryable && isUser && (
                        <TouchableOpacity
                          onPress={() => handleRetryMessage(msg)}
                          style={{
                            flexDirection: "row",
                            alignItems: "center",
                            gap: 4,
                            marginTop: 6,
                          }}
                        >
                          <RefreshCw size={12} color={colors.onPrimary} />
                          <Text style={[typography.caption, { color: colors.onPrimary, fontWeight: "600" }]}>
                            Tap to Retry
                          </Text>
                        </TouchableOpacity>
                      )}
                    </View>

                    {msg.proposal && (
                      <View style={{ marginTop: 6, width: "100%" }}>
                        <ProposalReviewCard
                          proposal={msg.proposal}
                          isBusy={isProposalBusy}
                          onReview={setReviewingProposal}
                          onApply={(p) =>
                            p.requiresExplicitConfirmation
                              ? setReviewingProposal(p)
                              : handleApplyProposal(p, false)
                          }
                          onReject={handleRejectProposal}
                        />
                      </View>
                    )}
                  </View>
                );
              })}

              {isSending && (
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: spacing.xs,
                    paddingVertical: spacing.xs,
                  }}
                >
                  <ActivityIndicator size="small" color={colors.ai} />
                  <Text style={[typography.caption, { color: colors.ai }]}>
                    Analyzing trip context and validating options...
                  </Text>
                </View>
              )}
            </ScrollView>
          )}

          {/* Error Banner with Retry */}
          {sendError ? (
            <View
              style={[
                styles.errorBar,
                {
                  backgroundColor: colors.errorSoft,
                  paddingHorizontal: spacing.md,
                  paddingVertical: spacing.xs,
                },
              ]}
            >
              <AlertCircle size={sizes.icon.sm} color={colors.error} />
              <Text style={[typography.caption, { color: colors.error, flex: 1 }]}>
                {sendError}
              </Text>
              {lastFailedInstruction && (
                <TouchableOpacity
                  onPress={() => handleSend(lastFailedInstruction)}
                  style={{ paddingHorizontal: 8, paddingVertical: 4 }}
                >
                  <Text style={[typography.label, { color: colors.primary }]}>
                    Retry
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          ) : null}

          {/* Context-Aware Suggested Instructions */}
          {suggestions.length > 0 && !isLoading && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={[
                styles.suggestionBar,
                {
                  backgroundColor: colors.surface,
                  borderTopColor: colors.divider,
                },
              ]}
              contentContainerStyle={{
                paddingHorizontal: spacing.sm,
                paddingVertical: spacing.xs,
                gap: spacing.xs,
              }}
            >
              {suggestions.map((item) => (
                <TouchableOpacity
                  key={item}
                  onPress={() => handleSend(item)}
                  disabled={isSending}
                  activeOpacity={0.75}
                  style={{
                    backgroundColor: colors.aiSoft,
                    borderRadius: radius.pill,
                    paddingHorizontal: 12,
                    paddingVertical: 7,
                  }}
                >
                  <Text style={[typography.label, { color: colors.ai }]}>
                    {item}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          )}

          {/* Message Input Bar */}
          <View
            style={[
              styles.inputBar,
              {
                backgroundColor: colors.surface,
                borderTopColor: colors.border,
                padding: spacing.sm,
                gap: spacing.xs,
              },
            ]}
          >
            <TextInput
              value={inputText}
              onChangeText={setInputText}
              placeholder="Ask a question or request a change..."
              placeholderTextColor={colors.textMuted}
              multiline
              maxLength={MAX_INSTRUCTION_CHARS}
              editable={!isSending}
              accessibilityLabel="Assistant message input"
              style={[
                styles.input,
                typography.bodySm,
                {
                  backgroundColor: colors.background,
                  borderColor: colors.border,
                  color: colors.textPrimary,
                  borderRadius: radius.md,
                  paddingHorizontal: spacing.sm,
                  paddingVertical: spacing.xs,
                },
              ]}
            />
            <TouchableOpacity
              onPress={() => handleSend()}
              disabled={!inputText.trim() || isSending}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="Send assistant message"
              style={[
                styles.sendBtn,
                {
                  backgroundColor:
                    inputText.trim() && !isSending
                      ? colors.primary
                      : colors.surfaceMuted,
                  borderRadius: radius.pill,
                  width: sizes.touchTargetMin,
                  height: sizes.touchTargetMin,
                },
              ]}
            >
              <Send
                size={sizes.icon.sm}
                color={
                  inputText.trim() && !isSending
                    ? colors.onPrimary
                    : colors.textMuted
                }
              />
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>

        {/* Detailed Modification Proposal Review Sheet */}
        {reviewingProposal && (
          <ProposalReviewModal
            visible
            proposal={reviewingProposal}
            isBusy={isProposalBusy}
            onClose={() => setReviewingProposal(null)}
            onApply={handleApplyProposal}
            onReject={handleRejectProposal}
          />
        )}

        {/* Version History Modal */}
        {showVersionsModal && (
          <VersionHistoryModal
            visible
            itineraryId={record.id}
            user={user}
            initialVersions={snapshot?.versions ?? ([] as ItineraryVersionDTO[])}
            onClose={() => setShowVersionsModal(false)}
            onRestored={(res) => {
              onItineraryUpdated(res.itineraryRecord);
              setShowVersionsModal(false);
              reloadSnapshot(snapshot?.activeConversation?.conversationId);
            }}
          />
        )}

        <ConfirmDialog
          visible={showClearConfirm}
          title="Clear Conversation?"
          message="This removes messages in this chat thread only. Your itinerary versions, expenses, and notes will not be deleted."
          confirmLabel="Clear Chat"
          confirmVariant="danger"
          onCancel={() => setShowClearConfirm(false)}
          onConfirm={handleConfirmClear}
        />
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: 1,
  },
  aiAvatar: {
    width: 34,
    height: 34,
    alignItems: "center",
    justifyContent: "center",
  },
  iconBtn: {
    alignItems: "center",
    justifyContent: "center",
  },
  contextStrip: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: 1,
  },
  centerBox: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  msgWrap: {
    maxWidth: "92%",
  },
  msgRight: {
    alignSelf: "flex-end",
  },
  msgLeft: {
    alignSelf: "flex-start",
    width: "92%",
  },
  bubble: {
    borderWidth: 1,
  },
  errorBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  suggestionBar: {
    maxHeight: 50,
    borderTopWidth: 1,
  },
  inputBar: {
    flexDirection: "row",
    alignItems: "flex-end",
    borderTopWidth: 1,
  },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 110,
    borderWidth: 1,
  },
  sendBtn: {
    alignItems: "center",
    justifyContent: "center",
  },
});
