import React from "react";
import {
  Car,
  Fuel,
  ParkingCircle,
  BedDouble,
  Utensils,
  Ticket,
  ShoppingBag,
  ShieldAlert,
  Tag,
} from "lucide-react-native";

interface CategoryIconProps {
  iconKey: string;
  size: number;
  color: string;
}

export default function CategoryIcon({ iconKey, size, color }: CategoryIconProps) {
  switch (iconKey) {
    case "car":
      return <Car size={size} color={color} />;
    case "fuel":
      return <Fuel size={size} color={color} />;
    case "parking":
      return <ParkingCircle size={size} color={color} />;
    case "bed":
      return <BedDouble size={size} color={color} />;
    case "utensils":
      return <Utensils size={size} color={color} />;
    case "ticket":
      return <Ticket size={size} color={color} />;
    case "bag":
      return <ShoppingBag size={size} color={color} />;
    case "shield":
      return <ShieldAlert size={size} color={color} />;
    default:
      return <Tag size={size} color={color} />;
  }
}
