import { AdminShell } from "@/components/admin-shell";
import { requireAdmin } from "@/lib/session";
import { prisma } from "@apnutri/db";
import { googleAuthUrl } from "@/lib/google-calendar";

export default async function CalendarioPage() {
  const session = await requireAdmin();
  const conn = await prisma.googleCalendarConnection.findUnique({ where: { userId: session.user.id } });
  const url = googleAuthUrl(session.user.id);
  return (
    <AdminShell>
      <h1 className="font-heading text-4xl">Google Calendar</h1>
      <p className="mt-2 max-w-xl text-[var(--muted)]">
        Conecte a agenda da nutri. Consultas do app vão para o Calendar; eventos externos bloqueiam horários.
      </p>
      <div className="card mt-6 p-6">
        <p>Status: {conn ? "conectado" : "não conectado"}</p>
        {url ? (
          <a className="btn btn-primary mt-4" href={url}>
            {conn ? "Reconectar" : "Conectar Google"}
          </a>
        ) : (
          <p className="mt-4 text-sm">Defina GOOGLE_CLIENT_ID, SECRET e REDIRECT_URI no .env</p>
        )}
      </div>
    </AdminShell>
  );
}
