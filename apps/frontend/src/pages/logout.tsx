import { signOut } from "firebase/auth";
import { firebaseAuth } from "../lib/firebase.js";
import { useEffect } from "react";

export const LogoutPage = () => {
  const logout = async () => {
    await signOut(firebaseAuth);
    window.location.href = "/login";
  };

  useEffect(() => {
    void logout();
  }, []);

  return null;
};
