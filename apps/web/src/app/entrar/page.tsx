import type { Metadata } from "next";
import { getSettings } from "@/lib/settings";
import { isGoogleLoginEnabled } from "@/lib/google-auth";
import { LoginForm } from "./login-form";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Entrar",
};

export default async function LoginPage() {
  const { branding, lgpd } = await getSettings();
  return (
    <LoginForm
      clinicName={branding.clinicName}
      logoUrl={branding.logoUrl}
      privacyUrl={lgpd.privacyUrl}
      termsUrl={lgpd.termsUrl}
      googleEnabled={isGoogleLoginEnabled()}
    />
  );
}
