import { Home, Compass, Sparkles, Briefcase, User } from "lucide-react-native";

export const MAIN_TABS = [
  {
    key: "home",
    label: "Home",
    purpose: "Main dashboard and personalized recommendations",
    icon: Home,
  },
  {
    key: "explore",
    label: "Explore",
    purpose: "Discover destinations, attractions and travel ideas",
    icon: Compass,
  },
  {
    key: "plan",
    label: "Plan AI",
    purpose: "Primary AI itinerary generation feature",
    icon: Sparkles,
    isPrimary: true,
  },
  {
    key: "trips",
    label: "My Trips",
    purpose: "Upcoming, saved and completed trips",
    icon: Briefcase,
  },
  {
    key: "profile",
    label: "Profile",
    purpose: "Account, preferences and settings",
    icon: User,
  },
];
