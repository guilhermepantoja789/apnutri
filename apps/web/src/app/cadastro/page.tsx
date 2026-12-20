import type { Metadata } from "next";
import { getSettings } from "@/lib/settings";
import { isGoogleLoginEnabled } from "@/lib/google-auth";
import { SignupForm } from "./signup-form";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Criar conta",
};

export default async function SignupPage() {
  const { branding, lgpd } = await getSettings();
  return (
    <SignupForm
      clinicName={branding.clinicName}
      logoUrl={branding.logoUrl}
      privacyUrl={lgpd.privacyUrl}
      termsUrl={lgpd.termsUrl}
      googleEnabled={isGoogleLoginEnabled()}
    />
  );
}
