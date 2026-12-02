import { useMemo } from "react";
import * as Network from "expo-network";

export interface ConnectivityStatus {
  isConnected: boolean;
  isInternetReachable: boolean;
  isOnline: boolean;
  connectionType: string;
}

function normalizeNetworkState(state: Network.NetworkState): ConnectivityStatus {
  const isConnected = Boolean(state.isConnected ?? true);
  // Treat null isInternetReachable as optimistic when connected, false only when explicitly false.
  const isInternetReachable =
    state.isInternetReachable === false ? false : isConnected;
  return {
    isConnected,
    isInternetReachable,
    isOnline: isConnected && isInternetReachable,
    connectionType: String(state.type ?? "UNKNOWN"),
  };
}

export async function getConnectivityStatus(): Promise<ConnectivityStatus> {
  try {
    const state = await Network.getNetworkStateAsync();
    return normalizeNetworkState(state);
  } catch {
    return {
      isConnected: false,
      isInternetReachable: false,
      isOnline: false,
      connectionType: "NONE",
    };
  }
}

export function subscribeConnectivityChanges(
  listener: (status: ConnectivityStatus) => void
): () => void {
  const sub = Network.addNetworkStateListener((event) => {
    listener(
      normalizeNetworkState({
        type: event.type,
        isConnected: event.isConnected,
        isInternetReachable: event.isInternetReachable,
      })
    );
  });
  return () => {
    sub.remove();
  };
}

export function useConnectivityStatus(): ConnectivityStatus {
  const live = Network.useNetworkState();
  return useMemo(() => normalizeNetworkState(live), [live]);
}
