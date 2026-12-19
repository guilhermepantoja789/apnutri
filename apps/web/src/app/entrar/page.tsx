"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { authClient } from "@/lib/auth-client";
import { track } from "@/components/marketing-tags";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [error, setError] = useState("");
  const [mode, setMode] = useState<"email" | "whatsapp">("email");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("disabled") === "1") {
      setError("Esta conta está desativada. Entre em contato com a clínica para reativar o acesso.");
    }
  }, []);

  async function emailLogin(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const res = await authClient.signIn.email({ email, password, callbackURL: "/conta" });
    if (res.error) setError(res.error.message || "Não foi possível entrar");
    else window.location.href = "/conta";
  }

  async function sendOtp(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const res = await fetch("/api/auth/whatsapp/start", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone }),
    });
    const data = await res.json();
    if (!res.ok) setError(data.error || "Falha ao enviar código");
    else setOtpSent(true);
  }

  async function verifyOtp(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/auth/whatsapp/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone, code }),
    });
    const data = await res.json();
    if (!res.ok) setError(data.error || "Código inválido");
    else {
      track("login", { method: "whatsapp" });
      window.location.href = data.redirect || "/conta";
    }
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-5">
      <h1 className="font-heading text-4xl">Entrar</h1>
      <div className="mt-6 flex gap-2">
        <button className={`btn ${mode === "email" ? "btn-primary" : "btn-ghost"}`} onClick={() => setMode("email")}>
          E-mail
        </button>
        <button className={`btn ${mode === "whatsapp" ? "btn-primary" : "btn-ghost"}`} onClick={() => setMode("whatsapp")}>
          WhatsApp
        </button>
      </div>

      {mode === "email" ? (
        <form onSubmit={emailLogin} className="card mt-6 grid gap-3 p-6">
          <input className="input" type="email" required placeholder="E-mail" value={email} onChange={(e) => setEmail(e.target.value)} />
          <input className="input" type="password" required placeholder="Senha" value={password} onChange={(e) => setPassword(e.target.value)} />
          {error && <p className="text-sm text-red-700">{error}</p>}
          <button className="btn btn-primary">Entrar</button>
        </form>
      ) : (
        <form onSubmit={otpSent ? verifyOtp : sendOtp} className="card mt-6 grid gap-3 p-6">
          <input className="input" placeholder="WhatsApp com DDI (ex. 5511999999999)" value={phone} onChange={(e) => setPhone(e.target.value)} />
          {otpSent && <input className="input" placeholder="Código de 6 dígitos" value={code} onChange={(e) => setCode(e.target.value)} />}
          {error && <p className="text-sm text-red-700">{error}</p>}
          <button className="btn btn-primary">{otpSent ? "Validar código" : "Enviar código"}</button>
        </form>
      )}

      <p className="mt-6 text-sm text-[var(--muted)]">
        Novo por aqui? <Link href="/cadastro" className="underline">Criar conta</Link>
      </p>
    </div>
  );
}
