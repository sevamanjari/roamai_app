import React, { Component, useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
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

class RootErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <View style={errorStyles.container}>
          <Text style={errorStyles.title}>Unable to load screen</Text>
          <ScrollView style={errorStyles.scroll}>
            <Text style={errorStyles.message}>
              {this.state.error?.message || String(this.state.error)}
            </Text>
          </ScrollView>
          <TouchableOpacity
            style={errorStyles.button}
            onPress={() => this.setState({ error: null })}
          >
            <Text style={errorStyles.buttonText}>Try Again</Text>
          </TouchableOpacity>
        </View>
      );
    }
    return this.props.children;
  }
}

const errorStyles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: "center",
    padding: 24,
    backgroundColor: "#F6FAFB",
  },
  title: {
    fontSize: 20,
    fontWeight: "700",
    color: "#0F172A",
    marginBottom: 12,
  },
  scroll: { maxHeight: 220, marginBottom: 16 },
  message: { fontSize: 14, color: "#B91C1C" },
  button: {
    backgroundColor: "#0D7C86",
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: 10,
    alignSelf: "flex-start",
  },
  buttonText: { color: "#FFFFFF", fontWeight: "600", fontSize: 15 },
});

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
    <RootErrorBoundary>
      <SafeAreaProvider>
        <ThemeProvider initialMode="light" fontsLoaded={fontsLoaded}>
          <I18nProvider initialLanguage="en">
            <AppContent />
          </I18nProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </RootErrorBoundary>
  );
}
