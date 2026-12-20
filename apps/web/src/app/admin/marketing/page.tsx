import { AdminShell } from "@/components/admin-shell";
import { PageHeader } from "@/components/admin/ui";
import { getSettings } from "@/lib/settings";
import { requireAdmin } from "@/lib/session";
import {
  DEFAULT_PRIVACY_PATH,
  DEFAULT_TERMS_PATH,
  getAppBaseUrl,
  isPublicHttpsUrl,
  normalizePublicLegalUrl,
  resolveAbsolutePublicUrl,
} from "@/lib/legal";
import { MarketingFormClient } from "./ui";

export const dynamic = "force-dynamic";

export default async function MarketingPage() {
  await requireAdmin();
  const { marketing, lgpd } = await getSettings();

  const appBaseUrl = getAppBaseUrl();
  const privacyNorm = normalizePublicLegalUrl(lgpd.privacyUrl, DEFAULT_PRIVACY_PATH);
  const termsNorm = normalizePublicLegalUrl(lgpd.termsUrl, DEFAULT_TERMS_PATH);

  const publicPrivacyUrl = resolveAbsolutePublicUrl(privacyNorm.href, appBaseUrl);
  const publicTermsUrl = resolveAbsolutePublicUrl(termsNorm.href, appBaseUrl);
  const publicDeletionUrl =
    !privacyNorm.isExternal && privacyNorm.href === DEFAULT_PRIVACY_PATH
      ? resolveAbsolutePublicUrl("/privacidade#exclusao-de-dados", appBaseUrl)
      : null;

  return (
    <AdminShell>
      <PageHeader
        title="Marketing & LGPD"
        description="Gerencie tags de analytics, pixels de anúncios com Consent Mode v2, Política de Privacidade pública e Termos de Uso."
        breadcrumbs={[{ label: "Painel", href: "/admin" }, { label: "Marketing & LGPD" }]}
      />
      <MarketingFormClient
        marketing={marketing}
        lgpd={lgpd}
        publicLinks={{
          privacyUrl: publicPrivacyUrl,
          termsUrl: publicTermsUrl,
          deletionUrl: publicDeletionUrl,
          privacyHref: privacyNorm.href,
          termsHref: termsNorm.href,
          isHttpsPublic: isPublicHttpsUrl(publicPrivacyUrl),
        }}
      />
    </AdminShell>
  );
}
