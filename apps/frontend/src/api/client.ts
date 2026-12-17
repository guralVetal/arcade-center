import axios, { AxiosError, type InternalAxiosRequestConfig } from "axios";
import { firebaseAuth } from "../lib/firebase.js";
import { type ApiError, ApiErrorSchema } from "@pkg/shared";

type RetryConfig = InternalAxiosRequestConfig & { _claimsRetried?: boolean };

export const apiClient = axios.create({ baseURL: import.meta.env.VITE_API_URL });

apiClient.interceptors.request.use(async (config) => {
  const user = firebaseAuth.currentUser;
  if (user) {
    const token = await user.getIdToken();
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

apiClient.interceptors.response.use(
  (r) => r,
  async (error: AxiosError) => {
    const data = error.response?.data;
    const parsed = ApiErrorSchema.safeParse(data);
    const apiError: ApiError = parsed.success ? parsed.data : {
      error: { code: "INTERNAL_ERROR", message: error.message },
    };

    // FORBIDDEN can mean stale custom claims (token cached before backend
    // ran setCustomUserClaims). Force-refresh once and retry the request.
    const cfg = error.config as RetryConfig | undefined;
    if (
      error.response?.status === 403 &&
      apiError.error.code === "FORBIDDEN" &&
      cfg && !cfg._claimsRetried &&
      firebaseAuth.currentUser
    ) {
      cfg._claimsRetried = true;
      try {
        await firebaseAuth.currentUser.getIdToken(true);
        return apiClient.request(cfg);
      } catch {
        // fall through to normal rejection
      }
    }

    if (error.response?.status === 401) await firebaseAuth.signOut();
    return Promise.reject(apiError);
  },
);
