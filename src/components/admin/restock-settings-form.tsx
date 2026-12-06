"use client";
import Link from "next/link";
import { useState } from "react";
import type { notificationState } from "@/modules/operations/notifications.service";
import { OperationForm, OperationField as Field } from "./operation-form";

export function RestockSettingsForm({
  settings,
}: {
  settings: Awaited<ReturnType<typeof notificationState>>;
}) {
  const [source, setSource] = useState<"agent" | "manual">(settings.source);
  return (
    <OperationForm operation="notifications" label="Salvar WhatsApp da reposição">
      <label className="grid gap-1 text-sm">
        Conexão para enviar avisos
        <select
          name="source"
          className="bg-background min-h-10 w-full min-w-0 rounded-md border px-3"
          value={source}
          onChange={(e) => setSource(e.target.value as "agent" | "manual")}
        >
          <option value="agent">Usar o WhatsApp do agente de vendas</option>
          <option value="manual">Configurar outra conexão manualmente</option>
        </select>
      </label>
      {source === "agent" ? (
        <div className="space-y-2 rounded-md border p-3 text-sm">
          <p>
            O número, o token e as credenciais do webhook serão os mesmos do agente
            vinculado à loja. Atualizações do token no agente também valem para os avisos.
          </p>
          <Link className="underline" href="/admin/agente">
            Gerenciar conexão do agente
          </Link>
          {settings.source === "agent" ? (
            settings.ready ? (
              <p>
                Conexão disponível · Phone Number ID {settings.effectivePhoneId} · API{" "}
                {settings.effectiveApiVersion}
              </p>
            ) : (
              <p role="status" className="text-amber-700">
                {settings.problem}
              </p>
            )
          ) : (
            <p>Ao salvar, o servidor verificará a conexão do agente.</p>
          )}
        </div>
      ) : null}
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
      {source === "manual" ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            name="phoneId"
            label="Phone Number ID da Meta"
            value={settings.phoneId}
          />
          <Field
            name="apiVersion"
            label="Versão da Graph API"
            value={settings.apiVersion}
            required
          />
          <Field
            name="token"
            label={`Access token ${settings.hasToken ? "(já configurado; deixe vazio para manter)" : ""}`}
            type="password"
          />
          <Field
            name="appSecret"
            label={`App Secret ${settings.hasAppSecret ? "(já configurado)" : ""}`}
            type="password"
          />
          <Field
            name="verifyToken"
            label={`Token de verificação do webhook ${settings.hasVerifyToken ? "(já configurado)" : ""}`}
            type="password"
          />
        </div>
      ) : null}
      <label className="flex items-start gap-2 text-sm">
        <input name="enabled" type="checkbox" defaultChecked={settings.enabled} />
        Ativar lista de espera e envio de avisos no WhatsApp
      </label>
    </OperationForm>
  );
}
