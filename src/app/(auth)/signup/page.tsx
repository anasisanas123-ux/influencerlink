import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { Card, Field, Input, Select } from "@/components/ui";
import { CITIES } from "@/lib/services/creators";
import { signup } from "../actions";

export const metadata = { title: "Sign up" };

export default async function SignupPage({ searchParams }: PageProps<"/signup">) {
  const { role } = await searchParams;
  const initial = role === "creator" ? "creator" : "brand";
  return (
    <main className="mx-auto max-w-md px-4 py-12">
      <Card title="Create your free account">
        <ActionForm action={signup} submitLabel="Create account">
          <Field label="I am a">
            <Select name="role" defaultValue={initial}>
              <option value="brand">Brand or business, looking for creators</option>
              <option value="creator">Creator / influencer, looking for paid work</option>
            </Select>
          </Field>
          <Field label="Your name">
            <Input name="name" autoComplete="name" required />
          </Field>
          <Field label="Business or creator name" hint="Shown publicly on the platform.">
            <Input name="publicName" required />
          </Field>
          <Field label="City">
            <Select name="city" defaultValue="Karachi">
              {CITIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </Select>
          </Field>
          <Field label="Email">
            <Input name="email" type="email" autoComplete="email" required />
          </Field>
          <Field label="Password" hint="At least 8 characters.">
            <Input name="password" type="password" autoComplete="new-password" minLength={8} required />
          </Field>
        </ActionForm>
        <p className="mt-4 text-sm text-ink-soft">
          Already have an account? <Link href="/login" className="text-brand hover:underline">Log in</Link>
        </p>
      </Card>
    </main>
  );
}
