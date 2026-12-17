import { useCallback } from "react";
import { api } from "../api/endpoints.js";
import { firebaseAuth } from "../lib/firebase.js";
import { useAppDispatch, useAppSelector } from "../store/hooks.js";
import { setUser, errorUser } from "../store/slices/user.js";

export interface UseUserResult {
  loadUserData: () => Promise<void>;
}

export const useUser = (): UseUserResult => {
  const profile = useAppSelector((state) => state.profile.profile);
  const dispatch = useAppDispatch();

  const loadUserData = useCallback(async (): Promise<void> => {
    if (!profile?.email) return;
    try {
      const info = await api.user.me();
      // Backend may have just refreshed Firebase custom claims for this user (role / blocked).
      // Force a token refresh so subsequent /api requests carry the new claims.
      try {
        await firebaseAuth.currentUser?.getIdToken(true);
      } catch {
        // Best-effort — stale claims will resolve on the next natural refresh.
      }
      dispatch(setUser({ info: { ...info } }));
    } catch (error) {
      console.error("Помилка:", error);
      dispatch(errorUser({ error }));
    }
  }, [dispatch, profile?.email]);

  return { loadUserData };
};
