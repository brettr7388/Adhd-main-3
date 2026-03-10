import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";

import { useAuth } from "../auth/AuthContext";
import type { AuthBundle } from "../auth/authStorage"; // adjust path if different

import AnimatedWords from "../components/AnimatedWords";
import FadeIn from "../components/FadeIn";
import LoadingSpinner from "../components/LoadingSpinner";
import "./css/QuizPage.css";

import { useToastController, Toast, ToastTitle } from "@fluentui/react-components";

type OAuthResultMsg = {
  type: "oauth_result";
  accessToken: string;
  refreshToken: string;
  accessTokenExpiresIn: number;  // seconds duration
  refreshTokenExpiresIn: number; // seconds duration
  issueTimeInUnix: number;       // unix seconds
};

export default function LoginPage() {
  const navigate = useNavigate();
  const { isAuthed, setAuth } = useAuth();
  const [searchParams] = useSearchParams();

  const popupRef = useRef<Window | null>(null);

  const gatewayBaseUrl = import.meta.env.VITE_API_BASE_URL as string | undefined;
  const [handoffLoading, setHandoffLoading] = useState(false);

  const { dispatchToast } = useToastController();

  const allowedOrigins = useMemo(() => {
    const s = new Set<string>();

    // Allow gateway origin derived from env
    if (gatewayBaseUrl) {
      try {
        s.add(new URL(gatewayBaseUrl).origin);
      } catch {
        // ignore parse errors
      }
    }

    return s;
  }, [gatewayBaseUrl]);

  // If already logged in, bounce to home (or wherever)
  useEffect(() => {
    if (isAuthed) navigate("/", { replace: true });
  }, [isAuthed, navigate]);

  // If a handoff query is present, exchange it for auth
  useEffect(() => {
    const handoffId = searchParams.get("handoff");
    if (!handoffId) return;

    const runHandoff = async () => {
      try {
        setHandoffLoading(true);

        if (!gatewayBaseUrl) {
          throw new Error("VITE_API_BASE_URL is not set");
        }

        const res = await fetch(`${gatewayBaseUrl}/handoff/login`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ handoff_id: handoffId }),
        });

        if (!res.ok) {
          throw new Error(`Handoff login failed: ${res.status}`);
        }

        const bundle = (await res.json()) as AuthBundle;
        if (!bundle?.jwt || !bundle?.refreshToken || bundle.jwtExp <= 0) {
          throw new Error("Invalid handoff bundle");
        }
        setAuth(bundle);
        navigate("/", { replace: true });
      } catch (err) {
        console.error(err);
        setHandoffLoading(false);
      }
    };

    runHandoff();
  }, [gatewayBaseUrl, navigate, searchParams, setAuth]);

  // Listen for OAuth result from popup
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (!allowedOrigins.has(event.origin)) return;

      const data = event.data as Partial<OAuthResultMsg> | undefined;
      if (!data || data.type !== "oauth_result") return;

      // Validate shape
      if (
        typeof data.accessToken !== "string" ||
        typeof data.refreshToken !== "string" ||
        typeof data.accessTokenExpiresIn !== "number" ||
        typeof data.refreshTokenExpiresIn !== "number" ||
        typeof data.issueTimeInUnix !== "number"
      ) {

        dispatchToast(
            <Toast>
                <ToastTitle>Invalid OAuth response.</ToastTitle>
            </Toast>,
            { intent: "error" }
        );

        return;
      }

      const bundle: AuthBundle = {
        jwt: data.accessToken,
        refreshToken: data.refreshToken,
        issuedAt: data.issueTimeInUnix,
        jwtExp: data.issueTimeInUnix + data.accessTokenExpiresIn,
        refreshExp: data.issueTimeInUnix + data.refreshTokenExpiresIn,
      };

      setAuth(bundle);

      // close popup
      try { popupRef.current?.close(); } catch {}
      popupRef.current = null;

      navigate("/", { replace: true });
    };

    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [allowedOrigins, navigate, setAuth]);

  async function startOAuth() {


    if (!gatewayBaseUrl) {
        dispatchToast(
            <Toast>
                <ToastTitle>Url is not set.</ToastTitle>
            </Toast>,
            { intent: "error" }
        );
        
      return;
    }

    try {
      const resp = await fetch(`${gatewayBaseUrl}/login`, {
        method: "GET",
        headers: { Accept: "application/json" },
      });

      if (!resp.ok) {
        dispatchToast(
            <Toast>
                <ToastTitle>Login request failed.</ToastTitle>
            </Toast>,
            { intent: "error" }
        );
        return;
      }

      const data = await resp.json();
      const authUrl = data?.url as string | undefined;

      if (!authUrl) {
        dispatchToast(
            <Toast>
                <ToastTitle>Gateway did not return a login URL..</ToastTitle>
            </Toast>,
            { intent: "error" }
        );
        return;
      }

      popupRef.current = window.open(authUrl, "_blank", "width=520,height=720");
      if (!popupRef.current) {
                dispatchToast(
            <Toast>
                <ToastTitle>Popup blocked. Please allow popups and try again.</ToastTitle>
            </Toast>,
            { intent: "error" }
        );
      }
    } catch (e: any) {
              dispatchToast(
            <Toast>
                <ToastTitle>Failed to start OAuth.</ToastTitle>
            </Toast>,
            { intent: "error" }
        );
    }
  }

  return (
    <div className="quiz-root">
      {handoffLoading ? (
        <div className="loading-wrapper">
          <FadeIn>
            <LoadingSpinner message="Signing you in..." />
          </FadeIn>
        </div>
      ) : (
        <>
          <h1 className="quiz-title">
            <AnimatedWords text="Log in to access your quizzes!" />
          </h1>

          <FadeIn>
            <div className="login-cta">
              <button
                className="quiz-card__nav-button quiz-card__nav-button--primary login-cta__button"
                type="button"
                onClick={startOAuth}
              >
                Click Here
              </button>
            </div>
          </FadeIn>
        </>
      )}
    </div>
  );
}
