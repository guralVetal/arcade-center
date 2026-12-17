import { Button, Typography } from "antd";
import { GoogleOutlined } from "@ant-design/icons";
import { signInWithPopup, GoogleAuthProvider } from "firebase/auth";
import type { FirebaseError } from "firebase/app";
import { firebaseAuth } from "../lib/firebase.js";
import { useNavigate } from "react-router-dom";
import { api } from "../api/endpoints.js";

const { Title, Text } = Typography;

const recordLoginEvent = (body: { email: string; success: boolean; reason?: string }) =>
  api.auth.loginEvent(body).catch((e) => console.warn("login-event failed", e));

export const LoginPage = () => {
  const navigate = useNavigate();

  const handleGoogleLogin = async () => {
    try {
      const provider = new GoogleAuthProvider();
      const cred = await signInWithPopup(firebaseAuth, provider);
      const email = cred.user.email;
      if (email) await recordLoginEvent({ email, success: true });
      navigate("/dashboard", { replace: true });
    } catch (error) {
      console.error("Google login error:", error);
      const fbErr = error as FirebaseError | undefined;
      const email = fbErr?.customData && typeof fbErr.customData === "object"
        ? (fbErr.customData as { email?: string }).email ?? null
        : null;
      if (email) {
        await recordLoginEvent({ email, success: false, reason: fbErr?.code ?? "unknown" });
      }
    }
  };

  return (
    <div className="login-page">
      <div className="login-page__overlay" />
      <div className="login-page__card">
        <Title level={2} className="login-page__title">Welcome</Title>
        <Text className="login-page__subtitle">Sign in to access your dashboard</Text>
        <Button
          type="primary"
          size="large"
          icon={<GoogleOutlined />}
          onClick={handleGoogleLogin}
          className="login-page__button"
          block
        >
          Sign in with Google
        </Button>
      </div>
    </div>
  );
};
