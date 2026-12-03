import { getCurrentUser } from "@/lib/session";
import { CONTACT_TOPICS } from "@/lib/services/contact";
import { ActionForm } from "@/components/action-form";
import { Card, Field, Input, Page, Select, Textarea } from "@/components/ui";
import { sendContact } from "./actions";

export const metadata = { title: "Contact" };

export default async function Contact() {
  const u = await getCurrentUser();
  return (
    <Page title="Contact us" subtitle="We reply within one working day.">
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <ActionForm action={sendContact} submitLabel="Send message">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Your name"><Input name="name" defaultValue={u?.name} required /></Field>
              <Field label="Email"><Input name="email" type="email" defaultValue={u?.email.includes("@") ? u.email : ""} required /></Field>
            </div>
            <Field label="Topic">
              <Select name="topic">{CONTACT_TOPICS.map((t) => <option key={t}>{t}</option>)}</Select>
            </Field>
            <Field label="Message"><Textarea name="message" rows={6} minLength={10} maxLength={3000} required /></Field>
          </ActionForm>
        </Card>
        <Card title="Other ways to reach us">
          <ul className="space-y-3 text-sm text-ink-soft">
            <li><strong className="text-ink">Office:</strong> Gulshan-e-Maymar, Karachi (remote-first team)</li>
            <li><strong className="text-ink">Hours:</strong> Monday–Friday, 10am–6pm PKT</li>
            <li><strong className="text-ink">Booking issues:</strong> use the messages on the booking, or open a dispute there so the team sees the full history.</li>
          </ul>
        </Card>
      </div>
    </Page>
  );
}
