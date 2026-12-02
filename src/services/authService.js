import { Platform } from "react-native";
import {
  authJsonRequest,
  backendRequest,
  clearAuthTokenCache,
  loadPersistedSession,
  setActiveSessionToken,
} from "./backendClient";

export const TEST_CREDENTIALS = {
  name: "Test Traveler",
  email: "test@roamai.com",
  password: "roam1234",
};

function getDeviceMeta() {
  return {
    platform: Platform.OS || "mobile",
    deviceLabel: `RoamAI (${Platform.OS || "mobile"})`,
  };
}

export const AuthService = {
  async login(email, password) {
    const data = await authJsonRequest("/api/auth/login", {
      method: "POST",
      body: {
        email: email.trim().toLowerCase(),
        password,
        ...getDeviceMeta(),
      },
    });
    const user = {
      name: data.user.name,
      email: data.user.email,
      isGuest: false,
    };
    await setActiveSessionToken(user, data.token);
    return user;
  },

  async register({ name, email, password }) {
    const data = await authJsonRequest("/api/auth/register", {
      method: "POST",
      body: {
        name: name.trim(),
        email: email.trim().toLowerCase(),
        password,
        ...getDeviceMeta(),
      },
    });
    const user = {
      name: data.user.name,
      email: data.user.email,
      isGuest: false,
    };
    await setActiveSessionToken(user, data.token);
    return user;
  },

  /**
   * Dev-only convenience helper: logs in as TEST_CREDENTIALS, registering on first run in local dev.
   */
  async loginWithTestCredentials() {
    try {
      return await this.login(TEST_CREDENTIALS.email, TEST_CREDENTIALS.password);
    } catch (err) {
      if (err?.code === "INVALID_CREDENTIALS") {
        return await this.register(TEST_CREDENTIALS);
      }
      throw err;
    }
  },

  async restoreSession() {
    const persisted = await loadPersistedSession();
    return persisted?.user ?? null;
  },

  async logout(user) {
    if (user) {
      await backendRequest("/api/auth/logout", {
        method: "POST",
        user,
      }).catch(() => {});
    }
    clearAuthTokenCache();
  },

  async changePassword({ currentPassword, newPassword }, user) {
    return backendRequest("/api/auth/change-password", {
      method: "POST",
      user,
      body: { currentPassword, newPassword },
    });
  },

  async requestPasswordReset(email) {
    return authJsonRequest("/api/auth/password-reset/request", {
      method: "POST",
      body: { email: email.trim().toLowerCase() },
    });
  },

  async confirmPasswordReset({ email, resetCode, newPassword }) {
    return authJsonRequest("/api/auth/password-reset/confirm", {
      method: "POST",
      body: {
        email: email.trim().toLowerCase(),
        resetCode: resetCode.trim(),
        newPassword,
      },
    });
  },
};
