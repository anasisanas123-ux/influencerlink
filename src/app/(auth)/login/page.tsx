import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { Card, Field, Input } from "@/components/ui";
import { login } from "../actions";

export const metadata = { title: "Log in" };

export default function LoginPage() {
  return (
    <main className="mx-auto max-w-md px-4 py-12">
      <Card title="Log in to InfluenceLink">
        <ActionForm action={login} submitLabel="Log in">
          <Field label="Email or username">
            <Input name="email" type="text" autoComplete="username" autoCapitalize="none" required />
          </Field>
          <Field label="Password">
            <Input name="password" type="password" autoComplete="current-password" required />
          </Field>
        </ActionForm>
        <p className="mt-4 text-sm text-ink-soft">
          New here? <Link href="/signup" className="text-brand hover:underline">Create an account</Link>
        </p>
        {process.env.SHOW_DEMO_LOGINS !== "false" && (
          <div className="mt-4 rounded-lg bg-canvas p-3 text-xs text-ink-soft">
            <p className="font-medium text-ink">Test accounts (password <code>demo1234</code>)</p>
            <ul className="mt-1 space-y-0.5">
              <li>Brand (Premium): brand@glowco.pk</li>
              <li>Brand (free): brand@desimasala.pk · brand@voltphone.pk</li>
              <li>Creator (featured): mahnoorstyles@creator.pk</li>
              <li>Creator (Premium): ayeshaglows@creator.pk</li>
            </ul>
          </div>
        )}
      </Card>
    </main>
  );
}
