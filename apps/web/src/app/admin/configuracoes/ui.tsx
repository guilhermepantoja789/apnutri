"use client";

import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import { LogoutButton } from "@/components/logout-button";

export default function SegurancaClient() {
  const [password, setPassword] = useState("");
  const [uri, setUri] = useState("");
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState("");

  async function enable() {
    const res = await authClient.twoFactor.enable({ password });
    if (res.error) setMsg(res.error.message || "Erro");
    else {
      setUri((res.data as { totpURI?: string })?.totpURI || "");
      setMsg("Escaneie o QR/URI no app autenticador e confirme o código.");
    }
  }

  async function verify() {
    const res = await authClient.twoFactor.verifyTotp({ code });
    if (res.error) setMsg(res.error.message || "Código inválido");
    else setMsg("2FA ativo.");
  }

  return (
    <div className="card mt-6 grid max-w-lg gap-3 p-6">
      <input className="input" type="password" placeholder="Sua senha" value={password} onChange={(e) => setPassword(e.target.value)} />
      <button className="btn btn-primary" onClick={enable}>
        Gerar 2FA
      </button>
      {uri && <p className="break-all font-mono text-xs">{uri}</p>}
      <input className="input" placeholder="Código TOTP" value={code} onChange={(e) => setCode(e.target.value)} />
      <button className="btn btn-ghost" onClick={verify}>
        Confirmar 2FA
      </button>
      {msg && <p className="text-sm">{msg}</p>}
      <LogoutButton />
    </div>
  );
}
