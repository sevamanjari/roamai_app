export interface TranslationDictionary {
  common: {
    save: string;
    saving: string;
    cancel: string;
    reset: string;
    close: string;
    delete: string;
    back: string;
    edit: string;
    manage: string;
    loading: string;
    unavailable: string;
    offline: string;
    retry: string;
    enabled: string;
    disabled: string;
    optInOnly: string;
    verified: string;
    unverified: string;
  };
  tabs: {
    home: string;
    explore: string;
    plan: string;
    trips: string;
    profile: string;
  };
  profile: {
    title: string;
    subtitle: string;
    editProfile: string;
    verifiedAccount: string;
    guestAccount: string;
    departureLabel: string;
    travelStatsTitle: string;
    statsCompletedTrips: string;
    statsVisitedPlaces: string;
    statsTravelDays: string;
    statsCompletedActivities: string;
    statsRecordedExpenses: string;
    statsActualDistance: string;
    statsDistanceUnavailableNote: string;
    statsMixedCurrencyNote: string;
    sectionPersonalization: string;
    rowTravelPreferences: string;
    rowTravelPreferencesSub: string;
    rowLanguageUnits: string;
    rowLanguageUnitsSub: string;
    rowAppearance: string;
    rowNotifications: string;
    rowNotificationsSub: string;
    rowOfflineStorage: string;
    sectionPrivacySupport: string;
    rowPrivacySecurity: string;
    rowPrivacySecuritySub: string;
    rowHelpSupport: string;
    rowHelpSupportSub: string;
    signOut: string;
    signOutWarnPending_one: string;
    signOutWarnPending_other: string;
    appVersionLabel: string;
  };
  editProfile: {
    title: string;
    displayName: string;
    phone: string;
    defaultDepartureCity: string;
    emailAddress: string;
    changeEmail: string;
    requestVerificationCode: string;
    verificationCode: string;
    confirmEmailChange: string;
    uploadPhoto: string;
    replacePhoto: string;
    removePhoto: string;
    photoHint: string;
  };
  travelPrefs: {
    title: string;
    subtitle: string;
    resetDefaults: string;
    aiPersonalizationOffNote: string;
    departureSection: string;
    styleAndTransportSection: string;
    vehicleSection: string;
    budgetAndStaySection: string;
    interestsAndPaceSection: string;
    notesAndAccessSection: string;
  };
  appSettings: {
    title: string;
    subtitle: string;
    languageLabel: string;
    currencyLabel: string;
    currencyDisclaimer: string;
    distanceUnitLabel: string;
    temperatureUnitLabel: string;
    timeFormatLabel: string;
    dateFormatLabel: string;
    fuelUnitLabel: string;
    appearanceTitle: string;
    themeLight: string;
    themeDark: string;
    themeSystem: string;
  };
  notifications: {
    title: string;
    subtitle: string;
    devicePermissionTitle: string;
    permissionGranted: string;
    permissionDenied: string;
    permissionUndetermined: string;
    enablePushBtn: string;
    openSettingsBtn: string;
    categoryTripReminders: string;
    categoryWeatherAlerts: string;
    categorySnowfallAlerts: string;
    categoryBudgetAlerts: string;
    categoryActivityReminders: string;
    categoryAiUpdates: string;
    categoryAnnouncements: string;
    categoryPromoOptIn: string;
  };
  privacySecurity: {
    title: string;
    subtitle: string;
    authMethodNoteTitle: string;
    passwordNotApplicableNote: string;
    changePasswordBtn: string;
    sessionsTitle: string;
    revokeSession: string;
    signOutAllDevices: string;
    aiPersonalizationToggle: string;
    aiPersonalizationExplain: string;
    analyticsOptInToggle: string;
    analyticsOptInExplain: string;
    publicLinksTitle: string;
    noPublicLinks: string;
    revokeLink: string;
    dataExportTitle: string;
    requestExportBtn: string;
    downloadExportBtn: string;
    deleteAccountTitle: string;
    deleteAccountWarning: string;
    deleteAccountBtn: string;
  };
  support: {
    title: string;
    subtitle: string;
    faqTitle: string;
    submitRequestTitle: string;
    categoryLabel: string;
    subjectPlaceholder: string;
    descriptionPlaceholder: string;
    includeDiagnostics: string;
    submitBtn: string;
    myTicketsTitle: string;
    noTickets: string;
    legalTitle: string;
    aboutAppTitle: string;
  };
  plurals: {
    tripsCount_one: string;
    tripsCount_other: string;
  };
}

export const en: TranslationDictionary = {
  common: {
    save: "Save",
    saving: "Saving...",
    cancel: "Cancel",
    reset: "Reset",
    close: "Close",
    delete: "Delete",
    back: "Back",
    edit: "Edit",
    manage: "Manage",
    loading: "Loading...",
    unavailable: "Unavailable",
    offline: "Offline",
    retry: "Retry",
    enabled: "Enabled",
    disabled: "Disabled",
    optInOnly: "Opt-in only",
    verified: "Verified",
    unverified: "Unverified",
  },
  tabs: {
    home: "Home",
    explore: "Explore",
    plan: "Plan AI",
    trips: "My Trips",
    profile: "Profile",
  },
  profile: {
    title: "Profile",
    subtitle: "Account, travel preferences and settings",
    editProfile: "Edit Profile",
    verifiedAccount: "Verified email",
    guestAccount: "Guest Session",
    departureLabel: "From",
    travelStatsTitle: "Travel Statistics",
    statsCompletedTrips: "Completed Trips",
    statsVisitedPlaces: "Visited Places",
    statsTravelDays: "Travel Days",
    statsCompletedActivities: "Activities Done",
    statsRecordedExpenses: "Recorded Spend",
    statsActualDistance: "Actual Distance",
    statsDistanceUnavailableNote: "GPS travel distance not recorded",
    statsMixedCurrencyNote: "Shown separately per currency without estimated conversion",
    sectionPersonalization: "Personalization & Preferences",
    rowTravelPreferences: "Travel Preferences",
    rowTravelPreferencesSub: "Prefills new Plan AI trips",
    rowLanguageUnits: "Language, Currency & Units",
    rowLanguageUnitsSub: "Locale & display units",
    rowAppearance: "Appearance",
    rowNotifications: "Notifications & Alerts",
    rowNotificationsSub: "Account toggles & device permission",
    rowOfflineStorage: "Offline Storage & Sync",
    sectionPrivacySupport: "Privacy, Security & Support",
    rowPrivacySecurity: "Privacy & Security",
    rowPrivacySecuritySub: "Sessions, shared links, export & delete",
    rowHelpSupport: "Help & Support",
    rowHelpSupportSub: "FAQs, report issue, feedback & legal",
    signOut: "Sign Out",
    signOutWarnPending_one:
      "You have {{count}} unsynchronized offline change. It stays queued locally for this account until you sign back in.",
    signOutWarnPending_other:
      "You have {{count}} unsynchronized offline changes. They stay queued locally for this account until you sign back in.",
    appVersionLabel: "RoamAI Mobile v{{version}}",
  },
  editProfile: {
    title: "Edit Profile",
    displayName: "Display Name",
    phone: "Phone Number (Optional)",
    defaultDepartureCity: "Default Departure City (Optional)",
    emailAddress: "Email Address",
    changeEmail: "Change Account Email",
    requestVerificationCode: "Send Verification Code",
    verificationCode: "Verification Code",
    confirmEmailChange: "Verify & Update Email",
    uploadPhoto: "Upload Photo",
    replacePhoto: "Replace Photo",
    removePhoto: "Remove",
    photoHint: "JPEG, PNG or WebP under 2 MB. File signature validated on upload.",
  },
  travelPrefs: {
    title: "Travel Preferences",
    subtitle: "Saved defaults used when starting a new Plan AI trip",
    resetDefaults: "Reset to Defaults",
    aiPersonalizationOffNote:
      "AI personalization is paused in Privacy & Security. Preferences are saved but will not auto-fill new plans.",
    departureSection: "Default Departure",
    styleAndTransportSection: "Travel Style & Transport",
    vehicleSection: "Road Trip & Driving Defaults",
    budgetAndStaySection: "Budget & Accommodation",
    interestsAndPaceSection: "Interests & Pace",
    notesAndAccessSection: "Dietary, Accessibility & Instructions",
  },
  appSettings: {
    title: "Language, Currency & Units",
    subtitle: "Formatting defaults across RoamAI",
    languageLabel: "Language",
    currencyLabel: "Preferred Display Currency",
    currencyDisclaimer:
      "Changing preferred currency applies to new plans only. Existing budgets and expenses retain their original accounting currency.",
    distanceUnitLabel: "Distance Units",
    temperatureUnitLabel: "Temperature Units",
    timeFormatLabel: "Time Format",
    dateFormatLabel: "Date Format",
    fuelUnitLabel: "Fuel Efficiency Units",
    appearanceTitle: "Theme Appearance",
    themeLight: "Light",
    themeDark: "Dark",
    themeSystem: "System Default",
  },
  notifications: {
    title: "Notification Preferences",
    subtitle: "Choose what RoamAI notifies you about",
    devicePermissionTitle: "Device Notification Permission",
    permissionGranted: "Allowed on this device",
    permissionDenied: "Blocked on this device — allow in OS settings",
    permissionUndetermined: "Permission not yet requested on this device",
    enablePushBtn: "Enable Push Alerts",
    openSettingsBtn: "Open OS Settings",
    categoryTripReminders: "Trip Reminders",
    categoryWeatherAlerts: "Weather Alerts",
    categorySnowfallAlerts: "Snowfall & Freezing Alerts",
    categoryBudgetAlerts: "Budget Threshold Alerts",
    categoryActivityReminders: "Activity Reminders",
    categoryAiUpdates: "AI Generation Completion Updates",
    categoryAnnouncements: "Application Announcements",
    categoryPromoOptIn: "Promotional Updates (Opt-in)",
  },
  privacySecurity: {
    title: "Privacy & Security",
    subtitle: "Credentials, active sessions, data export & deletion",
    authMethodNoteTitle: "Authentication Method",
    passwordNotApplicableNote:
      "Signed in via session token / guest mode. Password management actions are omitted because no server password credential is attached.",
    changePasswordBtn: "Change Password",
    sessionsTitle: "Active Sessions",
    revokeSession: "Revoke",
    signOutAllDevices: "Sign Out From All Devices",
    aiPersonalizationToggle: "AI Personalization",
    aiPersonalizationExplain:
      "When enabled, saved travel preferences prefill new Plan AI trips and guide recommendations. Never alters past itineraries or drafts.",
    analyticsOptInToggle: "Optional Usage Analytics",
    analyticsOptInExplain:
      "Disabled by default. Opt in only if you wish to share anonymized diagnostic metrics.",
    publicLinksTitle: "Public Itinerary Share Links",
    noPublicLinks: "No public share links created yet.",
    revokeLink: "Revoke Link",
    dataExportTitle: "Personal Data Export",
    requestExportBtn: "Generate JSON Export",
    downloadExportBtn: "Save / Share Export JSON",
    deleteAccountTitle: "Delete Account & Data",
    deleteAccountWarning:
      "Permanently deletes your profile, trips, versions, drafts, expenses, settlements, assistant chats, notes, share links, and notification tokens.",
    deleteAccountBtn: "Delete My Account",
  },
  support: {
    title: "Help & Support",
    subtitle: "FAQs, bug reports, feedback & policies",
    faqTitle: "Frequently Asked Questions",
    submitRequestTitle: "Submit a Support Request",
    categoryLabel: "Category",
    subjectPlaceholder: "Short summary of your issue or idea",
    descriptionPlaceholder: "Describe what happened or what you would like improved...",
    includeDiagnostics: "Include basic app version & platform diagnostics",
    submitBtn: "Submit Request",
    myTicketsTitle: "Submitted Requests",
    noTickets: "No support requests submitted yet.",
    legalTitle: "Privacy Policy & Terms",
    aboutAppTitle: "About RoamAI",
  },
  plurals: {
    tripsCount_one: "{{count}} trip",
    tripsCount_other: "{{count}} trips",
  },
};

