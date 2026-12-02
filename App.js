import React, { useEffect, useState } from "react";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { useFonts } from "expo-font";
import {
  Manrope_600SemiBold,
  Manrope_700Bold,
  Manrope_800ExtraBold,
} from "@expo-google-fonts/manrope";
import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
} from "@expo-google-fonts/inter";
import { ThemeProvider, useTheme } from "./src/theme";
import { I18nProvider } from "./src/i18n";
import { AuthService } from "./src/services/authService";
import { clearAuthTokenCache } from "./src/services/backendClient";
import LoginScreen from "./src/screens/LoginScreen";
import SignUpScreen from "./src/screens/SignUpScreen";
import MainAppShell from "./src/navigation/MainAppShell";

function AppContent() {
  const { isDark } = useTheme();
  const [authScreen, setAuthScreen] = useState("login");
  const [currentUser, setCurrentUser] = useState(null);

  useEffect(() => {
    let active = true;
    AuthService.restoreSession()
      .then((restored) => {
        if (active && restored) {
          setCurrentUser(restored);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const handleGuestPress = () => {
    setCurrentUser({
      name: "Guest Traveler",
      email: "guest@roamai.local",
      isGuest: true,
    });
  };

  const handleSignOut = () => {
    const previous = currentUser;
    clearAuthTokenCache();
    setCurrentUser(null);
    setAuthScreen("login");
    AuthService.logout(previous).catch(() => {});
  };

  return (
    <>
      <StatusBar style={isDark ? "light" : "dark"} />
      {currentUser ? (
        <MainAppShell user={currentUser} onSignOut={handleSignOut} />
      ) : authScreen === "signup" ? (
        <SignUpScreen
          onSignInPress={() => setAuthScreen("login")}
          onSignUpSuccess={(user) => setCurrentUser(user)}
        />
      ) : (
        <LoginScreen
          onSignUpPress={() => setAuthScreen("signup")}
          onLoginSuccess={(user) => setCurrentUser(user)}
          onGuestPress={handleGuestPress}
        />
      )}
    </>
  );
}

export default function App() {
  const [fontsLoaded] = useFonts({
    Manrope_600SemiBold,
    Manrope_700Bold,
    Manrope_800ExtraBold,
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  });

  return (
    <SafeAreaProvider>
      <ThemeProvider initialMode="light" fontsLoaded={fontsLoaded}>
        <I18nProvider initialLanguage="en">
          <AppContent />
        </I18nProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
