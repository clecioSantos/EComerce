"use client";
import Link from "next/link";
import type { notificationState } from "@/modules/operations/notifications.service";
import { OperationForm, OperationField as Field } from "./operation-form";

export function RestockSettingsForm({
  settings,
}: {
  settings: Awaited<ReturnType<typeof notificationState>>;
}) {
  return (
    <OperationForm operation="notifications" label="Salvar avisos de reposição">
      <div className="space-y-2 rounded-md border p-3 text-sm">
        <p>
          Os avisos usam automaticamente o mesmo WhatsApp do agente de vendas. Alterações
          na conexão do agente também valem para os avisos.
        </p>
        <Link className="underline" href="/admin/agente">
          Gerenciar WhatsApp no agente de vendas
        </Link>
        {settings.ready ? (
          <p>Conexão do agente disponível.</p>
        ) : (
          <p role="status" className="text-amber-700">
            {settings.problem}
          </p>
        )}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field
          name="template"
          label="Nome do modelo aprovado (3 variáveis)"
          value={settings.template}
        />
        <Field
          name="language"
          label="Idioma do modelo"
          value={settings.language}
          required
        />
      </div>
      <label className="flex items-start gap-2 text-sm">
        <input name="enabled" type="checkbox" defaultChecked={settings.enabled} />
        Ativar lista de espera e envio de avisos no WhatsApp
      </label>
    </OperationForm>
  );
}
