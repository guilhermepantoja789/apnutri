"use client";

import { useActionState, useState } from "react";
import { ShieldAlert, Trash2, Power, RotateCcw, KeyRound, LogOut, Unlink } from "lucide-react";
import {
  deactivateUser,
  deleteUserPermanently,
  disconnectUserIntegrations,
  reactivateUser,
  resetUserPassword,
  resetUserTwoFactor,
  revokeAllUserSessions,
  updateUserDetails,
  updateUserRole,
} from "../actions";
import { ActionFeedback, FormField, SubmitButton, type ActionState } from "@/components/admin/form-controls";
import { SectionCard } from "@/components/admin/ui";
import type { AppRole } from "@/lib/admin-labels";

export interface ManagedUserData {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: AppRole;
  emailVerified: boolean;
  twoFactorEnabled: boolean;
  dateOfBirth: string | null;
  timezone: string;
  deletedAt: string | null;
  hasGoogleCalendar: boolean;
  pushCount: number;
  hasWithings: boolean;
  authoredNotesCount: number;
  isSelf: boolean;
}

export function UserDetailsForms({ user }: { user: ManagedUserData }) {
  const [detailsState, detailsAction] = useActionState<ActionState, FormData>(updateUserDetails, null);
  const [roleState, roleAction] = useActionState<ActionState, FormData>(updateUserRole, null);
  const [pwdState, pwdAction] = useActionState<ActionState, FormData>(resetUserPassword, null);
  const [sessionsState, sessionsAction] = useActionState<ActionState, FormData>(revokeAllUserSessions, null);
  const [tfaState, tfaAction] = useActionState<ActionState, FormData>(resetUserTwoFactor, null);
  const [integState, integAction] = useActionState<ActionState, FormData>(disconnectUserIntegrations, null);
  const [toggleState, toggleAction] = useActionState<ActionState, FormData>(
    user.deletedAt ? reactivateUser : deactivateUser,
    null,
  );
  const [deleteState, deleteAction] = useActionState<ActionState, FormData>(deleteUserPermanently, null);
  const [confirmEmail, setConfirmEmail] = useState("");

  return (
    <div className="space-y-6">
      {/* 1. Account profile */}
      <SectionCard
        title="Dados Cadastrais"
        description="Informações principais de identificação e acesso da conta."
      >
        <form action={detailsAction} className="space-y-4">
          <input type="hidden" name="userId" value={user.id} />
          <ActionFeedback state={detailsState} />

          <div className="grid gap-4 md:grid-cols-2">
            <FormField label="Nome completo" required>
              <input className="input" name="name" defaultValue={user.name} required />
            </FormField>
            <FormField label="E-mail" required>
              <input className="input" name="email" type="email" defaultValue={user.email} required />
            </FormField>
            <FormField label="Telefone / WhatsApp">
              <input className="input" name="phone" defaultValue={user.phone || ""} placeholder="5511999999999" />
            </FormField>
            <FormField label="Data de nascimento">
              <input className="input" name="dateOfBirth" type="date" defaultValue={user.dateOfBirth || ""} />
            </FormField>
            <FormField label="Fuso horário">
              <input className="input" name="timezone" defaultValue={user.timezone} />
            </FormField>
            <div className="flex items-end pb-2">
              <label className="flex items-center gap-2 text-sm text-[var(--ink)]">
                <input type="checkbox" name="emailVerified" defaultChecked={user.emailVerified} />
                E-mail verificado
              </label>
            </div>
          </div>

          <div className="flex justify-end">
            <SubmitButton pendingLabel="Salvando dados…" size="sm">
              Salvar dados cadastrais
            </SubmitButton>
          </div>
        </form>
      </SectionCard>

      {/* 2. Role & Security */}
      <div className="grid gap-6 lg:grid-cols-2">
        <SectionCard
          title="Papel & Permissões"
          description="Define se a conta acessa todo o painel (/admin), o painel clínico (Nutricionista), a recepção sem dados clínicos (Secretária) ou a área do paciente (/conta)."
        >
          <form action={roleAction} className="space-y-4">
            <input type="hidden" name="userId" value={user.id} />
            <ActionFeedback state={roleState} />

            <FormField
              label="Papel atual"
              hint={
                user.isSelf
                  ? "Você não pode alterar seu próprio papel de administrador."
                  : "Administradores têm acesso total; Nutricionistas acessam prontuários e ferramentas clínicas; Secretárias acessam apenas agenda, espera, cadastro básico e Pix (sem dados clínicos)."
              }
            >
              <select className="input" name="role" defaultValue={user.role} disabled={user.isSelf}>
                <option value="PATIENT">Paciente (/conta)</option>
                <option value="SECRETARY">Secretária (Recepção / Agenda)</option>
                <option value="NUTRITIONIST">Nutricionista (Painel clínico)</option>
                <option value="ADMIN">Administrador (Acesso total)</option>
              </select>
            </FormField>

            <SubmitButton pendingLabel="Atualizando papel…" size="sm" disabled={user.isSelf}>
              Atualizar papel
            </SubmitButton>
          </form>
        </SectionCard>

        <SectionCard
          title="Redefinir Senha"
          description="Gera uma nova senha para login com e-mail e senha."
        >
          <form action={pwdAction} className="space-y-4">
            <input type="hidden" name="userId" value={user.id} />
            <ActionFeedback state={pwdState} />

            <FormField label="Nova senha" required hint="Mínimo de 8 caracteres">
              <input className="input" name="password" type="password" minLength={8} required placeholder="••••••••" />
            </FormField>

            <label className="flex items-center gap-2 text-xs text-[var(--ink)]">
              <input type="checkbox" name="revokeSessions" defaultChecked />
              Encerrar todas as sessões ativas após trocar a senha
            </label>

            <SubmitButton pendingLabel="Redefinindo…" size="sm">
              <KeyRound className="h-3.5 w-3.5" />
              Redefinir senha
            </SubmitButton>
          </form>
        </SectionCard>
      </div>

      {/* 3. 2FA, Sessions & Connected Integrations */}
      <SectionCard
        title="Segurança & Conexões Vinculadas"
        description="Ações administrativas rápidas para desbloquear acesso ou limpar integrações deste usuário."
      >
        <div className="space-y-4">
          <ActionFeedback state={sessionsState} />
          <ActionFeedback state={tfaState} />
          <ActionFeedback state={integState} />

          <div className="grid gap-3 md:grid-cols-2">
            <div className="flex items-center justify-between gap-3 rounded-xl border border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-[var(--paper)]/50 p-3.5">
              <div>
                <p className="text-sm font-semibold">Sessões de login</p>
                <p className="text-xs text-[var(--muted)]">Força logout em todos os dispositivos.</p>
              </div>
              <form action={sessionsAction}>
                <input type="hidden" name="userId" value={user.id} />
                <SubmitButton variant="ghost" size="sm" pendingLabel="Encerrando…">
                  <LogOut className="h-3.5 w-3.5" />
                  Encerrar todas
                </SubmitButton>
              </form>
            </div>

            <div className="flex items-center justify-between gap-3 rounded-xl border border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-[var(--paper)]/50 p-3.5">
              <div>
                <p className="text-sm font-semibold">2FA (Autenticador)</p>
                <p className="text-xs text-[var(--muted)]">
                  {user.twoFactorEnabled ? "Ativo — pode ser resetado em caso de perda." : "Não ativado nesta conta."}
                </p>
              </div>
              <form action={tfaAction}>
                <input type="hidden" name="userId" value={user.id} />
                <SubmitButton variant="ghost" size="sm" disabled={!user.twoFactorEnabled} pendingLabel="Resetando…">
                  Resetar 2FA
                </SubmitButton>
              </form>
            </div>

            <div className="flex items-center justify-between gap-3 rounded-xl border border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-[var(--paper)]/50 p-3.5">
              <div>
                <p className="text-sm font-semibold">Google Calendar</p>
                <p className="text-xs text-[var(--muted)]">
                  {user.hasGoogleCalendar ? "Conta Google conectada." : "Nenhuma conta conectada."}
                </p>
              </div>
              <form action={integAction}>
                <input type="hidden" name="userId" value={user.id} />
                <input type="hidden" name="target" value="google" />
                <SubmitButton variant="ghost" size="sm" disabled={!user.hasGoogleCalendar} pendingLabel="Removendo…">
                  <Unlink className="h-3.5 w-3.5" />
                  Desconectar
                </SubmitButton>
              </form>
            </div>

            <div className="flex items-center justify-between gap-3 rounded-xl border border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-[var(--paper)]/50 p-3.5">
              <div>
                <p className="text-sm font-semibold">Web Push & Withings</p>
                <p className="text-xs text-[var(--muted)]">
                  {user.pushCount} dispositivo(s) push · Withings {user.hasWithings ? "conectado" : "não conectado"}
                </p>
              </div>
              <div className="flex gap-1.5">
                <form action={integAction}>
                  <input type="hidden" name="userId" value={user.id} />
                  <input type="hidden" name="target" value="push" />
                  <SubmitButton variant="ghost" size="sm" disabled={user.pushCount === 0} pendingLabel="…">
                    Limpar Push
                  </SubmitButton>
                </form>
                {user.hasWithings && (
                  <form action={integAction}>
                    <input type="hidden" name="userId" value={user.id} />
                    <input type="hidden" name="target" value="withings" />
                    <SubmitButton variant="ghost" size="sm" pendingLabel="…">
                      Desconectar Withings
                    </SubmitButton>
                  </form>
                )}
              </div>
            </div>
          </div>
        </div>
      </SectionCard>

      {/* 4. Lifecycle / Danger zone */}
      <section className="card overflow-hidden border-rose-200/90">
        <div className="flex items-center gap-2.5 border-b border-rose-200/80 bg-rose-50/70 px-5 py-4 text-rose-950">
          <ShieldAlert className="h-5 w-5 text-rose-600" />
          <div>
            <h2 className="font-heading text-xl">Ciclo de Vida & Zona de Perigo</h2>
            <p className="text-xs text-rose-900/80">
              Prefira desativar a conta para preservar o histórico clínico. A exclusão definitiva é irreversível.
            </p>
          </div>
        </div>

        <div className="space-y-5 p-5">
          {/* Soft delete / reactivate */}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[color-mix(in_oklab,var(--ink)_8%,transparent)] p-4">
            <div className="space-y-1">
              <p className="text-sm font-semibold">
                {user.deletedAt ? "Reativar conta" : "Desativar conta (soft delete)"}
              </p>
              <p className="text-xs text-[var(--muted)]">
                {user.deletedAt
                  ? "Restaura o acesso do usuário à aplicação mantendo todo o histórico."
                  : "Bloqueia imediatamente o login e revoga todas as sessões, preservando consultas, planos e medidas."}
              </p>
            </div>
            <form action={toggleAction}>
              <input type="hidden" name="userId" value={user.id} />
              <SubmitButton
                variant={user.deletedAt ? "primary" : "ghost"}
                size="sm"
                disabled={user.isSelf && !user.deletedAt}
                pendingLabel={user.deletedAt ? "Reativando…" : "Desativando…"}
              >
                {user.deletedAt ? (
                  <>
                    <RotateCcw className="h-3.5 w-3.5" />
                    Reativar conta
                  </>
                ) : (
                  <>
                    <Power className="h-3.5 w-3.5" />
                    Desativar conta
                  </>
                )}
              </SubmitButton>
            </form>
          </div>
          <ActionFeedback state={toggleState} />

          {/* Hard delete */}
          <form action={deleteAction} className="space-y-3 rounded-xl border border-rose-200 bg-rose-50/40 p-4">
            <input type="hidden" name="userId" value={user.id} />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-rose-900">Excluir conta definitivamente</p>
              <p className="text-xs text-rose-900/85">
                Remove o usuário e todas as suas dependências em cascata (consultas, planos alimentares, medidas,
                anamnese, diário alimentar, mensagens e sessões). Sessões de fluxo e logs de auditoria serão
                desvinculados.
                {user.authoredNotesCount > 0 && (
                  <>
                    {" "}
                    <strong>
                      Atenção: este usuário é autor de {user.authoredNotesCount} nota(s) clínica(s) em outros
                      prontuários, que serão reatribuídas à sua conta de administrador.
                    </strong>
                  </>
                )}
              </p>
            </div>

            <ActionFeedback state={deleteState} />

            <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
              <FormField label={`Digite "${user.email}" para confirmar`} className="flex-1">
                <input
                  className="input"
                  name="confirmEmail"
                  value={confirmEmail}
                  onChange={(e) => setConfirmEmail(e.target.value)}
                  placeholder={user.email}
                  disabled={user.isSelf}
                />
              </FormField>
              <SubmitButton
                variant="danger"
                size="sm"
                disabled={user.isSelf || confirmEmail.trim().toLowerCase() !== user.email.toLowerCase()}
                pendingLabel="Excluindo…"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Excluir definitivamente
              </SubmitButton>
            </div>
          </form>
        </div>
      </section>
    </div>
  );
}
