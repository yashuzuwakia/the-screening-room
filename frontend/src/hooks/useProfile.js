import { useContext } from "react";
import { ProfileContext } from "../store/profileContext";

// Read shared account state inside the profile provider.
export function useProfile() {
  const context = useContext(ProfileContext);
  if (!context) throw new Error("useProfile must be used inside <ProfileProvider>");
  return context;
}
