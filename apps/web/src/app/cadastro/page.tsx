"use client";

import Link from "next/link";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import { track } from "@/components/marketing-tags";

export default function SignupPage() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState("");

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!consent) {
      setError("É preciso aceitar o tratamento de dados.");
      return;
    }
    const res = await authClient.signUp.email({
      name,
      email,
      password,
      callbackURL: "/conta",
    });
    if (res.error) {
      setError(res.error.message || "Não foi possível cadastrar");
      return;
    }
    await fetch("/api/account/complete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone, consent: true }),
    });
    track("sign_up", { method: "email" });
    window.location.href = "/conta";
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-5 py-10">
      <h1 className="font-heading text-4xl">Criar conta</h1>
      <p className="mt-2 text-[var(--muted)]">Necessária para agendar e acompanhar suas consultas.</p>
      <form onSubmit={onSubmit} className="card mt-6 grid gap-3 p-6">
        <input className="input" required placeholder="Nome" value={name} onChange={(e) => setName(e.target.value)} />
        <input className="input" type="email" required placeholder="E-mail" value={email} onChange={(e) => setEmail(e.target.value)} />
        <input className="input" placeholder="WhatsApp com DDI" value={phone} onChange={(e) => setPhone(e.target.value)} />
        <input className="input" type="password" required minLength={8} placeholder="Senha (mín. 8)" value={password} onChange={(e) => setPassword(e.target.value)} />
        <label className="flex items-start gap-2 text-sm text-[var(--muted)]">
          <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-1" />
          Aceito o tratamento dos meus dados de saúde e contato conforme a privacidade.
        </label>
        {error && <p className="text-sm text-red-700">{error}</p>}
        <button className="btn btn-primary">Cadastrar</button>
      </form>
      <p className="mt-6 text-sm">
        Já tem conta? <Link href="/entrar" className="underline">Entrar</Link>
      </p>
    </div>
  );
}
