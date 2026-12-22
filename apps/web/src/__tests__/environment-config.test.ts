import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import {
  buildContentSecurityPolicy,
  getAppEnvironment,
  isProductionEnvironment,
  isStagingEnvironment,
  resolveTrustedOrigins,
  shouldEnforceHttpsHeaders,
} from "../lib/env";

const REPO_ROOT = path.resolve(__dirname, "../../../..");

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, relPath), "utf8");
}

describe("Environment isolation helpers (APN-6)", () => {
  it("resolves explicit APP_ENV over NODE_ENV", () => {
    expect(getAppEnvironment({ NODE_ENV: "production", APP_ENV: "staging" })).toBe("staging");
    expect(isStagingEnvironment({ NODE_ENV: "production", APP_ENV: "staging" })).toBe(true);
    expect(isProductionEnvironment({ NODE_ENV: "production", APP_ENV: "staging" })).toBe(false);

    expect(getAppEnvironment({ NODE_ENV: "production", APP_ENV: "production" })).toBe("production");
    expect(isProductionEnvironment({ NODE_ENV: "production", APP_ENV: "production" })).toBe(true);

    expect(getAppEnvironment({ NODE_ENV: "development" })).toBe("development");
  });

  it("enforces HTTPS-only headers only in HTTPS production, never in HTTP staging", () => {
    expect(
      shouldEnforceHttpsHeaders({
        NODE_ENV: "production",
        APP_ENV: "production",
        APP_URL: "https://apnutri.example.com",
      }),
    ).toBe(true);

    expect(
      shouldEnforceHttpsHeaders({
        NODE_ENV: "production",
        APP_ENV: "staging",
        APP_URL: "http://100.67.91.112:8082",
      }),
    ).toBe(false);

    expect(
      shouldEnforceHttpsHeaders({
        NODE_ENV: "production",
        APP_ENV: "production",
        APP_URL: "http://127.0.0.1:8081",
      }),
    ).toBe(false);
  });

  it("resolves multi-interface trusted origins for staging (LAN + Tailscale + ZeroTier)", () => {
    const origins = resolveTrustedOrigins({
      NODE_ENV: "production",
      APP_ENV: "staging",
      APP_URL: "http://100.67.91.112:8082",
      TRUSTED_ORIGINS: "http://192.168.0.221:8082, http://10.77.77.244:8082, invalid-url",
    });

    expect(origins).toContain("http://100.67.91.112:8082");
    expect(origins).toContain("http://192.168.0.221:8082");
    expect(origins).toContain("http://10.77.77.244:8082");
    expect(origins).toContain("http://127.0.0.1:8082");
    expect(origins).not.toContain("invalid-url");
  });

  it("conditionally appends upgrade-insecure-requests to CSP", () => {
    expect(buildContentSecurityPolicy({ upgradeInsecureRequests: true })).toContain("upgrade-insecure-requests");
    expect(buildContentSecurityPolicy({ upgradeInsecureRequests: false })).not.toContain("upgrade-insecure-requests");
  });
});

describe("Infrastructure security & environment separation contracts (APN-6)", () => {
  it("keeps staging stack isolated: no cloudflared, private IPv4 binds only, non-root and resource limits", () => {
    const staging = readRepoFile("docker-compose.staging.yml");
    const stagingNonComments = staging
      .split("\n")
      .filter((line) => !line.trim().startsWith("#"))
      .join("\n");
    expect(stagingNonComments).toContain("name: apnutri-staging");
    expect(stagingNonComments).not.toContain("cloudflared");
    expect(stagingNonComments).not.toContain("0.0.0.0");
    expect(stagingNonComments).toContain("staging_data_net:");
    expect(stagingNonComments).toContain("internal: true");
    expect(stagingNonComments).toContain("staging_net:");
    expect(stagingNonComments).toContain("Caddyfile.staging");
    expect(stagingNonComments).toContain("APP_ENV: staging");
    expect(stagingNonComments).toContain("no-new-privileges:true");
    expect(stagingNonComments).toContain("cap_drop:");
    expect(stagingNonComments).toContain("read_only: true");
  });

  it("keeps production override segregated with zero host ports and isolated internal/edge networks", () => {
    const prod = readRepoFile("docker-compose.prod.yml");
    expect(prod).toContain("name: apnutri");
    expect(prod).toContain("prod_internal_net:");
    expect(prod).toContain("internal: true");
    expect(prod).toContain("prod_app_net:");
    expect(prod).toContain("prod_edge_net:");
    expect(prod).toContain("ports: !reset []");
    expect(prod).toContain("APP_ENV: production");
    expect(prod).toContain("read_only: true");
  });

  it("hardens production and staging Caddyfiles appropriately", () => {
    const prodCaddy = readRepoFile("docker/Caddyfile");
    expect(prodCaddy).toContain("Strict-Transport-Security");
    expect(prodCaddy).toContain("-Server");
    expect(prodCaddy).toContain("-X-Powered-By");
    expect(prodCaddy).toContain("max_size 15MB");
    expect(prodCaddy).toContain("admin 127.0.0.1:2019");

    const stagingCaddy = readRepoFile("docker/Caddyfile.staging");
    expect(stagingCaddy).toContain('X-Robots-Tag "noindex, nofollow"');
    expect(stagingCaddy).toContain('X-App-Environment "staging"');
    expect(stagingCaddy).toContain("-Server");
    expect(stagingCaddy).toContain("-X-Powered-By");
    expect(stagingCaddy).not.toContain("Strict-Transport-Security");
  });

  it("runs all production runtime Dockerfile targets as non-root user node", () => {
    const dockerfile = readRepoFile("docker/Dockerfile");
    const userNodeCount = (dockerfile.match(/^USER node$/gm) || []).length;
    // app, worker, migrate, dev
    expect(userNodeCount).toBeGreaterThanOrEqual(4);
  });

  it("defines CI, CD Staging, CD Production workflows and CODEOWNERS", () => {
    const ci = readRepoFile(".github/workflows/ci.yml");
    const cdStaging = readRepoFile(".github/workflows/cd-staging.yml");
    const cdProd = readRepoFile(".github/workflows/cd-production.yml");
    const codeowners = readRepoFile(".github/CODEOWNERS");

    expect(ci).toContain("gitleaks");
    expect(ci).toContain("trivy");
    expect(ci).toContain("ghcr.io");
    expect(ci).toContain("uses: ./.github/workflows/cd-staging.yml");
    expect(ci).toContain("uses: ./.github/workflows/cd-production.yml");

    expect(cdStaging).toContain("workflow_call:");
    expect(cdStaging).toContain("environment: staging");
    expect(cdStaging).toContain("tailscale/github-action");
    expect(cdStaging).toContain("./scripts/deploy.sh --env staging");

    expect(cdProd).toContain("workflow_call:");
    expect(cdProd).toContain("environment: production");
    expect(cdProd).toContain("tailscale/github-action");
    expect(cdProd).toContain("./scripts/deploy.sh --env production");

    expect(codeowners).toContain("@guilhermepantoja789");
  });
});
